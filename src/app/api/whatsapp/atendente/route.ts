import { NextResponse, type NextRequest } from "next/server";
import { rodarAtendente } from "@/lib/wpp-atendente-ia";
import { rodarRotina } from "@/lib/saude";
import { cronAutorizado } from "@/lib/cron-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

// Atendente (IA) do WhatsApp em MODO SILENCIOSO: a cada 5 minutos lê o que os
// clientes escreveram e guarda o que a IA responderia (migration 0358). Não
// envia nada ao cliente. Protegida pelo CRON_SECRET, igual às outras rotinas.
export async function GET(req: NextRequest) {
  if (!cronAutorizado(req)) {
    return NextResponse.json({ erro: "não autorizado" }, { status: 401 });
  }
  return rodarRotina("rotina:whatsapp-atendente", async () => {
    const r = await rodarAtendente();
    const detalhe = r.motivo ?? `${r.rascunhos} rascunho(s), ${r.falhas} falha(s)${r.erro ? `: ${r.erro}` : ""}`;
    return { ok: r.ok, detalhe, resposta: r };
  });
}
