// A FOLHA DA MESA: o menuzinho com as massas e os molhos do rodízio.
// Sai de uma folha A4 deitada com duas cópias iguais (corta no meio, vira duas
// folhas A5 em pé). Impressão: fundo branco e cores fixas, como todo papel do
// sistema — não segue o tema nem a cor da empresa.
const LARANJA = "#E57A2C";
const GRAFITE = "#1C120C";
const CINZA = "#6E635B";

function Lista({ numero, titulo, itens }: { numero: number; titulo: string; itens: string[] }) {
  // Lista comprida abre em duas colunas pra caber na meia folha.
  const duas = itens.length > 7;
  return (
    <div style={{ marginTop: "7mm" }}>
      <div style={{ display: "flex", alignItems: "center", gap: "3mm", marginBottom: "3mm" }}>
        <span style={{ width: "8mm", height: "8mm", borderRadius: "50%", background: LARANJA, color: GRAFITE, display: "inline-flex", alignItems: "center", justifyContent: "center", fontWeight: 700, fontSize: "13pt", fontFamily: "var(--fonte-numero)" }}>{numero}</span>
        <span style={{ fontSize: "13pt", fontWeight: 700, color: GRAFITE }}>{titulo}</span>
      </div>
      <ul style={{ margin: 0, padding: 0, listStyle: "none", columnCount: duas ? 2 : 1, columnGap: "6mm" }}>
        {itens.map((n) => (
          <li key={n} style={{ fontSize: itens.length > 12 ? "13pt" : "16pt", fontWeight: 600, color: GRAFITE, lineHeight: 1.2, padding: "1.6mm 0", borderBottom: "0.3mm solid #EADBCB", breakInside: "avoid" }}>{n}</li>
        ))}
      </ul>
    </div>
  );
}

function Meia({ casa, massas, molhos }: { casa: string; massas: string[]; molhos: string[] }) {
  return (
    <div style={{ width: "148.5mm", height: "210mm", boxSizing: "border-box", padding: "14mm 14mm 12mm", display: "flex", flexDirection: "column", overflow: "hidden", background: "#fff" }}>
      <div style={{ fontSize: "9pt", fontWeight: 700, letterSpacing: "0.14em", textTransform: "uppercase", color: CINZA }}>{casa}</div>
      <div style={{ fontFamily: "var(--fonte-numero)", fontSize: "30pt", fontWeight: 700, letterSpacing: "-0.03em", lineHeight: 1.05, color: GRAFITE, marginTop: "2mm" }}>Massas do rodízio</div>
      <div style={{ width: "22mm", height: "1.6mm", background: LARANJA, borderRadius: "1mm", marginTop: "4mm" }} />
      <p style={{ fontSize: "12pt", lineHeight: 1.35, color: GRAFITE, margin: "5mm 0 0" }}>
        Escolha <b>uma massa</b>{molhos.length > 0 ? <> e <b>um molho</b></> : null} e peça ao garçom. Vem uma porção pequena na mesa.
      </p>
      <Lista numero={1} titulo="A massa" itens={massas} />
      {molhos.length > 0 && <Lista numero={2} titulo="O molho" itens={molhos} />}
      <div style={{ marginTop: "auto", paddingTop: "5mm", fontSize: "10pt", color: CINZA }}>Faz parte do rodízio.</div>
    </div>
  );
}

/** A folha A4 deitada com as duas cópias. Sem dados do servidor: recebe as listas prontas. */
export function FolhaMassas({ casa, massas, molhos }: { casa: string; massas: string[]; molhos: string[] }) {
  return (
    <div id="folha-massas" style={{ width: "297mm", height: "210mm", display: "flex", background: "#fff", boxShadow: "0 8px 30px rgba(28,18,12,.18)", borderRadius: 6, position: "relative" }}>
      <Meia casa={casa} massas={massas} molhos={molhos} />
      {/* linha de corte */}
      <div aria-hidden style={{ position: "absolute", left: "148.5mm", top: 0, bottom: 0, borderLeft: "0.3mm dashed #B9A999" }} />
      <Meia casa={casa} massas={massas} molhos={molhos} />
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
