"use client";

// Aba 10% da noite: um cartão por noite. A divisão usa quem trabalhou NAQUELA
// noite; cada uma entra no acerto da semana escolhida (padrão: a seguinte).
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { avisar } from "@/components/dialogo";
import { BotaoAcao } from "@/components/enviar";
import { dinheiroOuZero, lerDinheiro } from "@/lib/dinheiro";
import { brl, deYmd, rotuloSemana, segundaDe, somarDias } from "@/lib/equipe";
import { salvarDescontoDez } from "./actions";
import { diaMes } from "./linha";
import { LinhaValor } from "./pecas-semana";

export type Noite = {
  data: string; valor: string; pagar_em: string;
  arrecadado: number; custo: number; pct: number; pool: number;
  presentes: number; unit: number; nestaSemana: boolean;
  /** 10% que o caixa cobrou nessa noite (sem = o caixa não tem). */
  caixa: number | null;
};

const DIAS = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];

export function AbaDez({ segunda, noites, pct, total, arrecadado, custo, semNinguem, aoDigitar, aoSalvar, aoAdicionar, aoExcluir }: {
  segunda: string;
  noites: Noite[];
  pct: number;
  /** O que entra no acerto desta semana. */
  total: number; arrecadado: number; custo: number; semNinguem: number;
  aoDigitar: (data: string, valor: string) => void;
  aoSalvar: (data: string, valor: string, pagarEm: string) => void;
  /** Volta falso se não adicionou (a tela já disse por quê). */
  aoAdicionar: (data: string) => boolean;
  aoExcluir: (data: string) => Promise<void>;
}) {
  const [nova, setNova] = useState("");
  return (
    <>
      <div className="cartao mb-4 flex flex-wrap items-center gap-x-6 gap-y-3 p-4 sm:px-5">
        <div className="min-w-0 flex-1 basis-64">
          <p className="text-[15px] text-texto">
            Entra no acerto desta semana: <b className="font-numero">{brl(total)}</b>
            {custo > 0 && <span className="text-texto-suave"> ({brl(arrecadado)} menos {brl(custo)} da casa)</span>}
          </p>
          <p className="mt-0.5 text-[13.5px] text-texto-suave">Divide entre quem trabalhou na noite, mesmo que não trabalhe nesta semana.</p>
          {semNinguem > 0.01 && <p className="mt-0.5 text-[13.5px] font-semibold text-urgente-texto">{brl(semNinguem)} sem ninguém marcado para receber. Marque a presença dessa noite.</p>}
        </div>
        <ParteDaCasa key={pct} pct={pct} segunda={segunda} />
        <div className="flex flex-wrap items-end gap-2 max-sm:w-full">
          <label className="text-[13.5px] font-semibold text-texto-suave max-sm:flex-1">
            <span className="mb-1 block">Outra noite</span>
            <input type="date" value={nova} onChange={(e) => setNova(e.target.value)} className="campo max-sm:w-full" />
          </label>
          <button type="button" disabled={!nova} onClick={() => { if (aoAdicionar(nova)) setNova(""); }} className="btn-secundario">Adicionar noite</button>
        </div>
      </div>

      {noites.length === 0 ? (
        <p className="cartao p-6 text-[15px] text-texto-suave">Nenhuma noite ainda. O 10% vem sozinho do caixa no dia seguinte; para pôr à mão, escolha a data e use &quot;Adicionar noite&quot;.</p>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3 min-[1700px]:grid-cols-4">
          {noites.map((n) => {
            const igual = n.caixa != null && Math.abs(n.caixa - dinheiroOuZero(n.valor)) < 0.01;
            const semanas = Array.from(new Set([somarDias(segundaDe(n.data), 7), segunda, somarDias(segunda, 7), n.pagar_em])).sort();
            return (
              <section key={n.data} aria-label={`Noite de ${diaMes(n.data)}`} className="cartao flex flex-col p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="font-numero text-lg font-bold text-texto">{DIAS[deYmd(n.data).getDay()]}, {diaMes(n.data)}</h2>
                  <span className={`pilula ${n.nestaSemana ? "" : "pilula-info"}`}>{n.nestaSemana ? "Entra nesta semana" : n.pagar_em > segunda ? "Fica para depois" : "Semana anterior"}</span>
                </div>
                <label className="mt-3.5 block text-[13.5px] font-semibold text-texto-suave">
                  <span className="mb-1 block">10% arrecadado</span>
                  <input value={n.valor} inputMode="decimal" placeholder="0,00"
                    onChange={(e) => aoDigitar(n.data, e.target.value)}
                    onBlur={(e) => aoSalvar(n.data, e.target.value, n.pagar_em)}
                    onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }}
                    className="campo h-[52px] w-full font-numero text-xl font-bold" />
                </label>
                {n.caixa != null && (
                  <div className="mt-2 flex min-h-11 flex-wrap items-center gap-2 text-[13.5px]">
                    {igual ? <span className="pilula pilula-ok">Igual ao caixa</span> : (
                      <>
                        <span className="pilula pilula-aviso">No caixa: {brl(n.caixa)}</span>
                        <button type="button" onClick={() => aoSalvar(n.data, n.caixa!.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }), n.pagar_em)} className="btn-mini">Usar o do caixa</button>
                      </>
                    )}
                  </div>
                )}
                <div className="mt-2">
                  {n.pct > 0 && n.arrecadado > 0 && <LinhaValor nome={`Fica com a casa (${n.pct.toLocaleString("pt-BR")}%)`}>− {brl(n.custo)}</LinhaValor>}
                  <LinhaValor nome="Para dividir">{brl(n.pool)}</LinhaValor>
                  {n.presentes > 0
                    ? <LinhaValor nome={n.presentes === 1 ? "Quem trabalhou" : `Cada um dos ${n.presentes} que trabalharam`} forte>{brl(n.unit)}</LinhaValor>
                    : n.pool > 0 && <p className="py-1.5 text-[13.5px] font-semibold text-urgente-texto">Ninguém marcado nessa noite.</p>}
                </div>
                <div className="mt-auto flex flex-wrap items-end gap-2 pt-3">
                  <label className="min-w-0 flex-1 text-[13.5px] font-semibold text-texto-suave">
                    <span className="mb-1 block">Paga na semana</span>
                    <select value={n.pagar_em} onChange={(e) => aoSalvar(n.data, n.valor, e.target.value)} className="campo w-full">
                      {semanas.map((s) => <option key={s} value={s}>{rotuloSemana(s)}{s === segunda ? " (esta)" : ""}</option>)}
                    </select>
                  </label>
                  <BotaoAcao aoClicar={() => aoExcluir(n.data)} aria-label={`Excluir a noite de ${diaMes(n.data)}`} className="btn-mini btn-perigo">Excluir</BotaoAcao>
                </div>
              </section>
            );
          })}
        </div>
      )}
    </>
  );
}

/** % do 10% que fica com a casa pros custos de nota e cartão (migration 0256). Muda as noites ainda não pagas. */
function ParteDaCasa({ pct, segunda }: { pct: number; segunda: string }) {
  const router = useRouter();
  const [valor, setValor] = useState(String(pct).replace(".", ","));
  const [salvando, start] = useTransition();
  function salvar() {
    const n = lerDinheiro(valor);
    const volta = () => setValor(String(pct).replace(".", ","));
    if (n === null || n < 0 || n > 50 || n === pct) { volta(); return; }
    start(async () => {
      const r = await salvarDescontoDez(n, segunda);
      if (r.erro) { void avisar(r.erro); volta(); return; }
      router.refresh();
    });
  }
  return (
    <label className="text-[13.5px] font-semibold text-texto-suave">
      <span className="mb-1 block">Fica com a casa, para nota e cartão</span>
      <span className="flex items-center gap-2">
        <input value={valor} onChange={(e) => setValor(e.target.value)} onBlur={salvar} onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }}
          inputMode="decimal" aria-label="Parte da casa, em % do 10%" disabled={salvando} className="campo w-20 text-right font-numero text-base font-bold" />
        % do 10%
      </span>
    </label>
  );
}
