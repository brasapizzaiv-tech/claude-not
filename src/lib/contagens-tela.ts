// Regras das telas de Contagens (lista, contagem aberta, agendamentos, consumo),
// sem tela e sem banco: por isso dá para testar (scripts/contagens-tela.test.mjs).
import type { TomEtiqueta } from "@/components/pecas";
import { semAcento } from "./ajudante/acoes/financeiro-core";
import { ONDE_ROTULO, somaParcelas, type Parcela } from "./contagem-parcelas";
import { semPontoDeMilhar } from "./numero-contado";
import type { Referencia } from "./contagem-referencia";

const n3 = (n: number) => n.toLocaleString("pt-BR", { maximumFractionDigits: 3 });
const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

// ---------- Lista ----------

export type ContagemLinha = {
  id: string; nome: string; data: string; finalizada: boolean;
  /** Divisão: 0 seções = contagem de todos os produtos, sem dono. */
  secoes: number; pessoas: number;
  contados: number; total: number;
};
export type FaseContagem = "nova" | "contando" | "finalizar" | "finalizada";

export function faseDaContagem(c: Pick<ContagemLinha, "finalizada" | "contados" | "total">): FaseContagem {
  if (c.finalizada) return "finalizada";
  return c.contados === 0 ? "nova" : c.contados >= c.total ? "finalizar" : "contando";
}
export const SELO_CONTAGEM: Record<FaseContagem, { texto: string; tom: TomEtiqueta }> = {
  nova: { texto: "Não começou", tom: "urgente" }, contando: { texto: "Contando", tom: "marca" }, finalizar: { texto: "Falta finalizar", tom: "marca" }, finalizada: { texto: "Finalizada", tom: "ok" },
};
/** Quanto já contou, de 0 a 100. Só chega em 100 com tudo contado. */
export const pctContado = (c: Pick<ContagemLinha, "contados" | "total">) => (c.total <= 0 ? 0 : c.contados >= c.total ? 100 : Math.min(99, Math.round((c.contados / c.total) * 100)));

export function detalheDaLinha(c: ContagemLinha): string {
  if (c.finalizada) return plural(c.contados, "produto", "produtos");
  return c.secoes ? `${plural(c.secoes, "seção", "seções")}, ${plural(c.pessoas, "pessoa", "pessoas")}` : `Todos os produtos (${c.total})`;
}

// ---------- Contagem aberta ----------

/** Lê o que foi digitado na contagem: número ou conta (12+8, 3*12). null = vazio
 *  ou conta pela metade ("12+"): não é zero, então não se grava. */
export function lerContado(texto: string, unidade?: string): number | null {
  const s = semPontoDeMilhar(texto, unidade).replace(/,/g, ".").replace(/[×x]/gi, "*").replace(/÷/g, "/").replace(/\s/g, "");
  if (!s || !/^[0-9.+\-*/()]+$/.test(s)) return null;
  try {
    // Só números e sinais passam daqui. Zero à esquerda (012) o JavaScript recusa: sai antes.
    const v = Function(`"use strict";return (${s.replace(/(^|[^\d.])0+(?=\d)/g, "$1")})`)() as unknown;
    return typeof v === "number" && isFinite(v) && v >= 0 ? Math.round(v * 1000) / 1000 : null;
  } catch {
    return null;
  }
}
export const ehConta = (texto: string) => /\d\s*[+\-*/×÷x]/i.test(texto);

/** "Congelado 12, resfriado 6, etiquetas 128 e 131". */
export function ondeEsta(ps: Parcela[]): string {
  const por = new Map<string, number>();
  for (const p of ps) { const k = p.onde ? ONDE_ROTULO[p.onde] : "Sem local"; por.set(k, (por.get(k) ?? 0) + p.qtd); }
  const etiquetas = ps.filter((p) => p.etiqueta_numero != null).map((p) => p.etiqueta_numero);
  const partes = [...por].map(([k, v]) => `${k} ${n3(v)}`);
  if (etiquetas.length) partes.push(`${etiquetas.length === 1 ? "etiqueta" : "etiquetas"} ${etiquetas.join(", ")}`);
  return partes.map((t, i) => (i ? t[0].toLowerCase() + t.slice(1) : t)).join(", ");
}

/** O alerta do número que não podia ter. */
export function perguntaDoSuspeito(r: Referencia, valor: number): string {
  return `Na última tinha ${n3(r.ultima_qtd)}${r.comprado > 0 ? ` e chegaram ${n3(r.comprado)}` : ""}. São ${n3(valor)} mesmo?`;
}

export type LinhaSalva = { qtd: number; parcelas: Parcela[]; precisa: boolean | null };
export type Resposta = { texto: string; precisa: boolean | null };
export type Mudancas = {
  gravar: { produto_id: string; qtd_estoque: number; qtd_pedir: number; parcelas: Parcela[] | null; precisa_comprar: boolean | null }[];
  apagar: string[];
  zerarSeFaltar: string[];
};

/** Só o que mudou NESTA tela em relação ao que ela já sabia estar gravado (EST-01):
 *  o que outra pessoa contou pelo link nesse meio tempo não é tocado.
 *  `zerarFaltantes`: ao finalizar, item em branco vira 0 se ninguém o contou. */
