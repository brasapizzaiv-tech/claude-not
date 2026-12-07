// Testes das cidades onde o restaurante entrega (src/lib/delivery-cidades.ts).
// Rode: node --test scripts/delivery-cidades.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { cidadesDoTexto, lerCidades, cidadePrincipal, cidadeDaLista, precisaEscolherCidade, cidadeLembrada } from "../src/lib/delivery-cidades.ts";

test("texto da Config vira lista limpa, sem repetir", () => {
  assert.deepEqual(cidadesDoTexto("Ivoti, Lindolfo Collor"), ["Ivoti", "Lindolfo Collor"]);
  assert.deepEqual(cidadesDoTexto(" ivoti ;Ivoti\nLindolfo   Collor, , x"), ["ivoti", "Lindolfo Collor"]);
  assert.deepEqual(cidadesDoTexto("Estância Velha, estancia velha"), ["Estância Velha"]);
  assert.deepEqual(cidadesDoTexto(""), []);
});

test("config sem cidades = lista vazia; lixo não quebra", () => {
  assert.deepEqual(lerCidades(null), []);
  assert.deepEqual(lerCidades({}), []);
  assert.deepEqual(lerCidades({ cidades: "Ivoti" }), []);
  assert.deepEqual(lerCidades({ cidades: ["Ivoti", 3, null, "Lindolfo Collor"] }), ["Ivoti", "Lindolfo Collor"]);
});

test("a primeira é a principal; sem cadastro vale a de sempre", () => {
  assert.equal(cidadePrincipal(["Lindolfo Collor", "Ivoti"]), "Lindolfo Collor");
  assert.equal(cidadePrincipal([]), "Ivoti");
});

test("cidade escrita de outro jeito casa com a cadastrada", () => {
  const cidades = ["Ivoti", "Lindolfo Collor", "Estância Velha"];
  assert.equal(cidadeDaLista(cidades, " lindolfo  collor "), "Lindolfo Collor");
  assert.equal(cidadeDaLista(cidades, "ESTANCIA VELHA"), "Estância Velha");
  assert.equal(cidadeDaLista(cidades, "Dois Irmãos"), null);
  assert.equal(cidadeDaLista(cidades, ""), null);
  assert.equal(cidadeDaLista(cidades, null), null);
});

test("endereço lembrado: cidade atendida fica, a que não é faz escolher", () => {
  assert.equal(cidadeLembrada(["Ivoti", "Lindolfo Collor"], "lindolfo collor"), "Lindolfo Collor");
  assert.equal(cidadeLembrada(["Ivoti", "Lindolfo Collor"], "Dois Irmãos"), "");
  assert.equal(cidadeLembrada(["Ivoti", "Lindolfo Collor"], ""), "");
  assert.equal(cidadeLembrada(["Ivoti"], "Dois Irmãos"), "Ivoti");
  assert.equal(cidadeLembrada([], "Dois Irmãos"), "Dois Irmãos");
  assert.equal(cidadeLembrada([], null), "Ivoti");
});

test("só obriga a escolher com mais de uma cidade", () => {
  assert.equal(precisaEscolherCidade([]), false);
  assert.equal(precisaEscolherCidade(["Ivoti"]), false);
  assert.equal(precisaEscolherCidade(["Ivoti", "Lindolfo Collor"]), true);
});
