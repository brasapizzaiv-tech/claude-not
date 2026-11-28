// Meta do delivery na TV da cozinha (marmitas no almoço, pizzas à noite).
// delivery_config.config.metaTv = { almoco, noite, dias: { "0".."6": { almoco, noite } } }
// O dia da semana (0 = domingo) vale por cima do padrão; vazio = padrão
// (pedido do Rafael, 28/11/2026: "tinha que ter por dia").

export type MetaTurno = { almoco?: number | null; noite?: number | null };
export type MetaTv = MetaTurno & { dias?: Record<string, MetaTurno> };

export const DIAS_SEMANA: [number, string][] = [[1, "Segunda"], [2, "Terça"], [3, "Quarta"], [4, "Quinta"], [5, "Sexta"], [6, "Sábado"], [0, "Domingo"]];

const ok = (v: unknown) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) && n > 0 ? n : null;
};

export function lerMetaTv(config: unknown): MetaTv {
  const m = (config && typeof config === "object" ? (config as { metaTv?: MetaTv }).metaTv : null) ?? {};
  return m;
}

/** Meta do turno naquele dia da semana (0 = domingo). */
export function metaDoDia(m: MetaTv, dow: number, turno: "almoco" | "noite"): number | null {
  return ok(m.dias?.[String(dow)]?.[turno]) ?? ok(m[turno]);
}
