"use client";

import { useState } from "react";
import { Cartao } from "@/components/painel-pecas";
import type { Tom } from "@/lib/campanhas-tela";

export type LinhaDeEnvio = { id: string; quem: string; sobre: string; situacao: { nome: string; tom: Tom }; detalhe?: string };

/** As últimas mensagens, uma por linha: quem recebeu, quando e o que deu. Abre com oito. */
export function UltimosEnvios({ itens, vazio }: { itens: LinhaDeEnvio[]; vazio: string }) {
  const [todos, setTodos] = useState(false);
  return (
    <Cartao titulo="Últimos envios" direita={itens.length > 8 && <button type="button" onClick={() => setTodos(!todos)} className="btn-mini">{todos ? "Ver menos" : `Ver os ${itens.length}`}</button>}>
      <Lista itens={todos ? itens : itens.slice(0, 8)} vazio={vazio} />
    </Cartao>
  );
}

function Lista({ itens, vazio }: { itens: LinhaDeEnvio[]; vazio: string }) {
  if (!itens.length) return <p className="border-t border-borda px-5 py-8 text-center text-[15px] text-texto-suave">{vazio}</p>;
  return (
    <ul className="px-5 pb-2">
      {itens.map((e) => (
        <li key={e.id} className="flex min-h-[58px] items-center justify-between gap-3 border-t border-borda py-2.5">
          <span className="min-w-0"><b className="block text-[15px] font-semibold text-texto [overflow-wrap:anywhere]">{e.quem}</b><span className="block text-[13.5px] text-texto-suave">{e.sobre}</span></span>
          <span className="max-w-[48%] shrink-0 text-right"><span className={`pilula ${e.situacao.tom === "marca" ? "" : `pilula-${e.situacao.tom}`}`}>{e.situacao.nome}</span>{e.detalhe && <span className="mt-0.5 block text-[13.5px] text-texto-suave">{e.detalhe}</span>}</span>
        </li>
      ))}
    </ul>
  );
}
