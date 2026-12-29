// Situação e frases dos cupons (Delivery, dez/2026). Puro, sem banco
// (teste em scripts/cupons-tela.test.mjs). Quem decide se o cupom vale é o servidor do app.
import { dataBR, moedaBR } from "./format";

export type Cupom = {
  id: string; codigo: string; tipo: "percent" | "valor"; valor: number; minimo: number | null;
  validade: string | null; max_usos: number | null; usos: number; ativo: boolean; uma_vez_por_cliente: boolean;
};
export type SituacaoCupom = "valendo" | "vencido" | "esgotado" | "desativado";

export function situacaoDoCupom(c: Cupom, hoje: string): SituacaoCupom {
  if (!c.ativo) return "desativado";
  if (c.validade != null && c.validade < hoje) return "vencido";
  return c.max_usos != null && c.usos >= c.max_usos ? "esgotado" : "valendo";
}
export const NOME_SITUACAO: Record<SituacaoCupom, string> = { valendo: "Valendo", vencido: "Venceu", esgotado: "Esgotou", desativado: "Desativado" };

export const descontoDoCupom = (c: Cupom) => `${c.tipo === "percent" ? `${Number(c.valor).toLocaleString("pt-BR", { maximumFractionDigits: 2 })}%` : moedaBR(Number(c.valor))} de desconto`;
export function regraDoCupom(c: Cupom): string {
  const t = [c.minimo != null && `Mínimo ${moedaBR(Number(c.minimo))}`, c.uma_vez_por_cliente && "uma vez por cliente"].filter(Boolean).join(", ");
  return t ? t[0].toUpperCase() + t.slice(1) : "Sem mínimo";
}
export function validadeDoCupom(c: Cupom, hoje: string): string {
  return !c.validade ? "Sem data para acabar" : `${c.validade < hoje ? "Venceu em" : "Até"} ${dataBR(c.validade)}`;
}
