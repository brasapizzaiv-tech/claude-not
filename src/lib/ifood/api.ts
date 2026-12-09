// Conversa com a API do iFood (Merchant API). Só no servidor.
//
// Aplicativo "centralizado": uma credencial só (IFOOD_CLIENT_ID e
// IFOOD_CLIENT_SECRET, nas variáveis de ambiente) atende todas as lojas que
// autorizaram o aplicativo no Portal do Parceiro. A chave de acesso vale
// algumas horas e fica guardada em ifood_acesso: só renova quando vence (o
// iFood reprova na homologação quem pede chave nova a cada chamada).
import { createAdminClient } from "@/lib/supabase/admin";
import type { PedidoIfood } from "@/lib/ifood/pedido";

const BASE = "https://merchant-api.ifood.com.br";
const ESPERA_MS = 10_000;

export const ifoodConfigurado = () => !!process.env.IFOOD_CLIENT_ID && !!process.env.IFOOD_CLIENT_SECRET;
/** O segredo do aplicativo: assina os avisos do webhook. */
export const segredoIfood = () => process.env.IFOOD_CLIENT_SECRET ?? "";

export class ErroIfood extends Error {
  status: number;
  /** A recusa foi nas chaves do aplicativo (e não numa loja ou num módulo). */
  naChave: boolean;
  constructor(status: number, mensagem: string, naChave = false) {
    super(mensagem);
    this.name = "ErroIfood";
    this.status = status;
    this.naChave = naChave;
  }
}

/** Mensagem pra quem está na tela (sem código técnico). */
export function mensagemIfood(e: unknown): string {
  if (e instanceof ErroIfood) {
    if (e.status === 0) return "O iFood não respondeu. Confira a internet e tente de novo.";
    if (e.status === 401 || e.status === 403) return "O iFood recusou o acesso. Confira as chaves do aplicativo e se a loja autorizou o aplicativo no Portal do Parceiro.";
    if (e.status === 404) return "O iFood não achou este pedido.";
    if (e.status === 409 || e.status === 422 || e.status === 400) return `O iFood não aceitou: ${e.message}`;
    if (e.status === 429) return "O iFood pediu pra esperar um pouco (muitas chamadas). Tente de novo em um minuto.";
    return "O iFood está fora do ar agora. Tente de novo em um minuto.";
  }
  return "Não consegui falar com o iFood. Tente de novo.";
}

async function pedirToken(): Promise<{ token: string; venceEm: string }> {
  const corpo = new URLSearchParams({
    grantType: "client_credentials",
    clientId: process.env.IFOOD_CLIENT_ID ?? "",
    clientSecret: process.env.IFOOD_CLIENT_SECRET ?? "",
  });
  let r: Response;
  try {
    r = await fetch(`${BASE}/authentication/v1.0/oauth/token`, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded", accept: "application/json" },
      body: corpo,
      cache: "no-store",
      signal: AbortSignal.timeout(ESPERA_MS),
    });
  } catch {
    throw new ErroIfood(0, "sem resposta");
  }
  if (!r.ok) throw new ErroIfood(r.status === 400 ? 401 : r.status, "chave de acesso recusada", true);
  const j = (await r.json().catch(() => null)) as { accessToken?: string; expiresIn?: number } | null;
  if (!j?.accessToken) throw new ErroIfood(500, "resposta sem chave de acesso");
  // Um minuto de folga pra não usar a chave no último segundo.
  const segundos = Math.max(60, (Number(j.expiresIn) || 3600) - 60);
  return { token: j.accessToken, venceEm: new Date(Date.now() + segundos * 1000).toISOString() };
}

// A mesma instância do servidor reaproveita a chave sem ir ao banco.
let naMemoria: { token: string; venceEm: number } | null = null;

async function tokenAtual(forcar = false): Promise<string> {
  if (!ifoodConfigurado()) throw new ErroIfood(401, "aplicativo do iFood sem chaves", true);
  if (!forcar && naMemoria && naMemoria.venceEm > Date.now()) return naMemoria.token;
  const admin = createAdminClient();
  if (!forcar) {
    const { data } = await admin.from("ifood_acesso").select("token, vence_em").eq("id", true).maybeSingle();
    const g = data as { token: string | null; vence_em: string | null } | null;
    if (g?.token && g.vence_em && Date.parse(g.vence_em) > Date.now()) {
      naMemoria = { token: g.token, venceEm: Date.parse(g.vence_em) };
      return g.token;
    }
  }
  const novo = await pedirToken();
  naMemoria = { token: novo.token, venceEm: Date.parse(novo.venceEm) };
  await admin.from("ifood_acesso").upsert({ id: true, token: novo.token, vence_em: novo.venceEm });
  return novo.token;
}

type Resposta = { status: number; json: unknown };

