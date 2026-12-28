// O que a tela de Folgas mostra (dez/2026): como está cada dia do calendário e o
// que pesa em cada pedido. Sem servidor, para dar de testar.
import {
  alvosDe, contar, DIAS_ANTECEDENCIA, difDias, GRUPO_KEYS, gruposDe, haQuantoTempo, limiteDe, semGerente, TURNO,
  type Ajustes, type Bloqueios, type Funcionario, type GrupoKey, type Limites, type Pedido,
} from "./folgas";

/** O nome do grupo que cabe no calendário. */
export const ROTULO: Record<GrupoKey, string> = {
  almoco: "Almoço", entregaDia: "Entregadores do dia", cozinha: "Cozinha", salao: "Salão", entregaNoite: "Entregadores da noite",
};

const CHEIO: Record<GrupoKey, string> = {
  almoco: "Almoço cheio", entregaDia: "Entregadores do dia cheios", cozinha: "Cozinha cheia", salao: "Salão cheio", entregaNoite: "Entregadores da noite cheios",
};

export type Base = { equipe: Funcionario[]; pedidos: Pedido[]; byId: Map<number, Funcionario>; limites: Limites; ajustes: Ajustes; bloqueios: Bloqueios; hojeIso: string };

export type SituacaoDia = { tipo: "livre" | "ultima" | "cheio" | "travado" | "fechado"; texto: string };

/** Uma linha por dia. "Falta uma vaga" só aparece em grupo que já tem alguém de
 *  folga: com limite de 1, todo dia livre diria a mesma coisa. Quem espera
 *  resposta ocupa vaga, como no app. */
export function situacaoDoDia(b: Pick<Base, "pedidos" | "byId" | "limites" | "ajustes" | "bloqueios">, data: string): SituacaoDia {
  if (b.bloqueios[data]) return { tipo: "travado", texto: `Travado: ${b.bloqueios[data]}` };
  const cheios: GrupoKey[] = [], ultima: string[] = [];
  let abertos = 0;
  for (const g of GRUPO_KEYS) {
    const limite = limiteDe(data, g, b.limites, b.ajustes);
    if (limite === null || limite === undefined) continue;
    abertos++;
    const usadas = contar(b.pedidos, data, g, true, b.byId);
    if (usadas >= limite) cheios.push(g);
    else if (usadas > 0 && limite - usadas === 1) ultima.push(ROTULO[g]);
  }
  if (!abertos) return { tipo: "fechado", texto: "Fechado" };
  if (cheios.length) return { tipo: "cheio", texto: cheios.length === abertos && abertos > 1 ? "Tudo cheio" : cheios.map((g) => CHEIO[g]).join(", ") };
  if (ultima.length) return { tipo: "ultima", texto: `${ultima.join(", ")}: 1 vaga` };
  return { tipo: "livre", texto: "" };
}

export type AvisoPedido = { tom: "ok" | "urgente" | "aviso" | "neutra"; texto: string };

/** O que pesa num pedido esperando resposta. As vagas são as do grupo mais
 *  apertado e contam só o que já foi aprovado. */
export function avaliarPedido(b: Base, p: Pedido): { passa: boolean; avisos: AvisoPedido[] } {
  const f = b.byId.get(p.funcionario_id);
  const alvos = alvosDe(p, b.byId);
  let limite: number | null = null, usadas = 0, grupo = alvos[0];
  for (const g of alvos) {
    const l = limiteDe(p.data, g, b.limites, b.ajustes);
    if (l === null || l === undefined) continue;
    const a = contar(b.pedidos, p.data, g, false, b.byId);
    if (limite === null || l - a < limite - usadas) { limite = l; usadas = a; grupo = g; }
  }
  const passa = limite !== null && usadas >= limite;
  const avisos: AvisoPedido[] = [];
  const doGrupo = alvos.length > 1 && grupo ? ` em ${ROTULO[grupo]}` : "";
  if (limite === null) avisos.push({ tom: "neutra", texto: "O grupo não trabalha nesse dia" });
  else if (limite === 0) avisos.push({ tom: "urgente", texto: `Sem vaga de folga nesse dia${doGrupo}` });
  else avisos.push({ tom: passa ? "urgente" : "ok", texto: `${passa ? "Passa do limite: " : ""}${usadas} de ${limite} ${limite === 1 ? "vaga usada" : "vagas usadas"}${doGrupo}` });
  if (b.bloqueios[p.data]) avisos.push({ tom: "aviso", texto: `Data travada: ${b.bloqueios[p.data]}` });
  const mesmoDia = b.pedidos.filter((x) => x.data === p.data && x.status === "Pendente" && !!grupo && alvosDe(x, b.byId).includes(grupo)).length;
  if (mesmoDia > 1) avisos.push({ tom: "aviso", texto: `${mesmoDia} do mesmo grupo pediram esse dia` });
  if (f?.gerente && semGerente(p.data, b.equipe, b.pedidos)) avisos.push({ tom: "urgente", texto: "Sem gerente na casa" });
  if (difDias(b.hojeIso, p.data) < DIAS_ANTECEDENCIA) avisos.push({ tom: "aviso", texto: `Fora do prazo de ${DIAS_ANTECEDENCIA} dias` });
  return { passa, avisos };
}

/** "Salão, noite" ou, para quem trabalha em dois turnos, "Almoço e Salão, dia inteiro". */
export function ondeFolga(p: Pick<Pedido, "grupo_alvo">, f: Funcionario): string {
  const grupos = gruposDe(f);
  if (p.grupo_alvo) return `${ROTULO[p.grupo_alvo as GrupoKey] ?? p.grupo_alvo}, ${(TURNO[p.grupo_alvo] ?? "").toLowerCase()}`;
  if (grupos.length > 1) return `${grupos.map((g) => ROTULO[g]).join(" e ")}, dia inteiro`;
  return `${ROTULO[f.grupo] ?? f.grupo}, ${(TURNO[f.grupo] ?? "").toLowerCase()}`;
}

/** "Pediu há 6 dias." / "Lançada pela gestão ontem." */
export function quandoPediu(p: Pick<Pedido, "criado_em" | "origem">, hojeIso: string): string {
  const t = haQuantoTempo(p.criado_em, hojeIso);
  if (!t) return "";
  return `${p.origem === "gestao" ? "Lançada pela gestão" : "Pediu"} ${t}.`;
}
