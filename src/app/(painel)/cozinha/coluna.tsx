"use client";

// Uma coluna do tablet da cozinha: título, os pedidos (que rolam só aqui dentro)
// e o aviso de quantos ficaram fora da vista, em cima e embaixo.
import { useCallback, useEffect, useRef, useState } from "react";
import { Icone } from "@/components/icone";
import { contarFora, type ForaDaVista } from "@/lib/cozinha-tablet";
import { TV } from "@/lib/tv-cores";

const NADA: ForaDaVista = { acima: 0, abaixo: 0, continua: false };

const estiloAviso: React.CSSProperties = {
  display: "inline-flex", alignItems: "center", gap: 6, minHeight: 44, padding: "0 14px", borderRadius: 999, border: 0,
  background: TV.bloco2, color: TV.destaque, fontSize: 16, fontWeight: 700, whiteSpace: "nowrap", cursor: "pointer",
};

export function Coluna({ titulo, cor = TV.texto, quantos, estreita = false, faixa, vazio, grade, children }: {
  titulo: string;
  cor?: string;
  /** Número ao lado do título (nas colunas que não têm aba própria). */
  quantos?: number;
  /** Três colunas lado a lado: avisos mais curtos. */
  estreita?: boolean;
  /** Fica parada em cima da lista ("Mais tarde"). */
  faixa?: React.ReactNode;
  /** O que dizer quando não tem nenhum pedido. */
  vazio: string;
  /** Vários cartões por linha (coluna que ocupa a tela toda). */
  grade?: string;
  children: React.ReactNode[];
}) {
  const janela = useRef<HTMLDivElement>(null);
  const lista = useRef<HTMLDivElement>(null);
  const [fora, setFora] = useState<ForaDaVista>(NADA);

  const medir = useCallback(() => {
    const j = janela.current, l = lista.current;
    if (!j || !l) return;
    const v = j.getBoundingClientRect();
    const novo = contarFora(
      [...l.children].map((c) => { const r = c.getBoundingClientRect(); return { topo: r.top, fim: r.bottom }; }),
      v.top, v.bottom,
    );
    setFora((a) => (a.acima === novo.acima && a.abaixo === novo.abaixo && a.continua === novo.continua ? a : novo));
  }, []);

  useEffect(() => {
    const obs = new ResizeObserver(medir);
    if (janela.current) obs.observe(janela.current);
    if (lista.current) obs.observe(lista.current);
    return () => obs.disconnect();
  }, [medir]);

  const descer = () => { const j = janela.current; j?.scrollBy({ top: j.clientHeight * 0.8, behavior: "smooth" }); };
  const subir = () => janela.current?.scrollTo({ top: 0, behavior: "smooth" });
  const mais = fora.abaixo > 0 || fora.continua;

  return (
    <section aria-label={titulo} style={{ display: "flex", flexDirection: "column", gap: 10, minHeight: 0, minWidth: 0, flex: 1 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8, minHeight: 44, flex: "none" }}>
        <h2 className="font-numero" style={{ margin: 0, flex: 1, minWidth: 0, fontSize: 22, fontWeight: 700, color: cor }}>
          {titulo}{quantos !== undefined && <span style={{ marginLeft: 8, color: TV.suave }}>{quantos}</span>}
        </h2>
        {fora.acima > 0 && (
          <button type="button" onClick={subir} style={estiloAviso}>
            {fora.acima} acima <Icone nome="subir" tamanho={18} />
          </button>
        )}
        {mais ? (
          <button type="button" onClick={descer} style={estiloAviso}>
            {fora.abaixo === 0 ? "continua" : estreita ? `mais ${fora.abaixo}` : `mais ${fora.abaixo} abaixo`} <Icone nome="descer" tamanho={18} />
          </button>
        ) : children.length > 1 && !estreita && fora.acima === 0 ? (
          <span style={{ fontSize: 16, fontWeight: 600, color: TV.suave }}>mais antigo primeiro</span>
        ) : null}
      </div>
      {faixa}
      <div ref={janela} onScroll={medir} style={{ flex: 1, minHeight: 0, overflowY: "auto", overscrollBehavior: "contain", borderRadius: 18 }}>
        {children.length === 0
          ? <p style={{ margin: 0, padding: "40px 16px", textAlign: "center", background: TV.bloco, borderRadius: 18, fontSize: 20, fontWeight: 600, color: TV.suave }}>{vazio}</p>
          : null}
        <div ref={lista} style={grade ? { display: "grid", gridTemplateColumns: grade, gap: 10 } : { display: "flex", flexDirection: "column", gap: 10 }}>
          {children}
        </div>
      </div>
    </section>
  );
}
