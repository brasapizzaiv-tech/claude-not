// Histórico antigo do WhatsApp (migration 0359), lado do servidor: pedir à
// Meta, guardar o que chega e organizar depois. As regras puras estão em
// wpp-historico.ts.
import type { createAdminClient } from "@/lib/supabase/admin";
import { API } from "@/lib/whatsapp";
import { estadoDepois, lerHistorico, podePedirHistorico, soMidia, PAROU_DE_CHEGAR_MS, type EstadoHistorico } from "@/lib/wpp-historico";

type Admin = ReturnType<typeof createAdminClient>;
type Conta = {
  empresa_id: string; phone_id: string; telefone: string | null; token: string | null; conectado_em: string | null;
  historico_estado: EstadoHistorico | null; historico_progresso: number | null;
};
const COLUNAS = "empresa_id, phone_id, telefone, token, conectado_em, historico_estado, historico_progresso";

// A versão em que a Meta mostra o campo "history" hoje (painel do app, 13/12/2026);
// se ela recusar a versão, tenta a que o resto do sistema usa.
const VERSOES = ["https://graph.facebook.com/v26.0", API];

/**
 * A linha "history" está assinada nos Webhooks do app na Meta? Sem ela os
 * pacotes não chegam, e o pedido só pode ser feito uma vez. true/false quando
 * deu pra conferir; null quando não deu (sem a chave do app, Meta fora do ar,
 * resposta em outro formato).
 */
export async function campoHistoryAssinado(): Promise<boolean | null> {
  const appId = process.env.NEXT_PUBLIC_META_APP_ID || "2564086317384633";
  const segredo = (process.env.WHATSAPP_APP_SECRET || "").trim();
  if (!segredo) return null;
  try {
    const r = await fetch(`${VERSOES[0]}/${appId}/subscriptions`, {
      headers: { Authorization: `Bearer ${appId}|${segredo}` }, signal: AbortSignal.timeout(10000), cache: "no-store",
    });
    const j = (await r.json().catch(() => null)) as { data?: { object?: string; fields?: unknown[] }[] } | null;
    if (!r.ok || !Array.isArray(j?.data)) return null;
    const conta = j.data.find((d) => d?.object === "whatsapp_business_account");
    if (!conta || !Array.isArray(conta.fields)) return null;
    return conta.fields.some((f) => (typeof f === "string" ? f : (f as { name?: string } | null)?.name) === "history");
  } catch { return null; }
}

export type RespostaPedido = { ok: true } | { ok: false; mensagem: string; confirmar?: true };

/**
 * Pede à Meta as conversas dos últimos 180 dias do WhatsApp Business do
 * celular. Só vale nas 24 h depois de conectar o número e uma vez por conexão;
 * a resposta "aceito" não diz se a loja compartilhou: isso chega pelo webhook.
 * Antes confere se a linha "history" está assinada (senão a única chance se
 * perde): não assinada ou sem conseguir conferir, só pede com `forcar` (a
 * pessoa confirmou na tela que assinou). O "Conectar WhatsApp" nunca força.
 */
export async function pedirHistoricoWpp(admin: Admin, empresaId: string, forcar = false): Promise<RespostaPedido> {
  const { data } = await admin.from("whatsapp_conta").select(COLUNAS).eq("empresa_id", empresaId).maybeSingle();
  const conta = data as Conta | null;
  if (!conta?.phone_id) return { ok: false, mensagem: "O WhatsApp do celular ainda não está conectado." };
  if (conta.historico_estado && conta.historico_estado !== "erro") return { ok: false, mensagem: "O histórico desta conexão já foi pedido." };
  if (!podePedirHistorico(conta.conectado_em, conta.historico_estado, Date.now())) {
    return { ok: false, mensagem: "O histórico só pode ser pedido nas 24 horas depois de conectar o número. Para pedir agora é preciso desconectar no celular e conectar de novo." };
  }
  const token = conta.token || process.env.WHATSAPP_TOKEN || "";
  if (!token) return { ok: false, mensagem: "Falta a chave do WhatsApp neste sistema." };
  const assinado = await campoHistoryAssinado();
  if (assinado === false && !forcar) {
    return { ok: false, confirmar: true, mensagem: "A linha history ainda não está assinada nos Webhooks do app na Meta. Assine lá e toque em \"Pedir o histórico agora\" em Delivery → Atendente (IA). Dá pra pedir até 24 horas depois de conectar." };
  }
  if (assinado === null && !forcar) {
    return { ok: false, confirmar: true, mensagem: "Não consegui conferir se a linha history está assinada nos Webhooks do app na Meta. Confira lá e toque em \"Pedir o histórico agora\" em Delivery → Atendente (IA). Dá pra pedir até 24 horas depois de conectar." };
  }

  let falha = "a Meta não respondeu";
  for (const base of VERSOES) {
    try {
      const r = await fetch(`${base}/${conta.phone_id}/smb_app_data`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ messaging_product: "whatsapp", sync_type: "history" }),
        signal: AbortSignal.timeout(15000), cache: "no-store",
      });
      const j = (await r.json().catch(() => ({}))) as { request_id?: string; error?: { message?: string; code?: number } };
      if (r.ok && !j.error) {
        await admin.from("whatsapp_conta").update({
          historico_pedido_em: new Date().toISOString(), historico_pedido_id: j.request_id ?? null,
          historico_estado: "pedido", historico_progresso: null, historico_aviso: null, historico_atualizado_em: new Date().toISOString(),
        }).eq("empresa_id", empresaId);
        return { ok: true };
      }
      falha = j.error?.message ?? `HTTP ${r.status}`;
    } catch (e) {
      falha = e instanceof Error ? e.message : "falha de rede";
    }
  }
  await admin.from("whatsapp_conta").update({ historico_estado: "erro", historico_aviso: falha.slice(0, 300), historico_atualizado_em: new Date().toISOString() }).eq("empresa_id", empresaId);
  return { ok: false, mensagem: `A Meta não aceitou o pedido do histórico: ${falha}` };
}

