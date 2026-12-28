// O que a tela de Colaboradores mostra (dez/2026): situação do app, resumo do que
// cada um faz e os filtros. Sem servidor, para dar de testar.
import { semAcento } from "./ajudante/acoes/financeiro-core";
import { vinculoDoTurno } from "./equipe";
import { DIAS, GRUPOS, type GrupoKey } from "./folgas";
import type { Colaborador } from "./types";

export type FolgaPerfil = {
  id: number;
  grupo: string;
  vinculo: string;
  funcao: string | null;
  dias: number[] | null;
  grupo2: string | null;
  dias2: number[] | null;
  gerente: boolean;
  ativo: boolean;
};
export type Row = Colaborador & { folga: FolgaPerfil | null; horario?: { id: string; nome: string } | null };

export type Situacao = "ativos" | "sem-link" | "sem-pin" | "desligados";
export type TurnoFiltro = "" | "dia" | "noite" | "proprietario";

/** Como está o app da pessoa: sem link, com link mas nunca entrou, ou pronto. */
export function situacaoApp(c: Pick<Colaborador, "token" | "pin">): { chave: "pronto" | "sem-pin" | "sem-link"; texto: string; classe: string } {
  if (!c.token) return { chave: "sem-link", texto: "Sem link", classe: "pilula pilula-neutra" };
  if (!c.pin) return { chave: "sem-pin", texto: "Sem PIN", classe: "pilula" };
  return { chave: "pronto", texto: "Pronto", classe: "pilula pilula-ok" };
}

const NO_APP: [keyof Colaborador, string][] = [
  ["faz_garcom", "Garçom"],
  ["faz_recepcao", "Recepção"],
  ["faz_cardapio", "Cardápio do dia"],
  ["faz_contagem", "Contagem"],
  ["faz_etiquetas", "Etiquetas"],
  ["faz_contas", "Contas a pagar"],
  ["faz_cofre", "Cofre"],
  ["ve_agenda", "Reservas e folgas"],
  ["recebe_alerta_cardapio", "Aviso de prato repetido"],
];

/** Os nomes do que a pessoa faz no app, na ordem em que aparecem. */
export function fazNoApp(c: Partial<Colaborador>): string[] {
  const l = NO_APP.filter(([k]) => !!c[k]).map(([, nome]) => nome);
  if ((c.checklist_setores ?? []).length > 0) l.push("Checklists");
  return l;
}

/** "Garçom, recepção e mais 3" · "Contagem e etiquetas" · "Só o básico". */
export function resumoNoApp(c: Partial<Colaborador>): string {
  const [a, b, ...resto] = fazNoApp(c);
  if (!a) return "Só o básico";
  if (!b) return a;
  const segundo = b.charAt(0).toLowerCase() + b.slice(1);
  return resto.length ? `${a}, ${segundo} e mais ${resto.length}` : `${a} e ${segundo}`;
}

/** [2,3,4,5,6] → "ter a sáb"; [1,3] → "seg e qua". Segunda vem primeiro, domingo por último. */
export function diasPorExtenso(dias: number[] | null | undefined): string {
  const ordem = [1, 2, 3, 4, 5, 6, 0].filter((d) => (dias ?? []).includes(d));
  const nome = (d: number) => DIAS[d].toLowerCase();
  const pos = ordem.map((d) => (d + 6) % 7);
  if (ordem.length >= 3 && pos.every((p, i) => i === 0 || p === pos[i - 1] + 1)) return `${nome(ordem[0])} a ${nome(ordem[ordem.length - 1])}`;
  return juntar(ordem.map(nome));
}

/** "a, b e c". */
export const juntar = (l: string[]) => (l.length < 2 ? (l[0] ?? "") : `${l.slice(0, -1).join(", ")} e ${l[l.length - 1]}`);

export const nomeGrupo = (g: string | null | undefined) => (g ? (GRUPOS[g as GrupoKey]?.nome ?? g) : "");

/** Os grupos da escala: "Salão pizzaria" · "Almoço (buffet) e Salão pizzaria" · "Fora da escala". */
export const gruposDaEscala = (f: FolgaPerfil | null | undefined) =>
  f ? juntar([nomeGrupo(f.grupo), nomeGrupo(f.grupo2)].filter(Boolean)) : "Fora da escala";

export const real = (v: number | null | undefined) =>
  v == null ? "" : `R$ ${Number(v).toLocaleString("pt-BR", { minimumFractionDigits: Number.isInteger(Number(v)) ? 0 : 2, maximumFractionDigits: 2 })}`;

/** "CLT" · "Free R$ 90" · "CLT de dia, free R$ 100 de noite". */
export function resumoVinculo(c: Colaborador): string {
  const free = (v: number | null | undefined) => (v ? `free ${real(v)}` : "free");
  const maiuscula = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
  if (c.turno === "proprietario") return "";
  const um = (t: "dia" | "noite") => (vinculoDoTurno(c, t) === "clt" ? "CLT" : free(t === "dia" ? c.valor_dia : c.valor_noite));
  if (c.turno !== "ambos") return maiuscula(um(c.turno === "noite" ? "noite" : "dia"));
  const [dia, noite] = [um("dia"), um("noite")];
  return maiuscula(dia === noite ? dia : `${dia} de dia, ${noite} de noite`);
}

export function doTurno(c: Pick<Colaborador, "turno">, t: TurnoFiltro): boolean {
  if (!t) return true;
  if (t === "proprietario") return c.turno === "proprietario";
  return c.turno === t || c.turno === "ambos";
}

const naSituacao = (c: Row, s: Situacao) =>
  s === "desligados" ? !c.ativo : c.ativo && (s === "ativos" || situacaoApp(c).chave === s);

export const contar = (rows: Row[], s: Situacao) => rows.filter((c) => naSituacao(c, s)).length;

/** Quem aparece na lista. Desligados: o último que saiu primeiro. */
export function filtrarColaboradores(rows: Row[], { situacao, busca, turno }: { situacao: Situacao; busca: string; turno: TurnoFiltro }): Row[] {
  const q = semAcento(busca);
  const l = rows.filter((c) => naSituacao(c, situacao) && doTurno(c, turno) && (!q || semAcento(`${c.nome} ${c.funcao ?? ""}`).includes(q)));
  return situacao === "desligados" ? l.sort((a, b) => (b.desligado_em ?? "").localeCompare(a.desligado_em ?? "")) : l;
}

/** Aniversariantes do mês (1 a 12), pelo dia. */
export const aniversariantesDoMes = (rows: Row[], mes: number) =>
  rows
    .filter((c) => c.ativo && c.nascimento && Number(c.nascimento.slice(5, 7)) === mes)
    .sort((a, b) => a.nascimento!.slice(8, 10).localeCompare(b.nascimento!.slice(8, 10)))
    .map((c) => ({ nome: c.nome, dia: `${c.nascimento!.slice(8, 10)}/${c.nascimento!.slice(5, 7)}` }));
