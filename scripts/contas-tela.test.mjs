import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

const LIB = new URL("../src/lib/", import.meta.url).href;
registerHooks({ resolve: (s, c, n) => n(s.startsWith("@/lib/") ? `${LIB}${s.slice(6)}.ts` : s, c) });
const { buscarContas, cortarEmPartes, dataDoBotao, enderecoContas, quantosFiltros, gruposAbertas, gruposPorDia, numerosDoTopo, ordenarContas, quandoVenceu, rotuloDia } = await import("../src/lib/contas-tela.ts");
const { agruparContas } = await import("../src/lib/contas-agrupar.ts");

const HOJE = "2026-12-24"; // quinta
let n = 0;
const conta = (vencimento, valor, mais = {}) => ({ id: `c${++n}`, descricao: `Conta ${n}`, valor, vencimento, pago: false, pago_em: null, origem: "manual", dre_categorias: null, fornecedores: null, ...mais });

test("os três números: vencidas, hoje e a semana (hoje até domingo)", () => {
  const l = [conta("2026-12-23", 10.1), conta("2026-12-01", 20.2), conta(HOJE, 5), conta("2026-12-27", 7), conta("2026-12-28", 100), conta(null, 50), conta(HOJE, 999, { pago: true })];
  assert.deepEqual(numerosDoTopo(l, HOJE), { vencidas: { total: 30.3, quantas: 2 }, hoje: { total: 5, quantas: 1 }, semana: { total: 12, quantas: 2 } });
});
test("domingo é o último dia da semana", () => {
  assert.equal(numerosDoTopo([conta("2026-12-27", 1), conta("2026-12-28", 2)], "2026-12-27").semana.total, 1);
});
test("rótulo do dia, e o ano quando não é o de hoje", () => {
  assert.equal(rotuloDia(HOJE, HOJE), "Hoje, quinta 24/12");
  assert.equal(rotuloDia("2026-12-25", HOJE), "Amanhã, sexta 25/12");
  assert.equal(rotuloDia("2026-12-26", HOJE), "Sábado 26/12");
  assert.equal(rotuloDia("2027-01-02", HOJE), "Sábado 02/01/2027");
  assert.equal(rotuloDia("2026-12-31", "2027-01-01"), "Ontem, quinta 31/12/2026");
});
test("há quanto tempo venceu, e a data do botão", () => {
  assert.deepEqual([quandoVenceu("2026-12-23", HOJE), quandoVenceu("2026-12-19", HOJE), quandoVenceu("2026-10-05", HOJE), quandoVenceu("2025-10-05", HOJE)], ["venceu ontem", "venceu há 5 dias", "venceu 05/10", "venceu 05/10/2025"]);
  assert.deepEqual([dataDoBotao(HOJE, HOJE), dataDoBotao("2026-12-23", HOJE), dataDoBotao("2026-12-20", HOJE)], ["hoje, 24/12", "ontem, 23/12", "20/12/2026"]);
});
test("abertas: vencidas juntas, dia a dia, sem vencimento no fim; a semana aparece uma vez", () => {
  const g = gruposAbertas([conta(null, 1), conta("2026-12-29", 4), conta("2026-12-28", 3), conta(HOJE, 2), conta("2026-12-20", 9), conta("2026-12-10", 8)], HOJE, "");
  assert.deepEqual(g.map((x) => [x.titulo, x.total]), [["Vencidas", 17], ["Hoje, quinta 24/12", 2], ["Segunda 28/12", 3], ["Terça 29/12", 4], ["Sem vencimento", 1]]);
  assert.deepEqual(g.map((x) => x.semana ?? null), [null, { texto: "Esta semana, 21/12 a 27/12", total: 2 }, { texto: "Próxima semana, 28/12 a 03/01/2027", total: 7 }, null, null]);
  assert.equal(g[0].contas[0].vencimento, "2026-12-10"); // a mais atrasada primeiro
});
test("pagas pelo dia do pagamento e todas pelo vencimento, mais novas primeiro", () => {
  const l = [conta("2026-11-01", 1, { pago: true, pago_em: "2026-12-20" }), conta("2026-12-30", 2, { pago: true, pago_em: "2026-12-24" }), conta("2026-10-01", 3, { pago: true, pago_em: null })];
  assert.deepEqual(gruposPorDia(l, "pagas", HOJE, "").map((g) => g.titulo), ["Hoje, quinta 24/12", "Domingo 20/12", "Sem data de pagamento"]);
  assert.deepEqual(gruposPorDia(l, "todas", HOJE, "").map((g) => g.total), [2, 1, 3]);
});
test("partes: corta em dia inteiro e diz quantas faltam", () => {
  const l = [conta("2026-12-03", 1), conta("2026-12-02", 1), conta("2026-12-02", 1), conta("2026-12-02", 1), conta("2026-12-01", 1)];
  const r = cortarEmPartes(gruposPorDia(l, "todas", HOJE, ""), 2);
  assert.deepEqual([r.grupos.map((g) => g.contas.length), r.faltam], [[1, 3], 1]);
  assert.equal(cortarEmPartes(gruposPorDia(l, "todas", HOJE, ""), 50).faltam, 0);
});
test("busca sem acento e pelo valor, inclusive nas outras partes do boleto", () => {
  const l = agruparContas([
    conta(HOJE, 100, { nota_id: "n1", origem: "nota", descricao: "Laticínios Colina", dre_categorias: { nome: "Queijos" } }),
    conta(HOJE, 1.8, { nota_id: "n1", origem: "nota", ajuste: true, dre_categorias: { nome: "Despesas Bancárias" } }),
    conta(HOJE, 1250, { descricao: "Aluguel" }),
  ]);
  assert.deepEqual([buscarContas(l, "laticinios").length, buscarContas(l, "bancarias").length, buscarContas(l, "101,80").length, buscarContas(l, "1.250,00")[0].descricao, buscarContas(l, "zz").length, buscarContas(l, " ").length], [1, 1, 1, "Aluguel", 0, 2]);
});
test("ordem dentro do dia não mexe na lista original", () => {
  const l = [conta(HOJE, 5, { descricao: "Zebra" }), conta(HOJE, 50, { descricao: "Água" })];
  assert.deepEqual([ordenarContas(l, "nome")[0].descricao, ordenarContas(l, "valor")[0].valor, ordenarContas(l, "valor-desc")[0].valor, l[0].descricao], ["Água", 5, 50, "Zebra"]);
});
test("filtros: de e até contam uma vez; o endereço leva só o que está ligado", () => {
  assert.equal(quantosFiltros({ vde: "2026-12-01", vate: "2026-12-31", cat: "x" }, "valor-desc"), 3);
  assert.equal(quantosFiltros({}, ""), 0);
  assert.equal(enderecoContas({ situacao: "aberto" }), "/financeiro/contas");
  assert.equal(enderecoContas({ situacao: "aberto", filtros: { banco: "Sicoob", pde: "2026-12-01" }, ver: "hoje" }), "/financeiro/contas?banco=Sicoob&ver=hoje");
  assert.equal(enderecoContas({ situacao: "pagas", filtros: { pde: "2026-12-01" }, ver: "hoje", ordem: "nome", q: " gás ", partes: 2 }), "/financeiro/contas?status=pagas&pde=2026-12-01&ordem=nome&q=g%C3%A1s&partes=2");
});
