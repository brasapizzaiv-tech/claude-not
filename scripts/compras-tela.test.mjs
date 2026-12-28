import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
registerHooks({ resolve: (s, c, n) => n(/^\.{1,2}\/[\w/-]+$/.test(s) ? `${s}.ts` : s, c) });
const { filtrarFornecedores } = await import("../src/lib/fornecedores-tela.ts");
const { filtrarNotas, nomeDaNota, resumoParaLancar, situacaoDaSefaz, vencimentoDaNota } = await import("../src/lib/notas-tela.ts");
const { avisoDaQuantidade, faltaLigar, lerQuantidade } = await import("../src/lib/nota-itens-tela.ts");
const { dividirEmParcelas, somarMeses } = await import("../src/lib/nota-parcelas.ts");
const { avisosDoItem, cobradoNoMes, entregasEsperadas, filtrarPedidos, fraseDoPedido, numerosDaDiferenca, porFornecedor, seloDoPedido, ultimosMeses } = await import("../src/lib/conferencia-tela.ts");

const HOJE = "2026-12-28", lim = (s) => s.replace(/\u00a0/g, " ");

test("fornecedores: filtro e busca", () => {
  const f = (nome, o = {}) => ({ nome, cnpj: null, contato: null, whatsapp: null, ativo: true, ...o });
  const l = [f("Açougue Exemplo", { whatsapp: "51 98888-7777", cotacao_padrao: true, cnpj: "12.345.678/0001-90" }), f("Bebidas", { contato: "José" }), f("Antigo", { ativo: false, cotacao_padrao: true })];
  const nomes = (filtro, q = "") => filtrarFornecedores(l, filtro, q).map((x) => x.nome);
  assert.deepEqual(nomes("ativos"), ["Açougue Exemplo", "Bebidas"]);
  assert.deepEqual(nomes("sempre"), ["Açougue Exemplo"]);
  assert.deepEqual(nomes("semzap"), ["Bebidas"]);
  assert.deepEqual(nomes("inativos"), ["Antigo"]);
  assert.deepEqual(nomes("ativos", "acougue"), ["Açougue Exemplo"]);
  assert.deepEqual(nomes("ativos", "jose"), ["Bebidas"]);
  assert.deepEqual(nomes("ativos", "345678"), ["Açougue Exemplo"]);
  assert.deepEqual(nomes("ativos", "123"), []);
});

const N = (o = {}) => ({ id: "1", numero: "45120", modelo: "55", fornecedor: "Laticínios", valor: 10, emissao: "2026-12-26", vencimento: null, situacao: "pendente", servico: false, semItens: false, itensPedidos: false, ligada: false, parcelas: 0, lancadaEm: null, ...o });
test("notas: lista, vencimento e resumo", () => {
  const l = [N(), N({ situacao: "lancada", fornecedor: "Carnes", numero: "7" }), N({ situacao: "cancelada" })];
  assert.equal(filtrarNotas(l, "lancar", "").length, 1);
  assert.equal(filtrarNotas(l, "todas", "laticinios").length, 2);
  assert.equal(filtrarNotas(l, "todas", "7").length, 1);
  assert.equal(nomeDaNota(N(), HOJE), "Nota 45120, de 26/12");
  assert.equal(nomeDaNota(N({ modelo: "65", emissao: "2025-12-26" }), HOJE), "Cupom 45120, de 26/12/2025");
  assert.deepEqual(vencimentoDaNota(N({ vencimento: HOJE, parcelas: 3 }), HOJE), { texto: "Vence hoje, 3 vezes", urgente: true });
  assert.deepEqual(vencimentoDaNota(N({ vencimento: "2026-12-20" }), HOJE), { texto: "Venceu 20/12", urgente: true });
  assert.equal(vencimentoDaNota(N({ vencimento: "2026-12-20", situacao: "lancada" }), HOJE).urgente, false);
  assert.deepEqual(resumoParaLancar([N({ vencimento: HOJE }), N({ vencimento: "2026-12-01" }), N({ situacao: "lancada" })], HOJE), { total: 20, texto: "2 notas. Uma vence hoje. Uma já venceu." });
});

