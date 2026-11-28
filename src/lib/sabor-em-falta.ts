// Sabor "em falta hoje" no app do delivery (28/11/2026): pdv_pizza_sabores
// .em_falta_ate. Some do app (montador e combos) até essa hora — 06:00 do dia
// seguinte — e volta sozinho. Garçom, rodízio e PDV não mudam.

const SP_MS = 3 * 3600 * 1000;

/** Até quando fica em falta: 06:00 de amanhã (madrugada antes das 6h: 06:00 de hoje). */
export function fimDaFalta(agora = Date.now()): string {
  const local = new Date(agora - SP_MS);
  const dia = local.getUTCHours() < 6 ? local.toISOString().slice(0, 10) : new Date(local.getTime() + 86400000).toISOString().slice(0, 10);
  return new Date(`${dia}T06:00:00-03:00`).toISOString();
}

export const emFalta = (ate: string | null | undefined, agora = Date.now()) => !!ate && Date.parse(ate) > agora;
