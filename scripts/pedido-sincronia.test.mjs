// Pedido de compra igual à escolha da comparação, sem tirar o que foi colocado
// à mão (migration 0363). node --test scripts/pedido-sincronia.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { planoDeSincronia } from "../src/lib/pedido-sincronia.ts";

const atual = (id, produto_id, qtd, extra = {}) => ({ id, produto_id, qtd, preco_unit: null, marca: null, avulso: false, ...extra });
const quer = (produto_id, qtd, extra = {}) => ({ produto_id, qtd, preco_unit: null, ...extra });

test("como antes: entra o que falta, sai o que não foi escolhido, muda quantidade, preço e marca", () => {
  const p = planoDeSincronia(
    [atual("a", "p1", 2), atual("b", "p2", 5), atual("c", "p3", 1, { preco_unit: 10 }), atual("d", "p4", 1, { marca: "X" })],
    [quer("p1", 2), quer("p3", 1, { preco_unit: 12 }), quer("p4", 3, { marca: "Y" }), quer("p5", 7)],
  );
  assert.deepEqual(p.sair, ["b"]);
  assert.deepEqual(p.mudar, [{ id: "c", qtd: 1, preco_unit: 12, marca: null }, { id: "d", qtd: 3, preco_unit: null, marca: "Y" }]);
  assert.deepEqual(p.novos.map((n) => n.produto_id), ["p5"]);
  assert.equal(p.restam, 4);
  assert.equal(p.aMao, 0);
});

test("item colocado à mão fica, mesmo sem estar na escolha", () => {
  const p = planoDeSincronia([atual("a", "p1", 2), atual("m", "p9", 40, { avulso: true })], [quer("p1", 2)]);
  assert.deepEqual(p.sair, []);
  assert.deepEqual(p.mudar, []);
  assert.equal(p.restam, 2);
  assert.equal(p.aMao, 1);
});

test("pedido só com item à mão não fica vazio (não é apagado) quando a escolha do fornecedor zera", () => {
  const p = planoDeSincronia([atual("a", "p1", 2), atual("m", "p9", 3, { avulso: true })], []);
  assert.deepEqual(p.sair, ["a"]);
  assert.equal(p.restam, 1);
  // Sem item à mão, o pedido zera (e quem chama apaga o pedido).
  assert.equal(planoDeSincronia([atual("a", "p1", 2)], []).restam, 0);
});

test("item à mão que depois entra na escolha segue a escolha (quantidade e preço), sem duplicar", () => {
  const p = planoDeSincronia([atual("m", "p9", 3, { avulso: true })], [quer("p9", 5, { preco_unit: 8 })]);
  assert.deepEqual(p.sair, []);
  assert.deepEqual(p.mudar, [{ id: "m", qtd: 5, preco_unit: 8, marca: null }]);
  assert.deepEqual(p.novos, []);
  assert.equal(p.restam, 1);
  assert.equal(p.aMao, 0);
});

test("linha repetida do mesmo produto sai, mesmo à mão", () => {
  const p = planoDeSincronia([atual("a", "p1", 2), atual("b", "p1", 2), atual("m", "p9", 1, { avulso: true }), atual("n", "p9", 1, { avulso: true })], [quer("p1", 2)]);
  assert.deepEqual(p.sair, ["b", "n"]);
  assert.equal(p.restam, 2);
});
