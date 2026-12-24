import test from "node:test";
import assert from "node:assert/strict";
import { bate, buscarPizzas } from "../src/lib/busca-cardapio.ts";

const T = [{ id: "g", nome: "Grande" }, { id: "b", nome: "Broto" }];
const S = [
  { id: "1", nome: "Coração", descricao: "mussarela, coração de frango" },
  { id: "2", nome: "Calabresa", descricao: "mussarela, calabresa e cebola" },
  { id: "3", nome: "Califórnia", descricao: null },
];
const ids = (l) => l.map((x) => x.id).join("");

test("acha com e sem acento, em qualquer ordem", () => {
  assert.ok(bate("Pastel de Pão", "PAO"));
  assert.ok(bate("X-Coração duplo", "duplo coracao"));
  assert.ok(!bate("Coca-Cola", "guarana"));
  assert.ok(!bate("Coca-Cola", "  "));
});

test("sabor pelo nome e pelo ingrediente", () => {
  assert.equal(ids(buscarPizzas("coracao", T, S).sabores), "1");
  assert.equal(ids(buscarPizzas("california", T, S).sabores), "3");
  assert.equal(ids(buscarPizzas("cebola", T, S).sabores), "2");
});

test("tamanho", () => {
  assert.equal(ids(buscarPizzas("grande", T, S).tamanhos), "g");
  assert.equal(ids(buscarPizzas("pizza broto", T, S).tamanhos), "b");
});

test("sabor e tamanho juntos abre no tamanho pedido", () => {
  const r = buscarPizzas("calabresa grande", T, S);
  assert.equal(ids(r.sabores), "2");
  assert.equal(r.tamanhoId, "g");
});

test("'pizza' traz todos os tamanhos e sabores; vazio não traz nada", () => {
  const r = buscarPizzas("pizza", T, S);
  assert.equal(r.tamanhos.length, 2);
  assert.equal(r.sabores.length, 3);
  assert.deepEqual(buscarPizzas("  ", T, S), { tamanhos: [], sabores: [], tamanhoId: null });
});
