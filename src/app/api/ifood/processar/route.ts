import { NextResponse, type NextRequest } from "next/server";
import { processarEventos } from "@/lib/ifood/eventos";
import { avisarPendentesIfood } from "@/lib/ifood/saida";
import { ifoodConfigurado } from "@/lib/ifood/api";
import { rodarRotina } from "@/lib/saude";
import { cronAutorizado } from "@/lib/cron-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

// De 1 em 1 minuto (vercel.json): rede de segurança do iFood.
// - Aviso do iFood que o webhook guardou mas não conseguiu tratar (o iFood
//   demorou pra liberar o pedido, o servidor caiu no meio): trata agora.
// - Etapa mudada aqui (cozinha, entregador) que o iFood ainda não sabe: avisa.
export async function GET(req: NextRequest) {
  if (!cronAutorizado(req)) return NextResponse.json({ erro: "não autorizado" }, { status: 401 });
  if (!ifoodConfigurado()) return NextResponse.json({ ok: true, ligado: false });
  return rodarRotina("rotina:ifood", async () => {
    const eventos = await processarEventos();
    const avisos = await avisarPendentesIfood();
    const falhas = eventos.falhas + avisos.falhas;
    return {
      ok: falhas === 0,
      detalhe: `${eventos.tratados} aviso(s) do iFood tratado(s), ${avisos.avisados} etapa(s) avisada(s)${falhas ? `; ${falhas} falha(s)` : ""}`,
      resposta: { ok: true, eventos, avisos },
    };
  });
}
