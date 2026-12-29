// Contas das telas de histórico do caixa (src/lib/caixa-historico.ts).
// Rode: node --test scripts/caixa-historico.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

const LIB = new URL("../src/lib/", import.meta.url).href;
registerHooks({ resolve: (s, c, n) => n(s.startsWith("@/lib/") ? `${LIB}${s.slice(6)}.ts` : /^\.\/[\w-]+$/.test(s) ? `${s}.ts` : s, c) });
const {
  comandasPagas, diaSP, diaValido, finalDoCartao, frasePeriodo, gaveta, horaCurta, nomeDoCartao, periodosProntos,
  quandoCurto, situacaoDoTef, situacaoDoVale, somaDias, somarCaixas, somarPor, telefoneBR,
} = await import("../src/lib/caixa-historico.ts");

test("dia e hora de Brasília, mesmo depois das 21h", () => {
  assert.equal(diaSP("2026-12-27T01:48:00Z"), "2026-12-26");
  assert.equal(horaCurta("2026-12-27T01:48:00Z"), "22h48");
  assert.equal(quandoCurto("2026-12-27T00:14:00Z"), "26/12, 21h14");
  assert.equal(somaDias("2026-12-31", 1), "2027-01-01");
  assert.equal(diaValido("2026-12-31"), true);
  for (const d of ["2026-13-01", "2026-12-32", "", undefined, "x"]) assert.equal(diaValido(d), false);
});

test("períodos prontos, inclusive na virada do ano", () => {
  const p = periodosProntos("2027-01-03", "2026-09-01");
  assert.deepEqual([p.passado.de, p.passado.ate], ["2026-12-01", "2026-12-31"]);
  assert.deepEqual([p.catorze.de, p.catorze.ate], ["2026-12-21", "2027-01-03"]);
  assert.equal(p.mes.de, "2027-01-01");
  assert.equal(frasePeriodo("2026-12-21", "2027-01-03", Object.values(p)), "em 14 dias");
  assert.equal(frasePeriodo("2026-12-01", "2026-12-10", Object.values(p)), "de 01/12 a 10/12");
  assert.equal(frasePeriodo("2026-12-05", "2026-12-05", Object.values(p)), "em 05/12");
});

test("telefone", () => {
  assert.equal(telefoneBR("51900000001"), "(51) 90000-0001");
  assert.equal(telefoneBR("+55 51 90000-0001"), "(51) 90000-0001");
  assert.equal(telefoneBR("5130000001"), "(51) 3000-0001");
  assert.equal(telefoneBR("ramal 12"), "ramal 12");
  assert.equal(telefoneBR(null), "");
});

const mov = (caixa_id, tipo, forma_pagamento, valor, comandas = []) => ({ caixa_id, tipo, forma_pagamento, valor, comanda_id: null, comanda_ids: comandas });
test("soma do caixa: por forma, sem repetir comanda, 10% uma vez", () => {
  const movs = [
    mov("a", "venda", "Dinheiro", "100.10", ["1"]), mov("a", "venda", "Pix", 50.2, ["1", "2"]), mov("a", "venda", "Crédito", 80),
    mov("a", "venda", "Vale", 7), mov("a", "sangria", "Dinheiro", 45), mov("a", "suprimento", "Dinheiro", 30), mov("a", "cortesia", "Cortesia", 99, ["9"]),
    mov("b", "venda", "Dinheiro", 10, ["3"]),
  ];
  const tipo = (f) => ({ Dinheiro: "dinheiro", Pix: "pix", "Crédito": "credito" })[f] ?? "outro";
  const s = somarCaixas([{ id: "a", aberto_em: "2026-12-26T21:05:00Z", quebra: 0 }, { id: "c", aberto_em: "2026-12-26T13:52:00Z", quebra: null }], movs, new Map([["1", 9.1], ["2", 4]]), tipo);
  assert.deepEqual(s.get("a"), { dia: "2026-12-26", turno: "Noite", vendas: 237.3, dinheiro: 100.1, cartao: 80, pix: 50.2, outros: 7, servico: 13.1, comandas: 2, sangrias: 45, suprimentos: 30 });
  assert.equal(s.get("c").turno, "Almoço");
  assert.equal(s.get("c").vendas, 0);
  assert.deepEqual(comandasPagas(movs), ["1", "2", "3"]);
});

