"use client";

// Coluna da esquerda do caixa: as comandas abertas. NUNCA mostra valor: a tela
// fica virada pro cliente na hora de pagar.
import { memo, type RefObject } from "react";
import { Icone } from "@/components/icone";
import { haQuanto } from "@/lib/caixa-novo";
import type { Comanda } from "../usar-conta";

const Linha = memo(function Linha({ c, marcada, quando, aoTocar }: { c: Comanda; marcada: boolean; quando: string; aoTocar: (id: string) => void }) {
  return (
    <li>
      <button
        type="button"
        aria-pressed={marcada}
        onClick={() => aoTocar(c.id)}
        className={`flex min-h-[62px] w-full items-center gap-3 rounded-controle px-3 py-2 text-left baixa:min-h-[54px] ${marcada ? "bg-destaque shadow-[inset_0_0_0_2px_var(--marca-primaria)]" : "hover:bg-superficie-suave"}`}
      >
        <span className={`min-w-12 font-numero text-xl font-bold tracking-apertada ${marcada ? "text-texto-marca-pilula" : "text-texto"}`}>{c.numero}</span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-semibold text-texto">{c.mesa || "Sem mesa"}</span>
          {quando && <span className="block text-xs text-texto-suave">{quando}</span>}
        </span>
        {c.contaPedidaEm && <span className="pilula pilula-urgente">conta</span>}
      </button>
    </li>
  );
});

export function ListaComandas({ lista, total, pediram, soPediu, aoFiltrar, busca, aoBuscar, aoEnter, buscaRef, marcadas, juntando, agora, aoTocar }: {
  lista: Comanda[];
  total: number;
  pediram: number;
  soPediu: boolean;
  aoFiltrar: (so: boolean) => void;
  busca: string;
  aoBuscar: (v: string) => void;
  aoEnter: () => void;
  buscaRef: RefObject<HTMLInputElement | null>;
  marcadas: Set<string>;
  juntando: boolean;
  agora: number;
  aoTocar: (id: string) => void;
}) {
  return (
    <>
      <label className="relative block shrink-0">
        <span className="sr-only">Comanda, mesa ou QR</span>
        <Icone nome="buscar" tamanho={18} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-texto-fraco" />
        <input
          ref={buscaRef}
          value={busca}
          onChange={(e) => aoBuscar(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); e.stopPropagation(); aoEnter(); } }}
          placeholder="Comanda, mesa ou QR"
          autoComplete="off"
          className="h-12 w-full rounded-controle border-2 border-primaria bg-painel-cartao pl-10 pr-3 text-base text-texto placeholder:text-texto-fraco"
        />
      </label>
      <div className="mt-3 flex shrink-0 flex-wrap gap-2">
        <button type="button" aria-pressed={!soPediu} onClick={() => aoFiltrar(false)} className="filtro !px-3">Abertas <span className="filtro-contador">{total}</span></button>
        <button type="button" aria-pressed={soPediu} onClick={() => aoFiltrar(true)} className="filtro !px-3">Pediu a conta <span className={`filtro-contador ${pediram > 0 ? "filtro-contador-urgente" : ""}`}>{pediram}</span></button>
      </div>
      {juntando && <p role="status" className="mt-3 shrink-0 rounded-controle bg-destaque px-3 py-2 text-sm text-texto">Toque nas comandas que vão pagar juntas.</p>}
      {lista.length === 0 ? (
        <p className="mt-6 px-2 text-center text-sm text-texto-suave">
          {total === 0 ? "Nenhuma comanda aberta." : busca.trim() ? "Nenhuma comanda com esse número ou mesa." : "Ninguém pediu a conta ainda."}
        </p>
      ) : (
        <ul aria-label="Comandas abertas" className="-mx-1 mt-3 min-h-0 flex-1 space-y-1 overflow-y-auto px-1 pb-1">
          {lista.map((c) => <Linha key={c.id} c={c} marcada={marcadas.has(c.id)} quando={haQuanto(c.abertaEm, agora)} aoTocar={aoTocar} />)}
        </ul>
      )}
    </>
  );
}
