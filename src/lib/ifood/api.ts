// Conversa com a API do iFood (Merchant API). Só no servidor.
//
// Aplicativo "centralizado": uma credencial só (IFOOD_CLIENT_ID e
// IFOOD_CLIENT_SECRET, nas variáveis de ambiente) atende todas as lojas que
// autorizaram o aplicativo no Portal do Parceiro. A chave de acesso vale
// algumas horas e fica guardada em ifood_acesso: só renova quando vence (o
// iFood reprova na homologação quem pede chave nova a cada chamada).
import { createAdminClient } from "@/lib/supabase/admin";
import { codigoConfere, type PedidoIfood } from "@/lib/ifood/pedido";

const BASE = "https://merchant-api.ifood.com.br";
const ESPERA_MS = 10_000;

export const ifoodConfigurado = () => !!process.env.IFOOD_CLIENT_ID && !!process.env.IFOOD_CLIENT_SECRET;
/** O segredo do aplicativo: assina os avisos do webhook. */
export const segredoIfood = () => process.env.IFOOD_CLIENT_SECRET ?? "";

export class ErroIfood extends Error {
  status: number;
  /** A recusa foi nas chaves do aplicativo (e não numa loja ou num módulo). */
  naChave: boolean;
  /** O nome que o iFood dá ao erro (ex.: InterruptionOverlap), quando ele manda. */
  codigo: string;
  /** Segundos que o iFood pediu pra esperar (resposta 429), quando ele manda. */
  esperar: number | null;
  constructor(status: number, mensagem: string, naChave = false, codigo = "", esperar: number | null = null) {
    super(mensagem);
    this.name = "ErroIfood";
    this.status = status;
    this.naChave = naChave;
    this.codigo = codigo;
    this.esperar = esperar;
  }
}

// Recusas que o iFood explica com um nome: a tela mostra em português.
const RECUSAS: Record<string, string> = {
  InterruptionOverlap: "Já existe uma pausa da loja nesse período. Tire a pausa antiga ou escolha outro período.",
  InvalidInterruption: "O iFood não aceitou a pausa: o fim precisa ser depois do começo.",
  RecentlyCreatedInterruption: "O iFood ainda está gravando esta pausa. Espere um minuto e tente tirar de novo.",
  InvalidOpeningHours: "O iFood não aceitou os horários. Confira se dois turnos do mesmo dia não se cruzam e se o fim é depois do começo.",
  INAPPROPRIATE_CONTENT: "O iFood não aceitou o texto da resposta. Tire xingamento, dado do cliente (nome, telefone, endereço) ou link e tente de novo.",
};

