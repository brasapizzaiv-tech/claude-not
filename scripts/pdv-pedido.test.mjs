// Pedido do PDV (Etapa 6). Rodar: node --test scripts/pdv-pedido.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
registerHooks({
  resolve(spec, ctx, next) {
    if (spec.startsWith("@/")) return next(new URL("../src/" + spec.slice(2) + ".ts", import.meta.url).href, ctx);
    if (spec.startsWith("./") && ctx.parentURL?.includes("/src/") && !/\.\w+$/.test(spec)) return next(spec + ".ts", ctx);
    return next(spec, ctx);
  },
});
const m = await import("../src/lib/pdv-pedido.ts");
const { notaDaForma } = await import("../src/lib/caixa-novo.ts");
let n = 0;
const uid = () => `u${++n}`;
const agua = { id: "agua", nome: "Água", categoria: "Bebidas", preco: 5 };
const pizza = { uid: "p", descricao: "Grande — Calabresa · borda Cheddar\nObs: bem assada", preco: 90, qtd: 1, payload: { kind: "pizza", tamanhoId: "g", saborIds: ["c"], bordaId: "b", qtd: 1, obs: "bem assada" } };
const peso = { uid: "k", descricao: "Buffet (0,333 kg)", preco: 79.9, qtd: 0.333, porKg: true, payload: { kind: "item", itemId: "kg", qtd: 0.333 } };

test("o mesmo produto soma; com observação abre outra linha", () => {
  let c = m.porProduto(m.porProduto([], agua, uid), agua, uid);
  assert.equal(c.length, 1); assert.equal(c[0].qtd, 2);
  c = m.mudarObs(c, c[0].uid, " com gelo ");
  assert.equal(c[0].payload.obs, "com gelo"); assert.equal(m.nomeDaLinha(c[0]), "Água");
  c = m.porProduto(c, agua, uid);
  assert.deepEqual(c.map((l) => l.qtd), [2, 1]);
  c = m.mudarObs(c, c[0].uid, "");
  assert.equal(c[0].payload.obs, undefined); assert.equal(c[0].descricao, "Água");
  assert.equal(m.mudarQtd(c, c[0].uid, 0).length, 1);
});

test("a observação da pizza troca sem repetir na descrição", () => {
  const [l] = m.mudarObs([pizza], "p", "sem cebola");
  assert.equal(l.descricao, "Grande — Calabresa · borda Cheddar\nObs: sem cebola");
  assert.equal(l.payload.obs, "sem cebola"); assert.deepEqual(l.payload.saborIds, ["c"]);
});

test("total arredonda linha a linha, e uma pesagem é um valor só no desconto", () => {
  assert.equal(m.valorDaLinha(peso), 26.61);
  assert.equal(m.totalDoPedido([peso, { ...peso, uid: "k2" }]), 53.22);
  assert.deepEqual(m.itensDoDesconto([peso, pizza]).map((i) => i.preco), [26.61, 90]);
});

test("mais vendidos: na ordem, só o que está no cardápio; sem histórico, todos", () => {
  const itens = ["a", "b", "c"].map((id) => ({ id }));
  assert.deepEqual(m.maisVendidos(itens, ["c", "sumiu", "a"]).map((i) => i.id), ["c", "a"]);
  assert.equal(m.maisVendidos(itens, []).length, 3);
  assert.equal(m.maisVendidos(itens, ["a", "b", "c"], 2).length, 2);
});

test("o que vai pro servidor leva o tipo certo e descarta linha incompleta", () => {
  const l = m.linhasDaVenda(m.paraEnviar([pizza, peso, { ...peso, uid: "x", qtd: 0 }]));
  assert.deepEqual(l[0], { kind: "pizza", tamanhoId: "g", saborIds: ["c"], bordaId: "b", qtd: 1, obs: "bem assada" });
  assert.deepEqual(l[1], { kind: "item", itemId: "kg", qtd: 0.333, obs: undefined });
  assert.equal(l.length, 2);
  assert.deepEqual(m.linhasDaVenda([{ kind: "pizza", tamanhoId: "g", saborIds: [], qtd: 1, preco: 1 }, { kind: "item", itemId: "", qtd: 1, preco: 1 }]), []);
});

test("a mesma venda chegando de novo nunca cobra outra vez", () => {
  const v = { numero: 7, comandaId: "c", paga: true, semCaixa: false, tefs: [] };
  const dinheiro = m.respostaDaGravada(v, []);
  assert.ok(dinheiro.ok && dinheiro.pago && dinheiro.numero === 7);
  // Mandou só pra cozinha e a resposta se perdeu.
  const so = m.respostaDaGravada({ ...v, paga: false }, null);
  assert.ok(so.ok && !so.pago);
  // Foi pra cozinha e não chegou a cobrar.
  const aberta = m.respostaDaGravada({ ...v, paga: false }, []);
  assert.ok(!aberta.ok && aberta.naCozinha && /comanda #7 ficou aberta/.test(aberta.mensagem));
  // O cartão é o mesmo: confirma ele no pinpad.
  const tefs = [{ idAgente: "t1", transacaoId: "x1", status: "aprovada" }];
  assert.deepEqual(m.respostaDaGravada({ ...v, tefs }, ["t1"]).tefRegistros, [{ idAgente: "t1", transacaoId: "x1" }]);
  // Cartão novo, ou o antigo foi desfeito: não fecha calado.
  assert.ok(!m.respostaDaGravada({ ...v, tefs }, ["t2"]).ok);
  assert.ok(!m.respostaDaGravada({ ...v, tefs }, []).ok);
  assert.ok(m.respostaDaGravada({ ...v, tefs: [{ ...tefs[0], status: "confirmada" }] }, []).ok);
});

test("no PDV a nota de Pix e cartão sai na hora, sem fila", () => {
  const formas = [{ nome: "Crédito", tipo: "credito" }, { nome: "Dinheiro", tipo: "dinheiro" }];
  const base = { pagas: [], formas, notaDinheiro: null, semFila: true };
  assert.deepEqual(notaDaForma({ ...base, forma: "Crédito", nfceAuto: true }), { opcoes: ["sem", "semcpf", "cpf"], padrao: "semcpf" });
  assert.equal(notaDaForma({ ...base, forma: "Crédito", nfceAuto: false }).padrao, null);
  assert.equal(notaDaForma({ ...base, forma: "Dinheiro", nfceAuto: true }).padrao, null);
});
