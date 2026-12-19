// Turnos em que não cabe mais reserva, pela mesma conta do site
// (api/reservas): turno fechado pela equipe em Reservas, número de reservas ou
// de lugares no limite. Quem usa: a atendente (IA) do WhatsApp, para não mandar
// o link de reserva de um dia que já lotou (pedido do Rafael, 18/12/2026).
// Sem banco aqui: quem chama traz as linhas.

export type LimiteTurno = { turno: string; max_reservas: number; max_pessoas: number };
export type TurnoCheio = {
  data: string; // AAAA-MM-DD
  turno: string; // "Almoço", "Rodízio" ou "Dia todo"
  /** lotado = não cabe ninguém; fechado = a equipe fechou e escreveu o motivo; quase = só grupo pequeno. */
  estado: "lotado" | "fechado" | "quase";
  motivo?: string | null;
  /** Em "quase": o maior grupo que ainda cabe. */
  cabem?: number;
};

/** O que o site usa quando o turno não tem limite gravado. */
const LIMITE_PADRAO = { max_reservas: 30, max_pessoas: 120 };
/** Sobrando menos que isso, vale avisar que um grupo maior não cabe. */
const POUCOS_LUGARES = 20;
/** Motivo que só diz que lotou: é lotado, não um fechamento por outra razão. */
const DIZ_LOTADO = /lotad|esgotad|chei[oa]|complet|sem (mesa|lugar|vaga)/i;

export function turnosCheios(
  limites: LimiteTurno[],
  bloqueios: { data: string; turno: string; motivo: string | null }[],
  reservas: { data: string; turno: string; pessoas: number }[],
): TurnoCheio[] {
  const out = new Map<string, TurnoCheio>();
  for (const b of bloqueios) {
    const data = String(b.data).slice(0, 10), chave = `${data}|${b.turno}`, escrito = b.motivo?.trim() || null;
    const motivo = escrito && !DIZ_LOTADO.test(escrito) ? escrito : null;
    // Fechado sem motivo escrito é o jeito da equipe de dizer "lotou".
    if (!out.get(chave)?.motivo) out.set(chave, motivo ? { data, turno: b.turno, estado: "fechado", motivo } : { data, turno: b.turno, estado: "lotado" });
  }
  const soma = new Map<string, { data: string; turno: string; n: number; pessoas: number }>();
  for (const r of reservas) {
    const data = String(r.data).slice(0, 10), chave = `${data}|${r.turno}`;
    const s = soma.get(chave) ?? { data, turno: r.turno, n: 0, pessoas: 0 };
    s.n++; s.pessoas += Number(r.pessoas) || 0;
    soma.set(chave, s);
  }
  for (const [chave, s] of soma) {
    if (out.has(chave) || out.has(`${s.data}|Dia todo`)) continue;
    const l = limites.find((x) => x.turno === s.turno) ?? LIMITE_PADRAO;
    const cabem = l.max_pessoas - s.pessoas;
    if (cabem <= 0 || s.n >= l.max_reservas) out.set(chave, { data: s.data, turno: s.turno, estado: "lotado" });
    else if (cabem < POUCOS_LUGARES) out.set(chave, { data: s.data, turno: s.turno, estado: "quase", cabem });
  }
  return [...out.values()].sort((a, b) => a.data.localeCompare(b.data) || a.turno.localeCompare(b.turno));
}

const DIAS = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];

/** O bloco que a atendente lê. `null` = não deu para ler a agenda. */
export function montarReservasCheias(cheios: TurnoCheio[] | null | undefined, hoje: string): string {
  if (!cheios) return "";
  const amanha = new Date(Date.parse(`${hoje}T12:00:00Z`) + 86400_000).toISOString().slice(0, 10);
  const dia = (d: string) => {
    const base = `${DIAS[new Date(`${d}T12:00:00Z`).getUTCDay()]}, ${d.slice(8, 10)}/${d.slice(5, 7)}`;
    return d === hoje ? `hoje (${base})` : d === amanha ? `amanhã (${base})` : base;
  };
  const turno = (t: string) => (t === "Dia todo" ? "almoço e noite" : t === "Rodízio" ? "noite (rodízio)" : t.toLowerCase());
  const L = ["## Reservas: dias sem lugar (lido agora da agenda de reservas)"];
  if (!cheios.length) L.push("Nenhum dia lotado no momento.");
  for (const c of cheios) {
    const onde = `- ${dia(c.data)}, ${turno(c.turno)}: `;
    L.push(onde + (c.estado === "lotado" ? "reservas LOTADAS."
      : c.estado === "fechado" ? `FECHADO para reservas pela equipe. Motivo anotado: ${c.motivo!.replace(/\s+/g, " ").slice(0, 160)}.`
        : `quase lotado; ainda cabe reserva para grupo de até ${c.cabem} ${c.cabem === 1 ? "pessoa" : "pessoas"}. Para grupo maior, está LOTADO.`));
  }
  L.push("O dia que não está nesta lista ainda aceita pedido de reserva. Para hoje, só até o horário limite que está nas regras da casa.");
  return L.join("\n");
}
