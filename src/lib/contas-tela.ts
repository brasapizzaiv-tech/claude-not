// As contas da tela Contas a pagar (Etapa 7, dez/2026), sem banco nem Next: os três
// números do topo, os grupos por dia, a busca e o corte em partes.
import type { LinhaConta } from "@/lib/contas-agrupar";
import { lerDinheiro } from "@/lib/dinheiro";
import { dataBR } from "@/lib/format";

export type Recorte = "vencidas" | "hoje" | "semana";
export type Ordem = "" | "nome" | "nome-desc" | "valor-desc" | "valor";
export type GrupoContas = {
  id: string;
  titulo: string;
  urgente?: boolean;
  total: number;
  contas: LinhaConta[];
  /** Primeiro dia de uma semana: a linha fina com o total dela. */
  semana?: { texto: string; total: number };
};

const r2 = (n: number) => Math.round(n * 100) / 100;
export const somaContas = (l: LinhaConta[]) => r2(l.reduce((s, c) => s + Number(c.valor), 0));

const utc = (iso: string) => { const [a, m, d] = iso.split("-").map(Number); return Date.UTC(a, m - 1, d); };
export const maisDias = (iso: string, n: number) => new Date(utc(iso) + n * 864e5).toISOString().slice(0, 10);
const diaDaSemana = (iso: string) => new Date(utc(iso)).getUTCDay();
/** A semana fecha de segunda a domingo. */
export const segundaDa = (iso: string) => maisDias(iso, -((diaDaSemana(iso) + 6) % 7));
const curta = (iso: string) => dataBR(iso).slice(0, 5);
/** 24/12, com o ano quando não é o de hoje. */
const curtaComAno = (iso: string, hoje: string) => (iso.slice(0, 4) === hoje.slice(0, 4) ? curta(iso) : dataBR(iso));

const DIAS = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];
/** "Hoje, quinta 24/12", "Amanhã, sexta 25/12", "Sábado 26/12". */
export function rotuloDia(iso: string, hoje: string): string {
  const dia = `${DIAS[diaDaSemana(iso)]} ${curtaComAno(iso, hoje)}`;
  const perto = { [-1]: "Ontem", 0: "Hoje", 1: "Amanhã" }[(utc(iso) - utc(hoje)) / 864e5];
  return perto ? `${perto}, ${dia}` : dia[0].toUpperCase() + dia.slice(1);
}
/** "venceu ontem", "venceu há 5 dias"; de um mês para trás, a data. */
export function quandoVenceu(iso: string, hoje: string): string {
  const n = Math.round((utc(hoje) - utc(iso)) / 864e5);
  return n === 1 ? "venceu ontem" : n < 30 ? `venceu há ${n} dias` : `venceu ${curtaComAno(iso, hoje)}`;
}
/** Texto do botão da data: "hoje, 24/12". */
export const dataDoBotao = (iso: string, hoje: string) => (iso === hoje ? `hoje, ${curta(iso)}` : iso === maisDias(hoje, -1) ? `ontem, ${curta(iso)}` : dataBR(iso));

export function noRecorte(c: LinhaConta, recorte: Recorte, hoje: string): boolean {
  if (c.pago || !c.vencimento) return false;
  if (recorte === "vencidas") return c.vencimento < hoje;
  if (recorte === "hoje") return c.vencimento === hoje;
  return c.vencimento >= hoje && c.vencimento <= maisDias(segundaDa(hoje), 6);
}
/** Os três números do topo. Passe TODAS as abertas, nunca a lista filtrada. */
export function numerosDoTopo(abertas: LinhaConta[], hoje: string): Record<Recorte, { total: number; quantas: number }> {
  const um = (r: Recorte) => { const l = abertas.filter((c) => noRecorte(c, r, hoje)); return { total: somaContas(l), quantas: l.length }; };
  return { vencidas: um("vencidas"), hoje: um("hoje"), semana: um("semana") };
}

/** O nome que aparece na linha: é por ele que se ordena e se busca. */
export const nomeDaConta = (c: LinhaConta) => (c.descricao ?? c.fornecedores?.nome ?? "Despesa").trim();
export function ordenarContas(contas: LinhaConta[], ordem: Ordem): LinhaConta[] {
  if (!ordem) return contas;
  const sinal = ordem.endsWith("-desc") ? -1 : 1;
  return [...contas].sort((a, b) => sinal * (ordem.startsWith("valor") ? Number(a.valor) - Number(b.valor) : nomeDaConta(a).localeCompare(nomeDaConta(b), "pt-BR")));
}

const semAcento = (s: string) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
/** Acha por descrição, fornecedor, categoria, forma, banco ou valor ("1.250,00"). */
export function buscarContas(contas: LinhaConta[], texto: string): LinhaConta[] {
  const q = semAcento(texto.trim());
  if (!q) return contas;
  const n = /^[\d.,]+$/.test(q) ? lerDinheiro(q) : null;
  return contas.filter((c) =>
    semAcento(c.texto_busca ?? `${nomeDaConta(c)} ${c.dre_categorias?.nome ?? ""}`).includes(q) || (n != null && n > 0 && Math.abs(Number(c.valor) - n) < 0.005));
}

