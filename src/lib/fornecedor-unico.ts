// Produto de UM fornecedor só — a regra é uma só, em todo lugar (Rafael,
// 07/12/2026): com exatamente um fornecedor ATIVO ligado, o produto é dele. Sai
// no pedido direto ("Pedidos de um fornecedor só" e bloco "Pedido direto" da
// comparação), não aparece pros outros no link da cotação e ninguém é ligado a
// ele sozinho (banco: _produto_so_de_outro, migration 0345). Quem abre o
// produto pra mais fornecedores é a gente, no cadastro do produto.

type Vinculo = { produto_id: string; fornecedor_id: string };

/** Fornecedores ATIVOS de cada produto (fornecedor desativado não conta). */
export function ativosPorProduto(vinculos: Vinculo[], inativos: Set<string>): Map<string, string[]> {
  const mapa = new Map<string, string[]>();
  for (const v of vinculos) {
    if (inativos.has(v.fornecedor_id)) continue;
    const arr = mapa.get(v.produto_id) ?? [];
    if (!arr.includes(v.fornecedor_id)) arr.push(v.fornecedor_id);
    mapa.set(v.produto_id, arr);
  }
  return mapa;
}

/** O fornecedor do produto quando ele é de um só; null quando tem nenhum ou vários. */
export const fornecedorUnico = (ativos: string[] | undefined): string | null => (ativos && ativos.length === 1 ? ativos[0] : null);

/** O produto é de um fornecedor só, e não é este? (categoria marcada no fornecedor não entra nele) */
export const soDeOutro = (ativos: string[] | undefined, fornecedorId: string): boolean => {
  const unico = fornecedorUnico(ativos);
  return unico != null && unico !== fornecedorId;
};
