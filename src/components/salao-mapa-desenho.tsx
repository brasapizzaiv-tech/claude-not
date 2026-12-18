// O DESENHO do salão com as mesas e as reservas (Montar o salão, 18/12/2026).
// É o mesmo na tela de montar, no mapa da recepção e na folha impressa: muda só
// o jogo de cores. A conta (lugares, quem encosta em quem) vem pronta de
// src/lib/montar-salao.ts.
import { Fragment, type KeyboardEvent, type ReactNode, type Ref, type SVGProps } from "react";
import type { Conta, Montagem, Planta, Ret, Vista } from "@/lib/montar-salao";

export type GrupoMapa = { id: string; curto: string; pessoas: number; cor: string };

// Cor de cada grupo: serve pra separar um do outro, não é cor de marca nem de
// tema. Todas aguentam letra branca por cima (4,5:1 ou mais).
export const CORES_GRUPO = [
  "#B44D14", "#14776A", "#7B4FB8", "#3A7D2B", "#C2316C", "#2B62B5",
  "#7A5210", "#4D5C66", "#0F6E8C", "#9C2F8F", "#6B6200", "#A32020",
];

export type CoresMapa = {
  chao: string; parede: string; contorno: string; banco: string; linha: string;
  mesa: string; texto: string; fraco: string; marca: string; destaque: string; urgente: string;
};
export const CORES_TELA: CoresMapa = {
  chao: "var(--painel-fundo)", parede: "var(--borda-forte)", contorno: "var(--texto-fraco)", banco: "var(--destaque)", linha: "var(--borda-forte)",
  mesa: "var(--painel-cartao)", texto: "var(--texto)", fraco: "var(--texto-fraco)", marca: "var(--texto-marca)", destaque: "var(--destaque)", urgente: "var(--urgente-solido)",
};
// Papel é sempre claro, com as cores fixas.
export const CORES_PAPEL: CoresMapa = {
  chao: "#ffffff", parede: "#b9ada2", contorno: "#9a8d81", banco: "#f3e6d8", linha: "#d8c6b4",
  mesa: "#ffffff", texto: "#1c120c", fraco: "#7a6a5d", marca: "#b44d14", destaque: "#ffe7d1", urgente: "#d63a22",
};

const viewBox = (c: Ret) => `${c.x} ${c.y} ${c.w} ${c.h}`;

/** A moldura do mapa: cabe na altura da tela sem deformar. `sobre` é o que fica
 *  por cima (a barrinha da mesa), medido em % da moldura. */
export function MapaSalao({ vista, svgRef, svg, children, sobre, alturaLivre = 250 }: {
  vista: Vista; svgRef?: Ref<SVGSVGElement>; svg?: SVGProps<SVGSVGElement>; children: ReactNode; sobre?: ReactNode; alturaLivre?: number;
}) {
  const { w, h } = vista.caixa;
  return (
    <div
      className="relative mx-auto"
      style={{ aspectRatio: `${w} / ${h}`, width: `min(100%, max(340px, calc((100dvh - ${alturaLivre}px) * ${(w / h).toFixed(4)})))` }}
    >
      <svg ref={svgRef} viewBox={viewBox(vista.caixa)} className="block h-full w-full select-none" {...svg}>
        {children}
      </svg>
      {sobre}
    </div>
  );
}

