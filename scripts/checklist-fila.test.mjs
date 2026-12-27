import test from "node:test";
import assert from "node:assert/strict";
import { porNaFila, respostasNaFila, tirarDaFila } from "../src/lib/checklist-fila.ts";

const semSinal = (itemId, dados, dia = "2026-12-27") => ({ execucaoId: null, modeloId: "m1", dia, itemId, dados });

test("lista aberta sem sinal guarda a marca, e desmarcar troca a antiga", () => {
  let f = porNaFila([], semSinal("a", { feito: true }));
  f = porNaFila(f, semSinal("b", { valor: 4 }));
  f = porNaFila(f, semSinal("a", { feito: false }));
  assert.equal(f.length, 2);
  assert.deepEqual(respostasNaFila(f, { execucaoId: null, modeloId: "m1", dia: "2026-12-27" }), { b: { valor: 4 }, a: { feito: false } });
});

test("a mesma lista com e sem execução é uma só; outro dia e outra lista não", () => {
  const f = porNaFila([semSinal("a", { feito: true })], { ...semSinal("a", { feito: false }), execucaoId: "e1" });
  assert.equal(f.length, 1);
  assert.equal(porNaFila(f, semSinal("a", { feito: true }, "2026-12-28")).length, 2);
  assert.equal(porNaFila(f, { ...semSinal("a", { feito: true }), modeloId: "m2" }).length, 2);
});

test("campos diferentes do mesmo item convivem", () => {
  const f = porNaFila(porNaFila([], semSinal("a", { feito: true })), semSinal("a", { texto: "ok" }));
  assert.deepEqual(respostasNaFila(f, semSinal("x", {})).a, { feito: true, texto: "ok" });
});

test("marcação antiga, só com a execução, continua valendo", () => {
  const velha = { execucaoId: "e1", itemId: "a", dados: { feito: true } };
  assert.deepEqual(respostasNaFila([velha], { execucaoId: "e1", modeloId: "m1", dia: "2026-12-27" }), { a: { feito: true } });
  assert.deepEqual(respostasNaFila([velha], { execucaoId: "e2", modeloId: "m1", dia: "2026-12-27" }), {});
  assert.deepEqual(respostasNaFila([velha], { execucaoId: null, modeloId: undefined, dia: undefined }), {});
});

test("o que mudou enquanto subia não some", () => {
  const p = semSinal("a", { feito: true }), nova = semSinal("a", { feito: false }), outra = semSinal("b", { feito: true });
  const durante = porNaFila(porNaFila([p], nova), outra);
  assert.deepEqual(tirarDaFila(durante, [p]), [nova, outra]);
  assert.deepEqual(tirarDaFila([p, outra], [p]), [outra]);
});
