import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
registerHooks({ resolve: (s, c, n) => n(/^\.{1,2}\/[\w/-]+$/.test(s) ? `${s}.ts` : s, c) });
const C = await import("../src/lib/cotacoes-tela.ts");
const P = await import("../src/lib/comparar-tela.ts");

const HOJE = "2026-12-28", AGORA = new Date("2026-12-28T10:00:00-03:00").getTime(), lim = (s) => s.replace(/\u00a0/g, " ");
const em = (dia, h) => new Date(`${dia}T${h}:00-03:00`).toISOString();
const cot = (o = {}) => ({ id: "a", nome: "Cotação 28/12", data: HOJE, contagem: null, itens: 10, fechada: false, gerada: false, ate: null, convidados: 5, mandados: 5, responderam: 2, pedidos: 0, itensPedidos: 0, total: 0, ...o });

test("cotação: em que passo está", () => {
  const f = (o) => C.faseDaCotacao(cot(o), HOJE);
  assert.equal(f({}), "esperando");
  assert.equal(f({ convidados: 0, responderam: 0 }), "itens");
  assert.equal(f({ itens: 0 }), "itens");
  assert.equal(f({ responderam: 5 }), "escolher");
  assert.equal(f({ fechada: true }), "escolher");
  assert.equal(f({ pedidos: 3, gerada: true }), "feitos");
  assert.equal(f({ pedidos: 1, itensPedidos: 2 }), "esperando", "um pedido adiantado não encerra a cotação");
  assert.equal(f({ pedidos: 2, itensPedidos: 10 }), "feitos");
  assert.equal(f({ pedidos: 1, itensPedidos: 2, data: "2026-12-10" }), "feitos");
  assert.equal(f({ data: "2026-11-01" }), "parada");
});

test("cotação: abrir vai para o passo certo", () => {
  assert.equal(C.caminhoDaFase("x", "itens"), "/cotacoes/x");
  assert.equal(C.caminhoDaFase("x", "esperando"), "/cotacoes/x/fornecedores");
  assert.equal(C.caminhoDaFase("x", "escolher"), "/cotacoes/x/comparar");
  assert.equal(C.caminhoDaFase("x", "feitos"), "/cotacoes/x/pedidos");
});

test("cotação: filtros e busca", () => {
  const l = [cot({ id: "1" }), cot({ id: "2", pedidos: 1, gerada: true }), cot({ id: "3", data: "2026-10-01", nome: "Feijão" })];
  const ids = (f, q = "") => C.filtrarCotacoes(l, f, q, HOJE).map((c) => c.id).join("");
  assert.equal(ids("andamento"), "1");
  assert.equal(ids("feitas"), "2");
  assert.equal(ids("todas"), "123");
  assert.equal(ids("todas", "feijao"), "3");
});

test("cotação: prazos por extenso", () => {
  assert.equal(C.prazoCurto(em(HOJE, "18:00"), AGORA), "hoje, 18h");
  assert.equal(C.prazoCurto(em("2026-12-29", "12:30"), AGORA), "amanhã, 12h30");
  assert.equal(C.prazoCurto(em("2026-12-30", "09:00"), AGORA), "30/12, 9h");
  assert.equal(C.fraseDoPrazo({ fechada: false, ate: em(HOJE, "18:00") }, AGORA), "Aceita preço até hoje, 18h");
  assert.equal(C.fraseDoPrazo({ fechada: false, ate: null }, AGORA), "Aceita preço sem prazo para fechar");
  assert.match(C.fraseDoPrazo({ fechada: true, ate: em(HOJE, "09:00") }, AGORA), /desde hoje, 9h/);
  assert.equal(C.fraseDoPrazo({ fechada: true, ate: em(HOJE, "18:00") }, AGORA), "Fechada para respostas");
});

