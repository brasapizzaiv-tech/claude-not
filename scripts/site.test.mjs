// Site público (public/site/index.html): o que não pode sumir numa troca de visual.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const html = fs.readFileSync(new URL("../public/site/index.html", import.meta.url), "utf8");

test("site: toda foto, letra e logo citada existe no projeto", () => {
  const citados = [...html.matchAll(/\/site\/[\w./-]+\.(?:webp|jpg|png|woff2)/g)].map((m) => m[0]);
  assert.ok(citados.length > 20);
  for (const c of new Set(citados)) assert.ok(fs.existsSync(new URL(`../public${c}`, import.meta.url)), c);
});

test("site: os links antigos continuam caindo no lugar certo", () => {
  for (const id of ["reservas", "cardapio", "precos", "horarios", "servicos", "fotos", "videos"])
    assert.equal(html.split(`id="${id}"`).length - 1, 1, id);
});

test("site: reserva leva tudo o que o sistema espera", () => {
  const envio = html.slice(html.indexOf('method:"POST"'));
  for (const campo of ["nome", "telefone", "data", "turno", "chegada", "adultos", "criancas", "lugar", "ocasiao", "nascimento", "observacao", "canal"])
    assert.match(envio, new RegExp(`[{,]\\s*${campo}:`), campo);
});

test("site: anúncios, cookies e Google continuam ligados", () => {
  for (const t of ["window.BRASA_ADS", "window.BRASA_META", 'brasaConversao("reserva")', 'brasaConversao("whatsapp")', "aviso-cookies", "application/ld+json", 'rel="canonical"'])
    assert.ok(html.includes(t), t);
  assert.ok(!html.includes("noindex"));
  JSON.parse(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/.exec(html)[1]);
});

test("site: os comandos da página não têm erro de escrita", () => {
  for (const m of html.matchAll(/<script>([\s\S]*?)<\/script>/g)) assert.doesNotThrow(() => new Function(m[1]));
});
