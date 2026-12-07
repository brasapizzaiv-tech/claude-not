// "Compramos de outro por tanto" no link do fornecedor (migration 0346, pedido
// do Rafael em 07/12/2026): compara o preço dele com o que a gente pagou na
// última compra do item, pra ele ver se consegue fazer menos.

/** A última compra do item, quando NÃO foi deste fornecedor. Sem o nome de quem vendeu. */
export type Comprado = {
  data: string;
  preco_unit: number;
  embalagem: string | null;
  tamanho_embalagem: string | null;
  st_inclusa: boolean | null;
  st_pct: number | null;
};

export type ComparacaoCompra = {
  tipo: "igual" | "acima" | "abaixo" | "embalagem";
  /** Diferença em % sobre o que foi pago (sempre positiva). */
  pct: number;
  pctTexto: string;
};

const limpo = (s: string | null | undefined) => (s ?? "").trim().toLowerCase();

/**
 * Compara o preço do fornecedor (`meu`) com o que foi pago (`pago`), os dois já
 * com a ST somada quando ela vem por fora. Embalagem diferente (caixa × unidade)
 * não se compara; embalagem em branco de um dos lados não impede a conta.
 */
export function compararComCompra(
  meu: number,
  minhaEmbalagem: string | null | undefined,
  pago: number,
  embalagemPaga: string | null | undefined,
): ComparacaoCompra | null {
  if (!(meu > 0) || !(pago > 0)) return null;
  const a = limpo(minhaEmbalagem);
  const b = limpo(embalagemPaga);
  if (a && b && a !== b) return { tipo: "embalagem", pct: 0, pctTexto: "" };
  const dif = meu - pago;
  if (Math.abs(dif) < 0.005) return { tipo: "igual", pct: 0, pctTexto: "0" };
  const pct = Math.abs((dif / pago) * 100);
  const pctTexto = pct.toLocaleString("pt-BR", { maximumFractionDigits: pct < 10 ? 1 : 0 });
  return { tipo: dif > 0 ? "acima" : "abaixo", pct, pctTexto };
}

/**
 * A compra só aparece onde cria disputa: se o último preço deste fornecedor já
 * era igual ou menor que o pago (perdeu por outro motivo), mostrar o valor só
 * ensinaria que dava pra cobrar mais. Embalagem diferente não dá pra saber: mostra.
 */
export function compraSemDisputa(
  meuUltimo: number | null | undefined,
  minhaEmbalagem: string | null | undefined,
  pago: number,
  embalagemPaga: string | null | undefined,
): boolean {
  if (meuUltimo == null) return false;
  const c = compararComCompra(meuUltimo, minhaEmbalagem, pago, embalagemPaga);
  return c?.tipo === "igual" || c?.tipo === "abaixo";
}
