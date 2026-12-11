// Gera os desenhos do Motelli Vendas (o mesmo da prancheta do app web
// /vendedor da distribuidora: prancheta branca sobre grafite).
//   app-vendas/graficos/icone-1024.png   ícone do iPhone (sem transparência)
//   app-vendas/graficos/icone-512.png    ícone da Play e do Android
//   app-vendas/graficos/frente-512.png   camada de frente do ícone adaptativo (zona segura)
//   app-vendas/graficos/capa-1024x500.png imagem de capa da Play
// Uso (na raiz do repositório): node app-vendas/scripts/graficos.mjs
import sharp from "sharp";
import { mkdirSync } from "node:fs";

const FUNDO = "#141413";
const pasta = "app-vendas/graficos";
mkdirSync(pasta, { recursive: true });

// Prancheta desenhada numa caixa 100×100 (escala livre).
const prancheta = (cor) => `
  <rect x="26" y="20" width="48" height="62" rx="8" fill="none" stroke="${cor}" stroke-width="6"/>
  <rect x="38" y="13" width="24" height="12" rx="4" fill="${FUNDO}" stroke="${cor}" stroke-width="5"/>
  <rect x="36" y="40" width="28" height="6" rx="3" fill="${cor}"/>
  <rect x="36" y="52" width="28" height="6" rx="3" fill="${cor}"/>
  <rect x="36" y="64" width="18" height="6" rx="3" fill="${cor}"/>`;

function svg(lado, escala, fundo = true) {
  const d = (100 * escala) / 2;
  const t = `translate(${lado / 2 - d} ${lado / 2 - d}) scale(${escala})`;
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${lado}" height="${lado}">
    ${fundo ? `<rect width="100%" height="100%" fill="${FUNDO}"/>` : ""}
    <g transform="${t}">${prancheta("#ffffff")}</g></svg>`);
}

await sharp(svg(1024, 7.2)).flatten({ background: FUNDO }).png().toFile(`${pasta}/icone-1024.png`);
await sharp(svg(512, 3.6)).flatten({ background: FUNDO }).png().toFile(`${pasta}/icone-512.png`);
// Adaptativo: o Android corta até 1/3 da borda; o desenho fica no miolo.
await sharp(svg(512, 2.6, false)).png().toFile(`${pasta}/frente-512.png`);

const capa = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="500">
  <rect width="100%" height="100%" fill="${FUNDO}"/>
  <g transform="translate(70 100) scale(3)">${prancheta("#ffffff")}</g>
  <text x="410" y="235" font-family="Segoe UI, Arial" font-size="68" font-weight="700" fill="#ffffff">Motelli Vendas</text>
  <text x="412" y="295" font-family="Segoe UI, Arial" font-size="30" fill="#c9c3bb">Pedidos na rua, com ou sem internet</text>
</svg>`);
await sharp(capa).png().toFile(`${pasta}/capa-1024x500.png`);
console.log("ok", pasta);
