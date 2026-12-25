"use client";

import { createContext, useContext, useEffect, useState } from "react";
import { Icone } from "@/components/icone";
import { avisar } from "@/components/dialogo";
import { BotaoAcao } from "@/components/enviar";
import { Janela } from "@/components/janela";
import { reimprimirFechamento } from "../actions";

// Confirmação do fechamento do caixa. Ficava dentro da tela do caixa aberto e
// sumia assim que o caixa fechava, junto com "Imprimir de novo" (24/12/2026).
// Aqui em cima ela fica até a pessoa fechar.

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

const Contexto = createContext<(f: Fechamento) => void>(() => {});
export const useFechamentoFeito = () => useContext(Contexto);

export const imprimirNoNavegador = () => { try { window.print(); } catch {} };

export function FechamentoFeito({ children }: { children: React.ReactNode }) {
  const [feito, setFeito] = useState<Fechamento | null>(null);

  // O cupom vai pra fila da Central de Impressões (mesma impressora da NFC-e).
  // Só cai na janela do navegador se não houver impressora.
  useEffect(() => {
    if (!feito || feito.impressoras > 0) return;
    const t = setTimeout(imprimirNoNavegador, 400);
    return () => clearTimeout(t);
  }, [feito]);

  return (
    <Contexto.Provider value={setFeito}>
      {children}
      {feito && (
        <Janela rotulo="Caixa fechado" onFechar={() => setFeito(null)}>
          <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-cartao bg-painel-cartao p-5">
            <div className="mb-3 flex items-center justify-between gap-3">
              <h2 className="text-lg font-bold text-texto">Caixa fechado</h2>
              <button aria-label="Fechar" onClick={() => setFeito(null)} className="btn-icone">✕</button>
            </div>
            <p role="status" className="text-sm text-texto-suave">
              {feito.impressoras > 0
                ? `O cupom saiu na impressora da nota${feito.impressoras > 1 ? ` (${feito.impressoras} impressoras)` : ""}.`
                : "Nenhuma impressora está marcada pra NFC-e na Central de Impressões. Abri a janela de impressão do navegador."}
            </p>
            <dl className="mt-3 grid grid-cols-3 gap-2 text-sm">
              {[["Esperado", feito.esperado], ["Contado", feito.contado], [feito.quebra < 0 ? "Falta" : feito.quebra > 0 ? "Sobra" : "Diferença", Math.abs(feito.quebra)]].map(([r, v], i) => (
                <div key={r} className={`rounded-controle p-3 ${i === 2 && feito.quebra !== 0 ? "bg-destaque" : "bg-painel-fundo"}`}>
                  <dt className="rotulo">{r}</dt>
                  <dd className="mt-1 font-numero text-lg font-bold text-texto">{brl(Number(v))}</dd>
                </div>
              ))}
            </dl>
            <div className="mt-4 flex flex-wrap gap-2">
              <BotaoAcao
                aoClicar={async () => {
                  const r = await reimprimirFechamento(feito.caixaId);
                  void avisar(r.ok ? "Enviado de novo para a impressora." : r.mensagem);
                }}
                className="btn-secundario text-sm"
              >
                <Icone nome="imprimir" tamanho={15} /> Imprimir de novo
              </BotaoAcao>
              <button type="button" onClick={imprimirNoNavegador} className="btn-secundario text-sm">Imprimir pelo navegador</button>
              <button type="button" onClick={() => setFeito(null)} className="btn-principal ml-auto text-sm">Concluir</button>
            </div>
          </div>
        </Janela>
      )}

      {feito && <CupomZ feito={feito} />}
    </Contexto.Provider>
  );
}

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