/**
 * Chamado pelo webhook a cada aviso "history": guarda o pacote BRUTO (é a
 * única chance de receber) e atualiza em que pé está. Se não conseguir
 * guardar, estoura: o webhook responde erro e a Meta manda de novo.
 */
export async function guardarAvisoHistorico(admin: Admin, value: unknown) {
  const phoneId = String((value as { metadata?: { phone_number_id?: unknown } } | null)?.metadata?.phone_number_id ?? "").replace(/\D/g, "") || null;
  let conta: Conta | null = null;
  if (phoneId) {
    const { data } = await admin.from("whatsapp_conta").select(COLUNAS).eq("phone_id", phoneId).limit(1).maybeSingle();
    conta = data as Conta | null;
  }
  const { error } = await admin.from("wpp_historico_bruto").insert({ empresa_id: conta?.empresa_id ?? null, phone_id: phoneId, payload: value ?? {} });
  if (error) throw new Error(`não guardou o histórico do WhatsApp: ${error.message}`);
  if (!conta) return;
  try {
    const l = lerHistorico(value, conta.telefone);
    const estado = estadoDepois(conta.historico_estado, l);
    const progresso = estado === "completo" ? 100 : l.progresso == null ? conta.historico_progresso : Math.max(conta.historico_progresso ?? 0, l.progresso);
    await admin.from("whatsapp_conta").update({
      historico_estado: estado, historico_progresso: progresso,
      ...(l.erros.length ? { historico_aviso: l.erros.join("; ").slice(0, 300) } : {}),
      historico_atualizado_em: new Date().toISOString(),
    }).eq("empresa_id", conta.empresa_id);
  } catch { /* o bruto já está guardado; a rotina organiza depois */ }
}

const LOTE = 500;
const GUARDAR_BRUTO_DIAS = 30;

/**
 * Rotina: transforma os pacotes brutos ainda não lidos em linhas de
 * wpp_historico. Pacote que dá erro fica marcado e é tentado de novo na
 * próxima rodada (os sem erro passam na frente). O bruto some 30 dias depois
 * de lido (o que nunca foi lido, em 90).
 */