async function chamar(metodo: "GET" | "POST", caminho: string, corpo?: unknown, extras?: Record<string, string>): Promise<Resposta> {
  const uma = async (token: string) => {
    try {
      return await fetch(`${BASE}${caminho}`, {
        method: metodo,
        headers: {
          authorization: `Bearer ${token}`,
          accept: "application/json",
          ...(corpo !== undefined ? { "content-type": "application/json" } : {}),
          ...extras,
        },
        body: corpo !== undefined ? JSON.stringify(corpo) : undefined,
        cache: "no-store",
        signal: AbortSignal.timeout(ESPERA_MS),
      });
    } catch {
      throw new ErroIfood(0, "sem resposta");
    }
  };
  let r = await uma(await tokenAtual());
  // Chave vencida antes da hora (ou trocada): pede outra UMA vez e repete.
  if (r.status === 401) r = await uma(await tokenAtual(true));
  const texto = await r.text().catch(() => "");
  let json: unknown = null;
  try { json = texto ? JSON.parse(texto) : null; } catch { json = null; }
  if (!r.ok) {
    const e = json as { error?: { message?: string }; message?: string } | null;
    throw new ErroIfood(r.status, String(e?.error?.message ?? e?.message ?? texto ?? "").slice(0, 200) || `erro ${r.status}`);
  }
  return { status: r.status, json };
}

const espera = (ms: number) => new Promise((ok) => setTimeout(ok, ms));

/**
 * O pedido inteiro. Logo depois do aviso de pedido novo o iFood pode responder
 * "não achei" (404) por alguns segundos: tenta de novo antes de desistir.
 * Devolve null se continuar sem achar.
 */
export async function detalhePedido(pedidoId: string, tentativas = 4): Promise<PedidoIfood | null> {
  for (let i = 0; i < tentativas; i++) {
    try {
      const r = await chamar("GET", `/order/v1.0/orders/${encodeURIComponent(pedidoId)}`);
      return (r.json as PedidoIfood) ?? null;
    } catch (e) {
      if (!(e instanceof ErroIfood) || e.status !== 404) throw e;
      if (i < tentativas - 1) await espera(1000 * (i + 1));
    }
  }
  return null;
}

export type AcaoIfood = "confirm" | "startPreparation" | "readyToPickup" | "dispatch";

/** Confirmar, começar o preparo, avisar que está pronto, despachar. */
export async function acaoPedido(pedidoId: string, acao: AcaoIfood): Promise<void> {
  await chamar("POST", `/order/v1.0/orders/${encodeURIComponent(pedidoId)}/${acao}`);
}

export type MotivoCancelamento = { codigo: string; descricao: string };

/** Os motivos que o iFood aceita pra cancelar ESTE pedido agora (vazio = não dá mais pra cancelar). */
export async function motivosCancelamento(pedidoId: string): Promise<MotivoCancelamento[]> {
  const r = await chamar("GET", `/order/v1.0/orders/${encodeURIComponent(pedidoId)}/cancellationReasons`);
  const lista = Array.isArray(r.json) ? (r.json as { cancelCodeId?: string | number; description?: string }[]) : [];
  return lista
    .map((m) => ({ codigo: String(m.cancelCodeId ?? "").trim(), descricao: String(m.description ?? "").trim() }))
    .filter((m) => m.codigo && m.descricao);
}

/** Pede o cancelamento. O pedido só é cancelado quando o iFood avisa de volta (evento). */
export async function pedirCancelamento(pedidoId: string, codigo: string, motivo: string): Promise<void> {
  await chamar("POST", `/order/v1.0/orders/${encodeURIComponent(pedidoId)}/requestCancellation`, {
    cancellationCode: codigo,
    reason: motivo.slice(0, 250),
  });
}

/** Responde a um pedido de cancelamento/negociação do cliente (handshake). */
export async function responderDisputa(disputaId: string, resposta: "accept" | "reject", corpo?: { reason?: string; detailReason?: string }): Promise<void> {
  await chamar("POST", `/order/v1.0/disputes/${encodeURIComponent(disputaId)}/${resposta}`, corpo ?? {});
}

export type LojaIfood = { id: string; nome: string };

/** As lojas que autorizaram o aplicativo. */
export async function lojasDoAplicativo(): Promise<LojaIfood[]> {
  const r = await chamar("GET", "/merchant/v1.0/merchants?page=1&size=100");
  const lista = Array.isArray(r.json) ? (r.json as { id?: string; name?: string; corporateName?: string }[]) : [];
  return lista.filter((m) => m.id).map((m) => ({ id: String(m.id), nome: String(m.name ?? m.corporateName ?? "Loja") }));
}

export type SituacaoLoja = { aberta: boolean; titulo: string; detalhes: string[] };

/** A loja está aparecendo aberta no app do iFood? E, se não, por quê. */
export async function situacaoDaLoja(merchantId: string): Promise<SituacaoLoja> {
  const r = await chamar("GET", `/merchant/v1.0/merchants/${encodeURIComponent(merchantId)}/status`);
  type St = { operation?: string; available?: boolean; state?: string; message?: { title?: string; subtitle?: string }; validations?: { state?: string; message?: { title?: string; subtitle?: string } }[] };
  const lista = (Array.isArray(r.json) ? r.json : r.json ? [r.json] : []) as St[];
  const entrega = lista.find((s) => (s.operation ?? "").toLowerCase() === "delivery") ?? lista[0];
  if (!entrega) return { aberta: false, titulo: "O iFood não informou a situação da loja.", detalhes: [] };
  const detalhes = (entrega.validations ?? [])
    .filter((v) => (v.state ?? "").toUpperCase() !== "OK")
    .map((v) => [v.message?.title, v.message?.subtitle].filter(Boolean).join(": "))
    .filter(Boolean);
  return {
    aberta: entrega.available === true,
    titulo: [entrega.message?.title, entrega.message?.subtitle].filter(Boolean).join(": ") || (entrega.available ? "Loja aberta" : "Loja fechada"),
    detalhes,
  };
}
