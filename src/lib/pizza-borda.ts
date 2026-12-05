// Borda por tamanho (05/12/2026, pedido do Rafael: "como eu desativo as bordas
// da mini pizza?"). A regra é a mesma do sabor: a borda só é vendida no tamanho
// em que tem preço cadastrado (maior que zero). Campo vazio na tela do Cardápio
// = aquele tamanho não tem essa borda. Antes a Mini tinha as 14 bordas a
// R$ 0,00 e o cliente escolhia de graça.
//
// Casa que não cadastrou preço de borda nenhum continua como era: todas as
// bordas aparecem, sem custo.
import type { SupabaseClient } from "@supabase/supabase-js";

type PrecoBorda = { borda_id: string; tamanho_id: string; preco: number };

/** Bordas oferecidas num tamanho (montadores de pizza). */
export function bordasDoTamanho<B extends { id: string }>(bordas: B[], precos: PrecoBorda[], tamanhoId: string): B[] {
  if (!precos.some((p) => Number(p.preco) > 0)) return bordas;
  return bordas.filter((b) => precos.some((p) => p.borda_id === b.id && p.tamanho_id === tamanhoId && Number(p.preco) > 0));
}

/**
 * No servidor: nome e preço da borda naquele tamanho, ou null se ela não é
 * vendida nele (tela antiga aberta, por exemplo): a pizza sai sem borda.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function bordaNoTamanho(db: SupabaseClient<any, any, any>, bordaId: string, tamanhoId: string): Promise<{ nome: string; preco: number } | null> {
  const [{ data: b }, { data: precos }] = await Promise.all([
    db.from("pdv_pizza_bordas").select("nome, ativo").eq("id", bordaId).maybeSingle(),
    db.from("pdv_pizza_borda_precos").select("tamanho_id, preco").eq("borda_id", bordaId),
  ]);
  const borda = b as { nome: string; ativo: boolean } | null;
  if (!borda || borda.ativo === false) return null;
  const linhas = (precos as { tamanho_id: string; preco: number }[] | null) ?? [];
  const preco = Number(linhas.find((p) => p.tamanho_id === tamanhoId)?.preco ?? 0);
  if (linhas.some((p) => Number(p.preco) > 0) && !(preco > 0)) return null;
  return { nome: borda.nome, preco: Math.max(0, preco) };
}
