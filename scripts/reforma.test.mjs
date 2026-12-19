import test from "node:test";
import assert from "node:assert/strict";
import { lerPorcentagem, conferirAliquota, conferirClassificacao, mesPorExtenso, pct } from "../src/lib/fiscal/reforma.ts";

const base = { mes: "2027-01", anexo: "I", p_cbs: "1,1612", p_ibs: "0,0129", origem: "pgdas" };

test("porcentagem: virgula, ponto e todas as casas", () => {
  assert.equal(lerPorcentagem("1,1612"), "1.1612");
  assert.equal(lerPorcentagem(" 0.01291234567 % "), "0.01291234567");
  assert.equal(lerPorcentagem(""), null);
  for (const ruim of ["abc", "-1", "101", "1.2.3", "1e3"]) assert.equal(lerPorcentagem(ruim), undefined, ruim);
});
test("aliquota certa vira a linha do banco", () => {
  const r = conferirAliquota(base);
  assert.ok("dados" in r);
  assert.equal(r.dados.mes, "2027-01-01");
  assert.equal(r.dados.p_cbs, "1.1612");
  assert.equal(r.dados.fator_r, null);
  assert.equal(r.dados.impedimento_sublimite, false);
});
test("aliquota: o que falta vira frase", () => {
  assert.match(conferirAliquota({ ...base, mes: "" }).erro, /mês/);
  assert.match(conferirAliquota({ ...base, mes: "2026-12" }).erro, /2027/);
  assert.match(conferirAliquota({ ...base, anexo: "X" }).erro, /anexo/);
  assert.match(conferirAliquota({ ...base, p_cbs: "" }).erro, /CBS/);
  assert.match(conferirAliquota({ ...base, p_ibs: "" }).erro, /IBS/);
  assert.ok("dados" in conferirAliquota({ ...base, p_ibs: "", impedimento_sublimite: "on" }));
});
test("campos do ISS e fator r so valem nos anexos de servico", () => {
  const extra = { p_cbs_sem_redist_iss: "2", p_ibs_sem_redist_iss: "0,02", fator_r: "sim" };
  const a = conferirAliquota({ ...base, ...extra }).dados;
  assert.deepEqual([a.p_cbs_sem_redist_iss, a.p_ibs_sem_redist_iss, a.fator_r], [null, null, null]);
  const b = conferirAliquota({ ...base, ...extra, anexo: "V" }).dados;
  assert.deepEqual([b.p_cbs_sem_redist_iss, b.p_ibs_sem_redist_iss, b.fator_r], ["2", "0.02", true]);
});
test("classificacao: vazio pode, fora da lista ou de outro CST nao", () => {
  const classes = [{ codigo: "000001", descricao: "", grupo: "000" }, { codigo: "200047", descricao: "", grupo: "200" }];
  const csts = [{ codigo: "000", descricao: "", grupo: null }, { codigo: "200", descricao: "", grupo: null }];
  assert.equal(conferirClassificacao({ cst: "", classe: "" }, classes, csts), null);
  assert.equal(conferirClassificacao({ cst: "200", classe: "200047" }, classes, csts), null);
  assert.match(conferirClassificacao({ cst: "000", classe: "200047" }, classes, csts), /CST 200/);
  assert.match(conferirClassificacao({ cst: "", classe: "999999" }, classes, csts), /lista oficial/);
  assert.match(conferirClassificacao({ cst: "999", classe: "" }, classes, csts), /lista oficial/);
  // valor antigo que ninguem mexeu nao trava o resto do perfil
  assert.equal(conferirClassificacao({ cst: "999", classe: "1" }, classes, csts, { cst: "999", classe: "1" }), null);
});
test("textos", () => {
  assert.equal(mesPorExtenso("2027-03-01"), "março de 2027");
  assert.equal(pct(0.0129), "0,0129%");
  assert.equal(pct(1.5), "1,50%");
  assert.equal(pct(null), "—");
});
