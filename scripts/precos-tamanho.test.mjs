import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

// Os arquivos do sistema importam sem ".ts"; o node direto precisa da extensão.
registerHooks({ resolve: (s, c, n) => n(/^\.\/[\w-]+$/.test(s) ? `${s}.ts` : s, c) });
const { precoIlegivel, precosPorTamanho, valorIlegivel } = await import("../src/lib/precos-tamanho.ts");

test("preço certo grava, vazio e zero apagam", () => {
  assert.deepEqual(precosPorTamanho([["nome", "x"], ["preco_", "9"], ["preco_g", "89,90"], ["preco_m", "1.250,00"], ["preco_p", " "], ["preco_mini", "0"]]),
    { ok: true, com: [{ tamanho_id: "g", preco: 89.9 }, { tamanho_id: "m", preco: 1250 }], sem: ["p", "mini"] });
});

test("um preço ilegível para tudo, sem apagar nada", () => {
  for (const ruim of ["1,2,3", "abc", "-5", "12,5o"]) {
    const r = precosPorTamanho([["preco_g", "89,90"], ["preco_m", ruim]]);
    assert.equal(r.ok, false);
    assert.ok(r.mensagem.includes(ruim));
  }
});

test("vazio não é ilegível", () => {
  assert.equal(precoIlegivel(""), false);
  assert.equal(precoIlegivel(null), false);
  assert.equal(precoIlegivel("12.50"), false);
  assert.equal(precoIlegivel("12,50,"), true);
});

test("formulário: diz qual campo não deu para entender, e vazio passa", () => {
  const fd = new Map([["valor", "10,50"], ["minimo", ""], ["max_usos", "dez"]]);
  const campos = [["valor", "Valor"], ["minimo", "Pedido mínimo"], ["max_usos", "Limite de usos"]];
  assert.match(valorIlegivel(fd, campos), /"dez" em Limite de usos.*Nada foi salvo/);
  assert.equal(valorIlegivel(fd, campos.slice(0, 2)), null);
  assert.equal(valorIlegivel(fd, [["nao_veio", "X"]]), null);
});
