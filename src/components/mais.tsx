"use client";

import { useEffect, useRef, useState } from "react";
import { Icone, type NomeIcone } from "@/components/icone";

export type ItemMais = { nome: string; icone: NomeIcone; dica?: string; marcado?: boolean; fazer: () => void };

/** "Mais": o que se usa de vez em quando. Fecha com Esc, tocando fora ou ao escolher.
 *  Com `marcado`, o item é uma escolha (a de agora aparece com ✓). */
export function Mais({ className = "", itens }: { className?: string; itens: ItemMais[] }) {
  const [aberto, setAberto] = useState(false);
  const caixa = useRef<HTMLDivElement>(null);
  const botao = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!aberto) return;
    const fora = (e: PointerEvent) => { if (!caixa.current?.contains(e.target as Node)) setAberto(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") { setAberto(false); botao.current?.focus(); } };
    document.addEventListener("pointerdown", fora);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("pointerdown", fora); document.removeEventListener("keydown", esc); };
  }, [aberto]);
  return (
    <div ref={caixa} className={`relative ${className}`}>
      <button ref={botao} type="button" aria-expanded={aberto} onClick={() => setAberto((v) => !v)} className="btn-secundario max-sm:px-3">Mais <Icone nome="mais" tamanho={18} /></button>
      {aberto && (
        <div className="absolute right-0 top-full z-30 mt-2 w-[min(320px,calc(100vw-32px))] rounded-cartao bg-painel-cartao p-1.5 shadow-foco-cartao">
          {itens.map((i) => (
            <button key={i.nome} type="button" aria-pressed={i.marcado} onClick={() => { botao.current?.focus(); setAberto(false); i.fazer(); }} className="flex min-h-11 w-full items-center gap-3 rounded-controle px-3 py-2 text-left hover:bg-superficie-suave">
              <Icone nome={i.icone} tamanho={20} className="shrink-0 text-texto-suave" />
              <span className="min-w-0 flex-1"><span className="block text-[15px] font-semibold text-texto">{i.nome}</span>{i.dica && <span className="block text-[13.5px] text-texto-suave">{i.dica}</span>}</span>
              {i.marcado && <Icone nome="certo" tamanho={18} className="shrink-0 text-ok-texto" />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