test("gaveta: bateu, faltou, sobrou, sem contagem e aberto", () => {
  assert.deepEqual(gaveta({ fechado: true, contado: 10, diferenca: 0.001 }), { nome: "Bateu", valor: 0 });
  assert.deepEqual(gaveta({ fechado: true, contado: 10, diferenca: -12 }), { nome: "Faltou", valor: 12 });
  assert.deepEqual(gaveta({ fechado: true, contado: 10, diferenca: 5 }), { nome: "Sobrou", valor: 5 });
  assert.equal(gaveta({ fechado: true, contado: null, diferenca: 0 }).nome, "Sem contagem");
  assert.equal(gaveta({ fechado: false, contado: null, diferenca: 0 }).nome, "Aberto");
});

test("cartão: um nome só para cada bandeira", () => {
  for (const b of ["VISA", "Visa", "visa "]) assert.equal(nomeDoCartao({ bandeira: b, tipo: "credito" }), "Visa crédito");
  assert.equal(nomeDoCartao({ bandeira: "MASTERCARD DEB", tipo: "debito" }), "Mastercard débito");
  assert.equal(nomeDoCartao({ bandeira: "Ticket", tipo: "voucher", parcelas: 1 }), "Ticket vale");
  assert.equal(nomeDoCartao({ bandeira: "Elo", tipo: "credito", parcelas: 3 }), "Elo crédito em 3x");
  assert.equal(nomeDoCartao({ bandeira: null, tipo: "pix" }), "Pix no pinpad");
  assert.equal(nomeDoCartao({ bandeira: null, tipo: null }), "Cartão");
  assert.equal(finalDoCartao("123456******0001"), "final 0001");
  assert.equal(finalDoCartao(null), "");
});

test("situação do cartão: a deduzida fica a conferir", () => {
  assert.equal(situacaoDoTef({ status: "desfeita", mensagem: "A CONFERIR no extrato" }), "aConferir");
  assert.equal(situacaoDoTef({ status: "desfeita", mensagem: "o CNF não chegou e o agente não tem mais a venda" }), "aConferir");
  assert.equal(situacaoDoTef({ status: "desfeita", mensagem: null }), "desfeito");
  assert.deepEqual(["confirmada", "negada", "cancelada", "aprovada", "erro"].map((status) => situacaoDoTef({ status, mensagem: null })), ["aprovado", "recusado", "cancelado", "semConfirmar", "erro"]);
  assert.deepEqual(somarPor([{ b: "x", valor: 0.1 }, { b: "x", valor: 0.2 }, { b: "", valor: 5 }], (l) => l.b), [{ nome: "Sem nome", n: 1, valor: 5 }, { nome: "x", n: 2, valor: 0.3 }]);
});

test("situação do vale", () => {
  const v = { status: "ativo", item: null, usado: false, saldo: 50, validade: "2026-12-29" };
  assert.equal(situacaoDoVale(v, "2026-12-29"), "valendo");
  assert.equal(situacaoDoVale(v, "2026-12-30"), "vencido");
  assert.equal(situacaoDoVale({ ...v, saldo: 0 }, "2026-12-30"), "usado");
  assert.equal(situacaoDoVale({ ...v, item: "1 rodízio", saldo: 0 }, "2026-12-29"), "valendo");
  assert.equal(situacaoDoVale({ ...v, item: "1 rodízio", usado: true }, "2026-12-29"), "usado");
  assert.equal(situacaoDoVale({ ...v, status: "cancelado", saldo: 0 }, "2026-12-29"), "cancelado");
});
