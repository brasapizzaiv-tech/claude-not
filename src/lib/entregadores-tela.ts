// Contas e frases das telas Entregadores, Acerto e Caixa dos motoboys (dez/2026).
// Puro, sem banco (teste em scripts/entregadores-tela.test.mjs).
import { moedaBR } from "./format";

export type ValoresEntregador = {
  dia: boolean; noite: boolean;
  fixoDia: number | null; fixoNoite: number | null; valorTele: number | null;
  gratisIncluidas: number | null; gratisExtra: number | null;
};

/** "Almoço e noite". */
export const turnosEmTexto = (dia: boolean, noite: boolean) => (dia && noite ? "Almoço e noite" : dia ? "Almoço" : noite ? "Noite" : "");

/** O resumo da lista: "R$ 60,00 no almoço, R$ 50,00 à noite". */
export function ganhaEmResumo(v: ValoresEntregador): string {
  const partes = [v.dia && (v.fixoDia ?? 0) > 0 && `${moedaBR(v.fixoDia)} no almoço`, v.noite && (v.fixoNoite ?? 0) > 0 && `${moedaBR(v.fixoNoite)} à noite`].filter(Boolean);
  return partes.length ? partes.join(", ") : "Só por tele";
}

/** A regra inteira, em frases (a mesma conta de src/lib/entregador-pagamento.ts). */
export function regraEmFrases(v: ValoresEntregador): string[] {
  const fixo = (n: number | null) => ((n ?? 0) > 0 ? n : null), f: string[] = [];
  if (v.dia) {
    const d = fixo(v.fixoDia);
    if (v.gratisIncluidas != null) f.push(`No almoço, ${d ? `os ${moedaBR(d)} cobrem` : "não tem fixo, e não ganha por"} ${v.gratisIncluidas} ${v.gratisIncluidas === 1 ? "tele grátis" : "teles grátis"}. Da ${v.gratisIncluidas + 1}ª em diante, ${moedaBR(v.gratisExtra ?? 0)} cada. Tele cobrada paga o valor da área e não entra nessa conta.`);
    else f.push(d ? `No almoço, ${moedaBR(d)} mais o valor da área de cada tele.` : "No almoço, só o valor da área de cada tele.");
  }
  if (v.noite) { const n = fixo(v.fixoNoite); f.push(n ? `À noite, ${moedaBR(n)} mais o valor da área de cada tele.` : "À noite, só o valor da área de cada tele."); }
  if (!(v.dia && v.noite)) f.push("Fora do turno dele, só o valor da área.");
  if (v.valorTele != null) f.push(`Tele sem área paga ${moedaBR(v.valorTele)}.`);
  return f;
}

/** O app manda a posição de tempos em tempos: até 3 minutos é "agora". */
export function vistoEm(posicaoEm: string | null, agora: number): { agora: boolean; texto: string } {
  const t = posicaoEm ? Date.parse(posicaoEm) : NaN;
  if (!Number.isFinite(t)) return { agora: false, texto: "Sem localização ainda" };
  if (Math.round((agora - t) / 60000) <= 3) return { agora: true, texto: "No app agora" };
  const sp = (ms: number, o: Intl.DateTimeFormatOptions) => new Date(ms).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", ...o });
  const dia = { day: "2-digit", month: "2-digit" } as const;
  return { agora: false, texto: sp(t, dia) === sp(agora, dia) ? `Visto hoje, ${sp(t, { hour: "2-digit", minute: "2-digit" }).replace(":", "h")}` : `Visto em ${sp(t, dia)}` };
}

/** "6 grátis, 8 cobradas". */
export function comoForam(gratis: number, cobradas: number): string {
  return [gratis > 0 && `${gratis} grátis`, cobradas > 0 && `${cobradas} ${cobradas === 1 ? "cobrada" : "cobradas"}`].filter(Boolean).join(", ") || "Nenhuma";
}

/** Diferença da conferência: "Bateu", "Faltam R$ 10,00", "Sobram R$ 5,00". */
export function diferencaEmTexto(v: number): string {
  return v === 0 ? "Bateu" : `${v > 0 ? "Sobram" : "Faltam"} ${moedaBR(Math.abs(v))}`;
}

/** O fechamento guardado, numa linha: "Bateu" ou "Faltou R$ 5,00 em dinheiro". */
export function resultadoDoFechamento(dinheiro: number, maquina: number): string {
  const d = (v: number, onde: string) => v !== 0 && `${v > 0 ? "sobrou" : "faltou"} ${moedaBR(Math.abs(v))} ${onde}`;
  const t = [d(dinheiro, "em dinheiro"), d(maquina, "na maquininha")].filter(Boolean).join(", ");
  return t ? t[0].toUpperCase() + t.slice(1) : "Bateu";
}
