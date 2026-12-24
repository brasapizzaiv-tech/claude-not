import { NextResponse, type NextRequest } from "next/server";
import { lerOpcoesKern, rodarAvisosKern } from "@/lib/kern-avisos";
import { mandarListaDoDia } from "@/lib/kern-lista-envio";
import { createAdminClient } from "@/lib/supabase/admin";
import { rodarRotina } from "@/lib/saude";
import { cronAutorizado } from "@/lib/cron-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Avisos do app das marmitas do Kern (pedidos abertos e pedidos fechando) e a
// lista de conferência pelo WhatsApp, 5 min depois de fechar. De 5 em
// 5 minutos (vercel.json); as horas vêm dos Ajustes. Protegida pelo CRON_SECRET.
export async function GET(req: NextRequest) {
  if (!cronAutorizado(req)) return NextResponse.json({ erro: "não autorizado" }, { status: 401 });
  return rodarRotina("rotina:kern-avisos", async () => {
    const db = createAdminClient();
    // Um não segura o outro: a lista sai mesmo com os avisos do celular quebrados.
    const [avisos, lista] = await Promise.allSettled([
      rodarAvisosKern(db),
      lerOpcoesKern(db).then((o) => (o.empresaId ? mandarListaDoDia(db, o.empresaId) : { ok: true, detalhe: "", enviados: 0 })),
    ]);
    const partes = [avisos, lista].map((p) => (p.status === "fulfilled" ? p.value : { ok: false, detalhe: p.reason instanceof Error ? p.reason.message : "falhou", enviados: 0 }));
    return { ok: partes.every((p) => p.ok), detalhe: partes.map((p) => p.detalhe).filter(Boolean).join(" · "), resposta: { avisos: partes[0], lista: partes[1] } };
  });
}
