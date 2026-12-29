import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
registerHooks({ resolve: (s, c, n) => n(/^\.{1,2}\/[\w/-]+$/.test(s) ? `${s}.ts` : s, c) });
const T = await import("../src/lib/cupons-tela.ts");
const limpo = (x) => x.replace(/\u00a0/g, " ");
const c = (o = {}) => ({ id: "a", codigo: "TESTE", tipo: "percent", valor: 10, minimo: null, validade: null, max_usos: null, usos: 0, ativo: true, uma_vez_por_cliente: false, ...o });
const HOJE = "2026-12-29";

test("situação do cupom", () => {
  assert.equal(T.situacaoDoCupom(c(), HOJE), "valendo");
  assert.equal(T.situacaoDoCupom(c({ validade: HOJE }), HOJE), "valendo", "no último dia ainda vale");
  assert.equal(T.situacaoDoCupom(c({ validade: "2026-12-28" }), HOJE), "vencido");
  assert.equal(T.situacaoDoCupom(c({ max_usos: 30, usos: 30 }), HOJE), "esgotado");
  assert.equal(T.situacaoDoCupom(c({ ativo: false, validade: "2026-12-28" }), HOJE), "desativado");
});

test("frases do cupom", () => {
  assert.equal(T.descontoDoCupom(c({ valor: 12.5 })), "12,5% de desconto");
  assert.equal(limpo(T.descontoDoCupom(c({ tipo: "valor", valor: 15 }))), "R$ 15,00 de desconto");
  assert.equal(T.regraDoCupom(c()), "Sem mínimo");
  assert.equal(limpo(T.regraDoCupom(c({ minimo: 50, uma_vez_por_cliente: true }))), "Mínimo R$ 50,00, uma vez por cliente");
  assert.equal(T.regraDoCupom(c({ uma_vez_por_cliente: true })), "Uma vez por cliente");
  assert.match(T.validadeDoCupom(c({ validade: "2026-12-25" }), HOJE), /^Venceu em 25\/12/);
  assert.equal(T.validadeDoCupom(c(), HOJE), "Sem data para acabar");
});