export async function organizarHistorico(admin: Admin, ateMs = 40_000) {
  const inicio = Date.now();
  const r = { pacotes: 0, mensagens: 0, falhas: 0, semDono: 0 };
  const { data: fila, error } = await admin.from("wpp_historico_bruto").select("id, empresa_id, phone_id").is("lido_em", null)
    .order("erro", { ascending: true, nullsFirst: true }).order("recebido_em").limit(40);
  if (error) return r;

  const fones = new Map<string, string | null>();
  for (const linha of (fila ?? []) as { id: string; empresa_id: string | null; phone_id: string | null }[]) {
    if (Date.now() - inicio > ateMs) break;
    try {
      // Chegou antes de o número estar gravado? Procura de novo; sem dono, fica
      // guardado na fila (não é falha) e some em 90 dias.
      if (!linha.empresa_id && linha.phone_id) {
        const { data: dono } = await admin.from("whatsapp_conta").select("empresa_id").eq("phone_id", linha.phone_id).limit(1).maybeSingle();
        linha.empresa_id = (dono as { empresa_id: string } | null)?.empresa_id ?? null;
        if (linha.empresa_id) await admin.from("wpp_historico_bruto").update({ empresa_id: linha.empresa_id }).eq("id", linha.id);
      }
      if (!linha.empresa_id) {
        r.semDono++;
        await admin.from("wpp_historico_bruto").update({ erro: "pacote de um número que não está conectado aqui" }).eq("id", linha.id);
        continue;
      }
      // Um pacote por vez: podem ser grandes.
      const { data: b, error: eb } = await admin.from("wpp_historico_bruto").select("payload").eq("id", linha.id).maybeSingle();
      if (eb || !b) throw new Error(eb?.message ?? "pacote sumiu");
      const payload = (b as { payload: unknown }).payload;
      let n = 0;
      if (!soMidia(payload)) {
        if (!fones.has(linha.empresa_id)) {
          const { data: c } = await admin.from("whatsapp_conta").select("telefone").eq("empresa_id", linha.empresa_id).maybeSingle();
          fones.set(linha.empresa_id, (c as { telefone: string | null } | null)?.telefone ?? null);
        }
        const l = lerHistorico(payload, fones.get(linha.empresa_id));
        for (let i = 0; i < l.mensagens.length; i += LOTE) {
          const { error: ei } = await admin.from("wpp_historico").upsert(
            l.mensagens.slice(i, i + LOTE).map((m) => ({
              empresa_id: linha.empresa_id, telefone: m.telefone, direcao: m.direcao, wa_id: m.waId, tipo: m.tipo,
              texto: m.texto, situacao: m.situacao, enviado_em: m.em, fase: m.fase,
            })),
            { onConflict: "empresa_id,wa_id", ignoreDuplicates: true },
          );
          if (ei) throw new Error(ei.message);
        }
        n = l.mensagens.length;
      }
      await admin.from("wpp_historico_bruto").update({ lido_em: new Date().toISOString(), mensagens: n, erro: null }).eq("id", linha.id);
      r.pacotes++; r.mensagens += n;
    } catch (e) {
      r.falhas++;
      await admin.from("wpp_historico_bruto").update({ erro: (e instanceof Error ? e.message : "erro").slice(0, 300) }).eq("id", linha.id);
    }
  }
  // Histórico curto não passa por todas as fases: sem pacote novo há um dia, terminou.
  await admin.from("whatsapp_conta").update({ historico_estado: "completo", historico_progresso: 100 })
    .eq("historico_estado", "recebendo").lt("historico_atualizado_em", new Date(Date.now() - PAROU_DE_CHEGAR_MS).toISOString());
  await admin.from("wpp_historico_bruto").delete().lt("lido_em", new Date(Date.now() - GUARDAR_BRUTO_DIAS * 86400_000).toISOString());
  await admin.from("wpp_historico_bruto").delete().is("lido_em", null).lt("recebido_em", new Date(Date.now() - 90 * 86400_000).toISOString());
  return r;
}

export type SituacaoHistorico = {
  conectadoEm: string | null;
  estado: EstadoHistorico | null;
  progresso: number | null;
  aviso: string | null;
  pedidoEm: string | null;
  podePedir: boolean;
  mensagens: number;
  /** Mandadas pela loja: respostas da equipe E listas de transmissão (cardápio do dia etc.). */
  daEquipe: number;
  de: string | null;
  ate: string | null;
  naFila: number;
};

/** Pra tela: em que pé está o histórico desta empresa (só números, nada de conversa). */
export async function situacaoHistorico(admin: Admin, empresaId: string): Promise<SituacaoHistorico | null> {
  const { data } = await admin.from("whatsapp_conta")
    .select("conectado_em, historico_estado, historico_progresso, historico_aviso, historico_pedido_em").eq("empresa_id", empresaId).maybeSingle();
  const c = data as { conectado_em: string | null; historico_estado: EstadoHistorico | null; historico_progresso: number | null; historico_aviso: string | null; historico_pedido_em: string | null } | null;
  if (!c) return null;
  const h = () => admin.from("wpp_historico").select("id", { count: "exact", head: true }).eq("empresa_id", empresaId);
  const ponta = (crescente: boolean) => admin.from("wpp_historico").select("enviado_em").eq("empresa_id", empresaId).order("enviado_em", { ascending: crescente }).limit(1).maybeSingle();
  const [total, equipe, primeira, ultima, fila] = await Promise.all([
    h(), h().eq("direcao", "saida"), ponta(true), ponta(false),
    admin.from("wpp_historico_bruto").select("id", { count: "exact", head: true }).eq("empresa_id", empresaId).is("lido_em", null),
  ]);
  return {
    conectadoEm: c.conectado_em, estado: c.historico_estado, progresso: c.historico_progresso, aviso: c.historico_aviso, pedidoEm: c.historico_pedido_em,
    podePedir: podePedirHistorico(c.conectado_em, c.historico_estado, Date.now()),
    mensagens: total.count ?? 0, daEquipe: equipe.count ?? 0,
    de: (primeira.data as { enviado_em: string } | null)?.enviado_em ?? null, ate: (ultima.data as { enviado_em: string } | null)?.enviado_em ?? null,
    naFila: fila.count ?? 0,
  };
}
