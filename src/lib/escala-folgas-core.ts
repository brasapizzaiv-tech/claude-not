// Escala de folgas (5x2): o que aparece em cada dia de cada pessoa na tela
// Ponto → Escala de folgas. Só importa tipo: a tela e o teste usam igual.
import type { DiaHorario } from "./ponto-relatorio-core";

export type CelulaEscala = {
  dia: string;
  dow: number;
  /** trabalha, folga e feriado trocam no toque (no feriado a casa pode abrir); os outros só mostram o motivo. */
  tipo: "trabalha" | "folga" | "feriado" | "ausente" | "sem";
  rotulo: string;
};

/** Pela lei, quem trabalha mais que isso na semana está sem a segunda folga. */
export const MAX_DIAS_SEMANA = 5;

const hhmm = (m: number) => `${String(Math.floor(m / 60) % 24).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;

export function celulaDoDia(p: {
  dia: string;
  dow: number;
  /** Horário de sempre da pessoa nesse dia, sem contar a folga marcada. */
  horario: DiaHorario | null;
  folgaMarcada: boolean;
  feriado: boolean;
  /** Férias, atestado, abono: o nome da justificativa. */
  ausencia?: string;
  /** Folga pedida no app e aprovada. */
  folgaPedida?: boolean;
  admissao?: string | null;
  desligamento?: string | null;
}): CelulaEscala {
  const c = (tipo: CelulaEscala["tipo"], rotulo: string): CelulaEscala => ({ dia: p.dia, dow: p.dow, tipo, rotulo });
  if ((p.admissao && p.dia < p.admissao) || (p.desligamento && p.dia > p.desligamento)) return c("sem", "");
  const trabalha = !!p.horario?.periodos.length && !p.horario.compensado && !p.horario.neutro;
  if (p.ausencia) return c("ausente", p.ausencia);
  if (p.folgaPedida) return c("ausente", "Pediu folga");
  if (p.folgaMarcada) return c("folga", "Folga");
  if (!trabalha) return c("sem", "");
  if (p.feriado) return c("feriado", "Feriado");
  return c("trabalha", hhmm(p.horario!.periodos[0][0]));
}

/** Dias de trabalho na semana (as células de segunda a domingo da pessoa). */
export const diasTrabalhados = (cs: CelulaEscala[]) => cs.filter((c) => c.tipo === "trabalha").length;

/** Falta marcar folga nessa semana? */
export const faltaFolga = (cs: CelulaEscala[]) => diasTrabalhados(cs) > MAX_DIAS_SEMANA;
