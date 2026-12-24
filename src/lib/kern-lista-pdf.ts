import PDFDocument from "pdfkit";

// PDF da lista de conferência (24/12/2026): a mesma folha A4 por filial que o
// botão "Lista de conferência" abre no navegador, para mandar pelo WhatsApp.
export type FolhaFilial = { filial: string; linhas: { numero: number | null; nome: string; matricula: string; marmita: string }[] };
export type CabecaLista = { convenio: string; dia: string; horaEntrega: string };

const A4 = { w: 595.28, h: 841.89 }, M = 34, W = A4.w - M * 2;
const COL = [30, 150, 62, W - 30 - 150 - 62 - 56, 56];
const TIT = ["Nº", "Nome", "Matrícula", "Marmita", "Entregue"];
const X = COL.map((_, i) => M + COL.slice(0, i).reduce((s, n) => s + n, 0));
const PAD = 4;

export async function gerarListaPdf(folhas: FolhaFilial[], c: CabecaLista): Promise<Buffer> {
  const doc = new PDFDocument({ size: "A4", margin: 0, autoFirstPage: false, info: { Title: `Marmitas ${c.convenio} ${c.dia}` } });
  const partes: Buffer[] = [];
  doc.on("data", (b: Buffer) => partes.push(b));
  const pronto = new Promise<Buffer>((ok, falha) => { doc.on("end", () => ok(Buffer.concat(partes))); doc.on("error", falha); });
  const fim = A4.h - M;

  for (const f of folhas) {
    let y = 0;
    const cabeca = () => {
      const h = 19;
      doc.rect(M, y, W, h).fillAndStroke("#eeeeee", "#000");
      doc.fillColor("#000").font("Helvetica-Bold").fontSize(9.5);
      TIT.forEach((t, i) => {
        if (i) doc.moveTo(X[i], y).lineTo(X[i], y + h).stroke("#000");
        doc.text(t, X[i] + PAD, y + 5, { width: COL[i] - PAD * 2, align: i === 0 || i === 4 ? "center" : "left", lineBreak: false });
      });
      y += h;
    };
    const folhaNova = (continua: boolean) => {
      doc.addPage({ size: "A4", margin: 0 });
      doc.lineWidth(0.7).fillColor("#000").font("Helvetica-Bold").fontSize(15).text(`${c.convenio}, ${f.filial}${continua ? " (continuação)" : ""}`, M, M, { width: W, lineBreak: false });
      doc.font("Helvetica").fontSize(10.5).text(`${c.dia}. Entrega ${c.horaEntrega}. `, M, M + 21, { continued: true }).font("Helvetica-Bold").text(`${f.linhas.length} ${f.linhas.length === 1 ? "marmita" : "marmitas"}`);
      y = M + 42;
      cabeca();
    };
    folhaNova(false);
    for (const l of f.linhas) {
      const cel = [l.numero == null ? "" : String(l.numero), l.nome, l.matricula, l.marmita];
      const tam = [11.5, 10, 9.5, 9.5];
      const fonte = (i: number) => doc.font(i === 0 ? "Helvetica-Bold" : "Helvetica").fontSize(tam[i]);
      const h = Math.max(20, ...cel.map((t, i) => fonte(i).heightOfString(t || " ", { width: COL[i] - PAD * 2 }) + PAD * 2));
      if (y + h > fim) folhaNova(true);
      doc.rect(M, y, W, h).stroke("#000");
      for (let i = 1; i < 5; i++) doc.moveTo(X[i], y).lineTo(X[i], y + h).stroke("#000");
      cel.forEach((t, i) => fonte(i).text(t, X[i] + PAD, y + PAD + 1, { width: COL[i] - PAD * 2, align: i === 0 ? "center" : "left" }));
      doc.rect(X[4] + COL[4] / 2 - 5.5, y + h / 2 - 5.5, 11, 11).stroke("#000");
      y += h;
    }
    if (y + 40 > fim) folhaNova(true);
    doc.font("Helvetica").fontSize(9.5).text("Conferido por: ____________________________     Recebido por: ____________________________", M, y + 22, { width: W, lineBreak: false });
  }
  doc.end();
  return pronto;
}
