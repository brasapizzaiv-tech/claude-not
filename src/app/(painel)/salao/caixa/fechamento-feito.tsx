"use client";

// O cupom do fechamento (Z) na impressão do navegador, para quando não há
// impressora da nota. A confirmação na tela mora em fechar/fechar-caixa.tsx.

const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

export type Fechamento = {
  caixaId: string;
  nome: string;
  abertoHora: string;
  fechadoEm: string;
  saldoInicial: number;
  vendasPorForma: [string, number][];
  suprimentos: number;
  sangrias: number;
  totalVendas: number;
  semDinheiro: [string, number][];
  obs: string;
  esperado: number;
  contado: number;
  quebra: number;
  /** Quantas impressoras receberam o cupom (0 = nenhuma marcada pra NFC-e). */
  impressoras: number;
};

export const imprimirNoNavegador = () => { try { window.print(); } catch {} };

/** O cupom do fechamento, só na impressão do navegador (térmica). */
export function CupomZ({ feito }: { feito: Fechamento }) {
  return (
    <>
        <div aria-hidden className="cupom-z">
          <div style={{ textAlign: "center", fontWeight: "bold", fontSize: "14pt" }}>FECHAMENTO Z</div>
          <div style={{ textAlign: "center" }}>{feito.nome}</div>
          <div>Abertura: {feito.abertoHora}</div>
          <div>Fechamento: {feito.fechadoEm}</div>
          <div style={{ borderTop: "1px dashed #000", margin: "2mm 0" }} />
          <div style={{ display: "flex", justifyContent: "space-between" }}>
            <span>Saldo inicial</span>
            <span>{brl(feito.saldoInicial)}</span>
          </div>
          {feito.vendasPorForma.map(([f, v]) => (
            <div key={f} style={{ display: "flex", justifyContent: "space-between" }}>
              <span>Vendas {f}</span>
              <span>{brl(v)}</span>
            </div>
          ))}
          {feito.semDinheiro.map(([f, v]) => (
            <div key={`sd${f}`} style={{ display: "flex", justifyContent: "space-between" }}>
              <span>{f} (sem dinheiro)</span>
              <span>{brl(v)}</span>
            </div>
          ))}
          <div style={{ display: "flex", justifyContent: "space-between" }}>
            <span>Suprimentos</span>
            <span>+ {brl(feito.suprimentos)}</span>
          </div>
          <div style={{ display: "flex", justifyContent: "space-between" }}>
            <span>Sangrias</span>
            <span>- {brl(feito.sangrias)}</span>
          </div>
          <div style={{ display: "flex", justifyContent: "space-between", fontWeight: "bold" }}>
            <span>Total vendas</span>
            <span>{brl(feito.totalVendas)}</span>
          </div>
          <div style={{ borderTop: "1px dashed #000", margin: "2mm 0" }} />
          <div style={{ display: "flex", justifyContent: "space-between" }}>
            <span>Dinheiro esperado</span>
            <span>{brl(feito.esperado)}</span>
          </div>
          <div style={{ display: "flex", justifyContent: "space-between" }}>
            <span>Dinheiro contado</span>
            <span>{brl(feito.contado)}</span>
          </div>
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: "14pt", fontWeight: "bold" }}>
            <span>{feito.quebra < 0 ? "FALTA" : feito.quebra > 0 ? "SOBRA" : "QUEBRA"}</span>
            <span>{brl(Math.abs(feito.quebra))}</span>
          </div>
          {feito.obs && <div style={{ marginTop: "2mm" }}>Obs: {feito.obs}</div>}
        </div>
      <style>{`
        .cupom-z { display: none; }
        @media print {
          @page { size: 72mm auto; margin: 0; }
          html, body { margin: 0 !important; background: #fff !important; }
          body * { visibility: hidden; }
          .cupom-z, .cupom-z * { visibility: visible; color: #000 !important; }
          .cupom-z {
            display: block; position: absolute; left: 0; top: 0;
            width: 72mm; box-sizing: border-box; padding: 3mm 3mm;
            font-family: 'Courier New', monospace; font-size: 11pt; line-height: 1.3;
          }
        }
      `}</style>
    </>
  );
}
