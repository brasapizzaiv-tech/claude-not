// Quanto cada item da nota vira no estoque (dez/2026). Sem banco: dá para testar.

export type ItemNota = {
  id: string;
  descricao: string;
  unidade: string;
  qtd: number;
  fator: number;
  valorTotal: number | null;
  produtoId: string | null;
  destino: "socios" | "funcionario" | null;
  colaboradorId: string | null;
};
export type ProdutoNota = { id: string; nome: string; unidade: string; tamanhos: number[]; medida: string | null };

/** Quantidade como se escreve aqui: "1.200,5" → 1200.5; "0,5" e "0.5" → 0.5 ("0.125" não é milhar). Vazio ou inválido → null. */
export function lerQuantidade(txt: string): number | null {
  const t = txt.trim();
  if (!t) return null;
  const n = Number(t.includes(",") ? t.replace(/\./g, "").replace(",", ".") : /^0\./.test(t) ? t : t.replace(/\.(?=\d{3}(\.|$))/g, ""));
  return Number.isFinite(n) && n > 0 ? n : null;
}

export const qtdBR = (n: number) => n.toLocaleString("pt-BR", { maximumFractionDigits: 3 });

const EMBALAGEM = /^(CX|CXA|FD|FDO|PCT|PC|SC|ENG|DZ|PACK|CJ)$/i;

/** Falta escolher o produto? (o que não é da casa não entra no estoque) */
export const faltaLigar = (i: ItemNota) => !i.produtoId && !i.destino;

/** O que conferir na quantidade: veio em caixa e ninguém disse quanto tem dentro,
 *  ou o número ficou muito acima do que já foi contado (nota em peças, contagem em
 *  caixa: foi assim que "1 pacote × 920" virou consumo de 919 na semana). */
export function avisoDaQuantidade(i: ItemNota, un: string, maiorContagem: number | null, fator = i.fator): "embalagem" | "muito" | null {
  if (!i.produtoId || i.destino) return null;
  if (maiorContagem !== null && maiorContagem > 0 && fator > 5 * maiorContagem) return "muito";
  if (fator === 1 && EMBALAGEM.test(i.unidade.trim()) && i.unidade.trim().toLowerCase() !== un.toLowerCase()) return "embalagem";
  return null;
}
