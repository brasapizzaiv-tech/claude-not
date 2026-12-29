import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
registerHooks({ resolve: (s, c, n) => n(/^\.{1,2}\/[\w/-]+$/.test(s) ? `${s}.ts` : s, c) });
const T = await import("../src/lib/entregadores-tela.ts");
const limpo = (x) => (Array.isArray(x) ? x.map(limpo) : x.replace(/\u00a0/g, " "));
const v = (o = {}) => ({ dia: true, noite: true, fixoDia: 60, fixoNoite: 50, valorTele: null, gratisIncluidas: 10, gratisExtra: 3, ...o });

test("quanto ganha, na lista", () => {
  assert.equal(limpo(T.ganhaEmResumo(v())), "R$ 60,00 no almoço, R$ 50,00 à noite");
  assert.equal(limpo(T.ganhaEmResumo(v({ dia: false }))), "R$ 50,00 à noite", "o fixo do turno que não trabalha não conta");
  assert.equal(T.ganhaEmResumo(v({ fixoDia: 0, fixoNoite: null })), "Só por tele", "fixo zero é sem fixo");
  assert.equal(T.turnosEmTexto(true, true), "Almoço e noite");
  assert.equal(T.turnosEmTexto(false, false), "");
});

test("a regra em frases segue a conta do acerto", () => {
  assert.deepEqual(limpo(T.regraEmFrases(v())), [
    "No almoço, os R$ 60,00 cobrem 10 teles grátis. Da 11ª em diante, R$ 3,00 cada. Tele cobrada paga o valor da área e não entra nessa conta.",
    "À noite, R$ 50,00 mais o valor da área de cada tele.",
  ]);
  assert.deepEqual(limpo(T.regraEmFrases(v({ noite: false, gratisIncluidas: null, valorTele: 5 }))), [
    "No almoço, R$ 60,00 mais o valor da área de cada tele.", "Fora do turno dele, só o valor da área.", "Tele sem área paga R$ 5,00.",
  ]);
  assert.match(limpo(T.regraEmFrases(v({ fixoDia: null, gratisIncluidas: 1 }))[0]), /^No almoço, não tem fixo, e não ganha por 1 tele grátis\. Da 2ª/);
  assert.equal(T.regraEmFrases(v({ dia: false, fixoNoite: null }))[0], "À noite, só o valor da área de cada tele.");
});

test("visto no app: até 3 minutos é agora", () => {
  const agora = Date.parse("2026-12-29T15:00:00-03:00");
  assert.deepEqual(T.vistoEm("2026-12-29T14:57:00-03:00", agora), { agora: true, texto: "No app agora" });
  assert.deepEqual(T.vistoEm("2026-12-29T13:42:00-03:00", agora), { agora: false, texto: "Visto hoje, 13h42" });
  assert.equal(T.vistoEm("2026-12-26T23:30:00-03:00", agora).texto, "Visto em 26/12");
  assert.equal(T.vistoEm(null, agora).texto, "Sem localização ainda");
});

test("teles e fechamento em palavras", () => {
  assert.equal(T.comoForam(6, 8), "6 grátis, 8 cobradas");
  assert.equal(T.comoForam(0, 1), "1 cobrada");
  assert.equal(limpo(T.diferencaEmTexto(-10)), "Faltam R$ 10,00");
  assert.equal(limpo(T.diferencaEmTexto(5)), "Sobram R$ 5,00");
  assert.equal(T.resultadoDoFechamento(0, 0), "Bateu");
  assert.equal(limpo(T.resultadoDoFechamento(-5, 2)), "Faltou R$ 5,00 em dinheiro, sobrou R$ 2,00 na maquininha");
});
