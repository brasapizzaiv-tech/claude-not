"use client";

// Cartão do vale-presente desenhado no navegador (canvas): a MESMA arte vira a
// imagem pro WhatsApp e o cartão de imprimir (A6; centralizado numa A4; ou 4
// por folha A4 deitada, pra lote). Proporção A6 deitado (148 × 105 mm).
//
// Layout de 11/12/2026 (pedido do Rafael: "está bem simplesinho, talvez com
// uma foto de fundo do restaurante; dá pra pegar ideias do site"):
//  - em cima, a foto do deck à noite (a mesma do site) escurecida do lado
//    esquerdo, onde fica o texto; do lado direito o restaurante aparece;
//  - embaixo, um canhoto claro (creme) com o código, a validade e o QR — claro
//    de propósito: gasta menos tinta e o leitor do caixa lê melhor;
//  - letras do site: Bitter (títulos) e Karla (texto miúdo).
// Cores da marca Brasa: laranja #C78340, escuro #211915, creme #EFE4D6.
import QRCode from "qrcode";
import { comoUsarVale, dataBR, formatarCodigo, type ValeCartao } from "@/lib/vale-presente";
import { bitter, karla } from "@/lib/vale-cartao-fontes";

const W = 1480, H = 1050;
/** Onde acaba a foto e começa o canhoto. */
const TOPO = 770;
const ESCURO = "#211915", LARANJA = "#C78340", CREME = "#EFE4D6", MARROM = "#7A5B3E";
const FOTO = "/site/img/deck-a-noite.jpg";
const MARGEM = 92;
/** Largura do texto sobre a foto: fica na parte escurecida. */
const LARG = 930;

const valorCurto = (n: number) =>
  Number.isInteger(n) ? `R$ ${n.toLocaleString("pt-BR")}` : n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

function carregar(src: string) {
  return new Promise<HTMLImageElement | null>((ok) => {
    const i = new Image();
    i.onload = () => ok(i);
    i.onerror = () => ok(null);
    i.src = src;
  });
}

function quebrar(ctx: CanvasRenderingContext2D, texto: string, largura: number, max: number) {
  const linhas: string[] = [];
  let atual = "";
  for (const p of texto.split(/\s+/).filter(Boolean)) {
    const t = atual ? `${atual} ${p}` : p;
    if (ctx.measureText(t).width <= largura) atual = t;
    else { if (atual) linhas.push(atual); atual = p; }
  }
  if (atual) linhas.push(atual);
  if (linhas.length > max) { linhas.length = max; linhas[max - 1] = linhas[max - 1].replace(/\s*\S*$/, "…"); }
  return linhas;
}

// Letra que cabe: diminui até o texto caber na largura.
function caber(ctx: CanvasRenderingContext2D, texto: string, fonte: (px: number) => string, px: number, largura: number) {
  let t = px;
  ctx.font = fonte(t);
  while (t > 20 && ctx.measureText(texto).width > largura) { t -= 4; ctx.font = fonte(t); }
  return t;
}

const TITULO = `${bitter.style.fontFamily}, Georgia, "Times New Roman", serif`;
const TEXTO = `${karla.style.fontFamily}, "Segoe UI", Arial, sans-serif`;
const serif = (px: number, peso = "700", estilo = "normal") => `${estilo} ${peso} ${px}px ${TITULO}`;
const sans = (px: number, peso = "400") => `${peso} ${px}px ${TEXTO}`;
const mono = (px: number) => `700 ${px}px Consolas, "Courier New", monospace`;

// O canvas só usa a letra do site se ela já estiver carregada; pede antes de
// desenhar. Sem internet/letra, cai na Georgia e no Segoe UI (não trava).
let letrasProntas: Promise<unknown> | null = null;
function carregarLetras() {
  if (typeof document === "undefined" || !document.fonts?.load) return Promise.resolve();
  letrasProntas ??= Promise.race([
    Promise.all([serif(60), serif(60, "400"), serif(60, "400", "italic"), sans(30), sans(30, "600"), sans(30, "700")].map((f) => document.fonts.load(f))),
    new Promise((ok) => setTimeout(ok, 3000)),
  ]).catch(() => {});
  return letrasProntas;
}

