// Testes do "Montar o salão" (migration 0368): planta, lugares, virar, juntar.
// Rode: node --test scripts/montar-salao.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import * as S from "../src/lib/montar-salao.ts";

const p = S.plantaDaEmpresa("brasa");
const solto = () => {
  const mt = S.montagemNormal(p);
  return { ...mt, t: Object.fromEntries(Object.entries(mt.t).map(([m, v]) => [m, { x: v.x, y: v.y, r: v.r }])) };
};
const por = (mt, m, x, y, r = 0) => ({ ...mt, t: { ...mt.t, [m]: { x, y, r } } });
const blocoDa = (c, m) => c.blocos[c.blocoDe[m]];

test("salão no lugar normal: 1 a 47 sem a 13, 160 lugares, nada batendo", () => {
  const c = S.calcular(p, S.montagemNormal(p), []);
  assert.equal(c.mesas.length, 46);
  assert.equal(c.mesas.includes(13), false);
  assert.equal(c.cadeiras.length, 160);
  assert.equal(c.cadeiras.filter((x) => x.mesa >= 36).length, 40, "deck");
  assert.equal(c.batendo.size, 0);
  assert.equal(c.cadeiras.filter((x) => x.apertada).length, 0);
});

test("empresa sem planta não ganha a do Brasa", () => {
  assert.equal(S.plantaDaEmpresa("beeis"), null);
  assert.equal(S.plantaDaEmpresa("constructor"), null);
  assert.equal(S.plantaDaEmpresa(null), null);
});

test("a ponta só conta quando é posta à mão", () => {
  let mt = por(por(solto(), 9, 240, 150), 10, 282, 150);
  let c = S.calcular(p, mt, []);
  assert.deepEqual(blocoDa(c, 9).mesas, [9, 10]);
  assert.equal(blocoDa(c, 9).lugares, 8);
  assert.deepEqual(c.vagas.filter((v) => [9, 10].includes(v.mesa)).map((v) => v.ponta).sort(), ["10:1", "9:-1"]);
  mt = S.porGrupo({ ...mt, pontas: ["9:-1"] }, c, "r1", 10);
  c = S.calcular(p, mt, ["r1"]);
  assert.equal(c.lugaresDe.r1, 9);
});

test("juntar pelo lado das cadeiras perde as cadeiras do meio", () => {
  const c = S.calcular(p, por(por(solto(), 9, 260, 130), 10, 260, 158), []);
  assert.equal(blocoDa(c, 9).lugares, 4);
});

test("a mesa de 2 se vira sozinha ao entrar na fileira (a 44 e a 45 do Rafael)", () => {
  let mt = solto();
  const { x, y } = mt.t[37];
  mt = por(por(por(mt, 36, 560, 300, 1), 45, x, y + 35), 44, x, y + 63);
  const das2 = (c) => c.cadeiras.filter((k) => k.mesa === 44 || k.mesa === 45).length;
  assert.equal(das2(S.calcular(p, mt, [])), 1);
  assert.equal(das2(S.calcular(p, S.acertarQuadradas(p, mt, [44, 45]), [])), 4);
});

test("virar: quatro voltas devolvem tudo ao lugar, e a fileira continua junta", () => {
  const mt = { ...por(por(solto(), 9, 240, 150), 10, 282, 150), pontas: ["10:1"] };
  const um = S.virar(p, mt, [9, 10]);
  assert.deepEqual(blocoDa(S.calcular(p, um, []), 9).mesas, [9, 10]);
  assert.equal(um.t[9].r, 1);
  let v = mt;
  for (let i = 0; i < 4; i++) v = S.virar(p, v, [9, 10]);
  assert.deepEqual(v, mt);
});

test("a cadeira de ponta acompanha a mesa ao virar", () => {
  const mt = { ...por(solto(), 9, 260, 130), pontas: ["9:1"] };
  const pos = (m) => {
    const c = S.calcular(p, m, []).cadeiras.find((x) => x.ponta);
    return [Math.round(c.x - 260), Math.round(c.y - 130)];
  };
  assert.deepEqual(pos(mt), [27, 0]);
  const v1 = S.virar(p, mt, [9]);
  assert.deepEqual(pos(v1), [0, 27]);
  assert.deepEqual(pos(S.virar(p, v1, [9])), [-27, 0]);
});

test("ímã encosta a mesa solta perto e não mexe na que está longe", () => {
  const mt = por(por(solto(), 9, 230, 150), 10, 275, 153);
  const g = S.grudar(p, mt, [10]).t[10];
  assert.deepEqual([g.x, g.y], [272, 150]);
  const longe = por(por(solto(), 9, 260, 60), 10, 260, 150);
  assert.equal(S.grudar(p, longe, [10]), longe);
});

