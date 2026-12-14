// Testes das contas da cotação (src/lib/cotacao-sugestao.ts).
// Rode: node --test scripts/cotacao-sugestao.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { sugestaoCompra, idealPeloConsumo, idealSugerido } from "../src/lib/cotacao-sugestao.ts";

test("sugestão de compra: falta pro ideal, fechando fardo", () => {
  assert.equal(sugestaoCompra({ ideal: 10, contado: 4, fardo: 0 }), 6);
  assert.equal(sugestaoCompra({ ideal: 10, contado: 12, fardo: 0 }), 0, "sobra não vira negativo");
  assert.equal(sugestaoCompra({ ideal: 10, contado: 4, fardo: 12 }), 12, "6 vira um fardo de 12");
  assert.equal(sugestaoCompra({ ideal: 2.5, contado: 0.7, fardo: 0 }), 1.8);
});
test("sugestão de compra: item precisa comprar? (sim/não)", () => {
  assert.equal(sugestaoCompra({ ideal: 5, contado: 0, fardo: 0, precisaComprar: true }), 5);
  assert.equal(sugestaoCompra({ ideal: 0, contado: 0, fardo: 6, precisaComprar: true }), 6);
  assert.equal(sugestaoCompra({ ideal: 0, contado: 0, fardo: 0, precisaComprar: true }), 1);
  assert.equal(sugestaoCompra({ ideal: 5, contado: 0, fardo: 0, precisaComprar: false }), 0);
});
test("ideal pelo consumo: semanas × gasto, pra cima", () => {
  assert.equal(idealPeloConsumo(7, 1.5, 0), 11, "10,5 → 11");
  assert.equal(idealPeloConsumo(7, 2, 0), 14);
  assert.equal(idealPeloConsumo(7, 1.5, 6), 12, "10,5 → 2 fardos de 6");
  assert.equal(idealPeloConsumo(0.3, 1.5, 0), 0.5, "0,45 → 0,5");
  assert.equal(idealPeloConsumo(0, 2, 0), 0);
});
test("ideal sugerido: só pra aumentar, e com folga de 10%", () => {
  assert.equal(idealSugerido({ ideal: 5, consumoSemana: 7, semanas: 1.5, fardo: 0 }), 11);
  assert.equal(idealSugerido({ ideal: 10, consumoSemana: 7, semanas: 1.5, fardo: 0 }), null, "10 ≥ 90% de 11");
  assert.equal(idealSugerido({ ideal: 30, consumoSemana: 7, semanas: 1.5, fardo: 0 }), null, "ideal maior não sugere baixar");
  assert.equal(idealSugerido({ ideal: 0, consumoSemana: 7, semanas: 1, fardo: 0 }), 7, "sem ideal também sugere");
  assert.equal(idealSugerido({ ideal: 0, consumoSemana: null, semanas: 2, fardo: 0 }), null, "sem consumo medido");
  assert.equal(idealSugerido({ ideal: 0, consumoSemana: 0.01, semanas: 2, fardo: 0 }), null, "consumo quase zero");
});
