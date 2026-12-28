// O que as telas do Ponto mostram (dez/2026). Sem servidor, para dar de testar.
// As contas do dia continuam em ponto-relatorio-core; aqui é só o que se lê na linha.
import { duracao, inconsistenciasDia, segundaDaSemana, type BatidaDia, type LinhaEspelho, type RegraInconsistencia, type TotaisEspelho } from "./ponto-relatorio-core";

export const DIAS_SEMANA = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];
export const dm = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;
/** "21/11 a 20/12"; com o ano quando não é o de hoje. */
export const rotuloPeriodo = (de: string, ate: string, hoje: string) => `${dm(de)} a ${dm(ate)}${ate.slice(0, 4) === hoje.slice(0, 4) || de.slice(0, 4) === hoje.slice(0, 4) ? "" : `/${ate.slice(0, 4)}`}`;

// ---------- O mês de cada pessoa ----------
export type EstadoMes = "aberto" | "conferir" | "esperando" | "assinou" | "discorda" | "mudou" | null;
export const MES: Record<Exclude<EstadoMes, null>, { texto: string; tom: "neutra" | "marca" | "info" | "ok" | "urgente" }> = {
  aberto: { texto: "Mês aberto", tom: "neutra" },
  conferir: { texto: "Conferir e fechar", tom: "marca" },
  esperando: { texto: "Esperando assinar", tom: "info" },
  assinou: { texto: "Assinou", tom: "ok" },
  discorda: { texto: "Não concorda", tom: "urgente" },
  mudou: { texto: "Mudou depois da resposta", tom: "urgente" },
};

/** Em que pé está o mês da pessoa. `valeFechar` = é um ciclo inteiro (21 a 20)
 *  desde que a assinatura passou para o app; fora disso não tem o que dizer. */
export function estadoDoMes(p: { valeFechar: boolean; acabou: boolean; fechado: boolean; resposta: "assinado" | "discorda" | null; mudou: boolean }): EstadoMes {
  if (!p.valeFechar) return null;
  if (!p.fechado) return p.acabou ? "conferir" : "aberto";
  if (!p.resposta) return "esperando";
  if (p.mudou) return "mudou";
  return p.resposta === "assinado" ? "assinou" : "discorda";
}
export const faltaAssinar = (e: EstadoMes) => e === "esperando" || e === "discorda" || e === "mudou";

// ---------- A linha de um dia ----------
export type LugarBatida = { tipo: "entrada" | "saída"; batida: BatidaDia | null };

/** As batidas na ordem, com o lugar vazio de quem esqueceu de bater. */
export function lugaresDoDia(l: Pick<LinhaEspelho, "colunas" | "situacao">): LugarBatida[] {
  const n = l.situacao === "incompleto" ? l.colunas.length + (l.colunas.length % 2) : l.colunas.length;
  const todos = Array.from({ length: n }, (_, i): LugarBatida => ({ tipo: i % 2 ? "saída" : "entrada", batida: l.colunas[i] ?? null }));
  return l.situacao === "incompleto" ? todos : todos.filter((x) => x.batida);
}

const SITUACAO: Partial<Record<LinhaEspelho["situacao"], string>> = {
  folga: "Folga", atestado: "Atestado", abono: "Abonado", feriado: "Feriado", hoje: "Hoje", compensado: "Compensado", neutro: "Neutro",
};

/** O que dizer do dia: a etiqueta vermelha (falta, batida faltando) e o texto. */
export function situacaoDaLinha(l: LinhaEspelho, regras: RegraInconsistencia[]): { alerta: string | null; texto: string; justificado: boolean } {
  const alerta = l.situacao === "falta" ? "Falta" : l.situacao === "incompleto" ? "Batida faltando" : null;
  const partes: string[] = [];
  const nome = l.justificativa ?? SITUACAO[l.situacao];
  if (nome) partes.push(nome);
  if (l.atrasoMin > 0) partes.push(`Atraso de ${l.atrasoMin} min`);
  for (const r of inconsistenciasDia(l, regras)) {
    if (r.campo === "extra" || (r.campo === "atraso" && l.atrasoMin === 0)) partes.push(r.nome);
  }
  if (!partes.length && !alerta && l.situacao === "fora" && !l.batidas.length) partes.push("Não trabalha");
  return { alerta, texto: partes.join(", "), justificado: !!l.justificativa };
}

