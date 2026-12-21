"use client";

import { useActionState, useState } from "react";
import { BotaoAcao, Enviar } from "@/components/enviar";
import type { Opcao } from "@/lib/kern-pesquisa";
import { abrirVotacao, encerrarVotacao, marcarErrada, salvarAjustes, type Resposta } from "./actions";

const Recado = ({ r }: { r: Resposta | null }) => (r?.mensagem ? <p role="status" className={`text-sm font-semibold ${r.ok ? "text-ok-texto" : "text-urgente-texto"}`}>{r.mensagem}</p> : null);

export function BotaoResolver({ id, resolvido }: { id: string; resolvido: boolean }) {
  const [r, setR] = useState<Resposta | null>(null);
  return (
    <div className="flex shrink-0 flex-col items-end gap-1">
      <BotaoAcao aoClicar={async () => setR(await marcarErrada(id, !resolvido))} className={resolvido ? "btn-foco text-[13px]" : "btn-principal min-h-11 px-4 text-[13.5px]"}>
        {resolvido ? "Voltar para resolver" : "Marcar resolvido"}
      </BotaoAcao>
      {r && !r.ok && <p role="alert" className="text-[13px]">{r.mensagem}</p>}
    </div>
  );
}

export function BotaoVotacao({ id, aberta }: { id: string; aberta: boolean }) {
  const [r, setR] = useState<Resposta | null>(null);
  return (
    <div className="flex flex-col items-start gap-1">
      <BotaoAcao aoClicar={async () => setR(await encerrarVotacao(id, aberta))} className="btn-mini">{aberta ? "Encerrar agora" : "Reabrir"}</BotaoAcao>
      <Recado r={r} />
    </div>
  );
}

export function NovaVotacao({ opcoes, hoje, fim, limite }: { opcoes: Opcao[]; hoje: string; fim: string; limite: string }) {
  const [r, acao] = useActionState(abrirVotacao, null);
  const grupos = [...new Set(opcoes.map((o) => o.grupo))];
  return (
    <form action={acao} className="mt-3 flex flex-col gap-4">
      <div className="max-w-52">
        <label htmlFor="ate" className="mb-1 block text-sm font-semibold">Aberta até</label>
        <input id="ate" name="ate" type="date" min={hoje} max={limite} defaultValue={fim} required className="campo w-full" />
      </div>
      <details className="rounded-controle bg-superficie-suave px-4 py-1">
        <summary className="flex min-h-11 cursor-pointer items-center text-sm font-semibold">Escolher os pratos ({opcoes.length} do cardápio das 4 semanas)</summary>
        {grupos.map((g) => (
          <fieldset key={g} className="mb-3">
            <legend className="text-sm font-semibold text-texto-suave">{g}</legend>
            <div className="grid gap-x-4 sm:grid-cols-2">
              {opcoes.filter((o) => o.grupo === g).map((o) => (
                <label key={o.nome} className="flex min-h-11 items-center gap-2.5 text-sm">
                  <input type="checkbox" name="prato" value={o.nome} defaultChecked className="h-5 w-5 shrink-0 accent-[var(--marca-primaria)]" />
                  {o.nome}
                </label>
              ))}
            </div>
          </fieldset>
        ))}
      </details>
      <Enviar className="btn-secundario self-start text-sm">Abrir a votação</Enviar>
      <Recado r={r} />
    </form>
  );
}

export function Ajustes({ pesquisa, errada, minutos, equipe, limite }: { pesquisa: boolean; errada: boolean; minutos: number; equipe: { id: string; nome: string; marcado: boolean }[]; limite: string }) {
  const [r, acao] = useActionState(salvarAjustes, null);
  const chave = (nome: string, ligado: boolean, titulo: string, sub: string) => (
    <label className="flex min-h-14 cursor-pointer items-center justify-between gap-4 border-b border-borda py-2">
      <span className="min-w-0 text-sm"><b className="block font-semibold">{titulo}</b><span className="text-texto-suave">{sub}</span></span>
      <span className="relative h-7 w-12 shrink-0">
        <input type="checkbox" role="switch" name={nome} defaultChecked={ligado} className="peer absolute inset-0 h-7 w-12 cursor-pointer appearance-none rounded-full bg-texto-fraco checked:bg-ok-texto" />
        <span className="pointer-events-none absolute left-1 top-1 h-5 w-5 rounded-full bg-painel-cartao transition-transform peer-checked:translate-x-5" />
      </span>
    </label>
  );
  return (
    // A chave muda quando o que está salvo muda: assim a tela mostra o que ficou gravado.
    <form key={JSON.stringify([pesquisa, errada, minutos, equipe])} action={acao} className="mt-2 flex flex-col gap-3">
      <div>
        {chave("pesquisa", pesquisa, "Perguntar como estava a marmita", "Aparece antes do próximo pedido da pessoa")}
        {chave("errada", errada, "Receber aviso de marmita errada", "Da hora da entrega até as 14:00")}
      </div>
      <fieldset>
        <legend className="mb-1 text-sm font-semibold">Quem recebe no celular o aviso de marmita errada</legend>
        {equipe.length === 0 ? (
          <p className="text-sm text-texto-suave">Ninguém da equipe tem o aplicativo Motelli Equipe com avisos ligados. Os avisos aparecem só nesta tela.</p>
        ) : (
          <div className="grid gap-x-4 sm:grid-cols-2">
            {equipe.map((c) => (
              <label key={c.id} className="flex min-h-11 items-center gap-2.5 text-sm">
                <input type="checkbox" name="avisar" value={c.id} defaultChecked={c.marcado} className="h-5 w-5 shrink-0 accent-[var(--marca-primaria)]" />
                {c.nome}
              </label>
            ))}
          </div>
        )}
      </fieldset>
      <div className="max-w-64">
        <label htmlFor="minutos" className="mb-1 block text-sm font-semibold">Avisar a Kern que está fechando</label>
        <select id="minutos" name="minutos" defaultValue={minutos} className="campo w-full">
          {[...new Set([0, 15, 30, 45, 60, 90, minutos])].sort((a, b) => a - b).map((m) => <option key={m} value={m}>{m ? `${m} minutos antes das ${limite}` : "Não avisar"}</option>)}
        </select>
      </div>
      <Enviar className="btn-secundario self-start text-sm">Salvar</Enviar>
      <Recado r={r} />
    </form>
  );
}
