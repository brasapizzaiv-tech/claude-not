// Conta da tela de pagamento. Caixa do salão, PDV e delivery abrem a MESMA
// tela (pedido do Rafael, 08/12/2026: "o caixa tem que ser igual para todos"),
// e as contas dela moram aqui: desconto digitado ou de convênio, desconto de
// funcionário, 5% do dinheiro, acréscimo, cashback e o que falta em cada forma.
// Contas puras, sem banco (teste em scripts/caixa-conta.test.mjs).

const r2 = (n: number) => Math.round(n * 100) / 100;

/** Desconto de quem paga em dinheiro: 5% do consumo, nunca dos 10% do garçom. */
export const PCT_DINHEIRO = 0.05;

/** Um pagamento já lançado na conta. */
export type PagoConta = {
  valor: number;
  /** A forma é dinheiro (vale pros 5%). */
  dinheiro: boolean;
  /** Percentual de funcionário da forma: 30 (dinheiro, compra da equipe), 20 (cartão, Pix) ou 0. */
  pctFunc: number;
};

export type EntradaConta = {
  /** O que se cobra antes de qualquer desconto daqui: itens + serviço + taxa de entrega. */
  bruto: number;
  /** Serviço deste pagamento (0,10 = 10%); 0 fora do salão. */
  servFrac: number;
  /** Desconto digitado ou de convênio, já em reais. Não vale junto com o de funcionário. */
  desconto: number;
  /** Desconto de funcionário: o preço de UM do item escolhido; null = desligado. */
  funcionarioPreco: number | null;
  /** 5% no dinheiro ligado. Não vale junto com o de funcionário. */
  dinheiro5: boolean;
  acrescimo: number;
  /** Cashback que o cliente quer usar (o teto: saldo e limite por venda). */
  cashbackTeto?: number;
  pagos: PagoConta[];
};

export type SaidaConta = {
  /** Desconto digitado/convênio que valeu (0 com funcionário). */
  desc: number;
  /** Desconto de funcionário que os pagamentos lançados já ganharam. */
  descFuncionario: number;
  /** Desconto dos 5% do dinheiro. */
  descDinheiro: number;
  /** Cashback usado. */
  cashback: number;
  /** Total a pagar agora (muda conforme entra dinheiro, por causa dos descontos que dependem da forma). */
  total: number;
  somaPagos: number;
  falta: number;
  /** O que falta, se for pago nesta forma, é falta × este fator (1 = sem desconto pela forma). */
  fator: (forma: { dinheiro: boolean; pctFunc: number }) => number;
};

/**
 * Funcionário: o percentual depende da forma (30% dinheiro e compra da equipe,
 * 20% cartão e Pix) e vale sobre UM item. Com mais de um pagamento na conta, cada
 * real pago numa forma ganha o desconto dela na proporção: pagar tudo em
 * dinheiro dá os 30% inteiros; metade em dinheiro e metade no cartão, metade de
 * cada um.
 *
 * 5% do dinheiro (regra do salão, 21/10/2026): cada real em dinheiro paga
 * consumo com 5% a menos + os 10% desse consumo. R$ 100 numa conta com serviço
 * cobrem R$ 95,24 de consumo + R$ 9,52 de serviço: desconto de R$ 4,76.
 */
export function calcularConta(e: EntradaConta): SaidaConta {
  const bruto = r2(Math.max(0, Number(e.bruto) || 0));
  const acr = r2(Math.max(0, Number(e.acrescimo) || 0));
  const somaPagos = r2(e.pagos.reduce((s, p) => s + p.valor, 0));
  const teto = Math.max(0, Number(e.cashbackTeto) || 0);

  if (e.funcionarioPreco != null && e.funcionarioPreco > 0) {
    const preco = Math.min(r2(e.funcionarioPreco), bruto);
    const d = (pct: number) => r2((preco * Math.max(0, pct)) / 100);
    // O cashback nunca passa do que sobra com o maior desconto (30%).
    const cashback = r2(Math.max(0, Math.min(teto, bruto + acr - d(30))));
    const base = r2(bruto + acr - cashback);
    const bruta = r2(e.pagos.reduce((s, p) => (base - d(p.pctFunc) > 0 ? s + (p.valor * d(p.pctFunc)) / (base - d(p.pctFunc)) : s), 0));
    // Centavo de arredondamento quando a conta fecha: o desconto absorve.
    const sobra = r2(base - bruta - somaPagos);
    const descFuncionario = bruta > 0 && Math.abs(sobra) <= 0.02 ? r2(bruta + sobra) : bruta;
    const total = Math.max(0, r2(base - descFuncionario));
    return {
      desc: 0, descFuncionario, descDinheiro: 0, cashback, total, somaPagos, falta: r2(total - somaPagos),
      fator: (f) => (base > 0 ? Math.max(0, base - d(f.pctFunc)) / base : 1),
    };
  }

  const desc = r2(Math.max(0, Number(e.desconto) || 0));
  const servFrac = Math.max(0, Number(e.servFrac) || 0);
  const dDin = e.dinheiro5 ? PCT_DINHEIRO : 0;
  const fatorDinheiro = (1 - dDin + servFrac) / (1 + servFrac);
  const cashback = r2(Math.max(0, Math.min(teto, bruto - desc + acr)));
  const pagoDinheiro = r2(e.pagos.filter((p) => p.dinheiro).reduce((s, p) => s + p.valor, 0));
  const descDinheiroBruto = dDin > 0 ? r2((pagoDinheiro * dDin) / (1 - dDin + servFrac)) : 0;
  // Quando o dinheiro fecha a conta e sobra ±1–2 centavos, o desconto absorve
  // (senão o "Finalizar" não libera por um centavo).
  const sobra = r2(bruto - desc - descDinheiroBruto + acr - cashback - somaPagos);
  const descDinheiro = descDinheiroBruto > 0 && Math.abs(sobra) <= 0.02 ? r2(descDinheiroBruto + sobra) : descDinheiroBruto;
  const total = Math.max(0, r2(bruto - desc - descDinheiro + acr - cashback));
  return {
    desc, descFuncionario: 0, descDinheiro, cashback, total, somaPagos, falta: r2(total - somaPagos),
    fator: (f) => (f.dinheiro ? fatorDinheiro : 1),
  };
}

/** O desconto digitado em % vale sobre o consumo (itens), nunca sobre serviço ou taxa. */
export function descontoDigitado(consumo: number, texto: string, emPercentual: boolean) {
  const n = Number(String(texto).trim().replace(/\./g, "").replace(",", ".")) || 0;
  return Math.max(0, emPercentual ? Math.round(consumo * n) / 100 : r2(n));
}
