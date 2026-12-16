import { createHmac, timingSafeEqual } from "node:crypto";
import { after } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { enviarTexto } from "@/lib/whatsapp";
import { responderToque } from "@/lib/whatsapp-marketing";
import { registrarErro } from "@/lib/saude";
import { pedeSair } from "@/lib/wpp-botao";
import { guardarAvisoHistorico } from "@/lib/wpp-historico-meta";
import { responderNaHora } from "@/lib/wpp-atendente-ia";

// Status da Meta → status do envio de campanha/gatilho (nunca volta pra trás:
// "lida" pode chegar antes de "entregue").
const PASSO: Record<string, { status: string; nivel: number; campo?: string }> = {
  sent: { status: "enviada", nivel: 1 },
  delivered: { status: "entregue", nivel: 2, campo: "entregue_em" },
  read: { status: "lida", nivel: 3, campo: "lido_em" },
  failed: { status: "falha", nivel: 9 },
};
const NIVEL: Record<string, number> = { fila: 0, enviada: 1, entregue: 2, lida: 3, falha: 9, pulada: 9 };


export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120; // a atendente (IA) responde depois do "ok" pra Meta

// Webhook do WhatsApp (Meta Cloud API).
// GET: a Meta confere a URL — responde o hub.challenge se o token bater com
//      WHATSAPP_VERIFY_TOKEN (a senha que o Rafael inventou na Vercel).
// POST: status das mensagens enviadas (sent/delivered/read/failed) e
//       mensagens que o cliente manda pra gente. Tudo gravado em
//       whatsapp_mensagens; assinatura SEMPRE conferida (WHATSAPP_APP_SECRET).
export async function GET(req: Request) {
  const u = new URL(req.url);
  const esperado = (process.env.WHATSAPP_VERIFY_TOKEN || "").trim();
  if (!esperado) return new Response("WHATSAPP_VERIFY_TOKEN não configurado", { status: 503 });
  if (u.searchParams.get("hub.mode") === "subscribe" && u.searchParams.get("hub.verify_token") === esperado) {
    return new Response(u.searchParams.get("hub.challenge") ?? "", { status: 200 });
  }
  return new Response("token inválido", { status: 403 });
}

