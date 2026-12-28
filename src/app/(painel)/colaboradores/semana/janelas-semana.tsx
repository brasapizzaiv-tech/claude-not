"use client";

// As janelas do alto da Semana e 10%: adiantamento e free esporádico.
import { useState } from "react";
import { CopiarPix } from "@/components/copiar-pix";
import { BotaoAcao } from "@/components/enviar";
import { QuadroJanela } from "@/components/janela";
import { Botao, Campo } from "@/components/pecas";
import { descreverQuantidades, type Quantidades } from "@/lib/cofre";
import { brl, rotuloDia } from "@/lib/equipe";
import type { Pessoa } from "./linha";
import { Caixinha } from "./pecas-semana";

export type Adiantamento = { id: string; colaborador_id: string; nome: string; valor: number; data: string; motivo: string | null };
type CamposAdiant = { pessoa: string; valor: string; data: string; motivo: string; doCofre: boolean };

export function JanelaAdiantamento({ pessoas, abertos, campos, aoMudar, temCofre, valor, notas, recado, erro, ocupado, aoAjustar, aoRegistrar, aoExcluir, aoFechar }: {
  pessoas: Pessoa[];
  abertos: Adiantamento[];
  campos: CamposAdiant;
  aoMudar: (c: Partial<CamposAdiant>) => void;
  temCofre: boolean;
  valor: number;
  /** As notas que o cofre fechou para o valor (null = não fecha). */
  notas: Quantidades | null;
  recado: string | null; erro: string | null;
  ocupado: boolean;
  aoAjustar: () => void;
  aoRegistrar: () => void;
  aoExcluir: (a: Adiantamento) => Promise<void>;
  aoFechar: () => void;
}) {
  const p = pessoas.find((x) => x.id === campos.pessoa);
  const enter = (e: React.KeyboardEvent) => { if (e.key === "Enter") aoRegistrar(); };
  return (
    <QuadroJanela titulo="Adiantamento" onFechar={aoFechar}
      rodape={<><Botao onClick={aoFechar}>Fechar</Botao><Botao tipo="principal" disabled={ocupado} onClick={aoRegistrar}>Registrar adiantamento</Botao></>}>
      <p className="text-[15px] text-texto-suave">Dinheiro dado antes do acerto. Sai do valor em mãos no próximo acerto da pessoa; a conta entra cheia no Contas a pagar. Se saiu do caixa, faça também a saída lá.</p>
      <div className="mt-4 grid grid-cols-2 gap-3">
        <Campo rotulo="Pessoa" className="col-span-2">
          <select value={campos.pessoa} onChange={(e) => aoMudar({ pessoa: e.target.value })} className="campo w-full">
            <option value="">Escolha a pessoa…</option>
            {pessoas.map((x) => <option key={x.id} value={x.id}>{x.nome}</option>)}
          </select>
        </Campo>
        {p?.pix_chave && <CopiarPix tipo={p.pix_tipo} chave={p.pix_chave} className="col-span-2 justify-self-start border border-borda-forte px-3" />}
        <Campo rotulo="Valor (R$)"><input value={campos.valor} onChange={(e) => aoMudar({ valor: e.target.value })} onKeyDown={enter} placeholder="0,00" inputMode="decimal" className="campo w-full text-right font-numero font-semibold" /></Campo>
        <Campo rotulo="Data"><input type="date" value={campos.data} onChange={(e) => aoMudar({ data: e.target.value })} className="campo w-full" /></Campo>
        <Campo rotulo="Motivo (opcional)" className="col-span-2"><input value={campos.motivo} onChange={(e) => aoMudar({ motivo: e.target.value })} onKeyDown={enter} className="campo w-full" /></Campo>
      </div>
      {temCofre && (
        <div className="mt-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Caixinha marcada={campos.doCofre} aoMudar={(v) => aoMudar({ doCofre: v })} className="text-[15px]">Dinheiro do cofre</Caixinha>
            {campos.doCofre && valor > 0 && <button type="button" onClick={aoAjustar} className="btn-mini">Ajustar notas</button>}
          </div>
          {campos.doCofre && valor > 0 && <p className={`text-[13.5px] ${notas ? "text-texto-suave" : "font-semibold text-urgente-texto"}`}>{notas ? `Sai: ${descreverQuantidades(notas)}` : "O cofre não tem notas para esse valor."}</p>}
        </div>
      )}
      {erro ? <p role="alert" className="mt-3 text-[15px] font-semibold text-urgente-texto">{erro}</p> : recado && <p role="status" className="mt-3 text-[15px] font-semibold text-ok-texto">{recado}</p>}
      {abertos.length > 0 && (
        <div className="mt-5">
          <h3 className="text-[15px] font-semibold text-texto">Em aberto, saem no próximo acerto</h3>
          <ul className="mt-1">
            {abertos.map((a) => (
              <li key={a.id} className="flex items-center gap-3 border-t border-borda py-2 first:border-0">
                <div className="min-w-0 flex-1"><p className="font-semibold text-texto [overflow-wrap:anywhere]">{a.nome}</p><p className="text-[13.5px] text-texto-suave">{[rotuloDia(a.data), a.motivo].filter(Boolean).join(" · ")}</p></div>
                <span className="font-numero font-bold whitespace-nowrap text-texto">{brl(Number(a.valor))}</span>
                <BotaoAcao aoClicar={() => aoExcluir(a)} aria-label={`Excluir o adiantamento de ${a.nome}`} className="btn-mini btn-perigo">Excluir</BotaoAcao>
              </li>
            ))}
          </ul>
        </div>
      )}
    </QuadroJanela>
  );
}