test("notas: como está a SEFAZ", () => {
  const agora = Date.parse("2026-12-28T15:00:00Z"), c = { temCertificado: true, ultimaBusca: "2026-12-28T14:10:00Z", ultimaBoa: "2026-12-28T14:10:00Z", bloqueadoAte: "2026-12-28T15:10:00Z", validade: "2027-01-10" };
  const s = situacaoDaSefaz(c, agora, HOJE);
  assert.deepEqual([s.nome, s.ultima, s.proxima, s.certificado, s.certificadoUrgente], ["Funcionando", "hoje, 11h10", "12h10", "vence em 13 dias", true]);
  assert.equal(situacaoDaSefaz({ ...c, ultimaBoa: "2026-12-26T10:00:00Z" }, agora, HOJE).nome, "Sem resposta");
  assert.equal(situacaoDaSefaz({ ...c, validade: "2026-12-01" }, agora, HOJE).nome, "Certificado vencido");
  assert.equal(situacaoDaSefaz({ ...c, temCertificado: false }, agora, HOJE).nome, "Sem certificado");
});

test("item da nota: quantidade, ligação e aviso", () => {
  assert.deepEqual(["1.200,5", "0,5", "0.5", "0.125", "1.200", "12", "", "abc", "0"].map(lerQuantidade), [1200.5, 0.5, 0.5, 0.125, 1200, 12, null, null, null]);
  const i = { id: "1", descricao: "Leite", unidade: "CX", qtd: 2, fator: 1, valorTotal: 1, produtoId: "p", destino: null, colaboradorId: null };
  assert.equal(avisoDaQuantidade(i, "un", null), "embalagem");
  assert.equal(avisoDaQuantidade({ ...i, fator: 12 }, "un", 40), null);
  assert.equal(avisoDaQuantidade({ ...i, fator: 920 }, "un", 40), "muito");
  assert.equal(avisoDaQuantidade({ ...i, produtoId: null }, "un", null), null);
  assert.equal(faltaLigar({ ...i, produtoId: null }), true);
  assert.equal(faltaLigar({ ...i, produtoId: null, destino: "socios" }), false);
});

test("parcelas: fim de mês e centavo que sobra", () => {
  assert.equal(somarMeses("2026-01-31", 1), "2026-02-28");
  assert.equal(somarMeses("2026-12-15", 2), "2027-02-15");
  const p = dividirEmParcelas(100, 3, "2026-12-31");
  assert.deepEqual(p.map((x) => x.valor), [33.33, 33.33, 33.34]);
  assert.deepEqual(p.map((x) => x.vencimento), ["2026-12-31", "2027-01-31", "2027-02-28"]);
});

const P = (o = {}) => ({ id: "1", fornecedor: "Hortifrúti", data: "2026-12-24", status: "rascunho", total: 1000, equipeEm: null, equipePor: null, conferidoEm: null, naoVeio: false, encerrado: false, entrega: null, nota: null, temNota: false, difs: { n: 0, valor_a_mais: 0, faltou: false }, ...o });
test("conferência: o que falta, frase e selo", () => {
  const equipe = P({ equipeEm: "2026-12-26T12:40:00Z", equipePor: "Pessoa" });
  assert.equal(fraseDoPedido(equipe, HOJE), "Pedido de 24/12. Conferido por Pessoa, 26/12 às 09h40");
  assert.equal(fraseDoPedido(P({ entrega: HOJE }), HOJE), "Pedido de 24/12. Era para chegar hoje");
  assert.equal(fraseDoPedido(P({ entrega: "2026-12-29" }), HOJE), "Pedido de 24/12. Chega amanhã");
  assert.equal(fraseDoPedido(P({ naoVeio: true, entrega: "2026-12-27" }), HOJE), "Pedido de 24/12. A equipe avisou que não veio");
  assert.equal(fraseDoPedido(P({ status: "conferido", conferidoEm: "2026-12-23T01:00:00Z" }), HOJE), "Pedido de 24/12. Conferido no escritório, 22/12");
  const l = [equipe, P({ id: "2" }), P({ id: "3", encerrado: true }), P({ id: "4", status: "conferido", temNota: true, difs: { n: 1, valor_a_mais: 5, faltou: false } })];
  assert.deepEqual(filtrarPedidos(l, "conferir", "").map((x) => x.id), ["2"]);
  assert.deepEqual(filtrarPedidos(l, "semnota", "").map((x) => x.id), ["1"]);
  assert.deepEqual(filtrarPedidos(l, "diferenca", "").map((x) => x.id), ["4"]);
  assert.equal(filtrarPedidos(l, "todos", "hortifruti").length, 4);
  const selo = (o) => { const s = seloDoPedido(P(o)); return [lim(s.texto), s.tom]; };
  assert.deepEqual(selo({}), ["Falta conferir", "marca"]);
  assert.deepEqual(selo({ naoVeio: true }), ["Não veio", "urgente"]);
  assert.deepEqual(selo({ encerrado: true, naoVeio: true }), ["Encerrado", "neutra"]);
  assert.deepEqual(selo({ status: "conferido" }), ["Tudo certo", "ok"]);
  assert.deepEqual(selo({ status: "conferido", difs: { n: 1, valor_a_mais: 90.2, faltou: false } }), ["R$ 90,20 a mais", "urgente"]);
  assert.deepEqual(selo({ status: "conferido", difs: { n: 1, valor_a_mais: 15, faltou: false } }), ["R$ 15,00 a mais", "marca"]);
  assert.deepEqual(selo({ status: "conferido", difs: { n: 2, valor_a_mais: 0, faltou: true } }), ["Faltou item", "urgente"]);
});

