// QR para papel térmico (02/12/2026). Os motoboys reclamaram que o QR da via
// de entrega era ruim de ler no celular. Ele saía como uma imagem pequena
// (PNG) esticada: cada quadradinho caía entre os pontos da impressora (0,86 mm
// em impressora de 8 pontos/mm), as bordas saíam borradas e falhadas, e a
// margem branca era de 1 quadradinho só (o padrão do QR pede 4).
//
// Agora o QR é desenhado em VETOR (retângulos pretos), cada quadradinho com
// 1,125 mm = 9 pontos exatos da térmica, e com a margem branca de 4.
import QRCode from "qrcode";

const MM = 2.834645669;
const MARGEM = 4; // quadradinhos brancos em volta (zona de silêncio do padrão QR)

/** Texto do QR do motoboy. Em MAIÚSCULAS o QR fica no modo alfanumérico:
 *  29 quadradinhos por lado em vez de 33 (o leitor ignora maiúsculas). */
export const qrDaEntrega = (id: string) => `ENTREGA:${id}`.toUpperCase();

/** Lado total do QR (com a margem branca), em pontos do PDF. */
export function ladoQr(texto: string, moduloMm = 1.125) {
  const n = QRCode.create(texto, { errorCorrectionLevel: "M" }).modules.size;
  return (n + MARGEM * 2) * moduloMm * MM;
}

/** Desenha o QR com o canto de cima à esquerda em (x, y). Devolve o lado total. */
export function desenharQr(doc: PDFKit.PDFDocument, texto: string, x: number, y: number, moduloMm = 1.125): number {
  const q = QRCode.create(texto, { errorCorrectionLevel: "M" });
  const n = q.modules.size;
  const m = moduloMm * MM;
  doc.save().fillColor("#000");
  for (let r = 0; r < n; r++) {
    // Uma faixa por sequência de pretos na linha: menos emendas entre quadradinhos.
    let c = 0;
    while (c < n) {
      if (!q.modules.get(r, c)) { c++; continue; }
      let f = c;
      while (f < n && q.modules.get(r, f)) f++;
      // +0,05 na altura: sem fresta branca entre uma linha e a de baixo.
      doc.rect(x + (MARGEM + c) * m, y + (MARGEM + r) * m, (f - c) * m, m + 0.05).fill();
      c = f;
    }
  }
  doc.restore();
  return (n + MARGEM * 2) * m;
}
