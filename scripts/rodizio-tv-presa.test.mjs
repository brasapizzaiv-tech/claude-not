import test from "node:test";
import assert from "node:assert/strict";
import { abertoDesdeTv } from "../src/lib/rodizio.ts";

const br = (d, h) => Date.parse(`${d}T${h}:00-03:00`);
const aparece = (pedido, agora) => new Date(pedido).toISOString() >= abertoDesdeTv(agora);

test("TV: pizza esquecida na sexta 23h não segura a TV no sábado de manhã", () => {
  const p = br("2026-12-18", "23:00");
  assert.equal(aparece(p, br("2026-12-19", "07:59")), false);
  assert.equal(aparece(p, br("2026-12-19", "05:00")), false);
});

test("TV: durante o turno o pedido aberto continua na tela, mesmo depois da meia-noite", () => {
  const p = br("2026-12-18", "22:32");
  for (const [d, h] of [["2026-12-18", "22:33"], ["2026-12-18", "23:59"], ["2026-12-19", "00:40"], ["2026-12-19", "04:59"]])
    assert.equal(aparece(p, br(d, h)), true, h);
});

test("TV: pedido aberto há mais de 10 h sai, e o de dia novo aparece", () => {
  assert.equal(aparece(br("2026-12-19", "11:40"), br("2026-12-19", "21:45")), false);
  assert.equal(aparece(br("2026-12-19", "18:40"), br("2026-12-19", "19:00")), true);
  assert.equal(aparece(br("2026-12-19", "05:10"), br("2026-12-19", "05:20")), true);
});
