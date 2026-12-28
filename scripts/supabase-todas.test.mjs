import test from "node:test";
import assert from "node:assert/strict";
import { buscarPorLotesOuErro, buscarTodasOuErro, conferir } from "../src/lib/supabase/todas.ts";

const linhas = Array.from({ length: 2300 }, (_, i) => i);
const pagina = async (de, ate) => ({ data: linhas.slice(de, ate + 1), error: null });

test("junta todas as páginas", async () => {
  assert.equal((await buscarTodasOuErro(pagina)).length, 2300);
});

test("página que falha derruba a soma, em vez de devolver um pedaço", async () => {
  const cai = async (de, ate) => (de >= 1000 ? { data: null, error: { message: "caiu" } } : pagina(de, ate));
  await assert.rejects(buscarTodasOuErro(cai), /caiu/);
});

test("lote que falha também", async () => {
  const ids = linhas.slice(0, 400).map(String);
  assert.equal((await buscarPorLotesOuErro(ids, async (l) => ({ data: l, error: null }))).length, 400);
  await assert.rejects(buscarPorLotesOuErro(ids, async (l) => (l.includes("399") ? { data: null, error: { message: "caiu" } } : { data: l, error: null })), /caiu/);
});

test("consulta simples: passa a resposta certa e falha na errada", () => {
  assert.deepEqual(conferir({ data: null, error: null }), { data: null, error: null });
  assert.throws(() => conferir({ data: null, error: { message: "sem rede" } }), /sem rede/);
  assert.throws(() => conferir({ data: null, error: {} }), /leitura do banco/);
});
