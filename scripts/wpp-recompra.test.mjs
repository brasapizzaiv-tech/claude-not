// Testes da recompra das campanhas (src/lib/wpp-recompra.ts).
import { test } from "node:test";
import assert from "node:assert/strict";
import { resumoRecompra } from "../src/lib/wpp-recompra.ts";

const dia = (n, h = 20) => new Date(Date.UTC(2026, 11, 12, h) + n * 86400000).toISOString();
const compra = (id, pessoa, n, valor = 100, cupom = false) => ({ id, pessoa, em: dia(n), valor, cupom });
const agora = (n) => Date.parse(dia(n));

test("a primeira compra não conta como recompra; a seguinte conta", () => {
  const primeiras = [{ pessoa: "a", id: "c1", em: dia(0) }, { pessoa: "b", id: "c2", em: dia(0) }];
  const compras = [compra("c1", "a", 0), compra("c2", "b", 0), compra("c3", "a", 10, 80.5)];
  const r = resumoRecompra(primeiras, compras, agora(100));
  assert.equal(r.reativados, 2);
  assert.deepEqual(r.faixas.map((f) => [f.dias, f.pessoas, f.pedidos, f.valor]), [[30, 1, 1, 80.5], [60, 1, 1, 80.5], [90, 1, 1, 80.5]]);
});

test("cada prazo soma o anterior e conta do dia da primeira compra de cada pessoa", () => {
  const primeiras = [{ pessoa: "a", id: "c1", em: dia(0) }, { pessoa: "b", id: "c2", em: dia(2) }];
  const compras = [
    compra("c1", "a", 0), compra("c2", "b", 2),
    compra("c3", "a", 31),        // fora dos 30 de "a", dentro dos 60
    compra("c4", "b", 31, 50),    // 29 dias depois da primeira de "b": dentro dos 30
    compra("c5", "b", 80, 70),    // dentro dos 90
    compra("c6", "a", 95),        // passou dos 90: não entra
  ];
  const r = resumoRecompra(primeiras, compras, agora(200));
  assert.deepEqual(r.faixas.map((f) => [f.pessoas, f.pedidos, f.valor]), [[1, 1, 50], [2, 2, 150], [2, 3, 220]]);
});

test("separa pedido com cupom e sem cupom", () => {
  const primeiras = [{ pessoa: "a", id: "c1", em: dia(0) }];
  const compras = [compra("c1", "a", 0, 100, true), compra("c2", "a", 5, 60, true), compra("c3", "a", 9, 60, false)];
  const f = resumoRecompra(primeiras, compras, agora(100)).faixas[0];
  assert.equal(f.pedidos, 2);
  assert.equal(f.comCupom, 1);
});

test("compra de outra pessoa e compra anterior não entram", () => {
  const primeiras = [{ pessoa: "a", id: "c1", em: dia(0) }];
  const compras = [compra("c0", "a", -3), compra("c1", "a", 0), compra("c9", "z", 4)];
  const r = resumoRecompra(primeiras, compras, agora(100));
  assert.equal(r.faixas[2].pedidos, 0);
  assert.equal(r.faixas[2].pessoas, 0);
});

test("duas mensagens pra mesma pessoa: vale a primeira compra mais antiga", () => {
  const primeiras = [{ pessoa: "a", id: "c2", em: dia(3) }, { pessoa: "a", id: "c1", em: dia(0) }];
  const compras = [compra("c1", "a", 0), compra("c2", "a", 3)];
  const r = resumoRecompra(primeiras, compras, agora(100));
  assert.equal(r.reativados, 1);
  assert.equal(r.faixas[0].pedidos, 1); // a c2 é a recompra da c1
});

test("avisa enquanto o prazo ainda corre pra alguém", () => {
  const primeiras = [{ pessoa: "a", id: "c1", em: dia(0) }, { pessoa: "b", id: "c2", em: dia(2) }];
  const r = resumoRecompra(primeiras, [], agora(31));
  assert.equal(r.faixas[0].contandoAte, dia(32)); // fecha quando fecha pra última pessoa
  assert.equal(r.faixas[1].contandoAte, dia(62));
  assert.equal(resumoRecompra(primeiras, [], agora(33)).faixas[0].contandoAte, null);
});

test("ninguém comprou: tudo zero", () => {
  const r = resumoRecompra([], [], agora(0));
  assert.equal(r.reativados, 0);
  assert.deepEqual(r.faixas.map((f) => [f.pessoas, f.pedidos, f.valor, f.contandoAte]), [[0, 0, 0, null], [0, 0, 0, null], [0, 0, 0, null]]);
});
