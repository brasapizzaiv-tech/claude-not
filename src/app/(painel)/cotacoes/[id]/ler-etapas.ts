import type { createClient } from "@/lib/supabase/server";
import { buscarTodasOuErro, conferir } from "@/lib/supabase/todas";
import type { Etapas } from "@/lib/cotacoes-tela";

/** Os números dos quatro passos, iguais nas quatro telas da cotação. */
export async function lerEtapas(supabase: Awaited<ReturnType<typeof createClient>>, id: string, gerada: boolean): Promise<Etapas> {
  const [itens, forns, precos, pedidos] = await Promise.all([
    supabase.from("cotacao_itens").select("produto_id", { count: "exact", head: true }).eq("cotacao_id", id).gt("qtd", 0).then(conferir),
    supabase.from("cotacao_fornecedores").select("status").eq("cotacao_id", id).then(conferir),
    buscarTodasOuErro<{ produto_id: string }>((de, ate) => supabase.from("cotacao_precos").select("produto_id").eq("cotacao_id", id).eq("disponivel", true).not("preco_unit", "is", null).order("id").range(de, ate)),
    supabase.from("pedidos").select("id", { count: "exact", head: true }).eq("cotacao_id", id).then(conferir),
  ]);
  return {
    itens: itens.count ?? 0, convidados: forns.data?.length ?? 0, responderam: (forns.data ?? []).filter((f) => f.status === "respondido").length,
    comPreco: new Set(precos.map((p) => p.produto_id)).size, pedidos: pedidos.count ?? 0, gerada,
  };
}