test("a reserva fica com a fileira quando uma mesa sai, e sai ao tocar de novo", () => {
  let mt = por(por(solto(), 9, 240, 150), 10, 282, 150);
  let c = S.calcular(p, mt, ["r1"]);
  mt = S.porGrupo(mt, c, "r1", 10);
  c = S.calcular(p, mt, ["r1"]);
  assert.deepEqual(S.mesasDoGrupo(c, "r1"), [9, 10]);
  assert.deepEqual(S.passarReserva(mt, c, 10).grupos, { r1: [9] });
  assert.deepEqual(S.porGrupo(mt, c, "r1", 9).grupos, {});
  assert.deepEqual(S.porGrupo(mt, c, "r2", 9).grupos, { r2: [9] }, "outra reserva toma o lugar");
});

test("uma reserva pode ficar em dois blocos e soma os dois", () => {
  let mt = solto();
  mt = S.porGrupo(mt, S.calcular(p, mt, ["r1"]), "r1", 9);
  mt = S.porGrupo(mt, S.calcular(p, mt, ["r1"]), "r1", 6);
  const c = S.calcular(p, mt, ["r1"]);
  assert.equal(c.lugaresDe.r1, 10);
  assert.deepEqual(S.mesasDoGrupo(c, "r1"), [6, 9]);
});

test("reserva cancelada não segura mesa", () => {
  const mt = { ...S.montagemNormal(p), grupos: { velha: [9] } };
  assert.equal(S.calcular(p, mt, []).blocos.some((b) => b.grupo), false);
});

test("mesa na mureta, no canto ou em cima de outra é avisada", () => {
  const c = S.calcular(p, por(por(solto(), 9, 165, 230), 10, 39, 49), []);
  assert.ok(c.batendo.has(9), "mureta entre a 27 e a 7");
  assert.ok(c.batendo.has(10) && c.batendo.has(35));
});

test("limparMontagem joga fora o que não existe e completa o que falta", () => {
  const r = S.limparMontagem(p, {
    t: { 9: { x: 200.123, y: 1e9, r: 1 }, 13: { x: 1, y: 1 }, 10: { x: "a", y: 2 } },
    grupos: { "r-1": [9, 9, 99, "10"], "r-2": [9], "<x>": [8] },
    avulsos: [{ id: "a1", nome: " 4 casais ", pessoas: 8 }, { id: "a1", nome: "de novo", pessoas: 2 }, { id: "a2", nome: "", pessoas: 2 }, { id: "a3", nome: "x", pessoas: 0 }],
    pontas: ["9:1", "9:1", "9:2", "13:1", "9:1:1", 5],
    kids: [1, NaN],
    lixo: true,
  });
  assert.deepEqual(r.t[9], { x: 200.12, y: 636, r: 1 });
  assert.equal(Object.keys(r.t).length, 46);
  assert.deepEqual(r.t[10], S.montagemNormal(p).t[10]);
  assert.deepEqual(r.grupos, { "r-1": [9, 10] });
  assert.deepEqual(r.avulsos, [{ id: "a1", nome: "4 casais", pessoas: 8 }]);
  assert.deepEqual(r.pontas, ["9:1"]);
  assert.deepEqual(r.kids, p.kids);
  assert.equal("lixo" in r, false);
  for (const ruim of [null, undefined, 5, "x", []]) assert.deepEqual(S.limparMontagem(p, ruim), S.montagemNormal(p));
  const ok = S.montagemNormal(p);
  assert.deepEqual(S.limparMontagem(p, JSON.parse(JSON.stringify(ok))), ok, "ida e volta pelo banco");
});

test("textos da tela e da recepção", () => {
  assert.equal(S.textoMesas([39, 36, 37, 38, 41, 43, 42]), "36 a 39, 41 a 43");
  assert.equal(S.textoMesas([5, 4, 9]), "4, 5, 9");
  assert.equal(S.textoMesas([]), "");
  assert.equal(S.rotuloMesa("12"), "Mesa 12");
  assert.equal(S.rotuloMesa("36 a 39"), "Mesas 36 a 39");
  assert.equal(S.rotuloMesa("4, 5"), "Mesas 4, 5");
  assert.equal(S.rotuloMesa("deck"), "Mesa deck");
  assert.deepEqual(S.situacaoDoGrupo(10, 0), { ok: false, texto: "sem mesa" });
  assert.equal(S.situacaoDoGrupo(10, 9).texto, "falta 1 lugar");
  assert.equal(S.situacaoDoGrupo(10, 10).ok, true);
  assert.deepEqual(
    S.nomesCurtos([{ id: "1", nome: "ana paula" }, { id: "2", nome: "Ana Costa" }, { id: "3", nome: "Nair" }, { id: "4", nome: "4 casais", avulso: true }]),
    { 1: "Ana P.", 2: "Ana C.", 3: "Nair", 4: "4 casais" },
  );
});
