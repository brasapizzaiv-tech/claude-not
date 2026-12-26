// A FOLHA DA MESA: o menuzinho com as massas e os molhos do rodízio.
// Sai de uma folha A4 deitada com duas cópias iguais, já na medida do plástico
// de plastificar do Rafael (29 × 23 cm): recorta as duas, põe no mesmo plástico
// com 1 cm entre elas e corta no meio desse 1 cm. Assim cada menu fica com uma
// borda de plástico colado em toda a volta e não entra água. Impressão: fundo branco e cores fixas, como todo papel do
// sistema — não segue o tema nem a cor da empresa.
const LARANJA = "#E57A2C";
const GRAFITE = "#1C120C";
const CINZA = "#6E635B";

// Lista curta (o caso comum: quatro massas e quatro molhos) sai com letra
// grande, pra ler de longe na mesa; lista comprida aperta e abre em duas
// colunas pra caber. Medidas em pt (letra) e mm (o resto).
type Porte = { item: number; respiro: number; titulo: number; bola: number; topo: number; duasAcimaDe: number };
/** Cada menu: 13,5 × 20 cm. Dois + 1 cm no meio = 28 cm, dentro dos 29 do plástico. */
const CARTAO_L = 135;
const CARTAO_A = 200;
const VAO = 10;
const PORTES: Porte[] = [
  { item: 19, respiro: 1.6, titulo: 14, bola: 8, topo: 5.5, duasAcimaDe: 99 },
  { item: 17, respiro: 1.2, titulo: 13, bola: 8, topo: 4.5, duasAcimaDe: 99 },
  { item: 16, respiro: 1.6, titulo: 13, bola: 8, topo: 5.5, duasAcimaDe: 4 },
  { item: 13, respiro: 1.4, titulo: 13, bola: 8, topo: 5, duasAcimaDe: 4 },
  { item: 11, respiro: 1.2, titulo: 12, bola: 7, topo: 4, duasAcimaDe: 4 },
];
/** Altura que sobra pras listas em cada menu (mm), tirando título, frase e rodapé. */
const ALTURA_LISTAS = 120;
const PT = 0.3528; // 1pt em mm

function alturaLista(n: number, p: Porte): number {
  if (n === 0) return 0;
  const linhas = n > p.duasAcimaDe ? Math.ceil(n / 2) : n;
  return p.topo + p.bola + 2.5 + linhas * (p.item * 1.2 * PT + 2 * p.respiro + 0.3);
}

/** O maior tamanho de letra em que as duas listas cabem no menu. */
function escolherPorte(massas: number, molhos: number): Porte {
  return PORTES.find((p) => alturaLista(massas, p) + alturaLista(molhos, p) <= ALTURA_LISTAS) ?? PORTES[PORTES.length - 1];
}

function Lista({ numero, titulo, itens, porte: p }: { numero: number; titulo: string; itens: string[]; porte: Porte }) {
  const duas = itens.length > p.duasAcimaDe;
  return (
    <div style={{ marginTop: `${p.topo}mm` }}>
      <div style={{ display: "flex", alignItems: "center", gap: "3mm", marginBottom: "2.5mm" }}>
        <span style={{ width: `${p.bola}mm`, height: `${p.bola}mm`, borderRadius: "50%", background: LARANJA, color: GRAFITE, display: "inline-flex", alignItems: "center", justifyContent: "center", fontWeight: 700, fontSize: "13pt", fontFamily: "var(--fonte-numero)" }}>{numero}</span>
        <span style={{ fontSize: `${p.titulo}pt`, fontWeight: 700, color: GRAFITE }}>{titulo}</span>
      </div>
      <ul style={{ margin: 0, padding: 0, listStyle: "none", columnCount: duas ? 2 : 1, columnGap: "6mm" }}>
        {itens.map((n) => (
          <li key={n} style={{ fontSize: `${p.item}pt`, fontWeight: 600, color: GRAFITE, lineHeight: 1.2, padding: `${p.respiro}mm 0`, borderBottom: "0.3mm solid #EADBCB", breakInside: "avoid" }}>{n}</li>
        ))}
      </ul>
    </div>
  );
}

