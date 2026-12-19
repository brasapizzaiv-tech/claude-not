import test from "node:test";
import assert from "node:assert/strict";
import { aliquotasDeTeste, lerResposta, lerValor, montarPedido } from "../src/lib/fiscal/calculadora/simples.ts";
import { semPerfilFiscal } from "../src/lib/fiscal/sem-perfil.ts";

const item = { cAtivSN: "01", cClassTrib: "200047", ncm: "21069090", baseCalculo: "100.00" };

test("pedido: itens numerados, imposto seletivo zerado, aliquotas em texto", () => {
  const p = montarPedido({ id: "t", data: "2027-01-01", documento: "65", crt: "1", aliquotas: aliquotasDeTeste(), itens: [item, item] });
  assert.deepEqual(p.itens.map((i) => i.numero), [1, 2]);
  assert.equal(p.itens[0].valorImpostoSeletivo, "0.00");
  assert.equal(p.aliquotasEfetivas.anexoI.pCBSSN, "1.1612");
  assert.equal("tpRegimeIBSCBS" in p, false);
});
test("valor digitado", () => {
  for (const [de, para] of [["10", "10.00"], ["10,5", "10.50"], ["1.234,50", "1234.50"], ["R$ 89,90", "89.90"], ["12.34", "12.34"]]) assert.equal(lerValor(de), para, de);
  for (const ruim of ["", "0", "-1", "abc", "1,234", "1e3"]) assert.equal(lerValor(ruim), null, ruim);
});
test("resposta certa", () => {
  const r = lerResposta(200, {
    objetos: [{ nObj: 1, estadoItem: "CALCULADO", tribCalc: { vBC: "100.00", pIBSSN: "0.0129", vIBSSN: "0.01", pCBSSN: "1.1612", vCBSSN: "1.16" } }],
    total: { vIBSSNtot: "0.01", vCBSSNtot: "1.16" },
  });
  assert.deepEqual([r.situacao, r.cbs, r.ibs, r.erro], ["ok", 1.16, 0.01, null]);
  assert.equal(r.itens[0].pCbs, "1.1612");
});
test("HTTP 200 com item nao calculado nao passa por certo", () => {
  const ruim = { nObj: 2, estadoItem: "NAO_CALCULADO", motivoEstado: { codigo: "CATIVSN_AUSENTE", descricao: "Atividade não informada." }, tribCalc: { vRBSNitem: "5.00" } };
  const bom = { nObj: 1, estadoItem: "CALCULADO", tribCalc: { vCBSSN: "1.16", vIBSSN: "0.01" } };
  const parcial = lerResposta(200, { objetos: [bom, ruim], total: { vCBSSNtot: "1.16", vIBSSNtot: "0.01" } });
  assert.equal(parcial.situacao, "parcial");
  assert.match(parcial.erro, /Item 2: Atividade/);
  const so = lerResposta(200, { objetos: [ruim], total: {} });
  assert.deepEqual([so.situacao, so.cbs], ["erro", null]);
});
test("pedido recusado e resposta estranha viram erro com frase", () => {
  assert.match(lerResposta(422, { errors: [{ code: "VSN-015", detail: "Data fora da vigência." }] }).erro, /VSN-015: Data fora/);
  for (const c of [null, "x", {}, { objetos: [] }]) assert.equal(lerResposta(200, c).situacao, "erro");
  assert.match(lerResposta(502, null).erro, /502/);
});
test("sem perfil fiscal: vale o do item, depois o da categoria", () => {
  const cats = [{ nome: "Bebidas", perfil_fiscal_id: "p1" }, { nome: "Combo", perfil_fiscal_id: null }];
  const itens = [
    { nome: "a", categoria: "Bebidas", perfil_fiscal_id: null }, { nome: "b", categoria: "Combo", perfil_fiscal_id: "p2" },
    { nome: "c", categoria: "Combo", perfil_fiscal_id: null }, { nome: "d", categoria: null, perfil_fiscal_id: null },
    { nome: "e", categoria: "Sumiu", perfil_fiscal_id: null },
  ];
  assert.deepEqual(semPerfilFiscal(itens, cats).map((i) => i.nome), ["c", "d", "e"]);
});
