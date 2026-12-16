// Testes da escala de folgas (src/lib/escala-folgas-core.ts).
// Rode: node --test scripts/escala-folgas.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { celulaDoDia, diasTrabalhados, faltaFolga } from "../src/lib/escala-folgas-core.ts";

const H = { periodos: [[450, 720], [780, 960]], tolExtra: 5, tolFalta: 5, limExtra: 10, limFalta: 10 };
const base = { dia: "2027-01-07", dow: 4, horario: H, folgaMarcada: false, feriado: false };
// Semana de 04/01 a 10/01/2027: segunda a sábado com horário, domingo sem.
const semana = (folgas = [], extra = {}) => ["04", "05", "06", "07", "08", "09", "10"].map((d, i) => {
  const dow = (i + 1) % 7;
  return celulaDoDia({ dia: `2027-01-${d}`, dow, horario: dow === 0 ? null : H, folgaMarcada: folgas.includes(`2027-01-${d}`), feriado: false, ...extra });
});

test("dia normal mostra a entrada; folga marcada, feriado e dia sem horário", () => {
  assert.deepEqual(celulaDoDia(base), { dia: "2027-01-07", dow: 4, tipo: "trabalha", rotulo: "07:30" });
  assert.equal(celulaDoDia({ ...base, folgaMarcada: true }).tipo, "folga");
  assert.equal(celulaDoDia({ ...base, feriado: true }).tipo, "feriado");
  assert.equal(celulaDoDia({ ...base, horario: null }).tipo, "sem");
  assert.equal(celulaDoDia({ ...base, horario: null, feriado: true }).tipo, "sem");
});

test("folga marcada em feriado continua podendo ser tirada", () => {
  assert.equal(celulaDoDia({ ...base, folgaMarcada: true, feriado: true }).tipo, "folga");
});

test("férias e folga pedida mandam no dia", () => {
  assert.deepEqual([celulaDoDia({ ...base, folgaMarcada: true, ausencia: "Férias" })].map((c) => [c.tipo, c.rotulo]), [["ausente", "Férias"]]);
  assert.equal(celulaDoDia({ ...base, folgaPedida: true }).rotulo, "Pediu folga");
});

test("antes da admissão e depois da saída não tem nada pra marcar", () => {
  assert.equal(celulaDoDia({ ...base, admissao: "2027-01-08" }).tipo, "sem");
  assert.equal(celulaDoDia({ ...base, admissao: "2027-01-07" }).tipo, "trabalha");
  assert.equal(celulaDoDia({ ...base, desligamento: "2027-01-06" }).tipo, "sem");
});

test("compensado e neutro não são dia de trabalho", () => {
  assert.equal(celulaDoDia({ ...base, horario: { ...H, compensado: true } }).tipo, "sem");
  assert.equal(celulaDoDia({ ...base, horario: { ...H, neutro: true } }).tipo, "sem");
});

test("seis dias na semana = falta folga; com uma marcada, não falta", () => {
  assert.equal(diasTrabalhados(semana()), 6);
  assert.equal(faltaFolga(semana()), true);
  assert.equal(faltaFolga(semana(["2027-01-07"])), false);
  assert.equal(faltaFolga(semana([], { ausencia: "Férias" })), false);
});
