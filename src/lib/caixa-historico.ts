// Contas das telas de histórico do caixa (dez/2026), sem banco nem Next: Fechamentos,
// Sangrias, Fiado, Pix, Cartões, Vales e Cortesias.
import { turnoDoCaixa } from "@/lib/caixa-fechamento";

const TZ = "America/Sao_Paulo";
const r2 = (n: number) => Math.round(n * 100) / 100;

// ---------- Dia, hora e período ----------
/** O dia em Brasília: "2026-12-26". */
export const diaSP = (iso: string | number) => new Date(iso).toLocaleDateString("en-CA", { timeZone: TZ });
/** "21h14". */
export const horaCurta = (iso: string) => new Date(iso).toLocaleTimeString("pt-BR", { timeZone: TZ, hour: "2-digit", minute: "2-digit" }).replace(":", "h");
/** "26/12". */
export const diaCurto = (dia: string) => `${dia.slice(8, 10)}/${dia.slice(5, 7)}`;
/** "26/12, 21h14". */
export const quandoCurto = (iso: string) => `${diaCurto(diaSP(iso))}, ${horaCurta(iso)}`;
export const diaValido = (d: string | undefined): d is string => /^20\d{2}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(d ?? "");
export const somaDias = (dia: string, n: number) => new Date(Date.parse(`${dia}T12:00:00Z`) + n * 864e5).toISOString().slice(0, 10);

export type Periodo = { rotulo: string; de: string; ate: string; /** "Aprovado …" */ frase: string };
/** Os períodos prontos. `tudo` = o primeiro dia que tem registro. */
export function periodosProntos(hoje: string, tudo: string): Record<"hoje" | "sete" | "catorze" | "mes" | "passado" | "tudo", Periodo> {
  const inicio = `${hoje.slice(0, 8)}01`, fim = somaDias(inicio, -1);
  return {
    hoje: { rotulo: "Hoje", de: hoje, ate: hoje, frase: "hoje" },
    sete: { rotulo: "7 dias", de: somaDias(hoje, -6), ate: hoje, frase: "em 7 dias" },
    catorze: { rotulo: "14 dias", de: somaDias(hoje, -13), ate: hoje, frase: "em 14 dias" },
    mes: { rotulo: "Este mês", de: inicio, ate: hoje, frase: "este mês" },
    passado: { rotulo: "Mês passado", de: `${fim.slice(0, 8)}01`, ate: fim, frase: "no mês passado" },
    tudo: { rotulo: "Tudo", de: tudo, ate: hoje, frase: "desde o começo" },
  };
}
/** "em 14 dias", ou "de 01/12 a 10/12" quando não é nenhum dos prontos. */
export const frasePeriodo = (de: string, ate: string, prontos: Periodo[]) =>
  prontos.find((p) => p.de === de && p.ate === ate)?.frase ?? (de === ate ? `em ${diaCurto(de)}` : `de ${diaCurto(de)} a ${diaCurto(ate)}`);

/** "(51) 90000-0001"; o que não parece telefone passa como veio. */
export function telefoneBR(t: string | null | undefined): string {
  const n = (t ?? "").replace(/\D/g, "").replace(/^55(?=\d{10,11}$)/, "");
  return /^\d{10,11}$/.test(n) ? `(${n.slice(0, 2)}) ${n.slice(2, -4)}-${n.slice(-4)}` : (t ?? "").trim();
}

// ---------- Fechamentos ----------
export type CaixaBruto = { id: string; aberto_em: string; quebra: number | null };
export type MovBruto = { caixa_id: string; tipo: string; forma_pagamento: string | null; valor: number; comanda_id: string | null; comanda_ids: string[] | null };
export type SomaCaixa = {
  dia: string; turno: "Almoço" | "Noite";
  vendas: number; dinheiro: number; cartao: number; pix: number; outros: number;
  servico: number; comandas: number; sangrias: number; suprimentos: number;
};
const comandasDo = (m: MovBruto) => (m.comanda_ids?.length ? m.comanda_ids : m.comanda_id ? [m.comanda_id] : []);
/** Comandas pagas, sem repetir (a dividida em vários pagamentos conta uma vez). */
export const comandasPagas = (movs: MovBruto[]) => [...new Set(movs.filter((m) => m.tipo === "venda").flatMap(comandasDo))];