export function mudancasDaContagem(produtos: { id: string; simNao: boolean; unidade?: string }[], respostas: Record<string, Resposta | undefined>, base: ReadonlyMap<string, LinhaSalva>, zerarFaltantes = false): Mudancas {
  const m: Mudancas = { gravar: [], apagar: [], zerarSeFaltar: [] };
  for (const { id, simNao, unidade } of produtos) {
    const r = respostas[id], ini = base.get(id);
    if (simNao) {
      if (typeof r?.precisa === "boolean") { if (!ini || ini.precisa !== r.precisa) m.gravar.push({ produto_id: id, qtd_estoque: 0, qtd_pedir: 0, parcelas: null, precisa_comprar: r.precisa }); }
      else if (!ini && zerarFaltantes) m.zerarSeFaltar.push(id);
      continue;
    }
    const texto = r?.texto ?? "";
    if (!texto.trim()) {
      if (ini) m.apagar.push(id); // estava gravado e foi esvaziado aqui
      else if (zerarFaltantes) m.zerarSeFaltar.push(id);
      continue;
    }
    const qtd = lerContado(texto, unidade);
    if (qtd === null || (ini && Math.abs(ini.qtd - qtd) < 0.0005)) continue;
    // O detalhe por local e etiqueta só vale enquanto o total for o mesmo.
    const manter = !!ini?.parcelas.length && Math.abs(somaParcelas(ini.parcelas) - qtd) < 0.0005;
    m.gravar.push({ produto_id: id, qtd_estoque: qtd, qtd_pedir: 0, parcelas: manter ? ini!.parcelas : null, precisa_comprar: null });
  }
  return m;
}
export const temMudanca = (m: Mudancas) => m.gravar.length + m.apagar.length + m.zerarSeFaltar.length > 0;

/** Depois de gravar, o que esta tela mandou passa a ser o que ela sabe. */
export function basePosSalvar(base: ReadonlyMap<string, LinhaSalva>, m: Mudancas): Map<string, LinhaSalva> {
  const b = new Map(base);
  for (const g of m.gravar) b.set(g.produto_id, { qtd: g.qtd_estoque, parcelas: g.parcelas ?? [], precisa: g.precisa_comprar });
  for (const id of m.apagar) b.delete(id);
  for (const id of m.zerarSeFaltar) if (!b.has(id)) b.set(id, { qtd: 0, parcelas: [], precisa: null });
  return b;
}

// ---------- Agendamentos ----------

export const DIAS = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];
export type Agendamento = {
  id: string; nome: string; frequencia: string; dia_semana: number | null; hora: number; minuto: number; modo: string; ativo: boolean; ultima_exec: string | null;
  divisao: { categoria_id: string; colaborador_id: string }[] | null;
};
/** "Segunda, às 8h", "Todo dia, às 7h30", "Sábado sim, sábado não, às 7h". */
export function quandoAgenda(a: Pick<Agendamento, "frequencia" | "dia_semana" | "hora" | "minuto">): string {
  const hora = `às ${a.hora}h${a.minuto ? String(a.minuto).padStart(2, "0") : ""}`, dia = DIAS[a.dia_semana ?? 1] ?? "";
  if (a.frequencia === "diario") return `Todo dia, ${hora}`;
  return a.frequencia === "quinzenal" ? `${dia}, a cada 15 dias, ${hora}` : `${dia}, ${hora}`;
}
export const quemAgenda = (a: Pick<Agendamento, "modo" | "divisao">) =>
  a.modo === "personalizado" ? `${plural((a.divisao ?? []).length, "seção escolhida", "seções escolhidas")}` : a.modo === "todos" ? "Dividida entre todos, em rodízio" : "Mesma divisão da última";

// ---------- Consumo ----------

export type LinhaConsumo = {
  id: string; nome: string; unidade: string; categoria: string;
  media: number | null; // por semana (últimas 8)
  semanas: (number | null)[]; // últimas 12, da mais antiga pra mais nova
  estoque: number; // na última contagem
  contadoEm: string;
  erradas: number;
  /** Semanas em que a nota entrou fora de proporção com a contagem (fora da média). */
  aConferir: { semana: string; fator: number; maior: number; notaId: string | null }[];
};
export type FiltroConsumo = "todos" | "acaba" | "conferir";

/** Quantas semanas o que tinha na última contagem dá para gastar. null = sem média. */
export const semanasQueDura = (l: Pick<LinhaConsumo, "media" | "estoque">) => (l.media && l.media > 0 ? l.estoque / l.media : null);
export function daPara(l: Pick<LinhaConsumo, "media" | "estoque">): { texto: string; curto: boolean } | null {
  const s = semanasQueDura(l);
  if (s == null) return null;
  if (s <= 0) return { texto: "Acabou", curto: true };
  if (s < 1) { const d = Math.max(1, Math.round(s * 7)); return { texto: plural(d, "dia", "dias"), curto: true }; }
  const v = Math.round(s * 10) / 10;
  return { texto: s >= 10 ? "mais de 10 semanas" : `${v.toLocaleString("pt-BR")} semana${v >= 2 ? "s" : ""}`, curto: false };
}
export function filtrarConsumo(lista: LinhaConsumo[], filtro: FiltroConsumo, busca: string, categoria: string): LinhaConsumo[] {
  const q = semAcento(busca);
  return lista.filter((l) => (!categoria || l.categoria === categoria) && (!q || semAcento(l.nome).includes(q)) && (filtro === "todos" || (filtro === "acaba" ? !!daPara(l)?.curto : l.aConferir.length > 0)));
}
