// Testes da busca de cliente pelo telefone (src/lib/telefone.ts, DEL-05).
import { test } from "node:test";
import assert from "node:assert/strict";
import { foneDigitos, foneCandidatos } from "../src/lib/telefone.ts";

test("tira formatação e o 55 do país", () => {
  assert.equal(foneDigitos("(51) 99999-8888"), "51999998888");
  assert.equal(foneDigitos("+55 51 99999-8888"), "51999998888");
  assert.equal(foneDigitos("555199998888"), "5199998888");
});

test("candidatos: com e sem o 9 do celular; fixo não ganha 9", () => {
  assert.deepEqual(foneCandidatos("(51) 99999-8888").sort(), ["5199998888", "51999998888"].sort());
  assert.deepEqual(foneCandidatos("51 9999-8888").sort(), ["5199998888", "51999998888"].sort());
  assert.deepEqual(foneCandidatos("51 3563-1234"), ["5135631234"]);
  assert.deepEqual(foneCandidatos("9999-8888"), []); // sem DDD não busca
});

test("chave da pessoa: a mesma com e sem o 9, com e sem o 55", async () => {
  const { foneChave } = await import("../src/lib/telefone.ts");
  assert.equal(foneChave("(51) 99999-8888"), "5199998888");
  assert.equal(foneChave("51 9999-8888"), "5199998888");
  assert.equal(foneChave("+55 51 99999-8888"), "5199998888");
  assert.equal(foneChave("54 99999-8888"), "5499998888"); // outro DDD = outra pessoa
  assert.equal(foneChave("99999-8888"), null); // sem DDD não dá pra saber
  assert.equal(foneChave(null), null);
});
