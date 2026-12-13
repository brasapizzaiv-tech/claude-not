import { NextResponse, type NextRequest } from "next/server";
import { rodarAtendente } from "@/lib/wpp-atendente-ia";
import { organizarHistorico } from "@/lib/wpp-historico-meta";
import { createAdminClient } from "@/lib/supabase/admin";
import { rodarRotina } from "@/lib/saude";
import { cronAutorizado } from "@/lib/cron-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

// Atendente (IA) do WhatsApp: a cada minuto lê o que os clientes escreveram e
// guarda o que a IA responderia (migration 0358). No modo silencioso não envia
// nada; no modo "responde" (0361, interruptor na tela) envia nos assuntos
// liberados. Protegida pelo CRON_SECRET, igual às outras rotinas.
// De carona, organiza o histórico antigo do celular que a Meta mandou (0359).
export async function GET(req: NextRequest) {
  if (!cronAutorizado(req)) {
    return NextResponse.json({ erro: "não autorizado" }, { status: 401 });
  }
  return rodarRotina("rotina:whatsapp-atendente", async () => {
    const r = await rodarAtendente();
    // O histórico não depende de a atendente estar ligada, e uma falha dele não
    // derruba a rodada: o pacote bruto continua guardado pra próxima.
    let h = { pacotes: 0, mensagens: 0, falhas: 0, semDono: 0 };
    try { h = await organizarHistorico(createAdminClient()); } catch { h.falhas = 1; }
    const historico = h.pacotes || h.falhas ? `; histórico: ${h.pacotes} pacote(s), ${h.mensagens} mensagem(ns), ${h.falhas} falha(s)` : "";
    const detalhe = (r.motivo ?? `${r.rascunhos} rascunho(s), ${r.enviadas} enviada(s), ${r.falhas} falha(s)${r.erro ? `: ${r.erro}` : ""}`) + historico;
    return { ok: r.ok, detalhe, resposta: { ...r, historico: h } };
  });
}
