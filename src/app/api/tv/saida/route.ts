import { chaveTvOk } from "@/lib/rodizio-server";
import { dadosSaida } from "@/lib/saida-rodizio-server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Dados da TV da SAÍDA DO RODÍZIO (mapa do salão + pizzas pedidas). Mesma
// proteção da TV da cozinha: a chave fixa do endereço (RODIZIO_TV_CHAVE).
export async function GET(req: Request) {
  const url = new URL(req.url);
  const { configurada, ok } = chaveTvOk(url.searchParams.get("chave") ?? "");
  if (!configurada) return Response.json({ ok: false, erro: "RODIZIO_TV_CHAVE não configurada." }, { status: 503 });
  if (!ok) return Response.json({ ok: false, erro: "chave inválida" }, { status: 401 });
  try {
    return Response.json({ ok: true, ...(await dadosSaida()) }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    return Response.json({ ok: false, erro: e instanceof Error ? e.message : "erro" }, { status: 500 });
  }
}