export async function POST(req: Request) {
  const bruto = await req.text();
  // Sem a chave do app não dá pra saber se veio da Meta: recusa (auditoria SEC-12,
  // 08/11/2026 — antes aceitava tudo e dava pra forjar "SAIR" e status).
  const segredo = (process.env.WHATSAPP_APP_SECRET || "").trim();
  if (!segredo) return new Response("WHATSAPP_APP_SECRET não configurado", { status: 503 });
  const assin = req.headers.get("x-hub-signature-256") || "";
  const esperado = "sha256=" + createHmac("sha256", segredo).update(bruto).digest("hex");
  const a = Buffer.from(assin), b = Buffer.from(esperado);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return new Response("assinatura inválida", { status: 401 });
  let body: unknown;
  try { body = JSON.parse(bruto); } catch { return new Response("json inválido", { status: 400 }); }

  const admin = createAdminClient();
  type Status = { id: string; status: string; errors?: { title?: string; message?: string }[] };
  type Msg = { id: string; from: string; type: string; context?: { id?: string }; text?: { body: string }; button?: { text: string; payload?: string }; interactive?: { button_reply?: { title: string }; list_reply?: { title: string } } };
  // Coexistência: o que a equipe manda pelo celular da loja (app Business) chega
  // em "smb_message_echoes", na lista message_echoes (não em messages).
  type Eco = { id: string; to: string; type: string; timestamp?: string; text?: { body?: string } };
  type Entry = { changes?: { field?: string; value?: { statuses?: Status[]; messages?: Msg[]; message_echoes?: Eco[]; contacts?: { wa_id: string; profile?: { name?: string } }[] } }[] };
  const entries = ((body as { entry?: Entry[] })?.entry ?? []);
  const agora = new Date().toISOString();
  let perdeuHistorico = false;
  const escreveram = new Set<string>();

  for (const e of entries) {
    for (const ch of e.changes ?? []) {
      const v = ch.value ?? {};
      // Histórico antigo do celular (0359): só chega uma vez por conexão, então
      // o pacote é guardado bruto e organizado depois pela rotina. Não passa
      // pelo resto (os avisos de mídia dele também vêm em message_echoes, e não
      // são resposta de agora).
      if (ch.field === "history") {
        try { await guardarAvisoHistorico(admin, ch.value); }
        catch (err) { perdeuHistorico = true; await registrarErro("whatsapp:historico", err); }
        continue;
      }
      // Status dos avisos que mandamos.
      for (const s of v.statuses ?? []) {
        await admin.from("whatsapp_mensagens")
          .update({ status: s.status, erro: s.errors?.[0] ? String(s.errors[0].message ?? s.errors[0].title ?? "").slice(0, 300) : null, atualizado_em: agora })
          .eq("wa_id", s.id);
        const passo = PASSO[s.status];
        if (passo) {
          const { data: env } = await admin.from("wpp_envios").select("id, status").eq("wa_id", s.id).maybeSingle();
          const atual = (env as { id: string; status: string } | null);
          if (atual && passo.nivel > (NIVEL[atual.status] ?? 0) && atual.status !== "falha") {
            await admin.from("wpp_envios").update({
              status: passo.status,
              ...(passo.campo ? { [passo.campo]: agora } : {}),
              ...(passo.status === "lida" ? { entregue_em: agora } : {}),
              ...(passo.status === "falha" ? { erro: String(s.errors?.[0]?.message ?? s.errors?.[0]?.title ?? "falhou").slice(0, 300) } : {}),
            }).eq("id", atual.id);
          }
        }
      }
      // Resposta dada pelo celular da loja (0358): fica registrada como saída,
      // marcada "celular", pra atendente (IA) saber que alguém já respondeu e
      // pro dono comparar com o rascunho dela. A Meta repete o aviso: uma vez só.
      for (const eco of v.message_echoes ?? []) {
        if (!eco?.id || !eco.to) continue;
        const { data: ja } = await admin.from("whatsapp_mensagens").select("id").eq("wa_id", eco.id).limit(1).maybeSingle();
        if (ja) continue;
        const quando = Number(eco.timestamp) > 0 ? new Date(Number(eco.timestamp) * 1000).toISOString() : agora;
        await admin.from("whatsapp_mensagens").insert({
          direcao: "saida", telefone: eco.to.replace(/\D/g, ""), texto: (eco.text?.body ?? `[${eco.type}]`).slice(0, 4000), wa_id: eco.id, status: "sent",
          payload: { origem: "celular", tipo: eco.type }, criado_em: quando,
        });
      }
      // Mensagens do cliente (resposta ao aviso, dúvida…): ficam registradas;
      // a tela de atendimento vem depois.
      const nomes = new Map((v.contacts ?? []).map((c) => [c.wa_id, c.profile?.name ?? null]));
      for (const m of v.messages ?? []) {
        const texto = m.text?.body ?? m.button?.text ?? m.interactive?.button_reply?.title ?? m.interactive?.list_reply?.title ?? `[${m.type}]`;
        // Liga à última conversa: o pedido mais recente desse telefone (7 dias).
        const fone = m.from.replace(/\D/g, "");
        const desde = new Date(Date.now() - 7 * 86400000).toISOString();
        const { data: ped } = await admin.from("delivery_pedidos").select("id").eq("telefone", fone.startsWith("55") ? fone.slice(2) : fone).gte("criado_em", desde).order("criado_em", { ascending: false }).limit(1).maybeSingle();
        // "SAIR": tira das campanhas e dos automáticos de marketing, e confirma.
        // Pedido pra sair da lista: texto digitado ou o botão "Parar promoções" da Meta.
        const querSair = pedeSair(texto);
        if (querSair) {
          const { data: n } = await admin.rpc("wpp_marcar_sair", { p_fone: m.from });
          if (Number(n ?? 0) > 0) await enviarTexto(m.from, "Pronto, você não vai mais receber promoções da Brasa por aqui. Os avisos dos seus pedidos continuam chegando normalmente.");
        }
        await admin.from("whatsapp_mensagens").insert({
          direcao: "entrada", telefone: m.from, texto: texto.slice(0, 4000), wa_id: m.id, status: "received",
          pedido_id: (ped as { id: string } | null)?.id ?? null,
          payload: { nome: nomes.get(m.from) ?? null, tipo: m.type },
        });
        if (!querSair) escreveram.add(m.from);
        // Toque no botão de um modelo de campanha ("Quero meu cupom", 0357): a
        // janela de 24 h acabou de abrir, então a resposta da campanha vai em
        // texto livre. O botão "Parar promoções" já foi tratado como SAIR.
        if (m.type === "button" && m.context?.id && !querSair) {
          try { await responderToque(admin, { waIdModelo: m.context.id, de: m.from, botao: texto }); }
          catch (err) { await registrarErro("whatsapp:toque-botao", err); }
        }
      }
    }
  }
  // A atendente (IA) responde logo depois deste "ok" (a Meta não fica esperando).
  if (escreveram.size > 0) {
    after(async () => {
      try { await responderNaHora([...escreveram]); }
      catch (err) { await registrarErro("whatsapp:atendente-na-hora", err); }
    });
  }
  // Não guardou um pacote do histórico: responde erro pra Meta mandar de novo.
  if (perdeuHistorico) return new Response("histórico não guardado", { status: 500 });
  return new Response("ok", { status: 200 });
}