export function JanelaFree({ pessoas, erro, aoTrazer, aoCadastrar, aoFechar }: {
  /** Cadastrados que não estão na semana. */
  pessoas: Pessoa[];
  erro: string | null;
  aoTrazer: (id: string) => void;
  aoCadastrar: (nome: string, dia: string, noite: string) => Promise<void>;
  aoFechar: () => void;
}) {
  const [busca, setBusca] = useState("");
  const [novo, setNovo] = useState({ nome: "", dia: "", noite: "" });
  const achados = pessoas.filter((p) => !busca || p.nome.toLowerCase().includes(busca.toLowerCase())).slice(0, 30);
  return (
    <QuadroJanela titulo="Trazer alguém para esta semana" onFechar={aoFechar} rodape={<Botao onClick={aoFechar}>Fechar</Botao>}>
      {pessoas.length > 0 && (
        <>
          <Campo rotulo="Quem já está cadastrado"><input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar pelo nome…" className="campo w-full" /></Campo>
          <div className="mt-2 flex max-h-56 flex-wrap gap-2 overflow-y-auto p-0.5">
            {achados.map((p) => <button key={p.id} type="button" onClick={() => aoTrazer(p.id)} className="btn-mini">{p.nome}{p.esporadico ? " (free)" : ""}</button>)}
            {achados.length === 0 && <p className="py-2 text-[15px] text-texto-suave">Ninguém com esse nome. Cadastre abaixo.</p>}
          </div>
        </>
      )}
      <h3 className="mt-5 text-[15px] font-semibold text-texto">Cadastrar um free novo</h3>
      <div className="mt-2 grid grid-cols-2 gap-3">
        <Campo rotulo="Nome" className="col-span-2"><input value={novo.nome} onChange={(e) => setNovo({ ...novo, nome: e.target.value })} className="campo w-full" /></Campo>
        <Campo rotulo="Valor do dia (R$)"><input value={novo.dia} onChange={(e) => setNovo({ ...novo, dia: e.target.value })} inputMode="decimal" placeholder="0,00" className="campo w-full text-right font-numero" /></Campo>
        <Campo rotulo="Valor da noite (R$)"><input value={novo.noite} onChange={(e) => setNovo({ ...novo, noite: e.target.value })} inputMode="decimal" placeholder="0,00" className="campo w-full text-right font-numero" /></Campo>
      </div>
      {erro && <p role="alert" className="mt-3 text-[15px] font-semibold text-urgente-texto">{erro}</p>}
      <BotaoAcao aoClicar={() => aoCadastrar(novo.nome, novo.dia, novo.noite)} className="btn-principal mt-4 w-full">Cadastrar e trazer</BotaoAcao>
    </QuadroJanela>
  );
}
