// Contas da tela de pagamento única (src/lib/caixa-conta.ts).
// Rode: node --test scripts/caixa-conta.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

// Os arquivos do sistema importam sem ".ts"; o node direto precisa da extensão.
registerHooks({ resolve: (s, c, n) => n(/^\.\/[\w-]+$/.test(s) ? `${s}.ts` : s, c) });
const { calcularConta, descontoDigitado } = await import("../src/lib/caixa-conta.ts");

const base = { bruto: 100, servFrac: 0, desconto: 0, funcionarioPreco: null, dinheiro5: false, acrescimo: 0, pagos: [] };
const dinheiro = (valor) => ({ valor, dinheiro: true, pctFunc: 30 });
const cartao = (valor) => ({ valor, dinheiro: false, pctFunc: 20 });
const vale = (valor) => ({ valor, dinheiro: false, pctFunc: 0 });

test("sem desconto nenhum: total é o bruto e a forma não muda o que falta", () => {
  const c = calcularConta(base);
  assert.equal(c.total, 100);
  assert.equal(c.falta, 100);
  assert.equal(c.fator(dinheiro(0)), 1);
  assert.equal(c.fator(cartao(0)), 1);
});

test("desconto digitado e acréscimo entram no total", () => {
  const c = calcularConta({ ...base, desconto: 10, acrescimo: 3 });
  assert.equal(c.desc, 10);
  assert.equal(c.total, 93);
});

test("5% no dinheiro, sem serviço: R$ 95 em dinheiro fecham uma conta de R$ 100", () => {
  const antes = calcularConta({ ...base, dinheiro5: true });
  assert.equal(antes.total, 100);
  assert.equal(Math.round(antes.falta * antes.fator(dinheiro(0)) * 100) / 100, 95);
  const depois = calcularConta({ ...base, dinheiro5: true, pagos: [dinheiro(95)] });
  assert.equal(depois.descDinheiro, 5);
  assert.equal(depois.total, 95);
  assert.equal(depois.falta, 0);
});

test("5% no dinheiro com os 10%: o desconto é só do consumo (regra do salão)", () => {
  // Consumo 100 + serviço 10 = 110. Tudo em dinheiro: 100 × 0,95 + 10 = 105.
  const c0 = calcularConta({ ...base, bruto: 110, servFrac: 0.1, dinheiro5: true });
  assert.equal(Math.round(c0.falta * c0.fator(dinheiro(0)) * 100) / 100, 105);
  const c = calcularConta({ ...base, bruto: 110, servFrac: 0.1, dinheiro5: true, pagos: [dinheiro(105)] });
  assert.equal(c.descDinheiro, 5);
  assert.equal(c.falta, 0);
  // R$ 100 em dinheiro cobrem 95,24 de consumo + 9,52 de serviço: desconto 4,76.
  const parte = calcularConta({ ...base, bruto: 110, servFrac: 0.1, dinheiro5: true, pagos: [dinheiro(100)] });
  assert.equal(parte.descDinheiro, 4.76);
  assert.equal(parte.falta, 5.24);
});

test("5% no dinheiro: quem paga no cartão não ganha", () => {
  const c = calcularConta({ ...base, dinheiro5: true, pagos: [cartao(100)] });
  assert.equal(c.descDinheiro, 0);
  assert.equal(c.falta, 0);
});

test("5% no dinheiro: o centavo que sobra no arredondamento não trava a conta", () => {
  const c = calcularConta({ ...base, bruto: 33.33, dinheiro5: true, pagos: [dinheiro(31.66)] });
  assert.equal(c.falta, 0);
});

test("funcionário: 30% de um item no dinheiro, 20% no cartão (igual ao PDV)", () => {
  // Conta de 100, o item escolhido custa 60.
  const c = calcularConta({ ...base, funcionarioPreco: 60 });
  assert.equal(c.total, 100);
  assert.equal(Math.round(c.falta * c.fator(dinheiro(0)) * 100) / 100, 82);
  assert.equal(Math.round(c.falta * c.fator(cartao(0)) * 100) / 100, 88);
  assert.equal(Math.round(c.falta * c.fator(vale(0)) * 100) / 100, 100);
  const emDinheiro = calcularConta({ ...base, funcionarioPreco: 60, pagos: [dinheiro(82)] });
  assert.equal(emDinheiro.descFuncionario, 18);
  assert.equal(emDinheiro.falta, 0);
  const noCartao = calcularConta({ ...base, funcionarioPreco: 60, pagos: [cartao(88)] });
  assert.equal(noCartao.descFuncionario, 12);
  assert.equal(noCartao.falta, 0);
});

test("funcionário pagando em duas formas: cada real ganha o desconto da sua forma", () => {
  const meio = calcularConta({ ...base, funcionarioPreco: 50, pagos: [dinheiro(20)] });
  assert.equal(meio.descFuncionario, 3.53);
  assert.equal(meio.falta, 76.47);
  const noCartao = Math.round(meio.falta * meio.fator(cartao(0)) * 100) / 100;
  assert.equal(noCartao, 68.82);
  const fim = calcularConta({ ...base, funcionarioPreco: 50, pagos: [dinheiro(20), cartao(noCartao)] });
  assert.equal(fim.falta, 0);
  // Fica entre os 20% (10,00) e os 30% (15,00) do item.
  assert.ok(fim.descFuncionario > 10 && fim.descFuncionario < 15);
});

test("funcionário não acumula com desconto digitado nem com os 5% do dinheiro", () => {
  const c = calcularConta({ ...base, funcionarioPreco: 60, desconto: 10, dinheiro5: true, pagos: [dinheiro(82)] });
  assert.equal(c.desc, 0);
  assert.equal(c.descDinheiro, 0);
  assert.equal(c.falta, 0);
});

test("funcionário com taxa de entrega: o desconto é do item, a taxa fica inteira", () => {
  // Itens 60 + taxa 8 = 68; item de 60 em dinheiro: 68 − 18 = 50.
  const c = calcularConta({ ...base, bruto: 68, funcionarioPreco: 60, pagos: [dinheiro(50)] });
  assert.equal(c.falta, 0);
  assert.equal(c.descFuncionario, 18);
});

test("cashback sai depois do desconto e nunca passa do que sobra", () => {
  const c = calcularConta({ ...base, desconto: 10, cashbackTeto: 15 });
  assert.equal(c.cashback, 15);
  assert.equal(c.total, 75);
  const tudo = calcularConta({ ...base, desconto: 10, cashbackTeto: 500 });
  assert.equal(tudo.cashback, 90);
  assert.equal(tudo.total, 0);
});

test("desconto digitado: reais ou percentual do consumo", () => {
  assert.equal(descontoDigitado(80, "7,50", false), 7.5);
  assert.equal(descontoDigitado(80, "10", true), 8);
  assert.equal(descontoDigitado(80, "", true), 0);
  assert.equal(descontoDigitado(80, "abc", false), 0);
});
