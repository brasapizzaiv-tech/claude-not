import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
registerHooks({ resolve: (s, c, n) => n(/^\.\/[\w-]+$/.test(s) ? `${s}.ts` : s, c) });
const { lerQuantidade, campoQuantidade, fornecedoresPorProduto, rotuloFornecedores, filtrarProdutos, trocaDeFornecedores, camposDoProduto, mudouAlgo, conferirProduto } = await import("../src/lib/produtos-tela.ts");

test("quantidade: vírgula, ponto e milhar", () => {
  for (const [t, un, v] of [["12", "un", 12], ["1,5", "kg", 1.5], ["1.5", "kg", 1.5], ["", "un", 0], ["1.250", "un", 1250], ["12.500", "cx", 12500], ["1.250,5", "kg", 1250.5], ["1.250.000", "kg", 1250000], ["0.250", "kg", 0.25], ["0,125", "kg", 0.125], ["1,125", "kg", 1.125], [" 8 ", "un", 8]])
    assert.deepEqual(lerQuantidade(t, un), { ok: true, valor: v }, `${t} ${un}`);
});
test("quantidade: em kg e L o ponto com três números não é adivinhado", () => {
  for (const un of ["kg", "L"]) { const r = lerQuantidade("1.250", un); assert.equal(r.ok, false); assert.match(r.mensagem, /1250 ou 1,25,/); }
  assert.match(lerQuantidade("2.000", "kg").mensagem, /2000 ou 2,/);
});
test("quantidade: o que não é número avisa em vez de virar zero", () => {
  for (const t of ["abc", "1,2,3", "1.2.3", "-5", "12un", ",", "."]) assert.equal(lerQuantidade(t, "un").ok, false, t);
});
test("campo: vai e volta igual", () => {
  for (const n of [1, 1.25, 1.125, 1250, 0.5]) assert.equal(lerQuantidade(campoQuantidade(n), "kg").valor, n);
  assert.equal(campoQuantidade(0), "");
  assert.equal(campoQuantidade(null), "");
});
test("fornecedor desativado não conta", () => {
  const m = fornecedoresPorProduto([{ produto_id: "a", fornecedor_id: "1" }, { produto_id: "a", fornecedor_id: "2" }, { produto_id: "b", fornecedor_id: "2" }, { produto_id: "c", fornecedor_id: "sumiu" }], [{ id: "1", ativo: true }, { id: "2", ativo: false }]);
  assert.deepEqual(m.get("a"), { ativos: ["1"], parados: ["2"] });
  assert.deepEqual(rotuloFornecedores(m.get("a")), { texto: "1 fornecedor", falta: false });
  assert.deepEqual(rotuloFornecedores(m.get("b")), { texto: "só desativado", falta: true });
  assert.deepEqual(rotuloFornecedores(m.get("c")), { texto: "só desativado", falta: true });
  assert.deepEqual(rotuloFornecedores(undefined), { texto: "sem fornecedor", falta: true });
});
test("busca por nome ou marca, sem acento, em qualquer ordem", () => {
  const l = [{ nome: "Muçarela peça", marca: null, categorias: { nome: "Frios" } }, { nome: "Açúcar", marca: "União", categorias: { nome: "Mercearia" } }];
  const n = (b, c = "") => filtrarProdutos(l, b, c).map((p) => p.nome);
  assert.deepEqual(n("peca MUCARELA"), ["Muçarela peça"]);
  assert.deepEqual(n("uniao"), ["Açúcar"]);
  assert.deepEqual(n("", "Frios"), ["Muçarela peça"]);
  assert.equal(n("  ").length, 2);
});
test("troca de fornecedores", () => {
  assert.deepEqual(trocaDeFornecedores(["1", "2"], ["2", "3", "3"]), { entram: ["3"], saem: ["1"] });
  assert.deepEqual(trocaDeFornecedores(["1"], ["1"]), { entram: [], saem: [] });
});
test("cadastro: sem mexer não está mudado; voltar ao que era também não", () => {
  const p = { nome: "X", categoria_id: null, unidade: "kg", estoque_ideal: 1.5, observacoes: null, fardo: 0, tamanhos: [1, 1.04], medida: "kg", validade_congelado: 90, validade_resfriado: null, validade_ambiente: null, tem_st: true, st_pct_padrao: 17.5, ncm: null, cfop: null, csosn: null, cest: null, origem: null };
  const c = camposDoProduto(p);
  assert.equal(c.tamanhos, "1; 1,04");
  assert.equal(c.st_pct_padrao, "17,5");
  assert.equal(mudouAlgo(c, camposDoProduto(p)), false);
  assert.equal(mudouAlgo(c, { ...c, fardo: "12" }), true);
  assert.equal(conferirProduto(c), null);
});
test("cadastro: diz o que falta e em que aba", () => {
  const c = { ...camposDoProduto(), nome: "Tomate", unidade: "kg" };
  assert.equal(conferirProduto({ ...c, nome: " " }).aba, "basico");
  assert.equal(conferirProduto({ ...c, estoque_ideal: "1.250" }).aba, "basico");
  assert.equal(conferirProduto({ ...c, fardo: "doze" }).aba, "contagem");
  assert.equal(conferirProduto({ ...c, validade_ambiente: "3 dias" }).aba, "contagem");
  assert.equal(conferirProduto({ ...c, tem_st: true, st_pct_padrao: "x" }).aba, "fiscal");
  assert.equal(conferirProduto({ ...c, tem_st: false, st_pct_padrao: "x" }), null);
});
