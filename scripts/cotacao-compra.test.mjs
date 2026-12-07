// Testes de "compramos de outro por tanto" no link do fornecedor (src/lib/cotacao-compra.ts).
// Rode: node --test scripts/cotacao-compra.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { compararComCompra, compraSemDisputa } from "../src/lib/cotacao-compra.ts";

test("preço acima do que foi pago", () => {
  const r = compararComCompra(3.99, "Fardo", 3.59, "Fardo");
  assert.equal(r.tipo, "acima");
  assert.equal(r.pctTexto, "11");
});

test("preço abaixo do que foi pago mostra uma casa quando é menos de 10%", () => {
  const r = compararComCompra(3.49, "Fardo", 3.59, "fardo ");
  assert.equal(r.tipo, "abaixo");
  assert.equal(r.pctTexto, "2,8");
});

test("diferença de menos de meio centavo é o mesmo preço", () => {
  assert.equal(compararComCompra(3.59, "Kg", 3.594, "Kg").tipo, "igual");
});

test("embalagem diferente não compara", () => {
  assert.equal(compararComCompra(40, "Caixa", 3.59, "Unidade").tipo, "embalagem");
});

test("embalagem em branco de um dos lados não impede a conta", () => {
  assert.equal(compararComCompra(4, "", 3.59, "Fardo").tipo, "acima");
  assert.equal(compararComCompra(3, "Fardo", 3.59, null).tipo, "abaixo");
});

test("sem preço não há o que comparar", () => {
  assert.equal(compararComCompra(0, "Kg", 3.59, "Kg"), null);
  assert.equal(compararComCompra(NaN, "Kg", 3.59, "Kg"), null);
  assert.equal(compararComCompra(3, "Kg", 0, "Kg"), null);
});

test("compra não aparece pra quem já tinha preço igual ou menor", () => {
  assert.equal(compraSemDisputa(3.49, "Fardo", 3.59, "Fardo"), true);
  assert.equal(compraSemDisputa(3.59, "Fardo", 3.59, "Fardo"), true);
});

test("compra aparece pra quem estava mais caro, nunca cotou ou cotou em outra embalagem", () => {
  assert.equal(compraSemDisputa(3.99, "Fardo", 3.59, "Fardo"), false);
  assert.equal(compraSemDisputa(null, null, 3.59, "Fardo"), false);
  assert.equal(compraSemDisputa(30, "Caixa", 3.59, "Unidade"), false);
});