test("conferência: entregas esperadas e cobrado no mês", () => {
  const l = [P({ id: "a", entrega: "2026-12-29" }), P({ id: "b", entrega: "2026-12-27", naoVeio: true }), P({ id: "c", entrega: "2026-12-20" }), P({ id: "d", entrega: "2027-01-20" }), P({ id: "e", entrega: HOJE, encerrado: true })];
  assert.deepEqual(entregasEsperadas(l, HOJE).map((e) => [e.id, e.quando, e.atrasada]), [["c", "era para 20/12", true], ["b", "não veio ontem", true], ["a", "amanhã", false]]);
  const d = (data, fornecedor, v) => ({ data, fornecedor, difs: { n: 1, valor_a_mais: v, faltou: false } });
  assert.deepEqual(cobradoNoMes([d("2026-12-01", "A", 10.1), d("2026-12-02", "A", 5.2), d("2026-12-03", "B", 0), d("2026-11-30", "C", 99)], "2026-12"), { total: 15.3, texto: "Em 2 pedidos de 1 fornecedor." });
});

test("conferência: aviso embaixo do item enquanto digita", () => {
  const i = (o) => avisosDoItem({ qtd: 5, chegou: 5, cotado: 32, notaQtd: null, notaPreco: null, unidade: "kg", equipe: null, ...o }).map((a) => lim(a.texto));
  assert.deepEqual(i({}), []);
  assert.deepEqual(i({ chegou: 4, notaQtd: 5, notaPreco: 32 }), ["Faltou 1 kg e foi cobrado: R$ 32,00"]);
  assert.deepEqual(i({ chegou: 0 }), ["Não veio"]);
  assert.deepEqual(i({ chegou: 6 }), ["Veio 1 kg a mais"]);
  assert.deepEqual(i({ qtd: 0, chegou: 2, cotado: null }), ["Não estava no pedido"]);
  assert.deepEqual(i({ notaQtd: 5, notaPreco: 34 }), ["Preço da nota acima: R$ 10,00 a mais"]);
  assert.deepEqual(i({ notaQtd: 5, notaPreco: 30 }), ["Preço da nota abaixo: R$ 10,00 a menos"]);
  // Caixa sem dizer quanto vem dentro não é preço alto nem cobrança a mais.
  assert.deepEqual(i({ chegou: 4, notaQtd: 6, notaPreco: 320 }), ["Faltou 1 kg", "A nota parece vir em caixa de 10: diga na nota quanto vem em cada uma"]);
  assert.deepEqual(i({ equipe: 3 }), ["A equipe contou 3 kg"]);
});

test("divergências: por fornecedor, números e meses", () => {
  const it = (tipo, o = {}) => ({ tipo, produto: "X", produto_id: null, ...o });
  const p = (id, f, aMais, itens) => ({ id, data: HOJE, fornecedorId: f, fornecedor: f, por: null, temNota: true, aMais, itens });
  const r = porFornecedor([p("1", "B", 1, [it("faltou")]), p("2", "A", 5, [it("preco_nota_acima"), it("preco_nota_acima")]), p("3", "A", 2.2, [it("faltou")])]);
  assert.deepEqual(r.map((f) => [f.nome, f.pedidos.length, f.diferencas, f.aMais, f.maisComum]), [["A", 2, 3, 7.2, "preço da nota acima"], ["B", 1, 1, 1, "não veio"]]);
  assert.equal(numerosDaDiferenca(it("qtd_recebida", { pedido: 5, recebido: 4.5 })), "pedido 5, chegou 4,5");
  assert.equal(lim(numerosDaDiferenca(it("preco_nota_acima", { preco_cotado: 1, preco_nota: 1.5 }))), "cotado R$ 1,00, nota R$ 1,50");
  assert.deepEqual(ultimosMeses("2026-01-10", 2), [{ mes: "2026-01", de: "2026-01-01", ate: "2026-01-31" }, { mes: "2025-12", de: "2025-12-01", ate: "2025-12-31" }]);
});
