"use client";

// O que abre por cima do tablet da cozinha: as opções do pedido do rodízio e a
// lista dos prontos dos últimos 2 min. Sempre escuras, como a tela.
import { useJanela } from "@/components/janela";
import { Icone } from "@/components/icone";
import type { PedidoCozinha } from "@/lib/cozinha-delivery";
import { nomeDoPedido, tempoEspera, type PedidoRodizio } from "@/lib/rodizio";
import { TV } from "@/lib/tv-cores";

const botao: React.CSSProperties = { minHeight: 56, padding: "0 22px", borderRadius: 14, border: 0, fontSize: 19, fontWeight: 700, cursor: "pointer" };

function Quadro({ titulo, onFechar, children }: { titulo: string; onFechar: () => void; children: React.ReactNode }) {
  const ref = useJanela(onFechar);
  return (
    <div
      onClick={(e) => { if (e.target === e.currentTarget) onFechar(); }}
      style={{ position: "fixed", inset: 0, zIndex: 50, display: "flex", alignItems: "center", justifyContent: "center", padding: 16, background: "rgba(0,0,0,.65)" }}
    >
      <div ref={ref} role="dialog" aria-modal="true" aria-label={titulo} tabIndex={-1} style={{ width: "100%", maxWidth: 560, maxHeight: "100%", overflowY: "auto", borderRadius: 20, padding: 20, background: TV.bloco, color: TV.texto, boxShadow: `inset 0 0 0 1px ${TV.borda}` }}>
        <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 14 }}>
          <h2 className="font-numero" style={{ margin: 0, flex: 1, fontSize: 24, fontWeight: 700 }}>{titulo}</h2>
          <button type="button" onClick={onFechar} aria-label="Fechar" style={{ width: 52, height: 52, borderRadius: 14, border: 0, background: TV.bloco2, color: TV.texto, cursor: "pointer" }}>
            <Icone nome="fechar" tamanho={22} />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function OpcoesRodizio({ p, agora, onCancelar, onFechar }: { p: PedidoRodizio; agora: number; onCancelar: () => void; onFechar: () => void }) {
  return (
    <Quadro titulo={`Mesa ${p.mesa}`} onFechar={onFechar}>
      <p style={{ margin: 0, fontSize: 23, fontWeight: 700 }}>{p.quantidade > 1 ? `${p.quantidade}× ` : ""}{nomeDoPedido(p)}</p>
      <p style={{ margin: "6px 0 0", fontSize: 18, color: TV.suave }}>
        pedido {tempoEspera(p.criado_em, agora)}{p.garcom ? ` · ${p.garcom}` : ""}
      </p>
      <p style={{ margin: "18px 0", fontSize: 18, color: TV.medio }}>Cancelar tira o pedido daqui e da TV, e não tem volta: o garçom precisa lançar de novo.</p>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 12 }}>
        <button type="button" onClick={onFechar} style={{ ...botao, flex: 1, background: TV.bloco2, color: TV.texto }}>Voltar</button>
        <button type="button" onClick={onCancelar} style={{ ...botao, flex: 1, whiteSpace: "nowrap", background: TV.atraso, color: TV.fundo }}>
          <Icone nome="fechar" tamanho={18} className="mr-1.5" />Cancelar o pedido
        </button>
      </div>
    </Quadro>
  );
}

export type ProntoDaLista = { chave: string; titulo: string; detalhe: string; em: string; avisado: boolean; voltar: () => void };

export const tituloDelivery = (p: PedidoCozinha) => `Pedido ${p.numero ?? "sem número"}`;

export function ListaProntos({ prontos, agora, presos, onFechar }: { prontos: ProntoDaLista[]; agora: number; presos: ReadonlySet<string>; onFechar: () => void }) {
  return (
    <Quadro titulo="Prontos dos últimos 2 minutos" onFechar={onFechar}>
      {prontos.length === 0 && <p style={{ margin: 0, fontSize: 18, color: TV.suave }}>Nenhum pedido pronto agora há pouco.</p>}
      <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: 10 }}>
        {prontos.map((p) => (
          <li key={p.chave} style={{ display: "flex", alignItems: "center", gap: 12, padding: "10px 12px", borderRadius: 14, background: TV.fundo }}>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 20, fontWeight: 700 }}>{p.titulo}</div>
              <div style={{ fontSize: 17, color: TV.suave }}>{p.detalhe} · {tempoEspera(p.em, agora)}</div>
              {p.avisado && <div style={{ fontSize: 16, fontWeight: 600, color: TV.aviso }}>O cliente já foi avisado que está pronto.</div>}
            </div>
            <button type="button" data-chave={p.chave} onClick={p.voltar} disabled={presos.has(p.chave)} style={{ ...botao, flex: "none", background: TV.bloco2, color: TV.texto, opacity: presos.has(p.chave) ? 0.45 : 1 }}>
              <Icone nome="desfazer" tamanho={18} className="mr-1.5" />Voltar
            </button>
          </li>
        ))}
      </ul>
    </Quadro>
  );
}
