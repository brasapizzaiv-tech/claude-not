// Contas das telas do Financeiro (dez/2026), sem banco nem Next: rótulos de mês e de
// porcentagem, os grupos do Orçamento e a conta do CMV da semana.
import { dinheiroOuZero, lerDinheiro } from "@/lib/dinheiro";
import { numeroBR } from "@/lib/format";

const r2 = (n: number) => Math.round(n * 100) / 100;

// ---------- Mês e porcentagem ----------
export const mesValido = (s: string | undefined): s is string => /^\d{4}-(0[1-9]|1[0-2])$/.test(s ?? "");
export function outroMes(mes: string, n: number): string {
  const [a, m] = mes.split("-").map(Number);
  return new Date(Date.UTC(a, m - 1 + n, 1)).toISOString().slice(0, 7);
}
const nome = (mes: string) => { const [a, m] = mes.split("-").map(Number); return new Date(Date.UTC(a, m - 1, 1)).toLocaleDateString("pt-BR", { timeZone: "UTC", month: "long" }); };
const maiuscula = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
/** "Novembro de 2026". */
export const mesPorExtenso = (mes: string) => `${maiuscula(nome(mes))} de ${mes.slice(0, 4)}`;
/** "novembro", com o ano quando não é o de hoje. */
export const mesCurto = (mes: string, hoje: string) => (mes.slice(0, 4) === hoje.slice(0, 4) ? nome(mes) : `${nome(mes)} de ${mes.slice(0, 4)}`);
/** 0.3104 → "31,0%". */
export const porcento = (fracao: number, casas = 1) => `${(fracao * 100).toLocaleString("pt-BR", { minimumFractionDigits: casas, maximumFractionDigits: casas })}%`;
/** Parte de um total; sem total, zero (nunca "infinito"). */
export const fracao = (parte: number, total: number) => (total > 0 ? parte / total : 0);
/** "R$ 10,00", "− R$ 10,00" e, com `mais`, "+ R$ 10,00". */
export function comSinal(n: number, mais = false): string {
  const v = Math.abs(n).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  return Math.abs(n) < 0.005 ? v : n < 0 ? `− ${v}` : mais ? `+ ${v}` : v;
}
/** "Sábado, 26/12". */
export function diaDaSemana(iso: string): string {
  const [a, m, d] = iso.split("-").map(Number);
  return `${maiuscula(new Date(Date.UTC(a, m - 1, d)).toLocaleDateString("pt-BR", { timeZone: "UTC", weekday: "long" }).replace("-feira", ""))}, ${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
}
/** "14 a 20/12" ou "28/12 a 03/01". */
export const semanaEmTexto = (de: string, ate: string) => {
  const c = (s: string) => `${s.slice(8, 10)}/${s.slice(5, 7)}`;
  return de.slice(0, 7) === ate.slice(0, 7) ? `${de.slice(8, 10)} a ${c(ate)}` : `${c(de)} a ${c(ate)}`;
};

// ---------- Orçamento
export type LinhaOrc = {
  id: string; grupo: string; nome: string; tipo: string; orcado: number; realizado: number;
  /** Só existe no realizado (faturamento do caixa, taxa calculada, categoria desativada): sem campo. */
  semCampo?: boolean;
};
export type GrupoOrc = { nome: string; receita: boolean; linhas: LinhaOrc[]; previsto: number; realizado: number };
/** As categorias ativas com o realizado do DRE; o que o DRE tem a mais entra sem campo, no fim do grupo. */
export function linhasDoOrcamento(
  categorias: { id: string; grupo: string; nome: string; tipo: string }[], orcado: Map<string, number>,
  dre: { nome: string; tipo: string; grupo: string; total: number }[],
): LinhaOrc[] {
  const real = new Map(dre.map((c) => [`${c.tipo}|${c.nome}`, c]));
  const pega = (tipo: string, nome: string) => { const k = `${tipo}|${nome}`, v = real.get(k)?.total ?? 0; real.delete(k); return r2(v); };
  const linhas: LinhaOrc[] = categorias.map((c) => ({ id: c.id, grupo: c.grupo, nome: c.nome, tipo: c.tipo, orcado: orcado.get(c.id) ?? 0, realizado: pega(c.tipo, c.nome) }));
  for (const [k, c] of real) if (c.total) linhas.push({ id: k, grupo: c.grupo, nome: c.nome, tipo: c.tipo, orcado: 0, realizado: r2(c.total), semCampo: true });
  return linhas;
}
/** Despesa acima do previsto. Receita se olha pelo grupo: o caixa não separa por categoria. */
export const passouDoPrevisto = (tipo: string, previsto: number, realizado: number) => tipo !== "receita" && previsto > 0 && realizado > previsto + 0.005;
/** As categorias juntas por grupo, na ordem em que chegam. `previsto` lê o que está digitado. */
export function gruposDoOrcamento(linhas: LinhaOrc[], previsto: (l: LinhaOrc) => number): GrupoOrc[] {
  const m = new Map<string, GrupoOrc>();
  for (const l of linhas) {
    const g = m.get(l.grupo) ?? { nome: l.grupo, receita: l.tipo === "receita", linhas: [], previsto: 0, realizado: 0 };
    g.linhas.push(l); g.previsto = r2(g.previsto + previsto(l)); g.realizado = r2(g.realizado + l.realizado);
    m.set(l.grupo, g);
  }
  return [...m.values()];
}
/** Receita, despesa e resultado previstos. O que é fora da operação não entra, como no DRE. */
export function previstoDoMes(linhas: LinhaOrc[], previsto: (l: LinhaOrc) => number) {
  let receita = 0, despesa = 0;
  for (const l of linhas) if (l.tipo === "receita") receita += previsto(l); else if (l.tipo !== "nao_operacional") despesa += previsto(l);
  return { receita: r2(receita), despesa: r2(despesa), resultado: r2(receita - despesa) };
}

// ---------- CMV ----------
/** "29" ou "29,5" → 0.295. Fora de 1 a 100, null. */
export function fracaoDaMeta(t: string | undefined): number | null {
  const n = lerDinheiro(t);
  return n !== null && n >= 1 && n <= 100 ? n / 100 : null;
}
/** Quantidade digitada ("18", "1,5", "1.250" = 1,25). Vazio vale zero; o que não dá para ler, null. */
export function lerQuantidade(t: string): number | null {
  const s = t.trim();
  if (!s) return 0;
  return /^\d{1,3}(\.\d{3})+,\d+$|^\d+([.,]\d*)?$|^[.,]\d+$/.test(s) ? numeroBR(s) : null;
}
/** Quanto do estoque o produto gastou na semana, em reais. */
export const consumo = (custo: number, inicial: string, compras: string, final: string) =>
  (lerQuantidade(inicial) ?? 0) * custo + dinheiroOuZero(compras) - (lerQuantidade(final) ?? 0) * custo;
/** Faturamento da semana: o digitado num turno vale; em branco, o automático. Nunca soma os dois. */
export function faturamentoDaSemana(auto: Record<string, number>, digitado: Record<string, string>): number {
  let t = 0;
  for (const k of new Set([...Object.keys(auto), ...Object.keys(digitado)])) {
    const d = (digitado[k] ?? "").trim();
    t += d ? lerDinheiro(d) ?? 0 : auto[k] ?? 0;
  }
  return r2(t);
}
