import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
registerHooks({ resolve: (s, c, n) => n(/^\.{1,2}\/[\w/-]+$/.test(s) ? `${s}.ts` : s, c) });
const t = await import("../src/lib/ponto-tela.ts");
const core = await import("../src/lib/ponto-relatorio-core.ts");

const h = (s) => { const [a, b] = s.split(":").map(Number); return a * 60 + b; };
const horario = (_d, dow) => (dow === 0 ? null : { periodos: [[480, 720], [780, 960]], tolExtra: 5, tolFalta: 5, limExtra: 10, limFalta: 10 });
const montar = (dias, o = {}) => core.espelho({
  dias: Object.keys(dias), hoje: "2026-12-28", horarioDoDia: horario, folgas: new Set(), atestados: new Set(), fechados: new Set(),
  batidas: new Map(Object.entries(dias).map(([d, bs]) => [d, bs.map((b) => (typeof b === "string" ? { min: h(b) } : b))])), ...o,
});
const R = core.INCONSISTENCIAS_PADRAO;

test("mês: aberto, conferir, assinou, mudou, fora do ciclo", () => {
  const b = { valeFechar: true, acabou: true, fechado: true, resposta: null, mudou: false };
  assert.equal(t.estadoDoMes({ ...b, valeFechar: false }), null);
  assert.equal(t.estadoDoMes({ ...b, fechado: false, acabou: false }), "aberto");
  assert.equal(t.estadoDoMes({ ...b, fechado: false }), "conferir");
  assert.equal(t.estadoDoMes(b), "esperando");
  assert.equal(t.estadoDoMes({ ...b, resposta: "assinado" }), "assinou");
  assert.equal(t.estadoDoMes({ ...b, resposta: "discorda" }), "discorda");
  assert.equal(t.estadoDoMes({ ...b, resposta: "assinado", mudou: true }), "mudou");
  assert.deepEqual(["assinou", "esperando", "discorda", "mudou", "conferir", null].map(t.faltaAssinar), [false, true, true, true, false, false]);
});

test("batida esquecida vira lugar vazio; dia aberto não", () => {
  const { linhas } = montar({ "2026-12-16": ["07:32", "12:04", "13:02"], "2026-12-28": ["08:00"], "2026-12-17": ["08:00", { min: h("13:00"), desloc: 1 }, "16:00"] });
  assert.deepEqual(t.lugaresDoDia(linhas[0]).map((x) => [x.tipo, !!x.batida]), [["entrada", true], ["saída", true], ["entrada", true], ["saída", false]]);
  assert.equal(t.lugaresDoDia(linhas[1]).length, 1);
  assert.deepEqual(t.lugaresDoDia(linhas[2]).map((x) => !!x.batida), [true, false, true, true]);
});

test("situação: falta, batida faltando, atraso, justificativa, dia sem escala", () => {
  const { linhas } = montar({ "2026-12-14": [], "2026-12-15": ["08:22", "12:00", "13:00", "16:00"], "2026-12-16": ["08:00"], "2026-12-18": [], "2026-12-19": ["08:00", "12:00", "13:00", "17:10"], "2026-12-20": [] },
    { atestados: new Set(["2026-12-18"]), justificativas: new Map([["2026-12-18", "Férias"]]) });
  const s = linhas.map((l) => t.situacaoDaLinha(l, R));
  assert.equal(s[0].alerta, "Falta");
  assert.deepEqual([s[1].alerta, s[1].texto], [null, "Atraso de 22 min"]);
  assert.equal(s[2].alerta, "Batida faltando");
  assert.deepEqual([s[3].texto, s[3].justificado], ["Férias", true]);
  assert.equal(s[4].texto, "Extra acima de 10 min");
  assert.equal(s[5].texto, "Não trabalha");
});

test("semanas: título, totais e descanso perdido", () => {
  const { linhas, totais } = montar({ "2026-11-30": ["08:00", "12:00", "13:00", "16:00"], "2026-12-01": [], "2026-12-07": ["08:00", "12:00", "13:00", "17:00"] });
  const s = t.semanasDaTela(linhas);
  assert.deepEqual(s.map((x) => x.titulo), ["Semana de 30/11 a 01/12", "Semana de 07/12"]);
  assert.deepEqual(s.map((x) => [x.previsto, x.normais, x.extra, x.perdeDsr]), [[840, 420, 0, true], [420, 420, 60, false]]);
  assert.equal(s.reduce((a, x) => a + x.normais, 0), t.normaisDoMes(totais));
  assert.equal(t.extrasPorTipo(totais), "dia útil 1h00");
});

test("o que se faz com a batida", () => {
  const nomes = (b, tipo) => t.acoesDaBatida(b, tipo, "2026-12-15", "2026-12-17").map((x) => x.acao);
  assert.deepEqual(nomes({ min: 1, ignorada: true }, "entrada"), ["considerar"]);
  assert.deepEqual(nomes({ min: 1 }, "entrada"), ["ignorar", "avancar", "ontem", "amanha"]);
  assert.deepEqual(nomes({ min: 1, desloc: 1 }, "saída"), ["ignorar", "avancar", "voltar", "ontem", "amanha"]);
  assert.equal(t.acoesDaBatida({ min: 1 }, "entrada", "2026-12-15", "2026-12-17")[1].nome, "Contar como saída");
});

test("período com ano só quando não é deste ano", () => {
  assert.equal(t.rotuloPeriodo("2026-11-21", "2026-12-20", "2026-12-28"), "21/11 a 20/12");
  assert.equal(t.rotuloPeriodo("2025-11-21", "2025-12-20", "2026-12-28"), "21/11 a 20/12/2025");
});

test("as horas normais dos dias somam as da semana, com atraso e batida de poucos minutos", () => {
  // 15/12: entrou 22 min depois e saiu 3 min depois; os 3 min não viram hora normal.
  const { linhas } = montar({ "2026-12-14": ["08:00", "12:01", "13:00", "16:03"], "2026-12-15": ["08:22", "12:01", "13:00", "16:03"] });
  const [s] = t.semanasDaTela(linhas);
  assert.equal(t.normaisDoDia(linhas[1]), 398);
  assert.equal(linhas.reduce((a, l) => a + t.normaisDoDia(l), 0), s.normais);
});