test("comparar: o item em que ninguém tocou fica com o preço mais barato do fornecedor escolhido", () => {
  const c = (preco, ...extras) => ({ preco, extras: extras.map(([id, p, marca = "Dois"]) => ({ id, preco: p, marca })) }), f = P.ofertaInicial;
  assert.equal(f(c(38.5, ["x", 36.4]), undefined, undefined, false), "x", "outra marca mais barata");
  assert.equal(f(c(null, ["x", 40]), undefined, undefined, false), "x", "só mandou preço de outra marca");
  assert.equal(f(c(30, ["x", 36.4]), undefined, undefined, false), "main");
  assert.equal(f(c(30, ["x", 30]), undefined, undefined, false), "main", "empate fica com a principal");
  assert.equal(f(c(38.5, ["x", null]), undefined, undefined, false), "main");
  assert.equal(f(c(38.5, ["x", 36.4]), "main", undefined, false), "main", "a pessoa escolheu a principal");
  assert.equal(f(c(38.5, ["x", 36.4], ["y", 37]), "y", undefined, false), "y");
  assert.equal(f(c(38.5, ["x", 36.4]), "sumiu", undefined, false), "x", "a oferta tocada não existe mais");
  assert.equal(f(c(38.5, ["x", 36.4]), undefined, { marca: null }, false), "main", "o pedido já foi com a principal");
  assert.equal(f(c(38.5, ["x", 36.4], ["y", 37, "Três"]), undefined, { marca: "Três" }, true), "y");
  assert.equal(f(c(38.5, ["x", 36.4, null]), undefined, { marca: "outra marca" }, true), "x");
  assert.equal(f(c(38.5, ["x", 36.4]), undefined, undefined, true), "main", "cotação encerrada não muda de cara");
  assert.equal(f(undefined, undefined, undefined, false), "main");
});

test("pedido: a outra marca vai escrita no texto do WhatsApp", () => {
  const t = lim(P.textoDoPedido("Brasa", "Fornecedor", [{ nome: "Queijo", unidade: "kg", marca: "Dois", qtd: 25, preco: 36.4 }, { nome: "Presunto", unidade: "kg", marca: null, qtd: 2, preco: null }]));
  assert.match(t, /- Queijo, Dois: 25 kg \(R\$ 36,40\)/);
  assert.match(t, /- Presunto: 2 kg/);
});

test("cotação: opções de prazo só no futuro", () => {
  const o = C.opcoesDePrazo(null, AGORA);
  assert.deepEqual(o.map((x) => x.nome), ["Sem prazo", "Hoje, 18h", "Amanhã, 12h", "Amanhã, 18h", "30/12, 12h", "Outro dia e hora"]);
  const tarde = C.opcoesDePrazo(24, new Date("2026-12-28T17:45:00-03:00").getTime());
  assert.equal(tarde[0].valor, "padrao");
  assert.match(tarde[0].nome, /^1 dia depois/);
  assert.ok(!tarde.some((x) => x.nome === "Hoje, 18h"));
});

test("cotação: cartão de destaque", () => {
  assert.equal(C.destaqueDaLista([cot({ gerada: true, pedidos: 1 })], HOJE, AGORA), null);
  const lembrar = C.destaqueDaLista([cot({ ate: em(HOJE, "18:00") })], HOJE, AGORA);
  assert.equal(lembrar.valor, "2 de 5");
  assert.equal(lembrar.botao, "Lembrar quem falta");
  assert.match(lembrar.frase, /^3 fornecedores .* Prazo: hoje, 18h\.$/);
  assert.equal(C.destaqueDaLista([cot({ mandados: 0, responderam: 0 })], HOJE, AGORA).botao, "Mandar os links");
  assert.equal(C.destaqueDaLista([cot({ responderam: 5 })], HOJE, AGORA).href, "/cotacoes/a/comparar");
});

test("cotação: convites e mensagens", () => {
  const f = (nome, convidado, enviado, respondido) => ({ nome, convidado, enviado, respondido });
  const l = [f("Açaí", true, true, true), f("Bebidas", true, true, false), f("Carnes", true, false, false), f("Doces", false, false, false)];
  assert.deepEqual(C.filtrarConvites(l, "mandar", "").map((x) => x.nome), ["Carnes"]);
  assert.deepEqual(C.filtrarConvites(l, "semresposta", "").map((x) => x.nome), ["Bebidas"]);
  assert.deepEqual(C.filtrarConvites(l, "todos", "acai").map((x) => x.nome), ["Açaí"]);
  assert.deepEqual(C.resumoDosConvites(l), { valor: "1 de 3", frase: "Faltam 1 resposta e 1 link para mandar." });
  const d = { itens: 4, nome: "Ana", empresa: "Casa", link: "http://x", prazo: "hoje, 18h" };
  assert.equal(C.textoDoConvite("{nome} {itens} {link}", d), "Ana 4 http://x\nPode responder até hoje, 18h.");
  assert.equal(C.textoDoConvite("{nome} até {prazo}", d), "Ana até hoje, 18h");
  assert.match(C.textoDoLembrete(d), /Ana! Aqui é da Casa.*hoje, 18h.*http:\/\/x$/);
});

