import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

// Os arquivos do sistema importam sem ".ts"; o node direto precisa da extensão.
registerHooks({ resolve: (s, c, n) => n(/^\.\/[\w-]+$/.test(s) ? `${s}.ts` : s, c) });
const { resultadoDaContagem, somarMovimento, turnoDoCaixa } = await import("../src/lib/caixa-fechamento.ts");

const mov = (tipo, forma_pagamento, valor, recebe_fiado = false) => ({ tipo, forma_pagamento, valor, recebe_fiado });

test("esperado = troco inicial + vendas em dinheiro + entradas − sangrias", () => {
  const r = somarMovimento([
    mov("venda", "Dinheiro", "100.10"), mov("venda", "Dinheiro", 50.2), mov("venda", "Crédito", 80), mov("venda", null, 5),
    mov("suprimento", "Dinheiro", 30), mov("sangria", "Dinheiro", 45.3), mov("cortesia", "Cortesia", 60), mov("vale_presente", null, 20),
  ], 200);
  assert.equal(r.esperado, 335);
  assert.equal(r.totalVendas, 235.3);
  assert.deepEqual(r.semDinheiro, { Cortesia: 60, "Vale-presente": 20 });
  assert.equal(r.vendasPorForma.Outros, 5);
});

test("forma de dinheiro renomeada continua contando na gaveta", () => {
  const movs = [mov("venda", "Espécie", 100), mov("venda", "Dinheiro", 20), mov("venda", "Pix", 7)];
  assert.equal(somarMovimento(movs, 50).esperado, 70); // sem o cadastro, só o nome
  const r = somarMovimento(movs, 50, (f) => f === "Espécie" || f === "Dinheiro");
  assert.equal(r.esperado, 170);
  assert.equal(r.vendasDinheiro, 120);
  assert.equal(r.vendasPorForma["Espécie"], 100);
});

test("acerto de fiado entra na conferência e aparece à parte", () => {
  const r = somarMovimento([mov("venda", "Dinheiro", 40, true), mov("venda", "Dinheiro", 10)], 0);
  assert.equal(r.esperado, 50);
  assert.equal(r.recebidoFiado, 40);
});

test("bateu, falta e sobra, sem erro de centavo", () => {
  assert.deepEqual(resultadoDaContagem(0.1 + 0.2, 0.3), { diferenca: 0, resultado: "bateu" });
  assert.deepEqual(resultadoDaContagem(90, 100.5), { diferenca: -10.5, resultado: "falta" });
  assert.deepEqual(resultadoDaContagem(100.05, 100), { diferenca: 0.05, resultado: "sobra" });
});

test("turno pelo horário de Brasília em que abriu", () => {
  assert.equal(turnoDoCaixa("2026-12-25T13:40:00Z"), "Almoço");
  assert.equal(turnoDoCaixa("2026-12-25T21:02:00Z"), "Noite");
});
