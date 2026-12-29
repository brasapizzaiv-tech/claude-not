"use client";

// Lista de um lado e, do outro, o cartão de foco com o painel embaixo (históricos do
// caixa, dez/2026). No computador a coluna acompanha a rolagem; em tela menor o foco
// vem antes da lista, o painel abre por cima e o `resto` fica no fim.
import { useState } from "react";

export function ListaComResumo({ foco, painel, resto, children }: { foco: React.ReactNode; painel?: React.ReactNode; resto?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-4 min-[1200px]:flex-row">
      <div className="order-2 min-w-0 min-[1200px]:order-none min-[1200px]:flex-1">{children}</div>
      {/* O recuo (-m/p) é para a sombra dos cartões não ser cortada pela rolagem da coluna. */}
      <div className="contents min-[1200px]:sticky min-[1200px]:top-1 min-[1200px]:-m-3 min-[1200px]:flex min-[1200px]:max-h-[calc(100dvh-8px)] min-[1200px]:w-[416px] min-[1200px]:shrink-0 min-[1200px]:flex-col min-[1200px]:gap-4 min-[1200px]:self-start min-[1200px]:overflow-y-auto min-[1200px]:p-3">
        <div className="order-1 shrink-0 min-[1200px]:order-none">{foco}</div>
        {painel}
        {resto && <div className="order-3 shrink-0 min-[1200px]:order-none">{resto}</div>}
      </div>
    </div>
  );
}

/** Lista comprida aparece aos poucos: `cabem(lista)` corta e `mais(lista)` é o botão. */
export function useAosPoucos(porVez = 200) {
  const [quantos, setQuantos] = useState(porVez);
  return {
    cabem: <T,>(l: T[]) => l.slice(0, quantos),
    mais: (l: unknown[]) => l.length > quantos && (
      <div className="flex flex-wrap items-center justify-center gap-3 border-t border-borda px-5 py-3 text-[14.5px] text-texto-suave">
        {quantos.toLocaleString("pt-BR")} de {l.length.toLocaleString("pt-BR")}
        <button type="button" onClick={() => setQuantos(quantos + porVez)} className="btn-mini">Mostrar mais</button>
      </div>
    ),
  };
}

/** Não achou nada aqui. Se a busca bate com outro filtro, leva até lá. */
export function Vazio({ texto, outros = [] }: { texto: string; outros?: { nome: string; n: number; ir: () => void }[] }) {
  return (
    <div className="border-t border-borda px-5 py-10 text-center text-texto-suave">
      <p>{texto}</p>
      {outros.some((o) => o.n > 0) && <p className="mt-3 flex flex-wrap justify-center gap-2">{outros.filter((o) => o.n > 0).map((o) => <button key={o.nome} type="button" onClick={o.ir} className="btn-mini">Ver {o.n.toLocaleString("pt-BR")} em {o.nome}</button>)}</p>}
    </div>
  );
}
