// Metas do dia (TV da cozinha e mural do escritório).
// delivery_config.config.metaTv = {
//   almoco, noite,        // delivery: marmitas no almoço, pizzas à noite
//   buffet, rodizio,      // salão: pessoas no buffet (almoço), pessoas no rodízio (noite)
//   dias: { "0".."6": { almoco, noite, buffet, rodizio } }
// }
// O dia da semana (0 = domingo) vale por cima do padrão; vazio = padrão
// (pedido do Rafael, 28/11/2026: "tinha que ter por dia"; buffet e rodízio no
// mesmo dia).

export type ChaveMeta = "almoco" | "noite" | "buffet" | "rodizio";
export type MetaTurno = Partial<Record<ChaveMeta, number | null>>;
export type MetaTv = MetaTurno & { dias?: Record<string, MetaTurno> };

export const DIAS_SEMANA: [number, string][] = [[1, "Segunda"], [2, "Terça"], [3, "Quarta"], [4, "Quinta"], [5, "Sexta"], [6, "Sábado"], [0, "Domingo"]];

/** Colunas da tabela de metas na Config, na ordem do dia. */
export const COLUNAS_META: [ChaveMeta, string][] = [["buffet", "Buffet (pessoas)"], ["almoco", "Marmitas (delivery)"], ["rodizio", "Rodízio (pessoas)"], ["noite", "Pizzas (delivery)"]];

const ok = (v: unknown) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) && n > 0 ? n : null;
};

export function lerMetaTv(config: unknown): MetaTv {
  const m = (config && typeof config === "object" ? (config as { metaTv?: MetaTv }).metaTv : null) ?? {};
  return m;
}

/** Meta daquele dia da semana (0 = domingo). */
export function metaDoDia(m: MetaTv, dow: number, chave: ChaveMeta): number | null {
  return ok(m.dias?.[String(dow)]?.[chave]) ?? ok(m[chave]);
}