test("comparar: diferença da última compra é do total", () => {
  assert.deepEqual({ ...C.diferencaDaUltima(243, 10, 27), texto: lim(C.diferencaDaUltima(243, 10, 27).texto) }, { texto: "R$ 27,00 menos", tom: "ok" });
  assert.equal(C.diferencaDaUltima(300, 10, 27).tom, "urgente");
  assert.equal(C.diferencaDaUltima(270.1, 10, 27).tom, "igual");
  assert.equal(C.diferencaDaUltima(100, 10, null), null);
});

const cel = (preco, o = {}) => ({ preco, precoBruto: preco, temSt: false, disp: true, foto: null, emb: null, tam: null, obs: null, extras: [], ...o });
const forn = [{ id: "a", nome: "A" }, { id: "b", nome: "B" }, { id: "c", nome: "C" }, { id: "d", nome: "D" }];

test("comparar: ofertas do mais barato para o mais caro", () => {
  const p = { porTamanho: true, precos: { a: cel(12), b: cel(10, { extras: [{ id: "x1", marca: "Outra", preco: 8, precoBruto: 8, temSt: false, tam: null, obs: null }] }), c: cel(5, { disp: false }), d: cel(11) } };
  const o = P.ofertasDoItem(p, forn);
  assert.deepEqual(o.map((x) => [x.nome, x.preco, x.marca]), [["B", 8, "Outra"], ["B", 10, null], ["D", 11, null], ["A", 12, null]], "quem está em falta fica de fora");
  assert.ok(Math.abs(o[3].acima - 0.5) < 1e-9);
  assert.deepEqual(P.ofertasDaLinha(o, o[3]).map((x) => x.preco), [8, 10, 12], "a escolhida aparece sempre");
  assert.deepEqual(P.ofertasDaLinha(o, null).map((x) => x.preco), [8, 10, 11]);
});

test("comparar: preço por kg só quando os tamanhos são diferentes", () => {
  const com = P.ofertasDoItem({ porTamanho: true, precos: { a: cel(20, { tam: "2kg" }), b: cel(11, { tam: "1kg" }) } }, forn);
  assert.deepEqual(com.map((x) => lim(x.porKg)), ["R$ 11,00/kg", "R$ 10,00/kg"]);
  assert.equal(P.ofertasDoItem({ porTamanho: true, precos: { a: cel(20, { tam: "1kg" }) } }, forn)[0].porKg, null);
});

test("comparar: o que muda no pedido já feito", () => {
  const atual = { mexivel: true, itens: { p1: { qtd: 10, preco: 5, marca: null, nome: "Um" }, p2: { qtd: 1, preco: 2, marca: null, nome: "Dois" } } };
  const e = (produto_id, qtd, preco_unit) => ({ fornecedor_id: "a", produto_id, qtd, preco_unit, marca: null });
  const d = P.diferencaDoPedido(atual, [e("p1", 12, 5), e("p3", 1, 1)], (id) => id);
  assert.deepEqual([d.entra, d.sai, d.muda, d.total, d.vazio], [["p3"], ["Dois"], ["p1"], 3, false]);
  assert.equal(P.diferencaDoPedido(atual, [e("p1", 10, 5), e("p2", 1, 2)], (id) => id).total, 0);
  assert.equal(P.diferencaDoPedido({ ...atual, mexivel: false }, [], (id) => id), null, "pedido que já chegou não muda");
});

test("pedido: texto do WhatsApp", () => {
  const t = lim(P.textoDoPedido("Casa", "Forn", [{ nome: "Queijo", unidade: "kg", qtd: 2.5, preco: 40 }, { nome: "Sal", unidade: "un", qtd: 1, preco: null }]));
  assert.equal(t, "*Pedido - Casa*\nForn\n\n- Queijo: 2,5 kg (R$ 40,00)\n- Sal: 1 un\n\nTotal: R$ 100,00");
});