/** Horas normais: o previsto menos o que faltou, no dia como no mês e no relatório
 *  do contador (assim os dias somam o total). */
export const normaisDoDia = (l: Pick<LinhaEspelho, "previstoMin" | "faltaMin">) => Math.max(0, l.previstoMin - l.faltaMin);
export const normaisDoMes = (t: Pick<TotaisEspelho, "previsto" | "faltante">) => Math.max(0, t.previsto - t.faltante);

// ---------- Semanas ----------
export type SemanaTela = { segunda: string; titulo: string; linhas: LinhaEspelho[]; previsto: number; normais: number; extra: number; faltante: number; perdeDsr: boolean };

/** Os dias juntos por semana (segunda a domingo), com os totais da semana inteira. */
export function semanasDaTela(linhas: LinhaEspelho[]): SemanaTela[] {
  const m = new Map<string, LinhaEspelho[]>();
  for (const l of linhas) { const k = segundaDaSemana(l.dia); m.set(k, [...(m.get(k) ?? []), l]); }
  return [...m.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([segunda, ls]) => {
    const a = ls[0].dia, b = ls[ls.length - 1].dia;
    const soma = (f: (l: LinhaEspelho) => number) => ls.reduce((t, l) => t + f(l), 0);
    const previsto = soma((l) => l.previstoMin), faltante = soma((l) => l.faltaMin);
    return {
      segunda, linhas: ls, previsto, faltante, extra: soma((l) => l.extraMin), normais: Math.max(0, previsto - faltante),
      titulo: a === b ? `Semana de ${dm(a)}` : `Semana de ${a.slice(5, 7) === b.slice(5, 7) ? a.slice(8, 10) : dm(a)} a ${dm(b)}`,
      // Falta sem justificativa na semana: perde o descanso remunerado (DSR).
      perdeDsr: ls.some((l) => l.situacao === "falta"),
    };
  });
}

/** "dia útil 5h00, sábado 2h15": as extras separadas pelo tipo do dia. */
export function extrasPorTipo(t: Pick<TotaisEspelho, "extraPor">): string {
  return ([["dia útil", t.extraPor.normal], ["sábado", t.extraPor.sabado], ["domingo", t.extraPor.domingo], ["feriado", t.extraPor.feriado]] as const)
    .filter(([, v]) => v > 0).map(([k, v]) => `${k} ${duracao(v)}`).join(", ");
}

// ---------- O que se faz com uma batida ----------
export type AcaoBatida = "ignorar" | "considerar" | "avancar" | "voltar" | "ontem" | "amanha";
export function acoesDaBatida(b: BatidaDia, tipo: LugarBatida["tipo"], ontem: string, amanha: string): { acao: AcaoBatida; nome: string; dica: string }[] {
  if (b.ignorada) return [{ acao: "considerar", nome: "Considerar de novo", dica: "Volta a contar neste dia." }];
  return [
    { acao: "ignorar", nome: "Desconsiderar esta batida", dica: "Fica riscada e não conta. Dá para voltar atrás." },
    { acao: "avancar", nome: `Contar como ${tipo === "entrada" ? "saída" : "entrada"}`, dica: `Falta uma batida antes desta. Ela passa um lugar para a frente.` },
    ...(b.desloc ? [{ acao: "voltar" as const, nome: `Voltar a contar como ${tipo === "entrada" ? "saída" : "entrada"}`, dica: "Ela volta um lugar." }] : []),
    { acao: "ontem", nome: `Passar para o dia anterior, ${dm(ontem)}`, dica: "Saída de madrugada que caiu no dia errado." },
    { acao: "amanha", nome: `Passar para o próximo dia, ${dm(amanha)}`, dica: "Entrada que caiu no dia errado." },
  ];
}
export const somarDia = (d: string, n: number) => { const [a, m, dd] = d.split("-").map(Number); return new Date(Date.UTC(a, m - 1, dd + n)).toISOString().slice(0, 10); };
