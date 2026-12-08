// Via de ENTREGA (sai na impressora do caixa — a que recebe a NFC-e): o papel
// que vai com o motoboy ou fica no balcão na retirada. Igual à "folha do caixa"
// do sistema antigo (27/11/2026): pedido, agendado, cliente, endereço, itens
// com valor, total, pagamento/troco e o QR que o app do motoboy lê. A comanda
// da cozinha saiu sem o QR.
import PDFDocument from "pdfkit";
import { linhasComSabores } from "@/lib/sabores-linhas";
import { desenharQr, ladoQr } from "@/lib/qr-pdf";

const MM = 2.834645669;
const brl = (n: number) => n.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export type ViaEntrega = {
  numero: number | null;
  tipo: "entrega" | "retirada";
  agendadoPara: string | null; // "11:25"
  /** Pedido editado depois de lançado: "19:42" (sai "PEDIDO ALTERADO" no topo). */
  alterado?: string | null;
  /** Pagamento dividido (ex.: dinheiro + cartão). */
  partes?: { forma: string; valor: number }[] | null;
  /** Cupom com código (ex.: Juntos Sicredi) que o cliente passou no app: a forma e o código. Essa parte não se cobra. */
  cupom?: { forma: string; codigo: string } | null;
  /** Parte já paga pelo aplicativo de quem vendeu (iFood): a forma. Essa parte não se cobra. */
  pagoNoApp?: { forma: string } | null;
  pedidoEm: string;            // "27/11 10:03"
  origem: string;
  nome: string;
  telefone: string | null;
  endereco: string | null;
  referencia: string | null;
  itens: { qtd: number; descricao: string; preco: number }[];
  taxa: number;
  desconto: number;
  descontoMotivo: string | null;
  forma: string | null;
  trocoPara: number | null;
  pago: boolean;
  observacao: string | null;
  qr: string | null;
};

// Etapa de combo vem como "Marmita do Dia · Carne" (ou "1ª Marmita do Dia ·
// Carne"): separa de qual marmita é e qual é a etapa.
function separarEtapa(l: string): { grupo: string | null; etapa: string } {
  const t = l.replace(/^»\s*/, "").trim();
  const i = t.indexOf(" · ");
  return i > 0 ? { grupo: t.slice(0, i).trim(), etapa: t.slice(i + 3).trim() } : { grupo: null, etapa: t };
}

/**
 * Quantos volumes vão na sacola (01/12/2026, pedido do Rafael): cada marmita
 * conta 1 (o que vai dentro dela — pratos, carne, adicionais — não conta), e
 * salada, sobremesa e bebida contam cada uma, porque vão em pote/lata à parte.
 * Produto simples (lata, pizza) conta a quantidade.
 */
export function volumesDoItem(descricao: string, qtd: number): number {
  const q = Number.isInteger(qtd) && qtd > 0 ? qtd : 1;
  const linhas = String(descricao || "").split("\n");
  const marmitas = new Set<string>();
  let separados = 0;
  let etapa = "";
  for (const l of linhas.slice(1)) {
    if (l.startsWith("»")) {
      const e = separarEtapa(l);
      if (e.grupo && /marmita/i.test(e.grupo)) marmitas.add(e.grupo);
      etapa = e.etapa;
      continue;
    }
    if (!/^-\s*/.test(l) || !etapa) continue;
    const texto = l.replace(/^-\s*/, "");
    const n = Number(texto.match(/^(\d+)\s*[×x]\s/i)?.[1] ?? 1);
    if (/salada/i.test(etapa)) { if (!/^(n[ãa]o|sem)\b/i.test(texto.replace(/^salada:\s*/i, ""))) separados += n; }
    else if (/sobremesa|doce/i.test(etapa)) separados += n;
    else if (/refri|bebida|[áa]gua|suco|cerveja/i.test(etapa)) separados += n;
  }
  return q * (Math.max(1, marmitas.size) + separados);
}

