// Testes da regra "produto de um fornecedor só" (src/lib/fornecedor-unico.ts).
// Rode: node --test scripts/fornecedor-unico.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { ativosPorProduto, fornecedorUnico, soDeOutro } from "../src/lib/fornecedor-unico.ts";

const vinc = [
  { produto_id: "colorau", fornecedor_id: "jad" },
  { produto_id: "coxa", fornecedor_id: "nutri" },
  { produto_id: "coxa", fornecedor_id: "granja" }, // desativado
  { produto_id: "arroz", fornecedor_id: "sos" },
  { produto_id: "arroz", fornecedor_id: "dinamica" },
  { produto_id: "arroz", fornecedor_id: "sos" }, // repetido não conta duas vezes
  { produto_id: "velho", fornecedor_id: "granja" },
];
const ativos = ativosPorProduto(vinc, new Set(["granja"]));

test("fornecedor desativado não conta", () => {
  assert.deepEqual(ativos.get("coxa"), ["nutri"]);
  assert.deepEqual(ativos.get("arroz"), ["sos", "dinamica"]);
  assert.equal(ativos.get("velho"), undefined);
});

test("um ativo só = é dele; nenhum ou vários = não é de ninguém", () => {
  assert.equal(fornecedorUnico(ativos.get("colorau")), "jad");
  assert.equal(fornecedorUnico(ativos.get("coxa")), "nutri");
  assert.equal(fornecedorUnico(ativos.get("arroz")), null);
  assert.equal(fornecedorUnico(ativos.get("velho")), null);
  assert.equal(fornecedorUnico(undefined), null);
});

test("categoria marcada em outro fornecedor não entra no produto de um só", () => {
  assert.equal(soDeOutro(ativos.get("colorau"), "sos"), true);   // é da JAD: a SOS não entra
  assert.equal(soDeOutro(ativos.get("colorau"), "jad"), false);  // a própria JAD pode
  assert.equal(soDeOutro(ativos.get("arroz"), "novo"), false);   // já tem vários: entra
  assert.equal(soDeOutro(ativos.get("velho"), "novo"), false);   // sem ninguém ativo: entra
});
