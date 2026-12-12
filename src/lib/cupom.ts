// Cupom de desconto aplicado num pedido: a conta é a mesma no app do cliente
// (delivery-core), no painel e no servidor.
export type CupomAplicado = { codigo: string; tipo: "percent" | "valor"; valor: number; minimo: number | null };

const r2 = (n: number) => Math.round(n * 100) / 100;

/** Quanto o cupom tira, sobre o valor dos itens (sem a taxa de entrega). */
export function descontoDoCupom(c: Pick<CupomAplicado, "tipo" | "valor">, subtotalItens: number): number {
  const sub = Math.max(0, r2(subtotalItens));
  return c.tipo === "percent" ? r2(sub * Number(c.valor) / 100) : Math.min(sub, r2(Number(c.valor)));
}
