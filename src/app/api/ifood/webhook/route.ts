import { after } from "next/server";
import { assinaturaConfere } from "@/lib/ifood/assinatura";
import { segredoIfood } from "@/lib/ifood/api";
import { guardarEventos, processarEventos } from "@/lib/ifood/eventos";
import type { EventoIfood } from "@/lib/ifood/pedido";
import { marcarSinal, registrarErro } from "@/lib/saude";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Porta de entrada do iFood (webhook do aplicativo, cadastrada no portal do
// desenvolvedor). O iFood manda um POST por aviso (pedido novo, confirmado,
// cancelado...) e um "KEEPALIVE" a cada 30 segundos: responder 202 a ele é o
// que mantém a loja aberta no app do iFood.
//
// - A assinatura (X-IFood-Signature, feita com o segredo do aplicativo sobre o
//   corpo cru) é conferida SEMPRE; errada = 401 (o iFood testa isso).
// - Responde em até 5 segundos: só guarda o aviso e responde 202; o pedido é
//   criado logo depois da resposta. Se não der pra guardar, responde 500 e o
//   iFood manda de novo (ele insiste por 15 minutos).
export async function POST(req: Request) {
  const bruto = await req.text();
  const segredo = segredoIfood();
  if (!segredo) return new Response("iFood não configurado", { status: 503 });
  if (!assinaturaConfere(segredo, bruto, req.headers.get("x-ifood-signature"))) {
    return new Response("assinatura inválida", { status: 401 });
  }
  let corpo: unknown;
  try { corpo = JSON.parse(bruto); } catch { return new Response("corpo inválido", { status: 400 }); }
  const eventos = (Array.isArray(corpo) ? corpo : [corpo]).filter((e): e is EventoIfood => !!e && typeof e === "object");

  if (eventos.some((e) => (e.code ?? "").toUpperCase() === "KEEPALIVE")) {
    after(() => marcarSinal("ifood:presenca", true, "O iFood está conversando com o sistema."));
  }
  let ids: string[] = [];
  try {
    ids = await guardarEventos(eventos);
  } catch (e) {
    await registrarErro("ifood:webhook", e);
    return new Response("não gravou", { status: 500 });
  }
  if (ids.length > 0) {
    after(async () => {
      try { await processarEventos({ ids }); } catch (e) { await registrarErro("ifood:webhook", e); }
    });
  }
  return new Response(null, { status: 202 });
}
