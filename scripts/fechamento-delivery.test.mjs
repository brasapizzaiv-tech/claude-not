import test from "node:test";
import assert from "node:assert/strict";
import { situacaoNoFechamento } from "../src/lib/fechamento-delivery.ts";

const t = (d, h) => `2026-12-${d}T${h}:00-03:00`;
const almoco = t(17, "09:12");
const noite = t(17, "18:30");
const as1430 = Date.parse(t(17, "14:30"));
const s = (status, agendado_para, caixa, agora) => situacaoNoFechamento({ status, agendado_para }, caixa, agora);

test("encomenda da noite nao tranca o caixa do almoco", () => {
  assert.equal(s("aceito", t(17, "20:00"), almoco, as1430), "depois");
  assert.equal(s("em_preparo", t(17, "20:00"), almoco, as1430), "depois");
});
test("a mesma encomenda tranca o caixa da noite ate ser recebida", () => {
  assert.equal(s("aceito", t(17, "20:00"), noite, Date.parse(t(17, "19:30"))), "trava");
  assert.equal(s("entregue", t(17, "20:00"), noite, Date.parse(t(17, "23:00"))), "trava");
});
test("caixa aberto de manha e usado o dia todo: depois da hora, tranca", () => {
  assert.equal(s("aceito", t(17, "20:00"), almoco, Date.parse(t(17, "22:40"))), "trava");
});
test("pedido do proprio almoco tranca, mesmo agendado para daqui a pouco", () => {
  assert.equal(s("aceito", null, almoco, as1430), "trava");
  assert.equal(s("aceito", t(17, "12:00"), almoco, as1430), "trava");
  assert.equal(s("aceito", t(17, "15:00"), almoco, as1430), "trava");
});
test("ja entregue ou na rua tranca, seja a hora que for", () => {
  assert.equal(s("entregue", t(17, "20:00"), almoco, as1430), "trava");
  assert.equal(s("saiu", t(17, "20:00"), almoco, as1430), "trava");
});
test("outro dia nao aparece; encomenda de ontem sem receber tranca hoje", () => {
  assert.equal(s("aceito", t(18, "20:00"), almoco, as1430), "outro_dia");
  assert.equal(s("aceito", t(17, "20:00"), t(18, "09:10"), Date.parse(t(18, "14:30"))), "trava");
});
