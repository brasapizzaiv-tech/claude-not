import { test } from "node:test";
import assert from "node:assert/strict";
import { separarQtd } from "../src/lib/sabores-linhas.ts";
import { encEscPos } from "../src/lib/escpos.ts";

test("separarQtd: acha a quantidade da escolha em dobro", () => {
  assert.deepEqual(separarQtd("- 2× Legumes na manteiga"), { qtd: 2, resto: "Legumes na manteiga" });
  assert.deepEqual(separarQtd("  • 3x Calabresa"), { qtd: 3, resto: "Calabresa" });
  assert.deepEqual(separarQtd("2X Arroz integral (+2)"), { qtd: 2, resto: "Arroz integral (+2)" });
});
test("separarQtd: o que não é quantidade fica como está", () => {
  assert.equal(separarQtd("- Quiche de salmão"), null);
  assert.equal(separarQtd("- 4 queijos"), null);
  assert.equal(separarQtd("- 1× Arroz"), null);
  assert.equal(separarQtd("- 2xis salada"), null);
  assert.equal(separarQtd("» Pratos quentes"), null);
  assert.equal(separarQtd(""), null);
});
test("térmica: o × sai como x, nunca como ?", () => {
  assert.equal(encEscPos("2× Legumes").toString("latin1"), "2x Legumes");
  assert.equal(encEscPos("• ½ “Bife” ✕").includes(0x3f), false);
});
