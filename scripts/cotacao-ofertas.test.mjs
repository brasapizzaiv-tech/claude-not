// Testes de "o que cada fornecedor cotou" (src/lib/cotacao-ofertas.ts), a conta da
// consulta cotacao_precos. Rode: node --test scripts/cotacao-ofertas.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

// Os arquivos do sistema importam sem ".ts"; o node direto precisa da extensão.
registerHooks({ resolve: (s, c, n) => n(/^\.\/[\w-]+$/.test(s) ? `${s}.ts` : s, c) });
const { ofertasDoItem } = await import("../src/lib/cotacao-ofertas.ts");

const linha = (fornecedor_id, preco_unit, extra = {}) => ({
  fornecedor_id, preco_unit, disponivel: true, embalagem: null, tamanho_embalagem: null, observacao: null, st_inclusa: null, st_pct: null, ...extra,
});
const nome = (id) => ({ a: "Alfa", b: "Beta", c: "Gama" })[id];
const simples = { temSt: false, porTamanho: false };

test("do mais barato para o mais caro, com a diferença e quem não tem", () => {
  const r = ofertasDoItem(simples, [linha("a", "8.79", { embalagem: "Fardo" }), linha("b", "6.84"), linha("c", null, { disponivel: false })], [], nome);
  assert.deepEqual(r.ofertas, [
    { fornecedor: "Beta", preco: 6.84 },
    { fornecedor: "Alfa", preco: 8.79, acima_do_menor_pct: 28.5, embalagem: "Fardo" },
  ]);
  assert.deepEqual(r.naoTem, ["Gama"]);
});

test("ST por fora entra no custo e muda a ordem; ST inclusa não soma", () => {
  const r = ofertasDoItem({ temSt: true, porTamanho: false }, [linha("a", 10, { st_inclusa: false, st_pct: 20 }), linha("b", 11, { st_inclusa: true, st_pct: 20 })], [], nome);
  assert.deepEqual(r.ofertas.map((o) => [o.fornecedor, o.preco, o.preco_sem_st]), [["Beta", 11, undefined], ["Alfa", 12, 10]]);
});

test("outra marca é mais uma oferta; de quem marcou que não tem, não entra", () => {
  const r = ofertasDoItem(simples, [linha("a", 9), linha("b", null, { disponivel: false })], [linha("a", 7, { marca: "Tuche" }), linha("b", 1, { marca: "X" })], nome);
  assert.deepEqual(r.ofertas.map((o) => [o.fornecedor, o.preco, o.marca]), [["Alfa", 7, "Tuche"], ["Alfa", 9, undefined]]);
});

test("preço em branco ou zero não vira oferta; por kg só em produto de vários tamanhos", () => {
  assert.deepEqual(ofertasDoItem(simples, [linha("a", null), linha("b", 0)], [], nome).ofertas, []);
  const l = [linha("a", 17, { tamanho_embalagem: "1,7 kg" })];
  assert.equal(ofertasDoItem({ temSt: false, porTamanho: true }, l, [], nome).ofertas[0].por_medida, "10 por kg");
  assert.equal(ofertasDoItem(simples, l, [], nome).ofertas[0].por_medida, undefined);
});
