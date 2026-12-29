// Contas das telas do Financeiro (src/lib/financeiro-tela.ts).
// Rode: node --test scripts/financeiro-tela.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

const LIB = new URL("../src/lib/", import.meta.url).href;
registerHooks({ resolve: (s, c, n) => n(s.startsWith("@/lib/") ? `${LIB}${s.slice(6)}.ts` : s, c) });
const {
  comSinal, consumo, diaDaSemana, faturamentoDaSemana, fracao, fracaoDaMeta, gruposDoOrcamento, lerQuantidade,
  linhasDoOrcamento, mesCurto, mesPorExtenso, mesValido, outroMes, passouDoPrevisto, porcento, previstoDoMes, semanaEmTexto,
} = await import("../src/lib/financeiro-tela.ts");

const semNbsp = (t) => t.replace(/\u00a0/g, " ");

test("mês: valida, anda e vira o ano", () => {
  assert.equal(mesValido("2026-12"), true);
  for (const s of ["2026-13", "2026-00", "2026-1", "", undefined, "2026-12-01"]) assert.equal(mesValido(s), false);
  assert.equal(outroMes("2026-12", 1), "2027-01");
  assert.equal(outroMes("2026-01", -1), "2025-12");
  assert.equal(mesPorExtenso("2026-03"), "Março de 2026");
  assert.equal(mesCurto("2026-11", "2026-12-29"), "novembro");
  assert.equal(mesCurto("2025-11", "2026-12-29"), "novembro de 2025");
});

test("dia e semana por extenso", () => {
  assert.equal(diaDaSemana("2026-12-26"), "Sábado, 26/12");
  assert.equal(diaDaSemana("2026-12-28"), "Segunda, 28/12");
  assert.equal(semanaEmTexto("2026-12-14", "2026-12-20"), "14 a 20/12");
  assert.equal(semanaEmTexto("2026-12-28", "2027-01-03"), "28/12 a 03/01");
});

test("porcentagem e sinal: sem total não vira infinito; centavo perdido não ganha sinal", () => {
  assert.equal(fracao(10, 0), 0);
  assert.equal(porcento(fracao(31, 100)), "31,0%");
  assert.equal(semNbsp(comSinal(-10)), "− R$ 10,00");
  assert.equal(semNbsp(comSinal(10)), "R$ 10,00");
  assert.equal(semNbsp(comSinal(10, true)), "+ R$ 10,00");
  assert.equal(semNbsp(comSinal(-0.001, true)), "R$ 0,00");
});

test("orçamento: a venda do caixa entra no realizado mesmo sem categoria com campo", () => {
  const cats = [
    { id: "1", grupo: "Receita Bruta", nome: "Vendas no salão", tipo: "receita" },
    { id: "2", grupo: "CMV", nome: "Carnes", tipo: "cmv" },
    { id: "3", grupo: "Sócios", nome: "Retirada", tipo: "nao_operacional" },
  ];
  const dre = [
    { nome: "Faturamento do caixa", tipo: "receita", grupo: "Receita Bruta", total: 1000 },
    { nome: "Carnes", tipo: "cmv", grupo: "CMV", total: 300.004 },
    { nome: "Zerada", tipo: "cmv", grupo: "CMV", total: 0 },
  ];
  const l = linhasDoOrcamento(cats, new Map([["1", 900], ["2", 250], ["3", 500]]), dre);
  assert.equal(l.length, 4);
  assert.equal(l[3].semCampo, true);
  const g = gruposDoOrcamento(l, (x) => x.orcado);
  assert.deepEqual(g.map((x) => [x.nome, x.receita, x.previsto, x.realizado]), [["Receita Bruta", true, 900, 1000], ["CMV", false, 250, 300], ["Sócios", false, 500, 0]]);
  assert.deepEqual(previstoDoMes(l, (x) => x.orcado), { receita: 900, despesa: 250, resultado: 650 });
  assert.equal(passouDoPrevisto("cmv", 250, 300), true);
  assert.equal(passouDoPrevisto("cmv", 0, 300), false);
  assert.equal(passouDoPrevisto("receita", 900, 1000), false);
});

test("CMV: o que não dá para ler não vira zero", () => {
  assert.equal(lerQuantidade(""), 0);
  assert.equal(lerQuantidade("1,5"), 1.5);
  assert.equal(lerQuantidade("18"), 18);
  for (const t of ["abc", "1,2,3", "-4", "2 kg"]) assert.equal(lerQuantidade(t), null, t);
  assert.equal(consumo(10, "5", "20,00", "3"), 40);
});

test("CMV: meta de 1 a 100, digitado vence o automático e nunca soma os dois", () => {
  assert.equal(fracaoDaMeta("29,5"), 0.295);
  for (const t of ["0", "101", "x", "", undefined]) assert.equal(fracaoDaMeta(t), null);
  assert.equal(faturamentoDaSemana({ "a|dia": 100, "a|noite": 50 }, { "a|dia": "80,50", "b|dia": "10" }), 140.5);
  assert.equal(faturamentoDaSemana({ "a|dia": 100 }, { "a|dia": " " }), 100);
});
