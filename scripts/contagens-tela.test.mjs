import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
registerHooks({ resolve: (s, c, n) => n(/^\.{1,2}\/[\w/-]+$/.test(s) ? `${s}.ts` : s, c) });
const T = await import("../src/lib/contagens-tela.ts");

const linha = (o = {}) => ({ id: "a", nome: "Contagem", data: "2026-12-28", finalizada: false, secoes: 0, pessoas: 0, contados: 0, total: 200, ...o });

test("contagem: situação e quanto já contou", () => {
  assert.equal(T.faseDaContagem(linha()), "nova");
  assert.equal(T.faseDaContagem(linha({ contados: 5 })), "contando");
  assert.equal(T.faseDaContagem(linha({ contados: 200 })), "finalizar");
  assert.equal(T.faseDaContagem(linha({ finalizada: true })), "finalizada");
  assert.equal(T.pctContado(linha({ contados: 199 })), 99, "100% só com tudo contado");
  assert.equal(T.pctContado(linha({ contados: 1, total: 0 })), 0);
  assert.equal(T.detalheDaLinha(linha({ secoes: 1, pessoas: 2 })), "1 seção, 2 pessoas");
  assert.equal(T.detalheDaLinha(linha()), "Todos os produtos (200)");
  assert.equal(T.detalheDaLinha(linha({ finalizada: true, contados: 79 })), "79 produtos");
});

test("contagem: número digitado e conta de cabeça", () => {
  const l = T.lerContado;
  assert.equal(l("7,5"), 7.5);
  assert.equal(l("2.5"), 2.5);
  assert.equal(l("12+8"), 20);
  assert.equal(l("3 x 12 + 1,5"), 37.5);
  assert.equal(l("10÷4"), 2.5);
  assert.equal(l("0"), 0);
  assert.equal(l("012"), 12);
  assert.equal(l("1,05"), 1.05);
  assert.equal(l("0,05+0,10"), 0.15);
  for (const ruim of ["", "  ", "12+", "abc", "3-5", "1/0", "(2"]) assert.equal(l(ruim), null, `"${ruim}" não é número contado`);
});

test("ponto de milhar: vale no que se conta por unidade, não no que é pesado", () => {
  const l = T.lerContado;
  for (const u of ["un", "cx", "pct", "fardo", "bandeja", " UN "]) assert.equal(l("1.200", u), 1200, u);
  for (const u of ["kg", "KG", "L", "litro", "", undefined]) assert.equal(l("1.200", u), 1.2, String(u));
  assert.equal(l("12.500", "un"), 12500);
  assert.equal(l("1.200.000", "un"), 1200000);
  assert.equal(l("1.200+300", "un"), 1500);
  assert.equal(l("1.200+1.300", "un"), 2500);
  assert.equal(l("3x1.000", "un"), 3000);
  assert.equal(l("1.234,5"), 1234.5, "com ponto e vírgula só pode ser milhar, até em kg");
  assert.equal(l("1.200,5", "un"), 1200.5);
  assert.equal(l("2.5", "un"), 2.5, "meia unidade continua valendo");
  assert.equal(l("2.50", "un"), 2.5);
  assert.equal(l("0.500", "un"), 0.5);
  assert.equal(l("1,200", "un"), 1.2, "vírgula é sempre decimal");
  assert.equal(l("1200", "un"), 1200);
  const m = T.mudancasDaContagem([{ id: "a", simNao: false, unidade: "un" }, { id: "b", simNao: false, unidade: "kg" }], { a: R("1.200"), b: R("1.200") }, new Map());
  assert.deepEqual(m.gravar.map((g) => g.qtd_estoque), [1200, 1.2]);
});

const S = (qtd, o = {}) => ({ qtd, parcelas: [], precisa: null, ...o }), R = (texto, precisa = null) => ({ texto, precisa });

test("contagem: grava só o que mudou nesta tela", () => {
  const prods = ["a", "b", "c", "d", "e"].map((id) => ({ id, simNao: false }));
  const base = new Map([["a", S(10)], ["b", S(5)], ["c", S(7)]]);
  const m = T.mudancasDaContagem(prods, { a: R("10"), b: R("6"), c: R(""), d: R("3,5"), e: R("12+") }, base);
  assert.deepEqual(m.gravar.map((g) => [g.produto_id, g.qtd_estoque]), [["b", 6], ["d", 3.5]]);
  assert.deepEqual(m.apagar, ["c"]);
  assert.deepEqual(m.zerarSeFaltar, []);
  const depois = T.basePosSalvar(base, m);
  assert.deepEqual([...depois.keys()].sort(), ["a", "b", "d"]);
  assert.equal(T.temMudanca(T.mudancasDaContagem(prods.slice(0, 2), { a: R("10"), b: R("6") }, depois)), false, "gravado de novo não manda nada");
});

