// O que a tela do Prêmio assiduidade mostra (dez/2026). Sem servidor, para dar de testar.

export type EstadoMes = "ganhou" | "perdeu" | "aberto" | null;
export type PagoTrimestre = { colaborador_id: string; meses: number; valor: number; segunda: string };

/** O mês que ainda não acabou só pode ser "perdeu" ou "aberto": ganhar, só no fim. */
export function estadoDoMes(ganhou: boolean | null, acabou: boolean): EstadoMes {
  if (ganhou === null) return null;
  if (!ganhou) return "perdeu";
  return acabou ? "ganhou" : "aberto";
}

/** Quanto cada um tem a receber no trimestre: só mês que já acabou e foi ganho. */
export const aReceber = (meses: EstadoMes[], valorMes: number) => meses.filter((m) => m === "ganhou").length * valorMes;

/** O número grande do trimestre: o que falta lançar ou, com tudo lançado, o que foi pago. */
export function totalDoTrimestre(pessoas: { id: string; receber: number }[], pagos: PagoTrimestre[]) {
  const ja = new Set(pagos.map((p) => p.colaborador_id));
  const falta = pessoas.filter((p) => p.receber > 0 && !ja.has(p.id));
  if (falta.length) return { valor: falta.reduce((t, p) => t + p.receber, 0), pessoas: falta.length, lancado: false };
  return { valor: pagos.reduce((t, p) => t + Number(p.valor), 0), pessoas: pagos.length, lancado: pagos.length > 0 };
}