function Meia({ casa, logoUrl, massas, molhos }: { casa: string; logoUrl?: string; massas: string[]; molhos: string[] }) {
  const porte = escolherPorte(massas.length, molhos.length);
  return (
    <div style={{ width: `${CARTAO_L}mm`, height: `${CARTAO_A}mm`, boxSizing: "border-box", border: "0.25mm dashed #B9A999", padding: "10mm 11mm 8mm", display: "flex", flexDirection: "column", overflow: "hidden", background: "#fff" }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "4mm" }}>
        <div style={{ minWidth: 0 }}>
          {!logoUrl && casa && (
            <div style={{ fontSize: "9pt", fontWeight: 700, letterSpacing: "0.14em", textTransform: "uppercase", color: CINZA, marginBottom: "2mm" }}>{casa}</div>
          )}
          <div style={{ fontFamily: "var(--fonte-numero)", fontSize: "28pt", fontWeight: 700, letterSpacing: "-0.03em", lineHeight: 1.05, color: GRAFITE }}>Massas do rodízio</div>
          <div style={{ width: "22mm", height: "1.6mm", background: LARANJA, borderRadius: "1mm", marginTop: "4mm" }} />
        </div>
        {logoUrl && (
          // A logo costuma vir com margem branca em volta: a caixa é maior que o
          // espaço que ocupa (margem negativa) pra marca não sair miudinha.
          // eslint-disable-next-line @next/next/no-img-element
          <img src={logoUrl} alt={casa} style={{ width: "46mm", height: "46mm", objectFit: "contain", flexShrink: 0, margin: "-9mm -8mm -9mm 0" }} />
        )}
      </div>
      <p style={{ fontSize: "12pt", lineHeight: 1.35, color: GRAFITE, margin: "4mm 0 0" }}>
        Escolha <b>uma massa</b>{molhos.length > 0 ? <> e <b>um molho</b></> : null} e peça ao garçom. Vem uma porção pequena na mesa.
      </p>
      <Lista numero={1} titulo="A massa" itens={massas} porte={porte} />
      {molhos.length > 0 && <Lista numero={2} titulo="O molho" itens={molhos} porte={porte} />}
      <div style={{ marginTop: "auto", paddingTop: "4mm", fontSize: "10pt", color: CINZA }}>Faz parte do rodízio.</div>
    </div>
  );
}

/** A folha A4 deitada com as duas cópias. Sem dados do servidor: recebe as listas prontas. */
export function FolhaMassas({ casa, logoUrl, massas, molhos }: { casa: string; logoUrl?: string; massas: string[]; molhos: string[] }) {
  return (
    <div id="folha-massas" style={{ width: "297mm", height: "210mm", boxSizing: "border-box", display: "flex", alignItems: "center", justifyContent: "center", gap: `${VAO}mm`, background: "#fff", boxShadow: "0 8px 30px rgba(28,18,12,.18)", borderRadius: 6, position: "relative" }}>
      <Meia casa={casa} logoUrl={logoUrl} massas={massas} molhos={molhos} />
      <Meia casa={casa} logoUrl={logoUrl} massas={massas} molhos={molhos} />
    </div>
  );
}

/** Na impressão só a folha vai pro papel; o resto da tela some. */
export const CSS_IMPRESSAO_FOLHA = `
  @page { size: A4 landscape; margin: 0; }
  @media print {
    html, body { width: 297mm; height: 210mm; overflow: hidden !important; background: #fff !important; }
    body * { visibility: hidden !important; }
    #folha-massas, #folha-massas * { visibility: visible !important; }
    #folha-massas { position: fixed !important; left: 0; top: 0; box-shadow: none !important; border-radius: 0 !important; }
  }
`;
