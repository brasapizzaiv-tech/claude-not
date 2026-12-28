"use client";

// Colaboradores (dez/2026): a lista de um lado, a pessoa escolhida do outro. O
// cadastro inteiro fica na janela de editar; o app de cada um, no painel.
import { useState } from "react";
import { Icone } from "@/components/icone";
import { Mais } from "@/components/mais";
import { Filtro, Filtros } from "@/components/pecas";
import { aniversarioBR, TURNOS } from "@/lib/equipe";
import { MESES } from "@/lib/folgas";
import {
  aniversariantesDoMes, contar, doTurno, filtrarColaboradores, gruposDaEscala, juntar, resumoNoApp, resumoVinculo, situacaoApp,
  type Row, type Situacao, type TurnoFiltro,
} from "@/lib/colaboradores-tela";
import type { ModulosEmpresa } from "@/lib/permissoes";
import { JanelaEnviarApp } from "./app-pessoal";
import { GarcomAvulso } from "./garcom-avulso";
import { JanelaDesligar } from "./janela-desligar";
import { JanelaEditar, type HorarioOpcao, type SetorChecklist } from "./janela-editar";
import { dataBR, PainelColaborador } from "./painel-colaborador";

const FILTROS: [Situacao, string][] = [["ativos", "Ativos"], ["sem-link", "Sem link"], ["sem-pin", "Sem PIN"], ["desligados", "Desligados"]];
const TURNOS_FILTRO: [TurnoFiltro, string][] = [["", "Todos os turnos"], ["dia", "Trabalha de dia"], ["noite", "Trabalha de noite"], ["proprietario", "Proprietário"]];
const VAZIO: Record<Situacao, string> = {
  ativos: "Ninguém cadastrado ainda. Toque em Adicionar para começar.",
  "sem-link": "Todos já têm o link do app.",
  "sem-pin": "Todos que têm o link já entraram no app.",
  desligados: "Ninguém desligado.",
};
const GRADE = "grid items-center gap-3.5 grid-cols-[minmax(0,1fr)_auto] @[700px]:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)_minmax(0,1.1fr)_84px]";

