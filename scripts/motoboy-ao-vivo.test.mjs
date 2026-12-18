import { test } from "node:test";
import assert from "node:assert/strict";
import { ajustarAtraso, atrasoDa, juntarPontos, posicaoEm } from "../src/lib/motoboy-ao-vivo.ts";

const p = (s, lat) => ({ lat, lng: -51, ms: s * 1000 });

test("entre dois pontos anda no ritmo do tempo, sem pular", () => {
  const t = [p(0, 0), p(4, 4), p(8, 4)];
  assert.equal(posicaoEm(t, 1000).lat, 1);
  assert.equal(posicaoEm(t, 3000).lat, 3);
  assert.equal(posicaoEm(t, 6000).lat, 4);
  assert.equal(posicaoEm(t, 99_000).lat, 4, "sem ponto novo, fica no último");
  assert.equal(posicaoEm(t, -5000).lat, 0);
  assert.equal(posicaoEm([], 0), null);
});

test("depois de parado, sai do lugar só perto do ponto novo", () => {
  const t = [p(0, 0), p(100, 8)];
  assert.equal(posicaoEm(t, 50_000).lat, 0);
  assert.equal(posicaoEm(t, 96_000).lat, 4);
});

test("pontos repetidos e fora de ordem não bagunçam a trilha", () => {
  const t = juntarPontos([p(0, 0), p(8, 8)], [p(4, 4), p(8, 8), { lat: NaN, lng: 1, ms: 9 }]);
  assert.deepEqual(t.map((x) => x.lat), [0, 4, 8]);
  assert.deepEqual(juntarPontos(t, [p(500, 9)]).map((x) => x.lat), [9], "só o rastro recente");
});

test("o atraso acompanha o celular: 4 s no novo, 15 s no app que ainda não atualizou", () => {
  assert.equal(atrasoDa([p(0, 0)]), 8000);
  assert.equal(atrasoDa([p(0, 0), p(4, 1), p(8, 2)]), 10_000);
  assert.equal(atrasoDa([p(0, 0), p(15, 1), p(30, 2)]), 21_000);
  assert.equal(atrasoDa([p(0, 0), p(300, 1), p(304, 2)]), 10_000, "pausa longa não conta");
});

test("mudando o atraso, o motoboy nunca anda de ré", () => {
  let atraso = 8000, antes = -Infinity;
  for (let t = 0; t < 60_000; t += 16) { atraso = ajustarAtraso(atraso, 21_000, 16); assert.ok(t - atraso > antes); antes = t - atraso; }
  assert.equal(atraso, 21_000);
});

// Uma volta inteira, com a busca do painel de 4 em 4 s e internet variando: em
// cada quadro o passo tem que ser pequeno (era isso que aparecia como tranco).
for (const [nome, cada] of [["celular atualizado", 4], ["celular antigo", 16]]) {
  test(`a 40 km/h o passo entre dois quadros fica pequeno (${nome})`, () => {
    const vel = 11, chega = []; // m/s
    for (let s = 0; s <= 240; s += cada) chega.push({ em: s * 1000 + 300 + (s * 37) % 900, p: { lat: s * vel, lng: 0, ms: s * 1000 } });
    let trilha = [], atraso = null, ultimo = null, maior = 0, parado = 0, quadros = 0;
    for (let t = 0; t <= 240_000; t += 33) {
      if (t % 4000 < 33) trilha = juntarPontos(trilha, chega.filter((x) => x.em <= t).map((x) => x.p));
      if (!trilha.length) continue;
      atraso = atraso === null ? atrasoDa(trilha) : ajustarAtraso(atraso, atrasoDa(trilha), 33);
      const x = posicaoEm(trilha, t - atraso).lat;
      if (t > 60_000) { maior = Math.max(maior, Math.abs(x - ultimo)); quadros++; if (x === ultimo) parado++; }
      ultimo = x;
    }
    assert.ok(maior < 1, `passo de ${maior.toFixed(2)} m`);
    assert.equal(parado, 0, `${parado} de ${quadros} quadros parado`);
  });
}