function cantos(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export async function desenharCartaoVale(v: ValeCartao): Promise<HTMLCanvasElement> {
  const cv = document.createElement("canvas");
  cv.width = W; cv.height = H;
  const ctx = cv.getContext("2d")!;
  const [foto, logo] = await Promise.all([carregar(FOTO), carregar("/logo-brasa-branco.png"), carregarLetras()]);

  // fundo: foto do restaurante (cobre a parte de cima) + véu escuro à esquerda
  ctx.fillStyle = ESCURO; ctx.fillRect(0, 0, W, H);
  if (foto) {
    const e = Math.max(W / foto.width, TOPO / foto.height);
    const fw = foto.width * e, fh = foto.height * e;
    ctx.save();
    ctx.beginPath(); ctx.rect(0, 0, W, TOPO); ctx.clip();
    ctx.drawImage(foto, (W - fw) / 2, (TOPO - fh) * 0.55, fw, fh);
    ctx.restore();
    const veu = ctx.createLinearGradient(0, 0, W, 0);
    veu.addColorStop(0, "rgba(33,25,21,0.94)");
    veu.addColorStop(0.5, "rgba(33,25,21,0.84)");
    veu.addColorStop(0.74, "rgba(33,25,21,0.48)");
    veu.addColorStop(1, "rgba(33,25,21,0.26)");
    ctx.fillStyle = veu; ctx.fillRect(0, 0, W, TOPO);
    const pe = ctx.createLinearGradient(0, TOPO - 170, 0, TOPO);
    pe.addColorStop(0, "rgba(33,25,21,0)");
    pe.addColorStop(1, "rgba(33,25,21,0.7)");
    ctx.fillStyle = pe; ctx.fillRect(0, TOPO - 170, W, 170);
  }

  // topo: logo + título
  ctx.textAlign = "left"; ctx.textBaseline = "alphabetic";
  if (logo) ctx.drawImage(logo, 64, 44, 190, 190);
  ctx.fillStyle = LARANJA; ctx.font = serif(66, "400", "italic");
  ctx.fillText("Vale-presente", 272, 138);
  ctx.fillStyle = CREME; ctx.font = sans(27, "600");
  ctx.fillText("Brasa Restaurante e Pizzaria", 274, 184);

  // valor — ou, no vale de item, o que a pessoa ganhou (aí o valor não aparece)
  ctx.fillStyle = "#ffffff";
  let y = 528;
  if (v.item) {
    // Numa linha se couber (letra de 124 até 84); senão em duas (100 até 60).
    let px = 124;
    let linhas: string[] = [v.item];
    for (; px >= 84; px -= 4) { ctx.font = serif(px); if (ctx.measureText(v.item).width <= LARG) break; }
    if (px < 84) {
      for (px = 100; px >= 60; px -= 4) { ctx.font = serif(px); linhas = quebrar(ctx, v.item, LARG, 3); if (linhas.length <= 2) break; }
      if (linhas.length > 2) { px = 60; ctx.font = serif(px); linhas = quebrar(ctx, v.item, LARG, 2); }
    }
    // Duas linhas: divide perto do meio, pra não sobrar uma palavra sozinha embaixo.
    if (linhas.length === 2) {
      const p = v.item.split(/\s+/).filter(Boolean);
      let melhor = Infinity;
      for (let i = 1; i < p.length; i++) {
        const a = p.slice(0, i).join(" "), b = p.slice(i).join(" ");
        const la = ctx.measureText(a).width, lb = ctx.measureText(b).width;
        if (la <= LARG && lb <= LARG && Math.abs(la - lb) < melhor) { melhor = Math.abs(la - lb); linhas = [a, b]; }
      }
    }
    const alto = Math.round(px * 1.12);
    let yi = linhas.length === 1 ? 430 : 372;
    for (const l of linhas) { ctx.fillText(l, MARGEM, yi); yi += alto; }
    if (linhas.length > 1) y = yi - alto + 82;
  } else {
    caber(ctx, valorCurto(v.valor), (px) => serif(px), 196, LARG);
    ctx.fillText(valorCurto(v.valor), MARGEM - 6, 440);
  }

  // para / de / recado
  if (v.para) {
    ctx.fillStyle = CREME; caber(ctx, `Para ${v.para}`, (px) => serif(px, "400"), 54, LARG);
    ctx.fillText(`Para ${v.para}`, MARGEM, y); y += 52;
  } else if (v.nomeEmBranco) {
    // Espaço claro pra escrever o nome à mão (caneta não aparece no fundo escuro).
    const alt = 84, topoEtq = y - 36;
    ctx.fillStyle = CREME; cantos(ctx, MARGEM, topoEtq, 760, alt, 14); ctx.fill();
    ctx.fillStyle = MARROM; ctx.font = sans(28, "700");
    ctx.fillText("Para", MARGEM + 26, topoEtq + 54);
    ctx.strokeStyle = "rgba(33,25,21,0.35)"; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(MARGEM + 104, topoEtq + 60); ctx.lineTo(MARGEM + 732, topoEtq + 60); ctx.stroke();
    y = topoEtq + alt + 48;
  }
  if (v.de) {
    ctx.fillStyle = LARANJA; caber(ctx, `um presente de ${v.de}`, (px) => sans(px, "600"), 34, LARG);
    ctx.fillText(`um presente de ${v.de}`, MARGEM, y); y += 48;
  }
  if (v.mensagem) {
    ctx.fillStyle = CREME; ctx.font = serif(31, "400", "italic");
    for (const l of quebrar(ctx, `“${v.mensagem}”`, LARG, 2)) { ctx.fillText(l, MARGEM, y + 6); y += 40; }
  }

  // canhoto claro: código, validade e QR
  ctx.fillStyle = CREME; ctx.fillRect(0, TOPO, W, H - TOPO);
  ctx.fillStyle = LARANJA; ctx.fillRect(0, TOPO - 6, W, 6);
  ctx.setLineDash([14, 12]); ctx.strokeStyle = "rgba(33,25,21,0.35)"; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(0, TOPO + 14); ctx.lineTo(W, TOPO + 14); ctx.stroke(); ctx.setLineDash([]);

  ctx.fillStyle = MARROM; ctx.font = sans(23, "700");
  ctx.fillText("CÓDIGO DO VALE", MARGEM, TOPO + 76);
  ctx.fillStyle = ESCURO; ctx.font = mono(88);
  ctx.fillText(formatarCodigo(v.codigo), MARGEM - 4, TOPO + 164);
  ctx.fillStyle = ESCURO; ctx.font = sans(28, "600");
  ctx.fillText(`Válido até ${dataBR(v.validade)} · ${comoUsarVale(v)}`, MARGEM, TOPO + 214);
  ctx.fillStyle = MARROM; ctx.font = sans(22);
  ctx.fillText("Av. Presidente Lucena, 1243 · Ivoti/RS · apresente o código no caixa", MARGEM, TOPO + 250);

  const q = 208;
  const qx = W - MARGEM - q, qy = TOPO + 42;
  const qrUrl = await QRCode.toDataURL(v.codigo, { errorCorrectionLevel: "M", margin: 0, width: q * 2, color: { dark: ESCURO, light: CREME } });
  const qr = await carregar(qrUrl);
  if (qr) ctx.drawImage(qr, qx, qy, q, q);

  return cv;
}

/** A imagem do cartão (JPEG: com a foto de fundo, PNG ficava com vários MB). */
export async function cartaoValeImagem(v: ValeCartao): Promise<Blob> {
  const cv = await desenharCartaoVale(v);
  return new Promise((ok, erro) => cv.toBlob((b) => (b ? ok(b) : erro(new Error("sem imagem"))), "image/jpeg", 0.92));
}

export type PapelCartao = "a6" | "a4" | "a4x4";

/**
 * Abre os cartões numa aba pra imprimir: "a6" (um cartão por folha, do tamanho
 * do papel), "a4" (um por folha, centralizado, com marca de corte) ou "a4x4"
 * (quatro por folha A4 deitada, com marca de corte — pra lote).
 */
export async function imprimirCartoesVale(vales: ValeCartao[], papel: PapelCartao, janela: Window) {
  const urls: string[] = [];
  // Um de cada vez: 60 cartões desenhados juntos travam o navegador.
  for (const v of vales) urls.push(URL.createObjectURL(await cartaoValeImagem(v)));
  const img = (u: string) => `<div class="corte"><img src="${u}" alt="Vale-presente"></div>`;
  let folhas = "";
  if (papel === "a4x4") {
    for (let i = 0; i < urls.length; i += 4) folhas += `<div class="folha">${urls.slice(i, i + 4).map(img).join("")}</div>`;
  } else {
    folhas = urls.map((u) => `<div class="folha">${img(u)}</div>`).join("");
  }
  const css = papel === "a6"
    ? `@page { size: 148mm 105mm; margin: 0 } .folha { width: 148mm; height: 105mm } .corte, img { width: 148mm; height: 105mm }`
    : papel === "a4"
      ? `@page { size: A4 portrait; margin: 0 } .folha { width: 210mm; height: 297mm; display: flex; align-items: center; justify-content: center } .corte { outline: 0.2mm dashed #bbb } .corte, img { width: 148mm; height: 105mm }`
      // 4 por folha: um pouco menor que A6 (140 × 99,3 mm), pra caber na margem que a impressora não imprime.
      : `@page { size: A4 landscape; margin: 0 } .folha { width: 297mm; height: 210mm; display: grid; grid-template-columns: 1fr 1fr; grid-template-rows: 1fr 1fr; align-items: center; justify-items: center } .corte { outline: 0.2mm dashed #bbb } .corte, img { width: 140mm; height: 99.3mm }`;
  const titulo = vales.length === 1 ? `Vale-presente ${formatarCodigo(vales[0].codigo)}` : `${vales.length} vales-presente`;
  const html = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>${titulo}</title><style>
    html, body { margin: 0; padding: 0; background: #fff }
    .folha { page-break-after: always; break-after: page; overflow: hidden }
    .folha:last-child { page-break-after: auto; break-after: auto }
    img { display: block; -webkit-print-color-adjust: exact; print-color-adjust: exact }
    ${css}
  </style></head><body>${folhas}
  <scr${""}ipt>window.onload=function(){setTimeout(function(){window.print();},300);}</scr${""}ipt></body></html>`;
  janela.document.open();
  janela.document.write(html);
  janela.document.close();
}