export function ColaboradoresClient({ rows, setoresChecklist, horarios, motivos, modulos, mes }: {
  rows: Row[];
  setoresChecklist: SetorChecklist[];
  horarios: HorarioOpcao[];
  motivos: { id: string; nome: string }[];
  modulos: ModulosEmpresa;
  /** O mês de agora (1 a 12), para os aniversariantes. */
  mes: number;
}) {
  const [situacao, setSituacao] = useState<Situacao>("ativos");
  const [busca, setBusca] = useState("");
  const [turno, setTurno] = useState<TurnoFiltro>("");
  const [aberta, setAberta] = useState<string | null>(null);
  const [janela, setJanela] = useState<"nova" | "editar" | "desligar" | "enviar" | null>(null);

  const doTurnoEscolhido = rows.filter((c) => doTurno(c, turno));
  const lista = filtrarColaboradores(rows, { situacao, busca, turno });
  const pessoa = rows.find((c) => c.id === aberta) ?? null;
  const aniversarios = aniversariantesDoMes(rows, mes);
  const desligados = situacao === "desligados";
  const filtrando = !!busca.trim() || !!turno;
  const limpar = () => { setBusca(""); setTurno(""); };

  return (
    <div className="pagina">
      <div className="mb-4 flex flex-wrap items-center gap-x-2 gap-y-3">
        <h1 className="titulo-pagina mr-auto">Colaboradores</h1>
        <Mais className="sm:hidden" itens={[
          { nome: "Enviar app", icone: "celular", dica: "O link e o código de cada pessoa", fazer: () => setJanela("enviar") },
          ...TURNOS_FILTRO.map(([v, nome]) => ({ nome, icone: v === "dia" ? "dia" as const : v === "noite" ? "noite" as const : "equipe" as const, marcado: turno === v, fazer: () => setTurno(v) })),
        ]} />
        <div className="flex gap-2 max-sm:w-full">
          <GarcomAvulso />
          <button type="button" onClick={() => setJanela("enviar")} className="btn-secundario max-sm:hidden">Enviar app</button>
          <button type="button" onClick={() => setJanela("nova")} className="btn-principal max-sm:flex-1">Adicionar</button>
        </div>
      </div>

      <div className="flex gap-4">
        <div className="@container min-w-0 flex-1">
          <div className="mb-3.5 flex flex-wrap items-center gap-2">
            <input type="search" aria-label="Buscar por nome ou função" placeholder="Nome ou função" value={busca} onChange={(e) => setBusca(e.target.value)} className="campo min-w-0 max-sm:w-full sm:flex-1 sm:basis-52" />
            <Filtros rotulo="Situação" rola className="max-w-full">
              {FILTROS.map(([v, nome]) => <Filtro key={v} ativo={situacao === v} contador={contar(doTurnoEscolhido, v)} aoClicar={() => setSituacao(v)}>{nome}</Filtro>)}
            </Filtros>
            <select aria-label="Turno" value={turno} onChange={(e) => setTurno(e.target.value as TurnoFiltro)} className="campo max-sm:hidden sm:w-48">
              {TURNOS_FILTRO.map(([v, nome]) => <option key={v} value={v}>{nome}</option>)}
            </select>
          </div>

          {filtrando && lista.length > 0 && (
            <p className="mb-3 flex items-center gap-3 text-sm text-texto-suave">
              <span aria-live="polite">{lista.length} {lista.length === 1 ? "pessoa" : "pessoas"}{turno ? `, ${TURNOS_FILTRO.find(([v]) => v === turno)![1].toLowerCase()}` : ""}</span>
              <button type="button" onClick={limpar} className="btn-mini">Limpar</button>
            </p>
          )}

          {lista.length === 0 ? (
            <div className="cartao p-10 text-center text-texto-suave">
              {filtrando ? <><p>Ninguém encontrado com essa busca.</p><button type="button" onClick={limpar} className="btn-mini mt-3">Limpar</button></> : <p>{VAZIO[situacao]}</p>}
            </div>
          ) : (
            <div className="cartao p-2">
              <div aria-hidden className={`${GRADE} rotulo hidden px-3 pb-2 pt-2 @[700px]:grid`}>
                <span>Pessoa</span>
                <span>{desligados ? "Último dia" : "Escala de folgas"}</span>
                <span>{desligados ? "Motivo" : "Faz no app"}</span>
                <span>{desligados ? "" : "App"}</span>
              </div>
              <ul>
                {lista.map((c) => {
                  const s = situacaoApp(c);
                  const esta = aberta === c.id;
                  return (
                    <li key={c.id} className="border-t border-borda first:border-t-0">
                      <button type="button" aria-expanded={esta} onClick={() => setAberta(esta ? null : c.id)}
                        className={`${GRADE} min-h-[60px] w-full rounded-controle px-3 py-2 text-left ${esta ? "bg-destaque shadow-[inset_0_0_0_1.5px_var(--marca-primaria)]" : "hover:bg-superficie-suave"}`}>
                        <span className="min-w-0">
                          <span className="flex flex-wrap items-center gap-x-2">
                            <span className="text-[15.5px] font-semibold text-texto [overflow-wrap:anywhere]">{c.nome}</span>
                            {c.nascimento && <span className="inline-flex items-center gap-1 text-[13.5px] text-texto-marca-pilula"><Icone nome="bolo" tamanho={14} titulo="Aniversário" />{aniversarioBR(c.nascimento).slice(0, 5)}</span>}
                          </span>
                          <span className="block text-[13.5px] text-texto-suave">{[c.funcao, c.turno && TURNOS[c.turno].nome, resumoVinculo(c)].filter(Boolean).join(" · ")}</span>
                          {desligados && <span className="block text-[13.5px] text-texto-suave @[700px]:hidden">Último dia {dataBR(c.desligado_em) || "não informado"}</span>}
                        </span>
                        <span className="hidden text-sm text-texto-suave @[700px]:block">{desligados ? dataBR(c.desligado_em) || "Não informado" : gruposDaEscala(c.folga)}</span>
                        <span className="hidden text-sm text-texto-suave [overflow-wrap:anywhere] @[700px]:block">{desligados ? c.desligado_motivo : resumoNoApp(c)}</span>
                        <span>{!desligados && <span className={s.classe}>{s.texto}</span>}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}

          {aniversarios.length > 0 && (
            <p className="mt-3 px-1 text-sm text-texto-suave">Aniversário em {MESES[mes - 1].toLowerCase()}: {juntar(aniversarios.map((a) => `${a.nome} (${a.dia})`))}</p>
          )}
        </div>

        {pessoa && (
          <PainelColaborador key={pessoa.id} c={pessoa} setores={setoresChecklist} aoFechar={() => setAberta(null)}
            aoEditar={() => setJanela("editar")} aoDesligar={() => setJanela("desligar")} />
        )}
      </div>

      {(janela === "nova" || (janela === "editar" && pessoa)) && (
        <JanelaEditar pessoa={janela === "editar" ? pessoa : null} setores={setoresChecklist} horarios={horarios} modulos={modulos}
          onFechar={() => setJanela(null)}
          aoSalvar={(id) => {
            // Pessoa nova: abre o painel dela, para já mandar o app.
            if (janela === "nova" && id) { setSituacao("ativos"); limpar(); setAberta(id); }
            setJanela(null);
          }} />
      )}
      {janela === "desligar" && pessoa && <JanelaDesligar c={pessoa} motivos={motivos} onFechar={() => setJanela(null)} aoDesligar={() => { setJanela(null); setAberta(null); }} />}
      {janela === "enviar" && <JanelaEnviarApp rows={rows.filter((c) => c.ativo)} onFechar={() => setJanela(null)} />}
    </div>
  );
}
