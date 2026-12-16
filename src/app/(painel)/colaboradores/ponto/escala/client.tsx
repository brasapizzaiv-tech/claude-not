"use client";

import { avisar } from "@/components/dialogo";
import { BotaoAcao } from "@/components/enviar";
import { diasTrabalhados, faltaFolga, type CelulaEscala } from "@/lib/escala-folgas-core";
import { marcarFolgaEscala } from "./actions";

export type LinhaEscala = { id: string; nome: string; semHorario: boolean; celulas: CelulaEscala[] };

const DOW = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
const dm = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;

/** Uma semana da escala: o toque no dia troca entre trabalha e folga. */
export function SemanaEscala({ dias, linhas, hoje }: { dias: { dia: string; dow: number }[]; linhas: LinhaEscala[]; hoje: string }) {
  async function trocar(l: LinhaEscala, c: CelulaEscala) {
    const r = await marcarFolgaEscala(l.id, c.dia, c.tipo !== "folga");
    if (!r.ok) await avisar("Não deu pra mudar a folga", r.erro);
  }
  const nome = `Semana de ${dm(dias[0].dia)} a ${dm(dias[6].dia)}`;
  return (
    <section className="cartao min-w-0 p-4">
      <h2 className="font-semibold text-texto">{nome}</h2>
      <div className="mt-2 overflow-x-auto" tabIndex={0} role="region" aria-label={`${nome} (role para os lados se precisar)`}>
        <table className="w-full min-w-[640px] table-fixed text-sm">
          <thead>
            <tr>
              <th className="rotulo sticky left-0 z-10 w-32 bg-painel-cartao py-2 text-left">Pessoa</th>
              {dias.map((d) => (
                <th key={d.dia} className={`px-0.5 py-2 text-center text-xs font-semibold ${d.dia === hoje ? "text-texto-marca" : "text-texto-suave"}`}>
                  {DOW[d.dow]}<span className="block font-numero">{dm(d.dia)}</span>
                </th>
              ))}
              <th className="rotulo w-20 py-2 text-right">Semana</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-borda">
            {linhas.map((l) => (
              <tr key={l.id}>
                <td className="sticky left-0 z-10 bg-painel-cartao py-1 pr-2 font-medium text-texto">{l.nome}{l.semHorario && <span className="block text-xs font-normal text-aviso-texto">sem horário</span>}</td>
                {l.celulas.map((c) => (
                  <td key={c.dia} className="px-0.5 py-1 text-center">
                    {c.tipo === "trabalha" || c.tipo === "folga" || c.tipo === "feriado" ? (
                      <BotaoAcao
                        aoClicar={() => trocar(l, c)}
                        aria-label={`${l.nome}, ${DOW[c.dow]} ${dm(c.dia)}: ${c.tipo === "folga" ? "folga. Toque para tirar" : `${c.tipo}. Toque para marcar folga`}`}
                        className={`inline-flex min-h-11 w-full items-center justify-center rounded-controle text-xs ${c.tipo === "folga" ? "pilula-grafite font-semibold" : "bg-superficie-suave font-numero text-texto-suave"}`}
                      >
                        {c.rotulo}
                      </BotaoAcao>
                    ) : (
                      <span className={`block break-words text-xs ${c.tipo === "ausente" ? "text-info-texto dark:text-sky-400" : "text-texto-suave"}`}>{c.rotulo || <span aria-label="não trabalha">–</span>}</span>
                    )}
                  </td>
                ))}
                <td className="py-1 text-right text-xs">
                  {faltaFolga(l.celulas) ? <span className="pilula pilula-urgente">falta folga</span> : <span className="text-texto-suave">{diasTrabalhados(l.celulas)} {diasTrabalhados(l.celulas) === 1 ? "dia" : "dias"}</span>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
