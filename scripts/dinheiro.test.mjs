// Leitura única de dinheiro (src/lib/dinheiro.ts).
// Rode: node --test scripts/dinheiro.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { campoDinheiro, dinheiroOuZero, lerDinheiro } from "../src/lib/dinheiro.ts";

const casos = (lista) => { for (const [texto, esperado] of lista) assert.equal(lerDinheiro(texto), esperado, JSON.stringify(texto)); };

test("os quatro jeitos de digitar", () => {
  casos([["12,50", 12.5], ["12.50", 12.5], ["1.250,00", 1250], ["1250", 1250]]);
});

test("ponto ambíguo: três números depois é milhar; um, dois ou quatro são centavos", () => {
  casos([["1.250", 1250], ["12.500", 12500], ["125.000", 125000], ["1.250.000", 1250000], ["12.5", 12.5], ["1.25", 1.25], ["0.0625", 0.0625], ["0.250", 0.25], ["1250.000", 1250]]);
});

test("com R$, espaço, sinal e enquanto a pessoa ainda digita", () => {
  casos([["R$ 12,50", 12.5], ["R$\u00a01.250,00", 1250], [" 7 ", 7], ["-10,50", -10.5], ["-R$ 3,00", -3], ["R$ -3,00", -3], ["12,", 12], ["12.", 12], [",50", 0.5], [".50", 0.5], ["0", 0], ["-0", 0]]);
});

test("vazio e o que não dá para entender viram null, nunca zero", () => {
  casos([["", null], ["  ", null], [null, null], [undefined, null], ["abc", null], ["12abc", null], ["1,2,3", null], ["1.25,00", null], ["1,250.00", null], ["1.2.3", null], [",", null], [".", null], ["-", null], ["R$", null], [NaN, null]]);
  assert.equal(dinheiroOuZero("abc"), 0);
  assert.equal(dinheiroOuZero("12.50"), 12.5);
});

test("número que já é número não é relido como texto", () => {
  casos([[1.285, 1.285], [1250, 1250], [0, 0]]);
});

test("valor do banco volta igual depois de passar pelo campo", () => {
  for (const n of [94.9, 1.285, 1250, 0.35, 105712, 0]) assert.equal(lerDinheiro(campoDinheiro(n)), n);
  assert.equal(campoDinheiro("89.90"), "89,90");
  assert.equal(campoDinheiro(null), "");
});

test("nenhuma tela apaga os pontos por conta própria", () => {
  // Estes leem arquivo ou página de fora, sempre no formato brasileiro, ou são
  // quantidade/peso com regra própria.
  const podem = new Set([
    "lib/dinheiro.ts", "lib/format.ts", "lib/cofre.ts", "lib/comprovante-pix-sicoob.ts", "lib/fatura.ts",
    "lib/nfce-consulta-parse.ts", "lib/pedido-pagamento-core.ts",
    "lib/produtos-tela.ts", // quantidade: em kg e L pergunta em vez de adivinhar (produtos-tela.test.mjs)
  ]);
  const achados = [];
  const raiz = new URL("../src/", import.meta.url);
  for (const f of readdirSync(raiz, { recursive: true })) {
    const nome = String(f).replaceAll("\\", "/");
    if (!/\.tsx?$/.test(nome) || podem.has(nome)) continue;
    if (/replace\(\/\\\.\/g, ?""\)\.replace\(/.test(readFileSync(new URL(nome.split("/").map(encodeURIComponent).join("/"), raiz), "utf8"))) achados.push(nome);
  }
  assert.deepEqual(achados, []);
});
