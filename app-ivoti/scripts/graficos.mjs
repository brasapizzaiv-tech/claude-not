// Gera os desenhos do app do Ivoti Auto Clube a partir da logo oficial
// (graficos/logo.png). Uso, na raiz do repositório: node app-ivoti/scripts/graficos.mjs
import sharp from "sharp";
import { mkdirSync, writeFileSync } from "node:fs";

const FUNDO = "#09090b";
const pasta = "app-ivoti/graficos";
const logo = `${pasta}/logo.png`;

async function desenho(w, h, largura, arquivo, { fundo = true } = {}) {
  const base = sharp({ create: { width: w, height: h, channels: 4, background: fundo ? FUNDO : { r: 0, g: 0, b: 0, alpha: 0 } } })
    .composite([{ input: await sharp(logo).resize({ width: largura }).png().toBuffer(), gravity: "center" }]);
  // A App Store recusa ícone com transparência.
  const png = await base.png().toBuffer();
  await (fundo ? sharp(png).flatten({ background: FUNDO }).removeAlpha() : sharp(png)).png().toFile(arquivo);
}

await desenho(1024, 1024, 860, `${pasta}/icone-1024.png`);
await desenho(512, 512, 430, `${pasta}/icone-512.png`);
// Adaptativo: o Android só garante um círculo de 61% no meio.
await desenho(512, 512, 290, `${pasta}/frente-512.png`, { fundo: false });
await desenho(1024, 500, 760, `${pasta}/capa-1024x500.png`);

const splash = "app-ivoti/ios/App/App/Assets.xcassets/Splash.imageset";
mkdirSync(splash, { recursive: true });
// O iPhone corta os lados para encher a tela: a logo fica no miolo.
await desenho(2732, 2732, 900, `${splash}/splash.png`);
writeFileSync(`${splash}/Contents.json`, JSON.stringify({ images: [{ idiom: "universal", filename: "splash.png", scale: "1x" }], info: { author: "xcode", version: 1 } }, null, 2) + "\n");
console.log("ok", pasta);
