import { exigirAcesso } from "@/lib/permissoes-server";
import { createClient } from "@/lib/supabase/server";
import { PRECISAO_MAX_M } from "@/lib/motoboy-ao-vivo";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// O mapa do delivery pergunta aqui, de poucos em poucos segundos, por onde os
// motoboys passaram. Vai com o login de quem está no painel (a RLS filtra a
// empresa). `desde` = último ponto que a tela já tem; sem ele, o rastro de 1 min.
const RASTRO_MS = 60_000;

export async function GET(req: Request) {
  try { await exigirAcesso("/delivery"); } catch { return Response.json({ ok: false }, { status: 403 }); }
  const desde = Number(new URL(req.url).searchParams.get("desde"));
  const supabase = await createClient();
  let q = supabase
    .from("entregador_posicoes")
    .select("id, entregador_id, lat, lng, precisao, em, entregadores(nome, ativo)")
    .order("id", { ascending: false })
    .limit(300);
  q = Number.isSafeInteger(desde) && desde > 0 ? q.gt("id", desde) : q.gte("em", new Date(Date.now() - RASTRO_MS).toISOString());
  const { data, error } = await q;
  if (error) return Response.json({ ok: false }, { status: 503 });
  const linhas = (data ?? []) as unknown as {
    id: number; entregador_id: string; lat: number; lng: number; precisao: number | null; em: string;
    entregadores: { nome: string; ativo: boolean } | null;
  }[];
  return Response.json({
    ok: true,
    agora: Date.now(),
    ate: linhas.reduce((m, l) => Math.max(m, Number(l.id)), Number.isSafeInteger(desde) && desde > 0 ? desde : 0),
    pontos: linhas
      .filter((l) => l.entregadores?.ativo && (l.precisao == null || Number(l.precisao) <= PRECISAO_MAX_M))
      .map((l) => ({ boy: l.entregador_id, nome: l.entregadores!.nome, lat: Number(l.lat), lng: Number(l.lng), ms: new Date(l.em).getTime() })),
  }, { headers: { "Cache-Control": "no-store" } });
}
