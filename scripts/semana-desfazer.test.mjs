import test from "node:test";
import assert from "node:assert/strict";
import { comprasDoAcerto, fazerOuVoltar, motivoDeNaoDesfazer, obsDoAcerto } from "../src/lib/semana-desfazer.ts";

const acerto = { id: "a", valor: 500, desconto: 120 };
const base = { acerto, conta: { origem: "manual" }, daPessoa: [acerto], noExtrato: false, pixConfirmado: 0, adiantamentos: [{ valor: 100 }], compras: [{ valor: 20 }] };
const motivo = (o) => motivoDeNaoDesfazer({ ...base, ...o });

test("acerto comum, ou com a conta já excluída, desfaz", () => {
  assert.equal(motivo({}), null);
  assert.equal(motivo({ conta: null }), null);
  assert.equal(motivo({ acerto: { ...acerto, desconto: 0 }, adiantamentos: [], compras: [] }), null);
});

test("ligação, extrato e lançamento mais novo barram", () => {
  assert.match(motivo({ conta: { origem: "cofre" } }), /Desfazer ligação/);
  assert.match(motivo({ noExtrato: true }), /extrato/);
  assert.match(motivo({ daPessoa: [acerto, { id: "b", valor: 30, desconto: 0 }] }), /o último/);
});

test("Pix confirmado barra o acerto que ele pagou, não a diferença lançada depois", () => {
  assert.match(motivo({ pixConfirmado: 380 }), /confirmou o Pix/);
  const dif = { id: "b", valor: 30, desconto: 0 };
  assert.equal(motivo({ acerto: dif, daPessoa: [acerto, dif], pixConfirmado: 380, adiantamentos: [], compras: [] }), null);
  assert.match(motivo({ acerto: dif, daPessoa: [acerto, dif], pixConfirmado: 410, adiantamentos: [], compras: [] }), /confirmou o Pix/);
});

test("fiado mexido depois barra; fiado que já está em aberto não", () => {
  assert.match(motivo({ compras: [{ valor: 45 }] }), /fiado/);
  assert.equal(motivo({ compras: [] }), null);
});

test("acha as compras do acerto: inteira, dividida, e não a de outro ano nem de outra semana", () => {
  const obs = obsDoAcerto("21/12 a 27/12");
  const c = (id, obs_pagamento, data_pagamento = "2026-12-28") => ({ id, valor: 10, obs_pagamento, data_pagamento });
  const achadas = comprasDoAcerto([c(1, obs), c(2, `${obs} · parte de 45,00`), c(3, obs, "2020-12-28"), c(4, obsDoAcerto("14/12 a 20/12")), c(5, null), c(6, `${obs}0`)], "21/12 a 27/12", "2026-12-21");
  assert.deepEqual(achadas.map((x) => x.id), [1, 2]);
});

test("passo que falha põe tudo de volta, do primeiro ao último", async () => {
  const log = [];
  const passo = (n, motivo = null, volta = true) => ({ faz: async () => { log.push(`f${n}`); return motivo; }, volta: async () => { log.push(`v${n}`); return volta; } });
  assert.deepEqual(await fazerOuVoltar([passo(1), passo(2), passo(3, "caiu"), passo(4)]), { ok: false, motivo: "caiu", voltou: true });
  assert.deepEqual(log, ["f1", "f2", "f3", "v1", "v2", "v3"]);
  assert.deepEqual(await fazerOuVoltar([passo(1, null, false), passo(2, "caiu")]), { ok: false, motivo: "caiu", voltou: false });
  assert.deepEqual(await fazerOuVoltar([{ faz: async () => { throw new Error("rede"); } }]), { ok: false, motivo: "rede", voltou: true });
  assert.deepEqual(await fazerOuVoltar([passo(1)]), { ok: true });
});