export async function gerarViaEntregaPdf(d: ViaEntrega, larguraMm = 80): Promise<Buffer> {
  const W = larguraMm * MM;
  const pad = 10; // margem maior: o caixa cortava a última letra da direita
  const cw = W - pad * 2;
  let h = 330 + (d.qr ? 140 : 0) + (d.alterado ? 40 : 0) + (!d.pago && d.forma ? 18 : 0) + (d.partes?.length ? 34 : 0) + (d.cupom ? 34 : 0);
  for (const it of d.itens) h += 24 + (linhasComSabores(it.descricao).length - 1) * 15;
  if (d.observacao) h += 30;
  // Duas passadas: mede numa folha comprida e gera com a altura exata (a conta
  // estimada podia cortar o fim em pedido grande — 28/11/2026).
  const desenhar = async (alt: number) => {
  const doc = new PDFDocument({ size: [W, alt], margin: 0 });
  const chunks: Buffer[] = [];
  doc.on("data", (x: Buffer) => chunks.push(x));
  const fim = new Promise<Buffer>((res) => doc.on("end", () => res(Buffer.concat(chunks))));
  doc.fillColor("#000");
  let y = 8;
  const linha = () => { doc.moveTo(pad, y).lineTo(W - pad, y).lineWidth(1).dash(2, { space: 2 }).stroke().undash(); y += 7; };
  // Destaque em MOLDURA (não faixa preta): área grande preenchida sai rajada e
  // apagada no térmico quando vai como PDF (27/11/2026).
  const faixa = (texto: string, tam = 12) => {
    doc.font("Helvetica-Bold").fontSize(tam + 1);
    const alt = doc.heightOfString(texto, { width: cw - 8 }) + 6;
    doc.rect(pad + 1, y, cw - 2, alt).lineWidth(2).stroke("#000");
    doc.fillColor("#000").text(texto, pad + 4, y + 3, { width: cw - 8, align: "center" });
    y += alt + 5;
  };

  if (d.alterado) faixa(`PEDIDO ALTERADO ÀS ${d.alterado}\nVALE ESTA VIA`, 12);
  doc.font("Helvetica-Bold").fontSize(18).text(d.tipo === "entrega" ? "ENTREGAR" : "RETIRADA NO BALCÃO", pad, y, { width: cw, align: "center" });
  y = doc.y + 2;
  doc.font("Helvetica-Bold").fontSize(22).text(`PEDIDO ${d.numero ?? "—"}`, pad, y, { width: cw, align: "center" });
  y = doc.y + 4;
  if (d.agendadoPara) faixa(`AGENDADO PARA ${d.agendadoPara}`, 13);
  doc.font("Helvetica-Bold").fontSize(10).text(`Pedido às ${d.pedidoEm} · ${d.origem}`, pad, y, { width: cw });
  y = doc.y + 4; linha();

  doc.font("Helvetica-Bold").fontSize(12).text(d.nome, pad, y, { width: cw });
  y = doc.y;
  if (d.telefone) { doc.font("Helvetica-Bold").fontSize(11).text(`Fone: ${d.telefone}`, pad, y, { width: cw }); y = doc.y; }
  if (d.endereco) { doc.font("Helvetica-Bold").fontSize(11).text(d.endereco, pad, y, { width: cw }); y = doc.y; }
  if (d.referencia) { doc.font("Helvetica-Bold").fontSize(10).text(`Ref.: ${d.referencia}`, pad, y, { width: cw }); y = doc.y; }
  y += 4; linha();

  // Cada produto separado por uma linha cheia; o nome do produto sai maior e
  // em maiúsculas, e a etapa (PRATOS QUENTES, CARNE…) só sublinhada — as
  // molduras iguais em tudo confundiam marmita com etapa (01/12/2026).
  let subtotal = 0;
  let nProdutos = 0;
  d.itens.forEach((it, idx) => {
    if (idx > 0) {
      y += 2;
      doc.moveTo(pad, y).lineTo(W - pad, y).lineWidth(1.5).stroke("#000");
      y += 6;
    }
    nProdutos += volumesDoItem(it.descricao, it.qtd);
    const [nome, ...resto] = linhasComSabores(it.descricao); // um sabor por linha
    const valor = it.preco * it.qtd;
    subtotal += valor;
    const q = Number.isInteger(it.qtd) ? `${it.qtd}x ` : "";
    // Nome comprido (combo) quebra: a próxima linha começa depois dele, não do valor.
    const titulo = `${q}${nome.toUpperCase()}`;
    doc.font("Helvetica-Bold").fontSize(13);
    const altNome = doc.heightOfString(titulo, { width: cw - 58 });
    doc.text(titulo, pad, y, { width: cw - 58 });
    doc.fontSize(12).text(brl(valor), W - pad - 55, y + 1, { width: 55, align: "right" });
    y += Math.max(altNome, 15) + 1;
    // Combo com mais de uma marmita: o nome da marmita sai uma vez, antes das
    // etapas dela; com uma só, nem sai (o nome do combo já diz). Nunca repete
    // "Marmita do Dia ·" em toda etapa (01/12/2026).
    const grupos = new Set(resto.filter((l) => l.startsWith("» ")).map((l) => separarEtapa(l).grupo).filter(Boolean));
    let grupoAtual: string | null = null;
    for (const l of resto) {
      if (l.startsWith("» ")) {
        const e = separarEtapa(l);
        if (grupos.size > 1 && e.grupo && e.grupo !== grupoAtual) {
          y += 4;
          doc.font("Helvetica-Bold").fontSize(11.5).text(e.grupo.toUpperCase(), pad, y, { width: cw });
          y = doc.y + 1;
        }
        grupoAtual = e.grupo;
        // Etapa sublinhada (sem moldura: moldura é só pros avisos).
        y += 3;
        const tit = e.etapa.toUpperCase();
        doc.font("Helvetica-Bold").fontSize(10);
        const wT = Math.min(cw - 6, doc.widthOfString(tit));
        const hT = doc.heightOfString(tit, { width: cw - 6 });
        doc.text(tit, pad + 4, y, { width: cw - 6 });
        doc.moveTo(pad + 4, y + hT).lineTo(pad + 4 + wT, y + hT).lineWidth(1.2).stroke("#000");
        y += hT + 3;
        continue;
      }
      // Recuo pela posição (não por espaços): a linha que quebra fica alinhada.
      doc.font("Helvetica-Bold").fontSize(10).text(l.replace(/^-\s*/, ""), pad + 14, y, { width: cw - 14 });
      y = doc.y;
    }
    y += 3;
  });
  linha();

  // Rótulo à esquerda (pode quebrar) e valor à direita: a próxima linha começa
  // depois do MAIS ALTO dos dois (o "Desconto (Cupom X)" em 3 linhas ficava
  // por baixo do TOTAL — 27/11/2026).
  const par = (rot: string, val: string, _forte = false, tam = 11) => {
    doc.font("Helvetica-Bold").fontSize(tam);
    const wVal = Math.min(cw * 0.45, doc.widthOfString(val) + 4);
    const wRot = cw - wVal - 4;
    const altRot = doc.heightOfString(rot, { width: wRot });
    const altVal = doc.heightOfString(val, { width: wVal });
    doc.text(rot, pad, y, { width: wRot });
    doc.text(val, pad + cw - wVal, y, { width: wVal, align: "right" });
    y += Math.max(altRot, altVal) + 1;
  };
  par(`Produtos (${nProdutos})`, brl(subtotal));
  if (d.tipo === "entrega") par("Entrega", d.taxa > 0 ? brl(d.taxa) : "GRÁTIS");
  if (d.desconto > 0) par(d.descontoMotivo ? (/^cupom/i.test(d.descontoMotivo) ? d.descontoMotivo : `Desconto (${d.descontoMotivo})`) : "Desconto", `-${brl(d.desconto)}`);
  const total = Math.max(0, subtotal + (d.tipo === "entrega" ? d.taxa : 0) - d.desconto);
  y += 2;
  par("TOTAL", `R$ ${brl(total)}`, true, 16);
  y += 2;
  if (d.partes?.length) for (const pt of d.partes) par(pt.forma, brl(pt.valor));
  else if (d.forma) par(d.forma, brl(total));
  // Cupom com código: o código vai escrito (é com ele que a casa troca o cupom)
  // e só o resto é pra cobrar.
  const igual = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
  const ehCupom = (f: string) => (!!d.cupom && igual(f, d.cupom.forma)) || (!!d.pagoNoApp && igual(f, d.pagoNoApp.forma));
  const aCobrarPartes = (d.partes ?? []).filter((pt) => !ehCupom(pt.forma));
  const tudoNoCupom = (!!d.cupom || !!d.pagoNoApp) && !d.partes?.length && !!d.forma && ehCupom(d.forma);
  const aCobrar = d.cupom || d.pagoNoApp ? (tudoNoCupom ? 0 : aCobrarPartes.reduce((s, pt) => s + pt.valor, 0)) : total;
  const faixaSemCobrar = d.pagoNoApp && !d.cupom ? "PAGO PELO " + d.pagoNoApp.forma.toUpperCase() : "PAGO COM CUPOM (" + (d.forma ?? "").toUpperCase() + ")";
  if (d.cupom) par("Código do cupom", d.cupom.codigo, true);
  if (d.trocoPara && d.trocoPara > aCobrar && aCobrar > 0) par(`Troco pra ${brl(d.trocoPara)}`, `levar ${brl(d.trocoPara - aCobrar)}`, true);
  y += 2;
  // A receber: diz onde (entrega ou retirada) e COMO cobrar (28/11/2026 — o
  // "Pix" na entrega confundia com o Pix já pago pelo app).
  const cobrar = d.partes?.length
    ? `\nCOBRAR: ${aCobrarPartes.map((pt) => `${pt.forma.toUpperCase()} ${brl(pt.valor)}`).join(" + ")}`
    : d.forma ? `\nCOBRAR: ${d.forma.toUpperCase()}` : "";
  faixa(d.pago ? "PEDIDO PAGO" : tudoNoCupom ? `${faixaSemCobrar}\nNÃO COBRAR` : `A RECEBER NA ${d.tipo === "retirada" ? "RETIRADA" : "ENTREGA"}${cobrar}`, 12);
  if (d.observacao) { doc.font("Helvetica-Bold").fontSize(11).text(`Obs.: ${d.observacao}`, pad, y, { width: cw }); y = doc.y + 4; }

  if (d.qr) {
    linha();
    try {
      // Vetor, quadradinho de 9 pontos e margem branca certa (lib/qr-pdf).
      const lado = ladoQr(d.qr);
      desenharQr(doc, d.qr, pad + (cw - lado) / 2, y);
      y += lado; // a margem branca de baixo já está no lado: o texto não encosta
      doc.font("Helvetica-Bold").fontSize(8.5).text(`Motoboy: leia no app pra pegar a entrega #${d.numero ?? ""}`, pad, y, { width: cw, align: "center" });
      y = doc.y + 4;
    } catch { /* sem QR */ }
  }
  doc.font("Helvetica-Bold").fontSize(8).fillColor("#000").text("Brasa · via de entrega", pad, y, { width: cw, align: "center" });
  const yFim = doc.y;
  doc.end();
  return { pdf: await fim, yFim };
  };
  const prova = await desenhar(Math.max(h * 3, 4000));
  return (await desenhar(Math.max(Math.ceil(prova.yFim) + 16, W + 20))).pdf;
}
