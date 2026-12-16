// Testes do calendário oficial (src/lib/feriados.ts).
// Rode: node --test scripts/feriados-calendario.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { calendarioOficial, feriadosDoAno } from "../src/lib/feriados.ts";

test("2027: datas que mudam com a Páscoa, e sem Carnaval", () => {
  const f = feriadosDoAno(2027);
  assert.equal(f.length, 12);
  assert.ok(!f.some((x) => /carnaval/i.test(x.nome) || x.data === "2027-02-08" || x.data === "2027-02-09"));
  assert.equal(f.find((x) => x.nome === "Sexta-feira Santa").data, "2027-03-26");
  assert.equal(f.find((x) => x.nome === "Corpus Christi").data, "2027-05-27");
});

test("trazer o calendário não devolve o Carnaval", () => {
  assert.ok(!calendarioOficial("2026-12-16").some((x) => /carnaval/i.test(x.nome)));
});
