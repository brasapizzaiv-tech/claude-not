"use client";

// Aba Presença: quem trabalhou em cada dia. Cada um mostra só os turnos dele;
// "Marcar fora do turno" abre os dois para todos (quem é da noite e veio de dia).
import { useState } from "react";
import { Filtro } from "@/components/pecas";
import { BotaoAcao } from "@/components/enviar";
import { Icone } from "@/components/icone";
import { brl, deYmd, rotuloDia, vinculoDoTurno } from "@/lib/equipe";
import type { Turno } from "./actions";
import { diasENoites, type FiltroTurno, type LinhaPagar, type Pessoa } from "./linha";

const semMoeda = (v: number) => v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const COR = {
  dia: "border-amber-400 bg-amber-400 text-marca-escuro",
  noite: "border-info-texto bg-info-texto text-painel-cartao",
};

export function AbaPresenca({ dias, linhas, turno, seletorTurno, marcada, salvando, horas, fora, aoMarcar, aoPreencher }: {
  dias: string[];
  linhas: LinhaPagar[];
  turno: FiltroTurno;
  seletorTurno: React.ReactNode;
  marcada: (id: string, dia: string, turno: Turno) => boolean;
  salvando: (id: string, dia: string, turno: Turno) => boolean;
  /** Batidas do relógio naquele dia e turno, em ordem. */
  horas: (id: string, dia: string, turno: Turno) => string[];
  /** Dia fora da escala da pessoa. */
  fora: (p: Pessoa, turno: Turno, dow: number) => boolean;
  aoMarcar: (p: Pessoa, dia: string, turno: Turno) => void;
  aoPreencher: () => Promise<void>;
}) {
  const [todosTurnos, setTodosTurnos] = useState(false);
  const hoje = new Date().toDateString();
  const ehHoje = (d: string) => deYmd(d).toDateString() === hoje;

  return (
    <>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        {seletorTurno}
        <Filtro ativo={todosTurnos} aoClicar={() => setTodosTurnos((v) => !v)} title="Mostra o sol e a lua de todos, para marcar quem trabalhou num turno que não é o dele">Marcar fora do turno</Filtro>
        <BotaoAcao aoClicar={aoPreencher} title="Marca os dias fixos de cada pessoa. Não apaga o que já foi marcado." className="btn-principal ml-auto max-sm:w-full">
          <Icone nome="brilho" tamanho={17} /> Preencher com a escala fixa
        </BotaoAcao>
      </div>
      {linhas.length === 0 ? (
        <p className="cartao p-6 text-[15px] text-texto-suave">Ninguém neste turno. Traga alguém em &quot;Free esporádico&quot;, no alto da tela.</p>
      ) : (
        <div className="cartao overflow-x-auto pb-1" tabIndex={0} role="region" aria-label="Presença da semana (role para os lados se precisar)">
          <table className="w-full text-[15px]">
            <thead>
              <tr className="text-[13.5px] font-semibold text-texto-fraco">
                <th className="sticky left-0 z-10 bg-painel-cartao py-3 pl-4 pr-2 text-left font-semibold">Pessoa</th>
                {dias.map((d) => (
                  <th key={d} aria-current={ehHoje(d) ? "date" : undefined} className={`px-1 py-3 text-center font-semibold whitespace-nowrap ${ehHoje(d) ? "rounded-t-controle bg-destaque text-texto-marca-pilula" : ""}`}>{rotuloDia(d)}</th>
                ))}
                <th className="py-3 pl-2 pr-4 text-right font-semibold">Semana</th>
              </tr>
            </thead>
            <tbody>
              {linhas.map(({ p, nDias, nNoites, total, clt }) => (
                <tr key={p.id} className="border-t border-borda">
                  <th scope="row" className="sticky left-0 z-10 min-w-[128px] max-w-[210px] bg-painel-cartao py-2 pl-4 pr-2 text-left font-normal">
                    <span className="block font-semibold text-texto [overflow-wrap:anywhere]">{p.nome}{p.esporadico && <span className="pilula pilula-aviso ml-1.5 px-2 py-0.5">free</span>}</span>
                    <span className="block text-[13px] text-texto-suave">
                      {[
                        ...(clt ? ["CLT"] : [
                          p.turno !== "noite" && (vinculoDoTurno(p, "dia") === "clt" ? "dia CLT" : p.valor_dia ? `dia ${semMoeda(Number(p.valor_dia))}` : ""),
                          p.turno !== "dia" && (vinculoDoTurno(p, "noite") === "clt" ? "noite CLT" : p.valor_noite ? `noite ${semMoeda(Number(p.valor_noite))}` : ""),
                        ]),
                        p.recebe_10 && "10%",
                      ].filter(Boolean).join(" · ")}
                    </span>
                  </th>
                  {dias.map((d) => {
                    const dow = deYmd(d).getDay();
                    // CLT fora da escala = free (pago pelo "valor do free").
                    const free = (["dia", "noite"] as const).some((t) => marcada(p.id, d, t) && vinculoDoTurno(p, t) === "clt" && fora(p, t, dow));
                    return (
                      <td key={d} className={`px-1 py-1.5 text-center align-middle ${ehHoje(d) ? "bg-destaque" : ""}`}>
                        <div className="flex justify-center gap-1">
                          {(["dia", "noite"] as const).map((t) => {
                            const on = marcada(p.id, d, t);
                            const dele = p.turno === "ambos" || p.turno === t;
                            if (turno !== "todos" ? turno !== t : !dele && !on && !todosTurnos) return null;
                            const nome = `${p.nome}, ${rotuloDia(d)}, ${t === "dia" ? "de dia" : "de noite"}`;
                            return (
                              <button key={t} type="button" aria-pressed={on} aria-label={nome} title={t === "dia" ? "Trabalhou de dia" : "Trabalhou de noite"} onClick={() => aoMarcar(p, d, t)}
                                className={`flex size-11 shrink-0 items-center justify-center rounded-controle border ${on ? COR[t] : `border-borda-forte bg-painel-cartao text-texto-fraco hover:bg-superficie-suave ${dele ? "" : "border-dashed"}`} ${salvando(p.id, d, t) ? "animate-pulse" : ""}`}>
                                <Icone nome={t} tamanho={20} />
                              </button>
                            );
                          })}
                        </div>
                        {free && <div className="mt-0.5 text-[13px] font-semibold text-ok-texto" title={p.valor_free ? `Free: ${brl(Number(p.valor_free))}` : "Free sem valor: preencha o valor do free no cadastro"}>free{p.valor_free ? "" : " ?"}</div>}
                        {(["dia", "noite"] as const).map((t) => {
                          const hs = horas(p.id, d, t);
                          return hs.length > 0 && <div key={t} title="Batidas no relógio de ponto" className="mt-0.5 text-[13px] leading-tight whitespace-nowrap text-texto-suave">{hs.length === 1 ? hs[0] : `${hs[0]}–${hs[hs.length - 1]}`}</div>;
                        })}
                      </td>
                    );
                  })}
                  <td className="py-2 pl-2 pr-4 text-right whitespace-nowrap">
                    <span className="block font-numero text-base font-bold text-texto">{brl(total)}</span>
                    <span className="block text-[13px] text-texto-suave">{diasENoites(nDias, nNoites)}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
