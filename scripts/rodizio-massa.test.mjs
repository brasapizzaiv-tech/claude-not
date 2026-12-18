import { test } from "node:test";
import assert from "node:assert/strict";
import { SEM_MOLHO, nomeDoPedido, rotuloMolho } from "../src/lib/rodizio.ts";

test("massa sem molho aparece escrita, e não com a palavra molho repetida", () => {
  assert.equal(rotuloMolho(SEM_MOLHO.nome), "Sem molho");
  assert.equal(nomeDoPedido({ sabor: "Penne", tipo: "massa", molho: SEM_MOLHO.nome }), "Penne · Sem molho");
  assert.equal(nomeDoPedido({ sabor: "Penne", tipo: "massa", molho: "Bolonhesa" }), "Penne · molho Bolonhesa");
});