function porDia(contas: LinhaConta[], dia: (c: LinhaConta) => string | null) {
  const dias = new Map<string, LinhaConta[]>();
  for (const c of contas) { const d = dia(c)?.slice(0, 10) ?? ""; const l = dias.get(d); if (l) l.push(c); else dias.set(d, [c]); }
  return dias;
}

/** Em aberto: vencidas num bloco, depois dia a dia, e as sem vencimento no fim. */
export function gruposAbertas(contas: LinhaConta[], hoje: string, ordem: Ordem): GrupoContas[] {
  const dias = porDia(contas, (c) => c.vencimento);
  const grupo = (id: string, titulo: string, l: LinhaConta[], mais: Partial<GrupoContas> = {}) => ({ id, titulo, total: somaContas(l), contas: ordenarContas(l, ordem), ...mais });
  const datas = [...dias.keys()].filter(Boolean).sort();
  const vencidas = datas.filter((d) => d < hoje).flatMap((d) => dias.get(d)!);
  const estaSemana = segundaDa(hoje);
  let semanaAtual = "";
  return [
    ...(vencidas.length ? [grupo("vencidas", "Vencidas", vencidas, { urgente: true })] : []),
    ...datas.filter((d) => d >= hoje).map((d) => {
      const inicio = segundaDa(d);
      let semana: GrupoContas["semana"];
      if (inicio !== semanaAtual) {
        semanaAtual = inicio;
        const nome = inicio === estaSemana ? "Esta semana" : inicio === maisDias(estaSemana, 7) ? "Próxima semana" : "Semana";
        semana = { texto: `${nome}, ${curta(inicio)} a ${curtaComAno(maisDias(inicio, 6), hoje)}`, total: somaContas(contas.filter((c) => c.vencimento && c.vencimento >= hoje && segundaDa(c.vencimento) === inicio)) };
      }
      return grupo(d, rotuloDia(d, hoje), dias.get(d)!, { semana });
    }),
    ...(dias.has("") ? [grupo("sem", "Sem vencimento", dias.get("")!)] : []),
  ];
}

const diaDaPaga = (c: LinhaConta) => c.pago_em;
const diaDaConta = (c: LinhaConta) => c.vencimento;
/** Pagas e Todas: as mais novas primeiro (por dia do pagamento, ou do vencimento). */
export function gruposPorDia(contas: LinhaConta[], situacao: "pagas" | "todas", hoje: string, ordem: Ordem): GrupoContas[] {
  const pagas = situacao === "pagas";
  const dias = porDia(contas, pagas ? diaDaPaga : diaDaConta);
  // "" (sem data) é a menor das chaves: fica por último.
  return [...dias.keys()].sort().reverse().map((d) => {
    const l = dias.get(d)!;
    return { id: d || "sem", titulo: d ? rotuloDia(d, hoje) : pagas ? "Sem data de pagamento" : "Sem vencimento", total: somaContas(l), contas: ordenarContas(l, ordem) };
  });
}

/** As primeiras `quantas` contas, em dias inteiros (o total do dia nunca sai pela metade). */
export function cortarEmPartes(grupos: GrupoContas[], quantas: number): { grupos: GrupoContas[]; faltam: number } {
  let n = 0;
  const cabem: GrupoContas[] = [];
  for (const g of grupos) { if (n >= quantas) break; cabem.push(g); n += g.contas.length; }
  return { grupos: cabem, faltam: grupos.reduce((s, g) => s + g.contas.length, 0) - n };
}

/** Os filtros do endereço (os mesmos do Excel). */
export const FILTROS = ["comp", "vde", "vate", "lde", "late", "pde", "pate", "banco", "forma", "cat"] as const;
/** Quantos estão ligados, para o botão. "De" e "até" da mesma data são um só. */
export function quantosFiltros(f: Record<string, string | undefined>, ordem: Ordem): number {
  const pares = [["comp"], ["vde", "vate"], ["lde", "late"], ["pde", "pate"], ["banco"], ["forma"], ["cat"]];
  return pares.filter((p) => p.some((k) => f[k])).length + (ordem ? 1 : 0);
}
/** O endereço da tela com o que estiver ligado (vazio fica de fora). */
export function enderecoContas(p: { situacao: string; filtros?: Record<string, string | undefined>; ver?: string | null; ordem?: Ordem; q?: string; partes?: number }): string {
  const q = new URLSearchParams();
  if (p.situacao !== "aberto") q.set("status", p.situacao);
  for (const k of FILTROS) {
    // Conta em aberto não tem dia de pagamento.
    if (p.filtros?.[k] && !(p.situacao === "aberto" && (k === "pde" || k === "pate"))) q.set(k, p.filtros[k]!);
  }
  if (p.ver && p.situacao === "aberto") q.set("ver", p.ver);
  if (p.ordem) q.set("ordem", p.ordem);
  if (p.q?.trim()) q.set("q", p.q.trim());
  if ((p.partes ?? 1) > 1) q.set("partes", String(p.partes));
  const s = q.toString();
  return `/financeiro/contas${s ? `?${s}` : ""}`;
}
