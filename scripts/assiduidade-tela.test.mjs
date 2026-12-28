import test from "node:test";
import assert from "node:assert/strict";
const t = await import("../src/lib/assiduidade-tela.ts");

test("mês em andamento não conta como ganho", () => {
  assert.equal(t.estadoDoMes(true, false), "aberto");
  assert.equal(t.estadoDoMes(true, true), "ganhou");
  assert.equal(t.estadoDoMes(false, false), "perdeu");
  assert.equal(t.estadoDoMes(null, true), null);
  assert.equal(t.aReceber(["ganhou", "ganhou", "aberto"], 100), 200);
  assert.equal(t.aReceber([null, "perdeu", null], 100), 0);
});

test("total: o que falta lançar; tudo lançado, o que foi pago", () => {
  const gente = [{ id: "a", receber: 200 }, { id: "b", receber: 0 }, { id: "c", receber: 100 }];
  assert.deepEqual(t.totalDoTrimestre(gente, []), { valor: 300, pessoas: 2, lancado: false });
  const a = { colaborador_id: "a", meses: 2, valor: 200, segunda: "2027-01-04" }, c = { colaborador_id: "c", meses: 1, valor: "100.00", segunda: "2027-01-04" };
  assert.deepEqual(t.totalDoTrimestre(gente, [a]), { valor: 100, pessoas: 1, lancado: false });
  assert.deepEqual(t.totalDoTrimestre(gente, [a, c]), { valor: 300, pessoas: 2, lancado: true });
  assert.deepEqual(t.totalDoTrimestre([], []), { valor: 0, pessoas: 0, lancado: false });
});
