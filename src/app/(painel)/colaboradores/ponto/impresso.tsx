// O espelho no papel: a folha de sempre (matrícula, PIS, admissão, os dias e as
// duas assinaturas). Só aparece na impressão.
import { duracao, hhmm, type LinhaEspelho, type TotaisEspelho } from "@/lib/ponto-relatorio-core";
import { dm, normaisDoDia, normaisDoMes } from "@/lib/ponto-tela";
import type { RespostaMes } from "./pessoa";

export type FichaImpressa = { cpf: string | null; matricula: string | null; pis: string | null; funcao: string | null; departamento: string | null; admissao: string | null; obs: string | null };

const DOW = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
const dma = (d: string) => `${dm(d)}/${d.slice(0, 4)}`;
const SIT: Partial<Record<LinhaEspelho["situacao"], string>> = { falta: "Falta", incompleto: "Batida faltando", folga: "Folga", atestado: "Atestado", abono: "Abonado", feriado: "Feriado", hoje: "Hoje", compensado: "Compensado", neutro: "Neutro" };
const CAB = "rotulo px-2 py-2 text-left";
const CEL = "px-2 py-1.5";

export function EspelhoImpresso({ pessoa, ficha, linhas, totais, de, ate, empresa, resposta, assinatura }: {
  pessoa: { nome: string }; ficha: FichaImpressa; linhas: LinhaEspelho[]; totais: TotaisEspelho; de: string; ate: string; empresa: string; resposta: RespostaMes | null; assinatura: string | null;
}) {
  const colunas = Math.max(4, ...linhas.map((l) => l.colunas.length + (l.colunas.length % 2)));
  const noturno = totais.noturno > 0;
  return (
    <section aria-hidden className="hidden text-texto print:block">
      <h2 className="text-lg font-semibold">Espelho de ponto · {pessoa.nome}</h2>
      <p className="text-sm">De {dma(de)} a {dma(ate)}{ficha.cpf ? ` · CPF ${ficha.cpf.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, "$1.$2.$3-$4")}` : ""}</p>
      <p className="text-sm">
        {[ficha.matricula ? `Matrícula ${ficha.matricula}` : null, ficha.pis ? `PIS ${ficha.pis}` : null, ficha.funcao, ficha.departamento, ficha.admissao ? `Admissão ${dma(ficha.admissao)}` : null].filter(Boolean).join(" · ")}
      </p>
      {ficha.obs && <p className="mt-1 text-sm">{ficha.obs}</p>}
      <table className="mt-2 w-full text-sm tabular-nums">
        <thead><tr>
          <th className={CAB}>Dia</th><th className={CAB}>Horário</th>
          {Array.from({ length: colunas }, (_, i) => <th key={i} className={CAB}>{i % 2 === 0 ? `Ent. ${i / 2 + 1}` : `Saí. ${(i + 1) / 2}`}</th>)}
          <th className={`${CAB} text-right`}>Normais</th><th className={`${CAB} text-right`}>Falta e atraso</th><th className={`${CAB} text-right`}>Extra</th>{noturno && <th className={`${CAB} text-right`}>Noturno</th>}<th className={CAB}></th>
        </tr></thead>
        <tbody className="divide-y divide-borda">
          {linhas.map((l) => {
            const n = normaisDoDia(l);
            const rotulo = [l.justificativa ?? SIT[l.situacao], l.atrasoMin > 0 ? `atraso ${l.atrasoMin} min` : null].filter(Boolean).join(" · ");
            return (
              <tr key={l.dia}>
                <td className={`${CEL} whitespace-nowrap`}>{dm(l.dia)} <span className="text-xs">{DOW[l.dow]}</span></td>
                <td className={`${CEL} text-xs`}>{l.horario}</td>
                {Array.from({ length: colunas }, (_, i) => {
                  const b = l.colunas[i];
                  const falta = !b && l.situacao === "incompleto" && i < l.colunas.length + (l.colunas.length % 2);
                  return <td key={i} className={CEL}>{b ? `${hhmm(b.min)}${b.origem === "manual" ? "*" : ""}` : falta ? "—" : ""}</td>;
                })}
                <td className={`${CEL} text-right`}>{n ? duracao(n) : ""}</td>
                <td className={`${CEL} text-right`}>{l.faltaMin ? duracao(l.faltaMin) : ""}</td>
                <td className={`${CEL} text-right`}>{l.extraMin ? duracao(l.extraMin) : ""}</td>
                {noturno && <td className={`${CEL} text-right`}>{l.noturnoMin ? duracao(l.noturnoMin) : ""}</td>}
                <td className={`${CEL} text-xs`}>{rotulo}{l.ignoradas.map((b) => <s key={b.id} className="ml-1">{hhmm(b.min)}</s>)}</td>
              </tr>
            );
          })}
        </tbody>
        <tfoot><tr className="border-t-2 border-borda-forte font-semibold">
          <td className="px-2 py-2" colSpan={2 + colunas}>Total · {totais.diasTrabalhados} dias trabalhados{totais.faltas ? ` · ${totais.faltas} falta(s)` : ""}{totais.incompletos ? ` · ${totais.incompletos} com batida faltando` : ""}</td>
          <td className="px-2 py-2 text-right">{duracao(normaisDoMes(totais))}</td>
          <td className="px-2 py-2 text-right">{duracao(totais.faltante)}</td>
          <td className="px-2 py-2 text-right">{duracao(totais.extra)}</td>
          {noturno && <td className="px-2 py-2 text-right">{duracao(totais.noturno)}</td>}
          <td></td>
        </tr></tfoot>
      </table>
      {resposta ? (
        <p className="mt-3 text-sm">
          {resposta.resposta === "assinado" ? "Assinado eletronicamente" : "Respondeu que não concorda"} no app da equipe em {resposta.quando}{resposta.comentario ? ` — “${resposta.comentario}”` : ""}
        </p>
      ) : assinatura && <p className="mt-3 text-sm">Assinatura no app: {assinatura.toLowerCase()}.</p>}
      <div className="mt-12 grid grid-cols-2 gap-16 text-center text-sm">
        <div className="border-t border-black pt-1">{pessoa.nome}</div>
        <div className="border-t border-black pt-1">{empresa}</div>
      </div>
    </section>
  );
}
