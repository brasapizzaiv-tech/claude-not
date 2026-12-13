import { NextResponse, type NextRequest } from "next/server";
import { avancarEstudos } from "@/lib/wpp-estudo-ia";
import { createAdminClient } from "@/lib/supabase/admin";
import { rodarRotina } from "@/lib/saude";
import { cronAutorizado } from "@/lib/cron-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

// Estudo das conversas antigas do WhatsApp (migration 0360): a cada 5 minutos
// avança o estudo que o dono pediu na tela da Atendente (a IA lê a amostra em
// partes e monta a proposta de "jeito da casa"). Sem estudo em andamento é uma
// consulta só. Não envia nada ao cliente nem muda a atendente: o texto só vale
// depois de aprovado. Protegida pelo CRON_SECRET, igual às outras rotinas.
export async function GET(req: NextRequest) {
  if (!cronAutorizado(req)) {
    return NextResponse.json({ erro: "não autorizado" }, { status: 401 });
  }
  return rodarRotina("rotina:whatsapp-estudo", async () => {
    const r = await avancarEstudos(createAdminClient());
    const detalhe = r.motivo ?? `${r.partes} parte(s) lida(s), ${r.prontos} proposta(s) pronta(s), ${r.falhas} falha(s)${r.erro ? `: ${r.erro}` : ""}`;
    return { ok: r.ok, detalhe, resposta: r };
  });
}
