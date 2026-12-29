"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Chave } from "@/components/chave";
import { gravar } from "@/components/gravar";
import { Mais } from "@/components/mais";
import { quandoAgenda, quemAgenda, type Agendamento } from "@/lib/contagens-tela";
import { dataBR } from "@/lib/format";
import { alternarAgendamento } from "./actions";
import { JanelaAgendamento, perguntarExcluir } from "./janela";

const GRADE = "grid items-center gap-x-3.5 gap-y-1.5 grid-cols-[minmax(0,1fr)_auto] @[720px]:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_110px_116px_124px]";

export function AgendamentosClient({ agendamentos, categorias, pessoas }: { agendamentos: Agendamento[]; categorias: { id: string; nome: string }[]; pessoas: { id: string; nome: string }[] }) {
  const router = useRouter(), [aberto, setAberto] = useState<Agendamento | "nova" | null>(null);
  return (
    <div className="pagina">
      <div className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-3">
        <div className="mr-auto min-w-0"><h1 className="titulo-pagina">Agendamentos</h1><p className="mt-0.5 text-[15px] text-texto-suave">No dia e na hora marcados, a contagem nasce sozinha e aparece no app de quem conta.</p></div>
        <button type="button" onClick={() => setAberto("nova")} className="btn-principal max-sm:w-full">Marcar contagem</button>
      </div>
      <div className="@container cartao p-2">
        {agendamentos.length === 0 ? <p className="p-8 text-center text-texto-suave">Nenhuma contagem marcada. Toque em Marcar contagem para criar a primeira.</p> : (
          <>
            <div aria-hidden className={`${GRADE} rotulo hidden px-3 pb-2 pt-2 @[720px]:grid`}><span>Contagem</span><span>Quando</span><span>Última vez</span><span className="pl-1.5">Nasce sozinha</span><span /></div>
            <ul>
              {agendamentos.map((a) => (
                <li key={a.id} className={`${GRADE} min-h-[60px] border-t border-borda px-3 py-2.5 first:border-t-0`}>
                  <span className="min-w-0"><span className="block text-[15.5px] font-semibold text-texto [overflow-wrap:anywhere]">{a.nome}</span><span className="block text-[13.5px] text-texto-suave">{quemAgenda(a)}</span></span>
                  <span className="text-[15px] text-texto @max-[720px]:col-start-1 @max-[720px]:row-start-2">{quandoAgenda(a)}</span>
                  <span className="text-[15px] text-texto-suave @max-[720px]:hidden">{a.ultima_exec ? dataBR(a.ultima_exec) : "ainda não"}</span>
                  <span className="@max-[720px]:justify-self-end"><Chave ligado={a.ativo} sobre={a.nome} rotulo={a.ativo ? "Ligada" : "Pausada"} aoMudar={async (novo) => { if (await gravar(() => alternarAgendamento(a.id, novo))) router.refresh(); }} /></span>
                  <span className="flex justify-end gap-2 @max-[720px]:col-start-2 @max-[720px]:row-start-2"><button type="button" onClick={() => setAberto(a)} aria-label={`Editar ${a.nome}`} className="btn-mini">Editar</button><Mais sobre={a.nome} itens={[{ nome: "Excluir", icone: "lixeira", dica: "Não nasce mais sozinha.", perigo: true, fazer: () => void perguntarExcluir(a).then((sim) => sim && router.refresh()) }]} /></span>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
      <p className="mt-3 px-1 text-sm text-texto-suave">Quem conta usa o app da equipe. O link do app de cada pessoa se manda em Colaboradores, em Enviar o app.</p>
      {aberto && <JanelaAgendamento editar={aberto === "nova" ? null : aberto} categorias={categorias} pessoas={pessoas} onFechar={() => setAberto(null)} />}
    </div>
  );
}
