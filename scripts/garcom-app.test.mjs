import test from "node:test";
import assert from "node:assert/strict";
import { acertar, contarItens, doFormatoAntigo, lerRascunho, mudouDepois, tirarUm, totalDe } from "../src/lib/garcom-rascunho.ts";
import { abertaDesde, acharNoSalao, ordenarMesas, situacaoDaMesa, textoComandas } from "../src/lib/garcom-mesas.ts";

let n = 0;
const uid = () => `uid-novo-${++n}`;
const l = (u, descricao, qtd = 1, o = {}) => ({ uid: u.padEnd(8, "x"), descricao, preco: 10, qtd, payload: { kind: "item", itemId: descricao, qtd }, ...o });

// ---------- pedido guardado ----------
test("guardado: vai e volta igual; estragado ou vazio vira nada", () => {
  const r = { cart: [l("a", "Coca", 2)], obs: "sem gelo", destino: "c1", em: 5, envio: { lancId: "z", obs: "", cart: [l("a", "Coca")] } };
  assert.deepEqual(lerRascunho(JSON.stringify(r), uid), r);
  for (const t of [null, "", "{", "null", "[]", '{"cart":[]}', '{"cart":[{"qtd":0}]}', '{"cart":[null,{"descricao":"x","qtd":1,"preco":2}]}']) assert.equal(lerRascunho(t, uid), null, String(t));
});

test("guardado: marca repetida ou antiga (l1) ganha outra", () => {
  const r = lerRascunho(JSON.stringify({ cart: [{ ...l("a", "Coca"), uid: "l1" }, l("bbbbbbbb", "Suco"), l("bbbbbbbb", "Agua")] }), uid);
  assert.equal(new Set(r.cart.map((x) => x.uid)).size, 3);
  assert.equal(r.cart[1].uid, "bbbbbbbb");
});

test("versao anterior do app: o carrinho vem, com a mesma chave de lancamento", () => {
  const r = doFormatoAntigo(JSON.stringify({ cart: [{ ...l("a", "Coca"), uid: "l1" }], obs: "x", comandaSel: "nova", lancId: "abc" }), 77, uid);
  assert.equal(r.destino, "nova");
  assert.equal(r.em, 77);
  assert.equal(r.envio.lancId, "abc");
  assert.equal(mudouDepois(r.cart, r.obs, r.envio), false);
  assert.equal(doFormatoAntigo("lixo", 1, uid), null);
  assert.equal(doFormatoAntigo(null, 1, uid), null);
});

test("contas: por kg conta 1; menos tira 1, e o peso inteiro", () => {
  const cart = [l("a", "Coca", 2), l("b", "Costela", 1.5, { porKg: true, preco: 80 })];
  assert.equal(contarItens(cart), 3);
  assert.equal(totalDe(cart), 140);
  assert.equal(tirarUm(cart, (x) => x.descricao === "Coca")[0].qtd, 1);
  assert.equal(tirarUm(cart, (x) => x.descricao === "Costela").length, 1);
  assert.equal(tirarUm(cart, () => false), cart);
});

// ---------- a internet caiu no "Lancar" ----------
const envio = (cart, obs = "") => ({ lancId: "z", cart, obs });
test("caiu e o pedido continua igual: nada a acertar", () => {
  assert.equal(mudouDepois([l("a", "Coca", 2)], " ok ", envio([l("a", "Coca", 2)], "ok")), false);
});

test("caiu, tinha gravado, e a pessoa incluiu: vai so o que falta", () => {
  const r = acertar([l("a", "Coca", 3), l("b", "Batata")], "", envio([l("a", "Coca", 2)]));
  assert.deepEqual(r.novas.map((x) => [x.descricao, x.qtd]), [["Coca", 1], ["Batata", 1]]);
  assert.deepEqual(r.tiradas, []);
});