/** Mensagem pra quem está na tela (sem código técnico). */
export function mensagemIfood(e: unknown): string {
  if (e instanceof ErroIfood) {
    if (e.status === 0) return "O iFood não respondeu. Confira a internet e tente de novo.";
    if (RECUSAS[e.codigo]) return RECUSAS[e.codigo];
    if (e.status === 401 || e.status === 403) return "O iFood recusou o acesso. Confira as chaves do aplicativo e se a loja autorizou o aplicativo no Portal do Parceiro.";
    if (e.status === 404) return "O iFood não achou este pedido.";
    if (e.status === 409 || e.status === 422 || e.status === 400) return `O iFood não aceitou: ${e.message}`;
    if (e.status === 429) return e.esperar ? `O iFood pediu pra esperar (muitas chamadas). Tente de novo em ${e.esperar} segundos.` : "O iFood pediu pra esperar um pouco (muitas chamadas). Tente de novo em um minuto.";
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

// A chave guardada em ifood_acesso é a do aplicativo do servidor publicado.
// No computador de quem desenvolve as chaves são as do aplicativo de TESTE e o
// banco é o mesmo: ali a chave fica só na memória, senão uma apagaria a outra
// e o servidor publicado passaria a falar com o iFood como o aplicativo errado.
const guardaNoBanco = process.env.NODE_ENV === "production";

async function tokenAtual(forcar = false): Promise<string> {
  if (!ifoodConfigurado()) throw new ErroIfood(401, "aplicativo do iFood sem chaves", true);
  if (!forcar && naMemoria && naMemoria.venceEm > Date.now()) return naMemoria.token;
  if (!guardaNoBanco) {
    const so = await pedirToken();
    naMemoria = { token: so.token, venceEm: Date.parse(so.venceEm) };
    return so.token;
  }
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

const espera = (ms: number) => new Promise((ok) => setTimeout(ok, ms));

type Metodo = "GET" | "POST" | "PUT" | "DELETE";

async function chamar(metodo: Metodo, caminho: string, corpo?: unknown, extras?: Record<string, string>): Promise<Resposta> {
  // Falha passageira (iFood fora do ar ou sem resposta): tenta de novo com
  // espera crescente, até 3 vezes e sem passar de ~12 s. Só no que pode ser
  // repetido sem efeito em dobro (POST não entra); recusa (4xx) nunca repete.
  const repete = metodo !== "POST";
  const comeco = Date.now();
  for (let tentativa = 0; ; tentativa++) {
    try {
      return await chamarUmaVez(metodo, caminho, corpo, extras);
    } catch (e) {
      const passageira = e instanceof ErroIfood && (e.status === 0 || e.status >= 500);
      if (!repete || !passageira || tentativa >= 2 || Date.now() - comeco > 12_000) throw e;
      await espera(400 * 3 ** tentativa);
    }
  }
}

async function chamarUmaVez(metodo: Metodo, caminho: string, corpo?: unknown, extras?: Record<string, string>): Promise<Resposta> {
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
    // O iFood descreve o erro de três jeitos, conforme o módulo:
    // { error: { code, message } }, { error: "texto", details: { reason } } e
    // { errorType, errorMessage }.
    const e = json as { error?: { message?: string; code?: string } | string; message?: string; code?: string; errorMessage?: string; details?: { reason?: string } } | null;
    const erro = typeof e?.error === "object" && e.error ? e.error : null;
    const esperar = Number(r.headers.get("retry-after"));
    throw new ErroIfood(
      r.status,
      String((typeof e?.error === "string" ? e.error : erro?.message) ?? e?.message ?? e?.errorMessage ?? texto ?? "").slice(0, 200) || `erro ${r.status}`,
      false,
      String(erro?.code ?? e?.code ?? e?.details?.reason ?? "").slice(0, 60),
      Number.isFinite(esperar) && esperar > 0 ? Math.ceil(esperar) : null,
    );
  }
  return { status: r.status, json };
}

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

/**
 * Entrega da casa: confere com o iFood o código de entrega que o cliente falou
 * na porta. confere true = confere (o iFood conclui o pedido); false = código
 * errado; null = resposta que não deu pra entender (`resposta` traz o que veio,
 * curto, pra anotar). iFood fora do ar ou recusando a chamada estoura ErroIfood.
 */
export async function verificarCodigoEntrega(pedidoId: string, codigo: string): Promise<{ confere: boolean | null; resposta: string }> {
  const r = await chamar("POST", `/order/v1.0/orders/${encodeURIComponent(pedidoId)}/verifyDeliveryCode`, { code: codigo });
  let resposta = "";
  try { resposta = `${r.status} ${JSON.stringify(r.json) ?? ""}`.slice(0, 200); } catch { resposta = String(r.status); }
  return { confere: codigoConfere(r.json), resposta };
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

export type ConferenciaLoja = { ok: boolean; titulo: string; texto: string };
export type SituacaoLoja = {
  aberta: boolean;
  /** OK, WARNING (aberta com restrição), CLOSED (fora do horário) ou ERROR (fechada por um problema). */
  estado: string;
  titulo: string;
  detalhes: string[];
  /** Tudo que o iFood confere pra abrir a loja (ligação, horário, pausa...). */
  conferencias: ConferenciaLoja[];
  /** Pausa que está fechando a loja e pode ser tirada daqui. */
  pausaQueFecha: string | null;
};

const loja = (merchantId: string) => `/merchant/v1.0/merchants/${encodeURIComponent(merchantId)}`;

/** A loja está aparecendo aberta no app do iFood? E, se não, por quê. */
export async function situacaoDaLoja(merchantId: string): Promise<SituacaoLoja> {
  const r = await chamar("GET", `${loja(merchantId)}/status`);
  type Msg = { title?: string; subtitle?: string };
  type St = { operation?: string; available?: boolean; state?: string; message?: Msg; validations?: { state?: string; message?: Msg }[]; reopenable?: { reopenable?: boolean; identifier?: string } };
  const lista = (Array.isArray(r.json) ? r.json : r.json ? [r.json] : []) as St[];
  const entrega = lista.find((s) => (s.operation ?? "").toLowerCase() === "delivery") ?? lista[0];
  if (!entrega) return { aberta: false, estado: "", titulo: "O iFood não informou a situação da loja.", detalhes: [], conferencias: [], pausaQueFecha: null };
  const junta = (m?: Msg) => [m?.title, m?.subtitle].map((t) => String(t ?? "").trim()).filter(Boolean).join(": ");
  const conferencias = (entrega.validations ?? [])
    .map((v) => ({ ok: (v.state ?? "").toUpperCase() === "OK", titulo: String(v.message?.title ?? "").trim(), texto: String(v.message?.subtitle ?? "").trim() }))
    .filter((c) => c.titulo || c.texto);
  return {
    aberta: entrega.available === true,
    estado: String(entrega.state ?? "").toUpperCase(),
    titulo: junta(entrega.message) || (entrega.available ? "Loja aberta" : "Loja fechada"),
    detalhes: conferencias.filter((c) => !c.ok).map((c) => [c.titulo, c.texto].filter(Boolean).join(": ")),
    conferencias,
    pausaQueFecha: entrega.reopenable?.reopenable && entrega.reopenable.identifier ? String(entrega.reopenable.identifier) : null,
  };
}

export type DetalheLoja = { nome: string; razaoSocial: string; endereco: string; atendimento: string[] };

/** Os dados da loja como estão no iFood (nome, razão social, endereço, como atende). */
export async function detalheDaLoja(merchantId: string): Promise<DetalheLoja> {
  type Op = { name?: string; salesChannels?: { name?: string; enabled?: boolean }[] };
  const r = await chamar("GET", loja(merchantId));
  const j = (r.json ?? {}) as {
    name?: string; corporateName?: string;
    address?: { street?: string; number?: string; district?: string; city?: string; state?: string; postalCode?: string };
    operations?: Op[] | Op;
  };
  const a = j.address ?? {};
  const rua = String(a.street ?? "").trim();
  const numero = String(a.number ?? "").trim();
  const bairro = String(a.district ?? "").trim();
  const cidade = String(a.city ?? "").trim();
  const endereco = [
    rua && numero && !rua.includes(numero) ? `${rua}, ${numero}` : rua,
    // O iFood às vezes repete a cidade no bairro (e os dois na rua).
    bairro && bairro !== cidade ? bairro : "",
    [cidade, String(a.state ?? "").trim()].filter(Boolean).join("/"),
  ].filter(Boolean).join(" · ");
  const NOMES: Record<string, string> = { delivery: "entrega", takeout: "retirada", indoor: "consumo no local" };
  const ops: Op[] = Array.isArray(j.operations) ? j.operations : j.operations ? [j.operations] : [];
  const atendimento = ops
    .filter((o) => !o.salesChannels || o.salesChannels.some((c) => c.enabled !== false))
    .map((o) => NOMES[String(o.name ?? "").toLowerCase()] ?? String(o.name ?? "").toLowerCase())
    .filter(Boolean);
  return { nome: String(j.name ?? "").trim(), razaoSocial: String(j.corporateName ?? "").trim(), endereco, atendimento: [...new Set(atendimento)] };
}

/** Pausa da loja no iFood. Começo e fim são momentos exatos (ISO com fuso, "…Z"). */
export type PausaLoja = { id: string; descricao: string; inicio: string; fim: string };

// O iFood guarda a pausa em horário universal (UTC) e devolve SEM dizer o fuso
// ("2026-12-09T23:45:32.303" = 20:45 em Brasília; medido em 09/12/2026: mandar
// 21:00-03:00 volta 00:00 do dia seguinte). Aqui a hora sai sempre com o "Z".
const emUtc = (hora: string) => (/(Z|[+-]\d{2}:?\d{2})$/.test(hora) ? hora : `${hora}Z`);

/** As pausas em andamento e as marcadas pra frente. */
export async function pausasDaLoja(merchantId: string): Promise<PausaLoja[]> {
  const r = await chamar("GET", `${loja(merchantId)}/interruptions`);
  const lista = Array.isArray(r.json) ? (r.json as { id?: string; description?: string; start?: string; end?: string }[]) : [];
  return lista
    .filter((p) => p.id && p.start && p.end)
    .map((p) => ({ id: String(p.id), descricao: String(p.description ?? "").trim(), inicio: emUtc(String(p.start)), fim: emUtc(String(p.end)) }))
    .sort((a, b) => a.inicio.localeCompare(b.inicio));
}

/** Fecha a loja no app do iFood entre dois momentos (no máximo 7 dias). */
export async function criarPausa(merchantId: string, descricao: string, inicio: Date, fim: Date): Promise<PausaLoja> {
  // Pedir a mesma pausa duas vezes devolve a mesma pausa (o iFood não duplica).
  const r = await chamar("POST", `${loja(merchantId)}/interruptions`, { description: descricao.slice(0, 255), start: inicio.toISOString(), end: fim.toISOString() });
  const p = (r.json ?? {}) as { id?: string; description?: string; start?: string; end?: string };
  return { id: String(p.id ?? ""), descricao: String(p.description ?? descricao), inicio: emUtc(String(p.start ?? inicio.toISOString())), fim: emUtc(String(p.end ?? fim.toISOString())) };
}

/** Tira a pausa: a loja reabre na hora (se estiver no horário e ligada). */
export async function removerPausa(merchantId: string, pausaId: string): Promise<void> {
  await chamar("DELETE", `${loja(merchantId)}/interruptions/${encodeURIComponent(pausaId)}`);
}

export const DIAS_IFOOD = ["MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY", "SUNDAY"] as const;
export type DiaIfood = (typeof DIAS_IFOOD)[number];
/** Um turno do horário da loja: dia, hora de abrir ("19:00") e quantos minutos fica aberta. */
export type TurnoLoja = { dia: DiaIfood; inicio: string; minutos: number };

/** O horário de funcionamento da loja no app do iFood. */
export async function horariosDaLoja(merchantId: string): Promise<TurnoLoja[]> {
  const r = await chamar("GET", `${loja(merchantId)}/opening-hours`);
  // O iFood já respondeu de dois jeitos: { shifts: [...] } e [ { shifts: [...] } ].
  const corpo = (Array.isArray(r.json) ? r.json[0] : r.json) as { shifts?: { dayOfWeek?: string; start?: string; duration?: number }[] } | null;
  return (corpo?.shifts ?? [])
    .filter((t) => (DIAS_IFOOD as readonly string[]).includes(String(t.dayOfWeek)) && /^\d{2}:\d{2}/.test(String(t.start)) && Number(t.duration) > 0)
    .map((t) => ({ dia: t.dayOfWeek as DiaIfood, inicio: String(t.start).slice(0, 5), minutos: Number(t.duration) }))
    .sort((a, b) => DIAS_IFOOD.indexOf(a.dia) - DIAS_IFOOD.indexOf(b.dia) || a.inicio.localeCompare(b.inicio));
}

/** Troca o horário inteiro (dia que não vier fica fechado). */
export async function salvarHorariosDaLoja(merchantId: string, turnos: TurnoLoja[]): Promise<void> {
  await chamar("PUT", `${loja(merchantId)}/opening-hours`, {
    storeId: merchantId,
    shifts: turnos.map((t) => ({ dayOfWeek: t.dia, start: `${t.inicio}:00`, duration: t.minutos })),
  });
}

// ---------- Avaliações dos clientes (módulo Review, versão 2) ----------

export type RespostaAvaliacao = { texto: string; daLoja: boolean; em: string };
export type Avaliacao = {
  id: string;
  /** CREATED, NOT_REPLIED (esperando a resposta da loja), REPLIED, PUBLISHED, INVALID, DISCARDED ou UNKNOWN. */
  status: string;
  /** Aparece pra todo mundo no app (PUBLIC) ou só pra loja (PRIVATE). */
  publica: boolean;
  nota: number | null;
  comentario: string;
  cliente: string;
  criadaEm: string;
  respostas: RespostaAvaliacao[];
  pedido: { id: string; numero: string; em: string } | null;
  /** O questionário que o cliente marcou ("Do que você gostou?" → Entrega, Sabor...). */
  perguntas: { titulo: string; respostas: string[] }[];
};

type AvaliacaoCrua = {
  id?: string; status?: string; visibility?: string; score?: number; comment?: string; customerName?: string; createdAt?: string;
  replies?: { text?: string; from?: string; createdAt?: string }[];
  order?: { id?: string; shortId?: string; createdAt?: string } | null;
  questions?: { title?: string; answers?: { title?: string }[] }[];
};

function paraAvaliacao(a: AvaliacaoCrua): Avaliacao {
  const nota = Number(a.score);
  return {
    id: String(a.id ?? ""),
    status: String(a.status ?? "UNKNOWN").toUpperCase(),
    publica: String(a.visibility ?? "").toUpperCase() !== "PRIVATE",
    nota: Number.isFinite(nota) && nota > 0 ? nota : null,
    comentario: String(a.comment ?? "").trim(),
    cliente: String(a.customerName ?? "").trim(),
    criadaEm: String(a.createdAt ?? ""),
    respostas: (a.replies ?? [])
      .filter((r) => String(r.text ?? "").trim())
      .map((r) => ({ texto: String(r.text).trim(), daLoja: String(r.from ?? "").toUpperCase() !== "CUSTOMER", em: String(r.createdAt ?? "") })),
    pedido: a.order?.id ? { id: String(a.order.id), numero: String(a.order.shortId ?? ""), em: String(a.order.createdAt ?? "") } : null,
    perguntas: (a.questions ?? [])
      .map((q) => ({ titulo: String(q.title ?? "").trim(), respostas: (q.answers ?? []).map((r) => String(r.title ?? "").trim()).filter(Boolean) }))
      .filter((q) => q.titulo && q.respostas.length > 0),
  };
}

/** O iFood não devolve mais que 50 avaliações por página. */
export const AVALIACOES_POR_PAGINA = 20;

export type PaginaAvaliacoes = { avaliacoes: Avaliacao[]; pagina: number; paginas: number; total: number };

/** As avaliações da loja, da mais nova pra mais antiga, com filtro de período. */
export async function avaliacoesDaLoja(merchantId: string, filtro: { pagina?: number; porPagina?: number; de?: Date | null; ate?: Date | null } = {}): Promise<PaginaAvaliacoes> {
  const pagina = Math.max(1, Math.floor(filtro.pagina ?? 1));
  const porPagina = Math.min(50, Math.max(1, Math.floor(filtro.porPagina ?? AVALIACOES_POR_PAGINA)));
  const q = new URLSearchParams({ page: String(pagina), pageSize: String(porPagina), addCount: "true" });
  if (filtro.de) q.set("dateFrom", filtro.de.toISOString());
  if (filtro.ate) q.set("dateTo", filtro.ate.toISOString());
  const r = await chamar("GET", `/review/v2.0/merchants/${encodeURIComponent(merchantId)}/reviews?${q}`);
  const j = (r.json ?? {}) as { reviews?: AvaliacaoCrua[]; total?: number; pageCount?: number; page?: number };
  const avaliacoes = (j.reviews ?? []).filter((a) => a.id).map(paraAvaliacao);
  const total = Number.isFinite(Number(j.total)) ? Number(j.total) : avaliacoes.length;
  const paginas = Number(j.pageCount) > 0 ? Number(j.pageCount) : Math.max(1, Math.ceil(total / porPagina));
  return { avaliacoes, pagina, paginas, total };
}

/** Uma avaliação inteira (null = o iFood não achou). */
export async function detalheAvaliacao(merchantId: string, avaliacaoId: string): Promise<Avaliacao | null> {
  try {
    const r = await chamar("GET", `/review/v2.0/merchants/${encodeURIComponent(merchantId)}/reviews/${encodeURIComponent(avaliacaoId)}`);
    return r.json ? paraAvaliacao(r.json as AvaliacaoCrua) : null;
  } catch (e) {
    if (e instanceof ErroIfood && e.status === 404) return null;
    throw e;
  }
}

/** Texto da resposta: o iFood só aceita de 10 a 300 letras. */
export const RESPOSTA_MIN = 10;
export const RESPOSTA_MAX = 300;

/** Responde a avaliação (só as que estão esperando resposta: NOT_REPLIED). */
export async function responderAvaliacao(merchantId: string, avaliacaoId: string, texto: string): Promise<void> {
  await chamar("POST", `/review/v2.0/merchants/${encodeURIComponent(merchantId)}/reviews/${encodeURIComponent(avaliacaoId)}/answers`, { text: texto });
}

export type ResumoAvaliacoes = { total: number; validas: number; nota: number | null };

/** Nota da loja e quantas avaliações contam (null = a loja ainda não tem resumo). */
export async function resumoAvaliacoes(merchantId: string): Promise<ResumoAvaliacoes | null> {
  try {
    const r = await chamar("GET", `/review/v2.0/merchants/${encodeURIComponent(merchantId)}/summary`);
    const j = (r.json ?? {}) as { totalReviewsCount?: number; validReviewsCount?: number; score?: number };
    const nota = Number(j.score);
    return { total: Number(j.totalReviewsCount) || 0, validas: Number(j.validReviewsCount) || 0, nota: Number.isFinite(nota) && nota > 0 ? nota : null };
  } catch (e) {
    if (e instanceof ErroIfood && e.status === 404) return null;
    throw e;
  }
}
