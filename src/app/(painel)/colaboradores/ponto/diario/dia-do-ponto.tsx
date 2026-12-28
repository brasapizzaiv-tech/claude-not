"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Etiqueta, Filtro, Filtros } from "@/components/pecas";
import { duracao, inconsistenciasDia, type LinhaEspelho, type RegraInconsistencia } from "@/lib/ponto-relatorio-core";
import { DIAS_SEMANA, dm, normaisDoDia, somarDia } from "@/lib/ponto-tela";
import { CabecalhoDias, GRADE_DIA, LinhaDia, NUM, type TipoJustOpcao } from "../dia";
import { Periodo } from "../periodo";

export type PessoaDoDia = { id: string; nome: string; departamento: string | null; fechado: boolean; l: LinhaEspelho };

export function DiaDoPonto({ dia, feriado, linhas, regras, tipos, departamentos, inicial }: {
  dia: string;
  feriado: boolean;
  linhas: PessoaDoDia[];
  regras: RegraInconsistencia[];
  tipos: TipoJustOpcao[];
  departamentos: { id: string; nome: string }[];
  inicial: { dep: string; so: boolean };
}) {
  const router = useRouter();
  const [dep, setDep] = useState(departamentos.some((d) => d.id === inicial.dep) ? inicial.dep : "");
  const [so, setSo] = useState(inicial.so);
  const doDep = linhas.filter((x) => !dep || x.departamento === dep);
  const comProblema = doDep.filter((x) => inconsistenciasDia(x.l, regras).length > 0);
  const visiveis = so ? comProblema : doDep;
  const noturno = visiveis.some((x) => x.l.noturnoMin > 0);
  const grade = noturno ? GRADE_DIA.diaNoturno : GRADE_DIA.dia;
  const soma = (f: (l: LinhaEspelho) => number) => visiveis.reduce((t, x) => t + f(x.l), 0);
  const tot = { normais: soma(normaisDoDia), falta: soma((l) => l.faltaMin), extra: soma((l) => l.extraMin), noturno: soma((l) => l.noturnoMin) };
  const ir = (data: string) => `/colaboradores/ponto/diario?${new URLSearchParams({ data, ...(dep ? { dep } : {}), ...(so ? { inc: "1" } : {}) })}`;
  const [a, m, d] = dia.split("-").map(Number);
  const dow = new Date(Date.UTC(a, m - 1, d)).getUTCDay();

  return (
    <div className="pagina">
      <h1 className="titulo-pagina mb-3.5">Ponto do dia</h1>
      <div className="mb-3.5 flex flex-wrap items-center gap-3">
        <Periodo nome="dia" rotulo={`${DIAS_SEMANA[dow]}, ${dm(dia)}`} anterior={ir(somarDia(dia, -1))} proximo={ir(somarDia(dia, 1))} />
        <input key={dia} type="date" aria-label="Ir para o dia" defaultValue={dia} onChange={(e) => { if (/^20\d{2}-/.test(e.target.value)) router.push(ir(e.target.value)); }} className="campo" />
        {feriado && <Etiqueta>Feriado</Etiqueta>}
        <div className="ml-auto flex flex-wrap items-center gap-2 max-sm:ml-0">
          <Filtros rotulo="Mostrar">
            <Filtro ativo={!so} contador={doDep.length} aoClicar={() => setSo(false)}>Todos</Filtro>
            <Filtro ativo={so} contador={comProblema.length} aoClicar={() => setSo(true)}>Só problemas</Filtro>
          </Filtros>
          {departamentos.length > 0 && (
            <select value={dep} onChange={(e) => setDep(e.target.value)} aria-label="Departamento" className="campo max-sm:w-full">
              <option value="">Todos os departamentos</option>
              {departamentos.map((x) => <option key={x.id} value={x.id}>{x.nome}</option>)}
            </select>
          )}
        </div>
      </div>

      <div className="@container">
        <div className="cartao overflow-hidden">
          <CabecalhoDias grade={grade} primeira="Pessoa" noturno={noturno} />
          <ul className="@max-[880px]:[&>li:first-child]:border-t-0">
            {visiveis.map((x) => (
              <LinhaDia key={x.id} l={x.l} quem={x} grade={grade} noturno={noturno} regras={regras} tipos={tipos} fechado={x.fechado}
                primeira={
                  <Link href={`/colaboradores/ponto?p=${x.id}`} title="Abrir o mês" className="group flex min-h-11 flex-col justify-center">
                    <span className="text-[15.5px] font-semibold text-texto group-hover:underline [overflow-wrap:anywhere]">{x.nome}</span>
                    <span className="text-[13.5px] text-texto-suave">{x.l.horario || "Sem horário"}</span>
                  </Link>
                } />
            ))}
          </ul>
          {!visiveis.length && <p className="border-t border-borda px-4 py-8 text-center text-[15px] text-texto-suave">{so ? "Nenhum problema nesse dia." : "Ninguém com horário ou batida nesse dia."}</p>}
          {visiveis.length > 0 && (
            <div className={`grid grid-cols-[1fr_auto] items-center gap-x-3.5 border-t border-borda bg-superficie-suave px-4 py-3 ${grade}`}>
              <span className="text-[15.5px] font-semibold text-texto">Total</span>
              <span className="text-right text-[13.5px] text-texto @[880px]:hidden">{duracao(tot.normais)} normais{tot.falta ? `, falta ${duracao(tot.falta)}` : ""}{tot.extra ? `, extra ${duracao(tot.extra)}` : ""}{tot.noturno ? `, noturno ${duracao(tot.noturno)}` : ""}</span>
              <span className="hidden @[880px]:block" />
              <span className={`hidden @[880px]:block ${NUM} text-texto`}>{duracao(tot.normais)}</span>
              <span className={`hidden @[880px]:block ${NUM} text-urgente-texto`}>{duracao(tot.falta)}</span>
              <span className={`hidden @[880px]:block ${NUM} text-texto`}>{duracao(tot.extra)}</span>
              {noturno && <span className={`hidden @[880px]:block ${NUM} text-texto`}>{duracao(tot.noturno)}</span>}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
