// Comanda da COZINHA em ESC/POS (bytes direto pra térmica, sem PDF).
//
// Por quê (05/12/2026): o PDF passa pelo driver do Windows, que tem um
// comprimento máximo de folha (Elgin i8 da pizzaria: ~297 mm). Pedido grande
// (6–7 marmitas) passava disso e o fim era CORTADO sem aviso — pedidos nº 8 de
// 28/11 e nº 5 e nº 8 de 05/12. Dividir em duas folhas não serve (a cozinha
// quer uma tira só). Em ESC/POS não existe folha: a tira sai do tamanho que
// for, e a letra da própria impressora é mais nítida.
//
// Mesmo desenho da comanda em PDF (comanda-pdf.ts): destaque do horário,
// número grande, nome, etapas da marmita em destaque, borda da pizza, OBS.
import { CupomEscPos, quebrarLinhas, qrBits } from "@/lib/escpos";
import { ehLinhaDeBorda, linhasComSabores, separarQtd } from "@/lib/sabores-linhas";
import type { ComandaConfig, ComandaPdfDados } from "@/lib/comanda-pdf";

const GS = 0x1d;
const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

export function gerarComandaEscPos(d: ComandaPdfDados, cfg?: ComandaConfig | null): Buffer {
  const c = { largura: 80, precos: false, garcom: true, hora: true, agrupar: false, qtdCat: false, destObs: false, ...(cfg ?? {}) };
  const cols = c.largura <= 60 ? 32 : 48;
  const p = new CupomEscPos(cols);
  // Letra branca no fundo preto (GS B): faz o papel da moldura do PDF.
  const invertido = (on: boolean) => p.raw(GS, 0x42, on ? 1 : 0);
  // Texto quebrado na largura certa pro tamanho da letra (letra dobrada = metade das colunas).
  const bloco = (t: string, o: { w?: number; h?: number; negrito?: boolean; inv?: boolean; recuo?: string } = {}) => {
    const w = o.w ?? 1, h = o.h ?? 1, recuo = o.recuo ?? "";
    const larg = Math.floor(cols / w);
    p.tamanho(w, h).negrito(!!o.negrito);
    for (const l of quebrarLinhas(t, larg - recuo.length - (o.inv ? 2 : 0))) {
      if (o.inv) { p.texto(recuo); invertido(true).texto(` ${l} `); invertido(false).linha(); }
      else p.linha(recuo + l);
    }
    p.tamanho(1, 1).negrito(false);
  };
  // Marcador do sabor ("  • A"): o bullet não existe na página de código da térmica.
  const limpa = (l: string) => l.replace(/•/g, "-");
  // Escolha em dobro ("2x Legumes"): a quantidade sai em letra dobrada, branca
  // no fundo preto, pra ninguém montar uma porção só (08/12/2026).
  const comQtd = (qtd: number, resto: string) => {
    const recuo = "   ";
    const marca = ` ${qtd}x `;
    const usado = recuo.length + marca.length * 2 + 1;
    const ls = quebrarLinhas(resto, Math.max(8, cols - usado));
    p.negrito(true).tamanho(1, 2).texto(recuo);
    p.tamanho(2, 2);
    invertido(true).texto(marca);
    invertido(false).tamanho(1, 2).linha(` ${ls[0] ?? ""}`);
    for (const l of ls.slice(1)) p.linha(" ".repeat(usado) + l);
    p.tamanho(1, 1).negrito(false);
  };

  p.init().alinhar("c");
  if (d.destaque) {
    for (const l of d.destaque.split("\n")) bloco(l, { w: 2, h: 2, negrito: true, inv: true });
    p.linha();
  }
  if (d.numero) bloco(`${(d.rotuloNumero || "COMANDA").toUpperCase()} ${d.numero}`, { w: 3, h: 3, negrito: true });
  bloco(d.mesa, { w: 2, h: 2, negrito: true });
  if (c.hora) p.linha(d.hora);
  if (c.garcom && d.garcom) p.linha(`Garçom: ${d.garcom}`);
  p.alinhar("l").tracejada();

  let total = 0;
  const item = (it: ComandaPdfDados["itens"][number]) => {
    const linhas = linhasComSabores(it.descricao || "");
    const q = Number.isInteger(Number(it.qtd)) ? `${it.qtd}x ` : "";
    const valor = c.precos && it.preco != null ? it.preco * it.qtd : null;
    if (valor != null) total += valor;
    bloco(`${q}${limpa(linhas[0])}`, { w: 2, h: 2, negrito: true });
    if (valor != null) p.alinhar("r").linha(brl(valor)).alinhar("l");
    for (const l of linhas.slice(1)) {
      const t = limpa(l);
      if (t.startsWith("» ")) {
        // Borda da pizza maior; etapa da marmita ("PRATOS QUENTES") em destaque.
        if (ehLinhaDeBorda(l)) bloco(t.slice(2).toUpperCase(), { w: 2, h: 2, negrito: true, inv: true, recuo: " " });
        else bloco(t.slice(2).toUpperCase(), { h: 2, negrito: true, inv: true, recuo: " " });
        continue;
      }
      if (/^obs\b/i.test(t.trim())) {
        bloco(`OBS: ${t.trim().replace(/^obs\.?:?\s*/i, "")}`, { h: 2, negrito: true, inv: true });
        continue;
      }
      const q = separarQtd(t);
      if (q) { comQtd(q.qtd, q.resto); continue; }
      bloco(t.trim(), { h: 2, negrito: true, recuo: "   " });
    }
    p.linha();
  };

  if (c.agrupar) {
    const grupos = new Map<string, ComandaPdfDados["itens"]>();
    for (const it of d.itens) { const k = it.categoria || "Outros"; (grupos.get(k) ?? grupos.set(k, []).get(k)!).push(it); }
    for (const [cat, its] of grupos) {
      bloco(cat.toUpperCase(), { negrito: true });
      for (const it of its) item(it);
    }
  } else {
    for (const it of d.itens) item(it);
  }
  p.tracejada();

  if (c.qtdCat) {
    const porCat = new Map<string, number>();
    for (const it of d.itens) { const k = it.categoria || "Outros"; porCat.set(k, (porCat.get(k) ?? 0) + it.qtd); }
    p.paragrafo(`Qtd por categoria: ${[...porCat.entries()].map(([k, n]) => `${k}: ${n}`).join(" · ")}`);
  }
  if (c.precos) { p.negrito(true).tamanho(1, 2).dupla("TOTAL", brl(total)).tamanho(1, 1).negrito(false); }
  if (d.observacao) bloco(`Obs.: ${d.observacao}`, { h: 2, negrito: true });
  if (d.qr) {
    try {
      const { bits, W, H } = qrBits(d.qr, 6, Math.min(p.dots, 300));
      p.alinhar("c").pular(1).raster(bits, W, H).linha(d.qrRotulo || "Motoboy: leia este QR no app pra pegar a entrega");
    } catch { /* sem QR */ }
  }
  p.alinhar("c").linha("Brasa · impresso automaticamente").pular(4).cortar();
  return p.bytes();
}