export function DesenhoSalao({ planta, mt, conta, grupos, cores = CORES_TELA, sel = null, vagas = false, soGrupos = false, mexer }: {
  planta: Planta; mt: Montagem; conta: Conta; grupos: GrupoMapa[]; cores?: CoresMapa;
  /** Mesa escolhida. */
  sel?: number | null;
  /** Mostra o + nas pontas livres do bloco da mesa escolhida. */
  vagas?: boolean;
  /** Só a plaquinha dos grupos pintados (no mapa da recepção, ao achar um nome). */
  soGrupos?: boolean;
  /** Com isto as mesas viram botões (teclado e leitor de tela). */
  mexer?: { aoTeclar: (e: KeyboardEvent<SVGGElement>, mesa: number) => void };
}) {
  const grupo = new Map(grupos.map((g) => [g.id, g]));
  const doBloco = (m: number) => grupo.get(conta.blocos[conta.blocoDe[m]].grupo ?? "");
  const { area } = planta;
  const letra = { fontFamily: "var(--fonte-numero, 'Space Grotesk'), 'Segoe UI', Arial, sans-serif", fontWeight: 700, textAnchor: "middle" as const, pointerEvents: "none" as const };
  const pega = mexer ? { cursor: "grab", touchAction: "none" as const } : undefined;

  return (
    <>
      <rect x={area.x} y={area.y} width={area.w} height={area.h} fill={cores.chao} />
      {planta.banco.map((r, i) => <rect key={`b${i}`} x={r.x} y={r.y} width={r.w} height={r.h} fill={cores.banco} stroke={cores.linha} strokeWidth={0.6} />)}
      {planta.solido.map((r, i) => <rect key={`s${i}`} x={r.x} y={r.y} width={r.w} height={r.h} fill={cores.parede} stroke={cores.contorno} strokeWidth={0.6} />)}
      {planta.titulos.map((t) => <text key={t.texto} x={t.x} y={t.y} fontSize={13} fill={cores.marca} style={letra}>{t.texto}</text>)}

      {conta.cadeiras.map((c) => {
        const cor = doBloco(c.mesa)?.cor;
        return (
          <Fragment key={`${c.mesa}:${c.x.toFixed(1)}:${c.y.toFixed(1)}`}>
            <circle cx={c.x} cy={c.y} r={4.3} fill={c.apertada ? cores.urgente : cor ?? cores.mesa} fillOpacity={c.apertada || !cor ? 1 : 0.4} stroke={c.apertada ? cores.urgente : cor ?? cores.fraco} strokeWidth={1} />
            {c.ponta && mexer && <circle data-ponta={c.ponta} cx={c.x} cy={c.y} r={9} fill="transparent" style={{ cursor: "pointer" }} />}
          </Fragment>
        );
      })}

      {conta.mesas.map((m) => {
        const r = conta.caixas[m], pos = mt.t[m], g = doBloco(m), mal = conta.batendo.has(m), marcada = sel === m;
        const presa = !!pos.f && !!mexer, estreita = presa && r.w < 30;
        const tinta = g ? "#ffffff" : cores.texto;
        return (
          <g
            key={m}
            data-mesa={m}
            style={pega}
            {...(mexer ? {
              tabIndex: 0, role: "button", "aria-pressed": marcada, onKeyDown: (e: KeyboardEvent<SVGGElement>) => mexer.aoTeclar(e, m),
              "aria-label": `Mesa ${m}, ${planta.mesas[m].cap} lugares${g ? `, ${g.curto}` : ", livre"}${pos.f ? ", presa" : ""}${mal ? ", batendo em algo" : ""}`,
            } : {})}
          >
            <rect x={r.x + 0.4} y={r.y + 0.4} width={r.w - 0.8} height={r.h - 0.8} rx={3} fill={g?.cor ?? cores.mesa} stroke={mal ? cores.urgente : marcada ? cores.texto : g ? cores.chao : cores.fraco} strokeWidth={mal || marcada ? 2.4 : 1} />
            <text x={pos.x - (estreita ? 2.5 : 0)} y={pos.y + (estreita ? 7 : 4.5)} fontSize={13} fill={tinta} style={letra}>{m}</text>
            {presa && (
              <g transform={`translate(${r.x + r.w - 5} ${r.y + 5.5})`} pointerEvents="none">
                <rect x={-3} y={-1} width={6} height={4.6} rx={1} fill={tinta} />
                <path d="M-1.8 -1v-1.3a1.8 1.8 0 0 1 3.6 0V-1" fill="none" stroke={tinta} strokeWidth={1} />
              </g>
            )}
          </g>
        );
      })}

      {conta.blocos.map((b) => {
        const g = grupo.get(b.grupo ?? "");
        if (!g && (soGrupos || b.mesas.length < 2)) return null;
        const cx = b.mesas.map((m) => conta.caixas[m]);
        const x0 = Math.min(...cx.map((a) => a.x)), x1 = Math.max(...cx.map((a) => a.x + a.w)), y0 = Math.min(...cx.map((a) => a.y));
        const txt = g ? `${g.curto} ${g.pessoas}` : `${b.lugares} lug.`;
        const w = txt.length * 5.1 + 12, falta = !!g && (conta.lugaresDe[g.id] ?? 0) < g.pessoas;
        const X = Math.max(area.x + 20 + w / 2, Math.min((x0 + x1) / 2, area.x + area.w - 4 - w / 2)), y = Math.max(area.y + 1, y0 - 27);
        return (
          <g key={b.mesas.join("-")} data-bloco={b.mesas[0]} style={pega}>
            <rect x={X - w / 2} y={y} width={w} height={14} rx={7} fill={g?.cor ?? cores.texto} stroke={falta ? cores.urgente : cores.chao} strokeWidth={falta ? 2.4 : 1} />
            <text x={X} y={y + 10} fontSize={9} fill={g ? "#ffffff" : cores.chao} style={letra}>{txt}</text>
          </g>
        );
      })}

      {mt.kids && (
        <g data-kids="1" style={pega}>
          <rect x={mt.kids[0] - 25} y={mt.kids[1] - 10} width={50} height={20} rx={10} fill={cores.destaque} stroke={cores.marca} strokeDasharray="3 2" />
          <text x={mt.kids[0]} y={mt.kids[1] + 4} fontSize={11} fill={cores.marca} style={letra}>KIDS</text>
        </g>
      )}

      {vagas && sel !== null && conta.vagas.filter((v) => conta.blocoDe[v.mesa] === conta.blocoDe[sel]).map((v) => (
        <g key={v.ponta} data-ponta={v.ponta ?? undefined} style={{ cursor: "pointer" }}>
          <circle cx={v.x} cy={v.y} r={11} fill="transparent" />
          <circle cx={v.x} cy={v.y} r={5.4} fill={cores.mesa} stroke={cores.texto} strokeDasharray="2 1.5" />
          <path d={`M${v.x - 2.6} ${v.y}h5.2M${v.x} ${v.y - 2.6}v5.2`} stroke={cores.texto} strokeWidth={1.3} />
        </g>
      ))}
    </>
  );
}