test("caiu, tinha gravado, e a pessoa tirou: diz o que foi", () => {
  const r = acertar([l("a", "Coca", 1)], "", envio([l("a", "Coca", 3), l("b", "Pizza\nObs: x"), l("k", "Costela (0,3 kg)", 0.3, { porKg: true })]));
  assert.deepEqual(r.novas, []);
  assert.deepEqual(r.tiradas, ["2× Coca", "1× Pizza", "Costela (0,3 kg)"]);
});

test("observacao mudada: vai com o que falta, ou avisa que nao foi", () => {
  const base = envio([l("a", "Coca")], "sem gelo");
  assert.deepEqual(acertar([l("a", "Coca"), l("b", "Suco")], "sem gelo", base).obs, "");
  assert.equal(acertar([l("a", "Coca"), l("b", "Suco")], "com limao", base).obs, "com limao");
  assert.equal(acertar([l("a", "Coca")], "com limao", base).obsPerdida, true);
  assert.equal(acertar([l("a", "Coca")], "", base).obsPerdida, false);
});

// ---------- mesas ----------
const c = (numero, o = {}) => ({ id: `c${numero}`, numero, cartao: null, abertaEm: "2026-12-26T20:00:00Z", conta: false, atencao: false, ...o });
const m = (nome, ...comandas) => ({ nome, comandas });
const salao = [m("Mesa 1"), m("Mesa 2", c(318)), m("Mesa 5", c(20, { conta: true })), m("Mesa 12", c(7), c(320, { atencao: true, abertaEm: "2026-12-26T19:00:00Z" })), m("Balcão", c(12, { atencao: true })), m("Balança")];

test("mesas: atencao, conta, ocupadas, livres; balcao e balanca no fim", () => {
  assert.deepEqual(ordenarMesas(salao).map((x) => x.nome), ["Mesa 12", "Mesa 5", "Mesa 2", "Mesa 1", "Balcão", "Balança"]);
  assert.equal(situacaoDaMesa(salao[0]), "livre");
  assert.equal(abertaDesde(salao[3]), "2026-12-26T19:00:00Z");
  assert.equal(abertaDesde(salao[0]), null);
  assert.deepEqual([salao[0], salao[1], salao[3], m("x", c(1), c(2), c(3))].map(textoComandas), ["", "comanda 318", "7 e 320", "3 comandas"]);
});

test("numero digitado: mesa e comanda ao mesmo tempo mostra as duas", () => {
  assert.deepEqual(acharNoSalao("12", salao), [{ tipo: "mesa", mesa: "Mesa 12", livre: false }, { tipo: "comanda", id: "c12", numero: 12, mesa: "Balcão" }]);
  assert.deepEqual(acharNoSalao("1", salao), [{ tipo: "mesa", mesa: "Mesa 1", livre: true }, { tipo: "abrir", codigo: "1" }]);
  assert.deepEqual(acharNoSalao(" 318 ", salao), [{ tipo: "comanda", id: "c318", numero: 318, mesa: "Mesa 2" }]);
  assert.deepEqual(acharNoSalao("150", salao), [{ tipo: "abrir", codigo: "150" }]);
});

test("cartao ganha do numero; codigo grande e texto", () => {
  const s = [m("Mesa 3", c(55)), m("Mesa 4", c(501, { cartao: "55" }))];
  assert.equal(acharNoSalao("55", s)[0].id, "c501");
  assert.deepEqual(acharNoSalao("7891234567", salao), [{ tipo: "procurar", codigo: "7891234567" }]);
  assert.deepEqual(acharNoSalao("mesa 5", salao), [{ tipo: "mesa", mesa: "Mesa 5", livre: false }]);
  assert.deepEqual(acharNoSalao("bal", salao).map((x) => x.mesa), ["Balcão", "Balança"]);
  assert.deepEqual([acharNoSalao("", salao), acharNoSalao("0", salao), acharNoSalao("mesa 99", salao)], [[], [], []]);
});
