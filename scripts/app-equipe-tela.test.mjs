import test from "node:test";
import assert from "node:assert/strict";
import { dataPorExtenso, fraseDoQueFalta, iniciais, motivoGarcomNegado, motivoValido, primeiroNome, resumoChecklists, separarPedidos } from "../src/lib/app-equipe-tela.ts";

test("nome, iniciais e data", () => {
  assert.equal(primeiroNome("  Fulana de Tal "), "Fulana");
  assert.equal(iniciais("Fulana de Tal"), "FT");
  assert.equal(iniciais("Fulana"), "F");
  assert.equal(iniciais(""), "");
  assert.equal(dataPorExtenso("2026-12-24"), "Quinta, 24 de dezembro");
  assert.equal(dataPorExtenso("2026-12-27"), "Domingo, 27 de dezembro");
});

const L = (id, feitos, total, concluida = false) => ({ id, nome: id, feitos, total, concluida, faltam: [] });
test("checklist: abrir a lista sem marcar nada não é ter começado", () => {
  const r = resumoChecklists([L("a", 20, 24), L("b", 0, 22), L("c", 24, 24, true), L("d", 24, 24), L("vazia", 0, 0)]);
  assert.deepEqual(r.andamento.map((x) => x.id), ["a", "d"]);
  assert.deepEqual(r.porComecar.map((x) => x.id), ["b"]);
  assert.equal(r.prontas, 1);
  assert.equal(r.total, 4);
});

test("checklist: o que falta sai pelo nome, obrigatório primeiro", () => {
  const f = (texto, obrigatorio = false) => ({ texto, obrigatorio });
  assert.equal(fraseDoQueFalta([]), "Tudo marcado. Falta só tocar em Concluir.");
  assert.equal(fraseDoQueFalta([f("Varrer o deck."), f("Lixo", true)]), "Falta: Lixo · Varrer o deck");
  assert.equal(fraseDoQueFalta([f("A"), f("B"), f("C"), f("D"), f("E", true)]), "Falta: E · A · B e mais 2");
  const longo = fraseDoQueFalta([f("Limpar as mesas, as cadeiras e o balcão com o produto azul do armário")]);
  assert.ok(longo.endsWith("…") && longo.length < 55, longo);
});

test("pedidos: a conferir, antigos e conferidos", () => {
  const agora = Date.UTC(2026, 11, 27, 15);
  const p = (id, x) => ({ id, conf_em: null, entrega: null, prazo_entrega: null, data: "2026-12-26", ...x });
  const r = separarPedidos([p("novo", {}), p("velho", { data: "2026-12-10" }), p("remarcado", { data: "2026-12-10", entrega: "2026-12-28" }), p("feito", { conf_em: "x" })], agora);
  assert.deepEqual(r.pendentes.map((x) => x.id), ["novo", "remarcado"]);
  assert.deepEqual(r.antigos.map((x) => x.id), ["velho"]);
  assert.deepEqual(r.conferidos.map((x) => x.id), ["feito"]);
});

test("modo garçom: cada recusa tem o motivo certo", () => {
  const agora = Date.UTC(2026, 11, 27), c = { faz_garcom: true, garcom_ate: null, temPin: true };
  assert.equal(motivoGarcomNegado(c, true, true, agora), null);
  assert.equal(motivoGarcomNegado({ ...c, temPin: false }, true, false, agora), null, "sem PIN criado segue como antes");
  assert.equal(motivoGarcomNegado(c, true, false, agora), "pin");
  assert.equal(motivoGarcomNegado(c, false, true, agora), "modulo");
  assert.equal(motivoGarcomNegado({ ...c, faz_garcom: false }, true, false, agora), "caixinha");
  assert.equal(motivoGarcomNegado({ ...c, garcom_ate: "2026-12-20T03:00:00Z" }, true, true, agora), "vencido");
  assert.equal(motivoGarcomNegado({ ...c, garcom_ate: "2026-12-28T03:00:00Z" }, true, true, agora), null);
  assert.equal(motivoValido("pin"), "pin");
  assert.equal(motivoValido("negado"), null);
  assert.equal(motivoValido("toString"), null);
});
