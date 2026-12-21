import { NextResponse, type NextRequest } from "next/server";
import { rodarAvisosKern } from "@/lib/kern-avisos";
import { createAdminClient } from "@/lib/supabase/admin";
import { rodarRotina } from "@/lib/saude";
import { cronAutorizado } from "@/lib/cron-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Avisos do app das marmitas da Kern: pedidos abertos e pedidos fechando. De 5
// em 5 minutos (vercel.json); as horas vêm dos Ajustes do app. Protegida pelo
// CRON_SECRET.
export async function GET(req: NextRequest) {
  if (!cronAutorizado(req)) return NextResponse.json({ erro: "não autorizado" }, { status: 401 });
  return rodarRotina("rotina:kern-avisos", async () => {
    const r = await rodarAvisosKern(createAdminClient());
    return { ok: r.ok, detalhe: r.detalhe, resposta: r };
  });
}
