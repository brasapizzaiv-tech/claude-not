import { test } from "node:test";
import assert from "node:assert/strict";
import { avancarData, diaNaLista, linhasDeFaturamento, repeticoes, rotuloMes, somaDoMes } from "../src/lib/lancamento.ts";

test("mensal: dia 31 não pula o mês curto, e vira o ano", () => {
  assert.deepEqual([0, 1, 2].map((i) => avancarData("2027-01-31", i, "mensal", 30)), ["2027-01-31", "2027-02-28", "2027-03-31"]);
  assert.equal(avancarData("2026-12-10", 1, "mensal", 30), "2027-01-10");
});
test("semanal, quinzenal e a cada X dias", () => {
  assert.equal(avancarData("2026-12-28", 1, "semanal", 30), "2027-01-04");
  assert.equal(avancarData("2026-12-28", 1, "quinzenal", 30), "2027-01-12");
  assert.equal(avancarData("2026-12-28", 2, "dias", 10), "2027-01-17");
});
const base = { descricao: "Forno", base: "2027-01-10", frequencia: "mensal", dias: 30 };
test("parcelado divide e a sobra vai na última; fecha com o total", () => {
  const r = repeticoes({ ...base, valor: 100, repeticao: "parcelado", vezes: 3 });
  assert.deepEqual(r.map((x) => x.valor), [33.33, 33.33, 33.34]);
  assert.deepEqual(r.map((x) => x.descricao), ["Forno (1/3)", "Forno (2/3)", "Forno (3/3)"]);
  assert.equal(r[2].vencimento, "2027-03-10");
});
test("mensal fixo repete o valor; sem descrição não sobra espaço", () => {
  const r = repeticoes({ ...base, descricao: null, valor: 50, repeticao: "fixo", vezes: 2 });
  assert.deepEqual(r.map((x) => [x.valor, x.descricao]), [[50, "(mês 1)"], [50, "(mês 2)"]]);
});
const l = (muda) => ({ id: "a", data: "2026-12-01", valor: 10, origem: "manual", tipo: "cmv", pago: true, pago_em: "2026-12-22", vencimento: null, lancamento_em: "2026-12-23", ...muda });
test("dia na lista: o manual guarda só o mês", () => {
  assert.equal(diaNaLista(l()), "2026-12-22");
  assert.equal(diaNaLista(l({ pago: false, pago_em: null, vencimento: "2027-01-05" })), "2026-12-23");
  assert.equal(diaNaLista(l({ pago_em: "2027-01-05", lancamento_em: "2027-01-05" })), "2026-12-01");
  assert.equal(diaNaLista(l({ data: "2026-12-15" })), "2026-12-15");
  assert.equal(diaNaLista(l({ origem: "nota" })), "2026-12-22");
  assert.equal(diaNaLista(l({ origem: "caixa" })), "2026-12-01");
});
test("faturamento: turno zerado não vira linha", () => {
  assert.deepEqual(linhasDeFaturamento([{ dia: "2026-12-01", almoco: 500, noite: 0, fonte: "sistema" }]).map((x) => x.nome), ["Faturamento do almoço"]);
});
test("soma do mês: não conta duas vezes a receita do caixa, nem o não operacional", () => {
  const fat = linhasDeFaturamento([{ dia: "2026-12-02", almoco: 1000, noite: 500.1, fonte: "sistema" }]);
  const r = somaDoMes([
    l({ valor: 300.05 }), l({ tipo: null, valor: 0.1 }), l({ tipo: "financeira", valor: -5 }), l({ tipo: "nao_operacional", valor: 9000 }),
    l({ tipo: "receita", origem: "caixa", data: "2026-12-02", valor: 1500.1 }), l({ tipo: "receita", origem: "caixa", data: "2026-12-03", valor: 20 }), l({ tipo: "receita", valor: 80 }),
  ], fat);
  assert.deepEqual(r, { entrou: 1600.1, saiu: 295.15, sobrou: 1304.95 });
});
test("nome do mês", () => assert.equal(rotuloMes("2026-12"), "dezembro de 2026"));
