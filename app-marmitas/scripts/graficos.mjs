// Gera os desenhos do Motelli Marmitas: a marmita de alumínio vista de cima,
// com os vãos nas cores da comida (a mesma da pesquisa em /marmitas).
// Uso (na raiz do repositório): node app-marmitas/scripts/graficos.mjs
import sharp from "sharp";
import { mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs";

const FUNDO = "#E57A2C";
const pasta = "app-marmitas/graficos";
mkdirSync(pasta, { recursive: true });

// Desenhada numa caixa 100×100.
const marmita = `
  <rect x="10" y="17" width="80" height="66" rx="15" fill="#FFF8EF"/>
  <rect x="17" y="24" width="66" height="22" rx="8" fill="#F3D79A"/>
  <rect x="17" y="51" width="30.5" height="25" rx="8" fill="#8A3B22"/>
  <rect x="52.5" y="51" width="30.5" height="25" rx="8" fill="#6FA544"/>`;
const branca = `
  <path fill="#fff" fill-rule="evenodd" d="M25 17h50a15 15 0 0 1 15 15v36a15 15 0 0 1-15 15H25a15 15 0 0 1-15-15V32a15 15 0 0 1 15-15zM25 25a6 6 0 0 0-6 6v9a6 6 0 0 0 6 6h50a6 6 0 0 0 6-6v-9a6 6 0 0 0-6-6zM25 54a6 6 0 0 0-6 6v9a6 6 0 0 0 6 6h15a6 6 0 0 0 6-6v-9a6 6 0 0 0-6-6zM60 54a6 6 0 0 0-6 6v9a6 6 0 0 0 6 6h15a6 6 0 0 0 6-6v-9a6 6 0 0 0-6-6z"/>`;

function svg(lado, escala, { fundo = true, desenho = marmita } = {}) {
  const t = lado / 2 - 50 * escala;
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${lado}" height="${lado}">
    ${fundo ? `<rect width="100%" height="100%" fill="${FUNDO}"/>` : ""}
    <g transform="translate(${t} ${t}) scale(${escala})">${desenho}</g></svg>`);
}
const salva = (buf, nome, liso = true) => (liso ? sharp(buf).flatten({ background: FUNDO }) : sharp(buf)).png().toFile(`${pasta}/${nome}`);

await salva(svg(1024, 8), "icone-1024.png");
await salva(svg(512, 4), "icone-512.png");
// Adaptativo: o Android corta até 1/3 da borda; o desenho fica no miolo.
await salva(svg(512, 3, { fundo: false }), "frente-512.png", false);
// Aviso na barra do Android: só a silhueta branca.
await salva(svg(96, 0.96, { fundo: false, desenho: branca }), "notificacao-96.png", false);
await salva(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="500">
  <rect width="100%" height="100%" fill="${FUNDO}"/>
  <g transform="translate(60 75) scale(3.5)">${marmita}</g>
  <text x="430" y="238" font-family="Segoe UI, Arial" font-size="62" font-weight="700" fill="#1C120C">Motelli Marmitas</text>
  <text x="432" y="298" font-family="Segoe UI, Arial" font-size="31" fill="#1C120C">Peça a marmita da empresa pelo celular</text>
</svg>`), "capa-1024x500.png");

// Tela de abertura do iPhone.
const splash = "app-marmitas/ios/App/App/Assets.xcassets/Splash.imageset";
for (const f of readdirSync(splash)) if (f.endsWith(".png")) rmSync(`${splash}/${f}`);
await sharp(svg(2732, 6)).flatten({ background: FUNDO }).png().toFile(`${splash}/splash.png`);
writeFileSync(`${splash}/Contents.json`, JSON.stringify({ images: [{ idiom: "universal", filename: "splash.png", scale: "1x" }], info: { author: "xcode", version: 1 } }, null, 2) + "\n");
console.log("ok", pasta);
