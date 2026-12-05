// Pagamento dividido no delivery (28/11/2026): uma parte em dinheiro e o
// resto no cartão, por exemplo. Mora em delivery_pedidos.pagamentos (0329).

export type Parte = { forma: string; valor: number };

/** Valor do select (caixa dos motoboys) quando foi parte em dinheiro e parte noutra forma. */
export const FORMA_DIVIDIDA = "__dividido";

const r2 = (n: number) => Math.round(n * 100) / 100;

/** Lê a lista gravada (ou mandada pela tela): só vale com 2+ partes. */
export function lerPartes(v: unknown): Parte[] | null {
  if (!Array.isArray(v)) return null;
  const partes = v
    .map((p) => ({ forma: String((p as Parte)?.forma ?? "").trim(), valor: r2(Number((p as Parte)?.valor)) }))
    .filter((p) => p.forma && Number.isFinite(p.valor) && p.valor > 0);
  return partes.length >= 2 ? partes : null;
}

/** As duas partes a partir do valor da 1ª forma (a 2ª fica com o resto). */
export function dividir(total: number, forma1: string, valor1: number, forma2: string): Parte[] | null {
  const v1 = r2(Number(valor1));
  if (!forma1 || !forma2 || forma1 === forma2 || !(v1 > 0) || v1 >= r2(total)) return null;
  return [{ forma: forma1, valor: v1 }, { forma: forma2, valor: r2(total - v1) }];
}

export const somaPartes = (p: Parte[]) => r2(p.reduce((s, x) => s + x.valor, 0));

const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

/** "Dinheiro R$ 50,00 + Cartão de crédito R$ 45,90" */
export const textoPartes = (p: Parte[]) => p.map((x) => `${x.forma} ${brl(x.valor)}`).join(" + ");

/** Nome curto pra etiqueta/resumo: "Dinheiro + Cartão de crédito" */
export const nomesPartes = (p: Parte[]) => p.map((x) => x.forma).join(" + ");

/**
 * A parte paga com cupom de código (ex.: Juntos Sicredi) — a forma tem "pede
 * código" no cadastro. O cliente já entregou o código no pedido: essa parte
 * ninguém cobra na porta.
 */
export function parteDoVale<P extends Parte>(partes: P[] | null | undefined, formas: { nome: string; pedeCodigo?: string | null }[]): P | null {
  if (!partes) return null;
  const comCodigo = new Set(formas.filter((f) => (f.pedeCodigo ?? "").trim()).map((f) => f.nome.trim().toLowerCase()));
  return partes.find((p) => comCodigo.has(p.forma.trim().toLowerCase())) ?? null;
}
