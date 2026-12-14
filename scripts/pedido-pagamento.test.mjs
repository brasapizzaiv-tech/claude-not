// Compra conferida × pagamento em dinheiro já feito (migration 0364): as contas
// sem banco. node --test scripts/pedido-pagamento.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { contaPrincipal, deOndeSaiu, folgaDoValor, ordenarPagamentos, totalDasContas, valorParecido, valorPorConta } from "../src/lib/pedido-pagamento.ts";

const item = (qtd, preco_unit, contaId, extra = {}) => ({ qtd, preco_unit, qtd_recebida: null, preco_recebido: null, contaId, ...extra });

test("valor por conta: o recebido vale mais que o pedido, item sem categoria vai para a conta padrão", () => {
  const m = valorPorConta([
    item(2, 10, "insumos"),
    item(5, 4, "insumos", { qtd_recebida: 4, preco_recebido: 5 }),
    item(1, 30, null),
    item(3, null, "limpeza"),
    item(1, 12, "limpeza", { qtd_recebida: 0 }),
  ], "padrao");
  assert.equal(m.get("insumos"), 40);
  assert.equal(m.get("padrao"), 30);
  assert.equal(m.get("limpeza"), 0);
  assert.equal(totalDasContas(m), 70);
  assert.equal(contaPrincipal(m), "insumos");
});

test("conta principal: a de maior valor; sem valor nenhum, nenhuma; conta sem categoria não ganha", () => {
  assert.equal(contaPrincipal(new Map([["a", 10], ["b", 10.01]])), "b");
  assert.equal(contaPrincipal(new Map([[null, 100], ["a", 1]])), "a");
  assert.equal(contaPrincipal(new Map([["a", 0]])), null);
  assert.equal(contaPrincipal(new Map()), null);
  assert.equal(totalDasContas(new Map([["a", 0.1], ["b", 0.2]])), 0.3);
});

test("pagamentos: o de valor igual primeiro, depois o mais perto no valor e, no empate, na data", () => {
  const p = (id, valor, data, origem = "cofre") => ({ id, descricao: id, valor, data, origem });
  const r = ordenarPagamentos([p("longe", 180, "2026-12-07"), p("perto-velho", 170, "2026-11-20"), p("igual-depois", 168, "2026-12-12"), p("perto-novo", 166, "2026-12-08", "caixa"), p("igual-no-dia", "168.00", "2026-12-07")], { total: 168, dia: "2026-12-07" });
  assert.deepEqual(r.map((x) => x.id), ["igual-no-dia", "igual-depois", "perto-novo", "perto-velho", "longe"]);
  assert.equal(r[0].igual, true);
  assert.equal(r[0].valor, 168);
  assert.equal(r[1].dias, 5);
  assert.equal(r[2].diferenca, -2);
  assert.equal(r[2].igual, false);
  assert.equal(r[4].diferenca, 12);
});

test("valor parecido: até R$ 5 ou 5% de diferença, o que for maior", () => {
  assert.equal(folgaDoValor(26), 5);
  assert.equal(folgaDoValor(168), 8.4);
  assert.equal(valorParecido(168, 168), true);
  assert.equal(valorParecido(176.4, 168), true);
  assert.equal(valorParecido(176.5, 168), false);
  assert.equal(valorParecido(1050, 1000), true);
  assert.equal(valorParecido(1051, 1000), false);
  assert.equal(valorParecido(31, 26), true);
  assert.equal(valorParecido(20, 26), false);
});

test("de onde saiu", () => {
  assert.equal(deOndeSaiu("cofre"), "cofre");
  assert.equal(deOndeSaiu("caixa"), "caixa");
});
