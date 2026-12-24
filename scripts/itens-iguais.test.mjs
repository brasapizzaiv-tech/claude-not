import test from "node:test";
import assert from "node:assert/strict";
import { juntarIguais, linhaParaTirar, nomeSemObs } from "../src/lib/itens-iguais.ts";

let n = 0;
const l = (numero, nome, qtd, unit, extra = {}) => ({ key: `k${++n}`, numero, tipo: "item", nome, qtd, valorSem: Math.round(qtd * unit * 100) / 100, parcial: false, ...extra });

test("17 cervejas de várias comandas viram uma linha de 17", () => {
  const linhas = Array.from({ length: 17 }, (_, i) => l(10 + (i % 4), "Original 600ml", 1, 15));
  const g = juntarIguais(linhas);
  assert.equal(g.length, 1);
  assert.equal(g[0].qtd, 17);
  assert.equal(g[0].valorSem, 255);
  assert.deepEqual(g[0].comandas, [10, 11, 12, 13]);
  assert.equal(g[0].linhas.length, 17);
});

test("soma quantidades diferentes do mesmo item e mantém a ordem", () => {
  const g = juntarIguais([l(1, "Chopp", 2, 12), l(1, "Coca KS", 1, 7), l(2, "Chopp", 3, 12)]);
  assert.deepEqual(g.map((x) => [x.nome, x.qtd, x.valorSem]), [["Chopp", 5, 60], ["Coca KS", 1, 7]]);
});

test("preço diferente ou sabor diferente não junta", () => {
  const g = juntarIguais([l(1, "Chopp", 1, 12), l(1, "Chopp", 1, 6), l(1, "Pizza Grande\n» Calabresa", 1, 80), l(2, "Pizza Grande\n» Frango", 1, 80)]);
  assert.equal(g.length, 4);
});

test("a observação pra cozinha não separa", () => {
  const g = juntarIguais([l(1, "Chopp\nObs: Mesa 8", 1, 12), l(2, "Chopp", 1, 12)]);
  assert.equal(g.length, 1);
  assert.equal(g[0].nome, "Chopp");
  assert.equal(nomeSemObs("Pizza\n» Frango\nObs.: sem cebola"), "Pizza\n» Frango");
  // sozinha, a linha continua com o recado
  assert.equal(juntarIguais([l(1, "Chopp\nObs: Mesa 8", 1, 12)])[0].nome, "Chopp\nObs: Mesa 8");
});

test("linha com parte já paga fica sozinha", () => {
  const g = juntarIguais([l(1, "Chopp", 1, 12), l(1, "Chopp", 1, 6, { parcial: true }), l(2, "Chopp", 1, 12, { parcial: true })]);
  assert.equal(g.length, 3);
});

test("item dividido soma de volta e buffet não mistura com item", () => {
  const g = juntarIguais([l(1, "Coca", 0.5, 8), l(1, "Coca", 0.5, 8), l(1, "Buffet", 1, 50), l(2, "Buffet", 1, 50, { tipo: "buffet" }), l(3, "Buffet", 1, 50, { tipo: "buffet" })]);
  assert.deepEqual(g.map((x) => [x.nome, x.tipo, x.qtd, x.valorSem]), [["Coca", "item", 1, 8], ["Buffet", "item", 1, 50], ["Buffet", "buffet", 2, 100]]);
});

test("a soma dos grupos é a soma das linhas", () => {
  const linhas = [l(1, "A", 0.333, 9.99), l(2, "A", 0.334, 9.99), l(2, "A", 1, 9.99), l(3, "B", 3, 7.9)];
  const s = (a) => Math.round(a.reduce((t, x) => t + x.valorSem, 0) * 100) / 100;
  assert.equal(s(juntarIguais(linhas)), s(linhas));
});

test("tirar um tira a linha de menor quantidade", () => {
  const g = juntarIguais([l(1, "Chopp", 3, 12), l(2, "Chopp", 1, 12), l(3, "Chopp", 2, 12)]);
  assert.equal(linhaParaTirar(g[0]).numero, 2);
});
