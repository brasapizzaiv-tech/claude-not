// As parcelas de uma nota (dez/2026). Sem banco: dá para testar.

export type Parcela = { numero: string | null; vencimento: string | null; valor: number };

/** Soma meses mantendo o dia; quando o mês não tem o dia (31/01 + 1), usa o último dele. */
export function somarMeses(iso: string, m: number): string {
  const [a, mes, d] = iso.split("-").map(Number);
  const ultimo = new Date(Date.UTC(a, mes + m, 0)).getUTCDate();
  return new Date(Date.UTC(a, mes - 1 + m, Math.min(d, ultimo))).toISOString().slice(0, 10);
}

/** N parcelas iguais, uma por mês; a última fica com o centavo que sobra. */
export function dividirEmParcelas(total: number, n: number, primeira: string): Parcela[] {
  const cent = Math.round(total * 100), cada = Math.round(cent / n);
  return Array.from({ length: n }, (_, i) => ({ numero: String(i + 1), vencimento: somarMeses(primeira, i), valor: (i === n - 1 ? cent - cada * (n - 1) : cada) / 100 }));
}
