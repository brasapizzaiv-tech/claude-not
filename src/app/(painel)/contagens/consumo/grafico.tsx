"use client";

// Os desenhos do consumo: a tirinha da lista (8 semanas) e o gráfico grande (12).
// Uma série só (o produto), na cor da marca; a semana de maior gasto fica forte.
import { useState } from "react";
import { numConsumo } from "@/lib/cotacoes-tela";
import type { LinhaConsumo } from "@/lib/contagens-tela";

const dm = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;

export function Tirinha({ valores }: { valores: (number | null)[] }) {
  const max = Math.max(0, ...valores.map((v) => v ?? 0)), forte = max > 0 ? valores.lastIndexOf(max) : -1;
  return (
    <span aria-hidden className="flex h-[42px] w-full items-end gap-1">
      {valores.map((v, i) => <span key={i} className={`flex-1 rounded-[4px] ${v == null ? "h-px bg-borda" : "bg-primaria"}`} style={v == null ? undefined : { height: `${Math.max(3, max ? (v / max) * 42 : 3)}px`, opacity: i === forte ? 1 : 0.55 }} />)}
    </span>
  );
}

// Gráfico maior, com eixo das semanas e o valor ao passar por cima ou tocar.
export function Grafico({ linha, semanas }: { linha: LinhaConsumo; semanas: string[] }) {
  const [foco, setFoco] = useState<number | null>(null);
  const max = Math.max(1, ...linha.semanas.map((v) => v ?? 0), linha.media ?? 0);
  const W = 640, H = 180, chao = H - 24, topo = 16, gap = 6, bw = (W - gap * (semanas.length - 1)) / semanas.length;
  const y = (v: number) => chao - (v / max) * (chao - topo), marcadas = new Set(linha.aConferir.map((a) => a.semana));
  const dito = (i: number) => (marcadas.has(semanas[i]) ? "uma nota parece errada, fora da média" : linha.semanas[i] == null ? "sem contagem" : `${numConsumo(linha.semanas[i]!)} ${linha.unidade}`);
  return (
    <div className="relative max-w-[760px]">
      <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label={`Consumo de ${linha.nome} por semana: ${semanas.map((s, i) => `${dm(s)}, ${dito(i)}`).join("; ")}`}>
        <line x1={0} x2={W} y1={chao + 0.5} y2={chao + 0.5} stroke="var(--borda-forte)" strokeWidth={1} />
        {linha.media != null && <line x1={0} x2={W} y1={y(linha.media)} y2={y(linha.media)} stroke="var(--texto-suave)" strokeWidth={1} strokeDasharray="4 4" />}
        {linha.semanas.map((v, i) => (
          <g key={i} onMouseEnter={() => setFoco(i)} onMouseLeave={() => setFoco(null)} onClick={() => setFoco(foco === i ? null : i)}>
            {/* área de toque maior que a barra */}
            <rect x={i * (bw + gap) - gap / 2} y={0} width={bw + gap} height={H} fill="transparent" />
            {v != null && <rect x={i * (bw + gap)} y={y(v)} width={bw} height={Math.max(2, chao - y(v))} rx={4} fill="var(--marca-primaria)" opacity={foco == null || foco === i ? 1 : 0.45} />}
            {marcadas.has(semanas[i]) && <text x={i * (bw + gap) + bw / 2} y={chao - 6} textAnchor="middle" fontSize={14} fontWeight={700} fill="var(--urgente-texto)">!</text>}
            {i % 2 === 1 && <text x={i * (bw + gap) + bw / 2} y={H - 6} textAnchor="middle" fontSize={12} fill="var(--texto-suave)">{dm(semanas[i])}</text>}
          </g>
        ))}
        {/* O texto da média vem DEPOIS das barras (o SVG pinta por cima o que vem depois — VIS-19), com contorno da cor do fundo para ler sobre a barra. */}
        {linha.media != null && <text x={W - 4} y={y(linha.media) - 4} textAnchor="end" fontSize={12} fill="var(--texto-suave)" stroke="var(--painel-cartao)" strokeWidth={3} paintOrder="stroke">média {numConsumo(linha.media)}</text>}
      </svg>
      {foco != null && <div className="pointer-events-none absolute left-1/2 top-0 -translate-x-1/2 rounded-controle bg-texto px-3 py-1.5 text-sm text-fundo shadow-cartao">Semana de {dm(semanas[foco])}: <b>{dito(foco)}</b></div>}
    </div>
  );
}