/** Soma o movimento de cada caixa. `tipoDe` diz o tipo da forma pelo cadastro. */
export function somarCaixas(caixas: CaixaBruto[], movs: MovBruto[], servicoDe: Map<string, number>, tipoDe: (forma: string | null) => string): Map<string, SomaCaixa> {
  const porCaixa = Map.groupBy ? Map.groupBy(movs, (m) => m.caixa_id) : movs.reduce((g, m) => g.set(m.caixa_id, [...(g.get(m.caixa_id) ?? []), m]), new Map<string, MovBruto[]>());
  return new Map(caixas.map((c) => {
    const l: SomaCaixa = { dia: diaSP(c.aberto_em), turno: turnoDoCaixa(c.aberto_em), vendas: 0, dinheiro: 0, cartao: 0, pix: 0, outros: 0, servico: 0, comandas: 0, sangrias: 0, suprimentos: 0 };
    const seus = porCaixa.get(c.id) ?? [];
    for (const m of seus) {
      const v = Number(m.valor) || 0;
      if (m.tipo === "sangria") l.sangrias += v;
      else if (m.tipo === "suprimento") l.suprimentos += v;
      else if (m.tipo === "venda") {
        l.vendas += v;
        const t = tipoDe(m.forma_pagamento);
        l[t === "dinheiro" ? "dinheiro" : t === "credito" || t === "debito" || t === "cartao" ? "cartao" : t === "pix" || t === "pix_maquina" ? "pix" : "outros"] += v;
      }
    }
    const pagas = comandasPagas(seus);
    l.comandas = pagas.length;
    l.servico = pagas.reduce((s, id) => s + (servicoDe.get(id) ?? 0), 0);
    for (const k of ["vendas", "dinheiro", "cartao", "pix", "outros", "servico", "sangrias", "suprimentos"] as const) l[k] = r2(l[k]);
    return [c.id, l];
  }));
}

/** O que a contagem da gaveta deu. */
export function gaveta(c: { fechado: boolean; contado: number | null; diferenca: number }): { nome: "Aberto" | "Sem contagem" | "Bateu" | "Faltou" | "Sobrou"; valor: number } {
  if (c.contado == null) return { nome: c.fechado ? "Sem contagem" : "Aberto", valor: 0 };
  const d = r2(c.diferenca);
  return d === 0 ? { nome: "Bateu", valor: 0 } : { nome: d < 0 ? "Faltou" : "Sobrou", valor: Math.abs(d) };
}

// ---------- Cartões ----------
const BANDEIRAS: Record<string, string> = { VISA: "Visa", ELECTRON: "Visa Electron", MASTERCARD: "Mastercard", "MASTERCARD DEB": "Mastercard", AMEX: "Amex", ELO: "Elo", VR: "VR", CABAL: "Cabal" };
const TIPOS: Record<string, string> = { credito: "crédito", debito: "débito", voucher: "vale", pix: "Pix" };
/** O pinpad manda "VISA", "Visa" e "MASTERCARD DEB": aqui vira um nome só. */
export function nomeDoCartao(l: { bandeira: string | null; tipo: string | null; parcelas?: number | null }): string {
  const crua = (l.bandeira ?? "").trim(), tipo = TIPOS[(l.tipo ?? "").toLowerCase()] ?? l.tipo ?? "";
  const bandeira = BANDEIRAS[crua.toUpperCase()] ?? crua;
  if (tipo === "Pix") return bandeira && bandeira.toLowerCase() !== "pix" ? `Pix, ${bandeira}` : "Pix no pinpad";
  return `${bandeira || "Cartão"}${tipo ? ` ${tipo}` : ""}${(l.parcelas ?? 1) > 1 ? ` em ${l.parcelas}x` : ""}`;
}
/** "final 0001" (o pinpad manda "123456******0001"). */
export function finalDoCartao(pan: string | null): string {
  const f = (pan ?? "").match(/(\d{4})\s*$/)?.[1];
  return f ? `final ${f}` : "";
}
export type SituacaoTef = "aprovado" | "recusado" | "cancelado" | "desfeito" | "semConfirmar" | "erro" | "aConferir";
/** "Desfeita" que o sistema DEDUZIU (não viu) fica a conferir no extrato (PAG-01). O
 *  texto antigo (antes de 09/11) também conta, para o caso de 05/11 aparecer. */
export function situacaoDoTef(l: { status: string; mensagem: string | null }): SituacaoTef {
  if (l.status === "desfeita") return /^A CONFERIR|^o CNF não chegou e o agente não tem mais/.test(l.mensagem ?? "") ? "aConferir" : "desfeito";
  return l.status === "confirmada" ? "aprovado" : l.status === "negada" ? "recusado" : l.status === "cancelada" ? "cancelado" : l.status === "aprovada" ? "semConfirmar" : "erro";
}
/** Soma o aprovado por uma chave, do maior para o menor. */
export function somarPor<T extends { valor: number }>(linhas: T[], chave: (l: T) => string): { nome: string; n: number; valor: number }[] {
  const m = new Map<string, { nome: string; n: number; valor: number }>();
  for (const l of linhas) {
    const nome = chave(l) || "Sem nome", a = m.get(nome) ?? { nome, n: 0, valor: 0 };
    a.n++; a.valor = r2(a.valor + Number(l.valor));
    m.set(nome, a);
  }
  return [...m.values()].sort((a, b) => b.valor - a.valor);
}

// ---------- Vales ----------
export type SituacaoVale = "valendo" | "usado" | "vencido" | "cancelado";
/** Vale de item vale uma vez; o de valor acaba quando o saldo zera. */
export const situacaoDoVale = (v: { status: string; item?: string | null; usado?: boolean; saldo: number; validade: string }, hoje: string): SituacaoVale =>
  v.status === "cancelado" ? "cancelado" : (v.item ? v.usado : !(v.saldo > 0.005)) ? "usado" : v.validade < hoje ? "vencido" : "valendo";
