import test from "node:test";
import assert from "node:assert/strict";
import { contaDaComanda, contarItens, juntarLinhas, juntarNoPapel, linhaQueSai, separarItens, separarObs, trocarObs } from "../src/lib/comanda-tela.ts";

let n = 0;
const it = (descricao, o = {}) => ({ id: `i${++n}`, item_id: "p", descricao, qtd: 1, preco: 10, lancamento_id: null, criado_em: "2026-12-26T20:00:00Z", pago: false, valorPago: 0, basePago: 0, cozinha: true, ...o });
const semBuffet = { valor: 0, pago: false, valorPago: 0, basePago: 0 };

test("observacao: le, troca e tira sem mexer no resto", () => {
  const pizza = "Grande — Calabresa / Coração · borda Catupiry";
  assert.deepEqual(separarObs(`${pizza}\nObs: bem assada`), { nome: pizza, obs: "bem assada" });
  assert.equal(trocarObs(`${pizza}\nObs: bem assada`, " sem   cebola "), `${pizza}\nObs: sem cebola`);
  assert.equal(trocarObs(`${pizza}\nObs: bem assada`, ""), pizza);
  const marmita = "Marmita\n» Carne\n- Frango";
  assert.equal(trocarObs(marmita, "sem sal"), `${marmita}\nObs: sem sal`);
  assert.equal(trocarObs("X", "a".repeat(300)).length, "X\nObs: ".length + 200);
});

test("linhas iguais somam; observacao, preco e pagamento separam", () => {
  const l = juntarLinhas([it("Batata"), it("Batata"), it("Batata\nObs: sem sal"), it("Batata", { preco: 12 }), it("Batata", { pago: true, valorPago: 11 }), it("Batata", { valorPago: 5, basePago: 5 }), it("Batata", { valorPago: 5, basePago: 5 })]);
  assert.deepEqual(l.map((x) => [x.qtd, x.obs, x.valor, x.pago]), [[2, "", 20, null], [1, "sem sal", 10, null], [1, "", 12, null], [1, "", 10, "pago"], [1, "", 10, "parte"], [1, "", 10, "parte"]]);
});

test("por kg: cada peso fica na sua linha e conta como um item", () => {
  const l = juntarLinhas([it("Buffet (0,452 kg)", { qtd: 0.452, preco: 80 }), it("Buffet (0,452 kg)", { qtd: 0.452, preco: 80 })]);
  assert.equal(l.length, 2);
  assert.equal(l[0].valor, 36.16);
  assert.equal(contarItens(l), 2);
});

test("tirar do grupo tira a linha de menor quantidade, a mais nova", () => {
  const a = it("Suco", { qtd: 3 }), b = it("Suco"), c = it("Suco");
  assert.equal(linhaQueSai(juntarLinhas([a, b, c])[0]).id, c.id);
});

test("separa o que falta mandar, o que nao passa pela cozinha e os pedidos", () => {
  const itens = [
    it("Drink"), it("Cerveja", { cozinha: false }), it("Pizza", { item_id: null, lancamento_id: "A", criado_em: "2026-12-26T19:00:00Z" }),
    it("Refri", { cozinha: false, lancamento_id: "A" }), it("Refri", { cozinha: false, lancamento_id: "B", criado_em: "2026-12-26T19:30:00Z" }),
  ];
  const r = separarItens(itens, { A: "2026-12-26T19:40:00Z" });
  assert.deepEqual(r.falta.map((x) => x.nome), ["Drink"]);
  assert.deepEqual(r.direto.map((x) => x.nome), ["Cerveja"]);
  assert.deepEqual(r.pedidos.map((p) => [p.lanc, p.cozinha, p.linhas.length]), [["A", true, 2], ["B", false, 1]]);
  assert.equal(r.pedidos[0].quando, "2026-12-26T19:40:00Z");
});

test("conta: falta receber com o servico so do que falta", () => {
  const c = contaDaComanda({ itens: [it("a", { preco: 100 }), it("b", { preco: 20, pago: true, valorPago: 20, basePago: 20 })], buffet: semBuffet, percServico: 10 });
  assert.deepEqual(c, { subtotal: 120, servico: 10, total: 130, jaPago: 20, falta: 110, soFaltaFechar: false });
});

test("conta: item pago em parte desconta o preco coberto, nao o dinheiro", () => {
  const c = contaDaComanda({ itens: [it("a", { preco: 100, valorPago: 55, basePago: 50 })], buffet: semBuffet, percServico: 10 });
  assert.equal(c.falta, 55);
  assert.equal(c.total, 110);
});

test("conta: buffet pago e item de preco zero, so falta fechar", () => {
  const b = { valor: 60, pago: true, valorPago: 66, basePago: 60 };
  assert.equal(contaDaComanda({ itens: [it("refri do rodizio", { preco: 0 })], buffet: b, percServico: 10 }).soFaltaFechar, true);
  assert.equal(contaDaComanda({ itens: [it("a")], buffet: b, percServico: 10 }).soFaltaFechar, false);
  // Vazia e nunca recebeu: nao oferece fechar.
  assert.equal(contaDaComanda({ itens: [], buffet: semBuffet, percServico: 10 }).soFaltaFechar, false);
});

test("conta: comanda fechada usa o servico gravado", () => {
  const c = contaDaComanda({ itens: [it("a", { preco: 100, pago: true, valorPago: 110, basePago: 100 })], buffet: semBuffet, percServico: 10, servicoFechada: 10 });
  assert.deepEqual([c.total, c.servico, c.falta, c.soFaltaFechar], [110, 10, 0, false]);
});

test("papel: junta as iguais e deixa peso e observacao separados", () => {
  const p = (descricao, qtd = 1) => ({ descricao, qtd, item_id: "x", preco_unit: 5 });
  const entrada = [p("Batata"), p("Drink"), p("Batata", 2), p("Batata\nObs: sem sal"), p("Queijo (0,300 kg)", 0.3), p("Queijo (0,300 kg)", 0.3)];
  assert.deepEqual(juntarNoPapel(entrada).map((x) => [x.descricao.split("\n").length, x.qtd]), [[1, 3], [1, 1], [2, 1], [1, 0.3], [1, 0.3]]);
  assert.equal(entrada[0].qtd, 1); // nao mexe na lista de entrada
});
