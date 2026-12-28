import test from "node:test";
import assert from "node:assert/strict";
import { FILA_SEM_DONO, chaveDaFila, filasDosOutros, lerTextoDaFila, porNaFila, respostasNaFila, textoDaFila, tirarDaFila } from "../src/lib/checklist-fila.ts";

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

test("cada pessoa tem a sua fila, e a dos outros só é contada", () => {
  const de = (nome, n) => textoDaFila(nome, Array.from({ length: n }, (_, i) => semSinal(`i${i}`, { feito: true })));
  const guardado = [[chaveDaFila("p1"), de("Pedro", 2)], [chaveDaFila("p2"), de("João", 1)], [chaveDaFila("p3"), de("Ana", 0)], ["outra_coisa", "x"], [FILA_SEM_DONO, "[]"]];
  assert.deepEqual(filasDosOutros(guardado, "p2"), [{ nome: "Pedro", quantas: 2 }]);
  assert.deepEqual(filasDosOutros(guardado, "p1"), [{ nome: "João", quantas: 1 }]);
  assert.equal(lerTextoDaFila(guardado[0][1]).fila.length, 2);
});

test("lê a fila antiga (só a lista) e não quebra com texto estragado", () => {
  const p = semSinal("a", { feito: true });
  assert.deepEqual(lerTextoDaFila(JSON.stringify([p])), { nome: "", fila: [p] });
  for (const ruim of [null, "", "{", "null", '{"fila":3}', "7"]) assert.deepEqual(lerTextoDaFila(ruim), { nome: "", fila: [] });
});
