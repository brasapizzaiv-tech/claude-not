// Compra conferida × pagamento em dinheiro já feito (migration 0364): as
// contas que não precisam de banco, para dar para testar
// (scripts/pedido-pagamento.test.mjs). O que grava mora em
// pedido-pagamento-core.ts.

const c2 = (n: number) => Math.round(n * 100) / 100;

export type ItemDoPedido = { qtd: number; preco_unit: number | null; qtd_recebida: number | null; preco_recebido: number | null; contaId: string | null };

/** O valor do pedido por conta do DRE (categoria do produto): o recebido vale mais que o pedido. */
export function valorPorConta(itens: ItemDoPedido[], contaPadrao: string | null): Map<string | null, number> {
  const porConta = new Map<string | null, number>();
  for (const i of itens) {
    const qtd = Number(i.qtd_recebida ?? i.qtd);
    const preco = Number(i.preco_recebido ?? i.preco_unit ?? 0);
    const conta = i.contaId ?? contaPadrao;
    porConta.set(conta, (porConta.get(conta) ?? 0) + qtd * preco);
  }
  return porConta;
}

/** A conta que leva a maior parte do valor (é a que o pagamento ligado passa a usar). */
export function contaPrincipal(porConta: Map<string | null, number>): string | null {
  let melhor: string | null = null;
  let maior = 0;
  for (const [conta, valor] of porConta) if (conta && valor > maior) { melhor = conta; maior = valor; }
  return melhor;
}

export const totalDasContas = (porConta: Map<string | null, number>) => c2([...porConta.values()].filter((v) => v > 0).reduce((s, v) => s + v, 0));

export type PagamentoFeito = { id: string; descricao: string | null; valor: number; data: string; origem: string };
export type PagamentoSugerido = PagamentoFeito & { igual: boolean; diferenca: number; dias: number };

const diasEntre = (a: string, b: string) => Math.round(Math.abs(Date.parse(`${a.slice(0, 10)}T12:00:00Z`) - Date.parse(`${b.slice(0, 10)}T12:00:00Z`)) / 86400000);

/** Quanto o pagamento pode fugir do total do pedido e ainda ser sugerido sozinho: R$ 5 ou 5%, o que for maior. */
export const folgaDoValor = (total: number) => c2(Math.max(5, total * 0.05));
export const valorParecido = (pago: number, total: number) => Math.abs(pago - total) <= folgaDoValor(total) + 0.001;

/**
 * Os pagamentos na ordem em que a tela mostra: o de valor igual primeiro,
 * depois o de valor mais perto e, no empate, o de data mais perto do pedido.
 */
export function ordenarPagamentos(lista: PagamentoFeito[], alvo: { total: number; dia: string }): PagamentoSugerido[] {
  return lista
    .map((p) => {
      const diferenca = c2(Number(p.valor) - alvo.total);
      return { ...p, valor: Number(p.valor), diferenca, igual: Math.abs(diferenca) < 0.01, dias: diasEntre(p.data, alvo.dia) };
    })
    .sort((a, b) => Number(b.igual) - Number(a.igual) || Math.abs(a.diferenca) - Math.abs(b.diferenca) || a.dias - b.dias || a.id.localeCompare(b.id));
}

/** De onde o dinheiro saiu, como a tela escreve. */
export const deOndeSaiu = (origem: string) => (origem === "cofre" ? "cofre" : origem === "caixa" ? "caixa" : origem);