test("contagem: o detalhe por local só vale com o mesmo total", () => {
  const ps = [{ qtd: 12, onde: "congelado" }, { qtd: 6, onde: "resfriado" }], prods = [{ id: "a", simNao: false }];
  assert.equal(T.ondeEsta(ps), "Congelado 12, resfriado 6");
  assert.equal(T.ondeEsta([{ qtd: 2, onde: null, etiqueta_numero: 128 }]), "Sem local 2, etiqueta 128");
  const base = new Map([["a", S(20, { parcelas: ps })]]);
  assert.deepEqual(T.mudancasDaContagem(prods, { a: R("18") }, base).gravar[0].parcelas, ps);
  assert.equal(T.mudancasDaContagem(prods, { a: R("19") }, base).gravar[0].parcelas, null);
});

test("contagem: tem ou precisa, e o que ficou em branco", () => {
  const prods = [{ id: "a", simNao: true }, { id: "b", simNao: true }, { id: "c", simNao: false }];
  const m = T.mudancasDaContagem(prods, { a: R("", true) }, new Map(), true);
  assert.deepEqual(m.gravar.map((g) => [g.produto_id, g.precisa_comprar, g.qtd_estoque]), [["a", true, 0]]);
  assert.deepEqual(m.zerarSeFaltar, ["b", "c"]);
  assert.equal(T.mudancasDaContagem(prods, { a: R("", true) }, new Map([["a", S(0, { precisa: true })]])).gravar.length, 0);
});

test("contagem: pergunta do número que não podia ter", () => {
  assert.equal(T.perguntaDoSuspeito({ ultima_qtd: 30, comprado: 0 }, 300), "Na última tinha 30. São 300 mesmo?");
  assert.equal(T.perguntaDoSuspeito({ ultima_qtd: 30, comprado: 12.5 }, 300), "Na última tinha 30 e chegaram 12,5. São 300 mesmo?");
});

test("agendamento: quando e quem", () => {
  const q = (o) => T.quandoAgenda({ frequencia: "semanal", dia_semana: 1, hora: 8, minuto: 0, ...o });
  assert.equal(q({}), "Segunda, às 8h");
  assert.equal(q({ frequencia: "diario", dia_semana: null, minuto: 30 }), "Todo dia, às 8h30");
  assert.equal(q({ frequencia: "quinzenal", dia_semana: 6 }), "Sábado, a cada 15 dias, às 8h");
  assert.equal(q({ dia_semana: 0 }), "Domingo, às 8h");
  assert.equal(T.quemAgenda({ modo: "personalizado", divisao: [{}] }), "1 seção escolhida");
});

test("consumo: para quanto dá e filtros", () => {
  const d = (estoque, media) => T.daPara({ estoque, media });
  assert.deepEqual(d(18, 42), { texto: "3 dias", curto: true });
  assert.deepEqual(d(1, 42), { texto: "1 dia", curto: true });
  assert.deepEqual(d(0, 42), { texto: "Acabou", curto: true });
  assert.deepEqual(d(14, 10), { texto: "1,4 semana", curto: false });
  assert.deepEqual(d(25, 10), { texto: "2,5 semanas", curto: false });
  assert.equal(d(500, 10).texto, "mais de 10 semanas");
  assert.equal(d(5, null), null);
  assert.equal(d(5, 0), null);
  const l = (nome, estoque, media, aConferir = []) => ({ nome, estoque, media, categoria: "Frios", aConferir });
  const lista = [l("Pão", 1, 10), l("Queijo", 50, 10), l("Luva", 6, null, [{}])];
  assert.deepEqual(T.filtrarConsumo(lista, "acaba", "", "").map((x) => x.nome), ["Pão"]);
  assert.deepEqual(T.filtrarConsumo(lista, "conferir", "", "").map((x) => x.nome), ["Luva"]);
  assert.deepEqual(T.filtrarConsumo(lista, "todos", "pao", "Frios").map((x) => x.nome), ["Pão"]);
});
