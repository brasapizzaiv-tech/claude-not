// O que as telas de Reservas mostram (dez/2026): quem cabe em cada turno, por que o
// site não aceita um dia, a ordem da lista e os textos do WhatsApp. Sem banco e sem
// React, para dar de testar.
import { diasAte, rotuloDoDia, somarDias } from "./feriados";
import { TURNOS_RESERVA } from "./reservas-turnos";

export type Reserva = {
  id: string;
  nome: string;
  telefone: string;
  data: string;
  turno: string;
  chegada: string | null;
  pessoas: number;
  adultos: number | null;
  criancas: number;
  lugar: string | null;
  mesa: string | null;
  ocasiao: string | null;
  nascimento: string | null;
  observacao: string | null;
  status: string;
  origem: string;
  canal?: string | null;
  chegou_em: string | null;
  criado_em?: string | null;
};
export type Bloqueio = { id: string; data: string; turno: string; motivo: string | null };
export type Limite = { turno: string; max_reservas: number; max_pessoas: number; grupo_grande: number };
export type Ocupacao = { data: string; turno: string; pessoas: number };

export const CHEGADAS: Record<string, string[]> = {
  "Almoço": ["11h15", "11h30", "11h45"],
  "Rodízio": ["19h00", "19h15", "19h30", "19h45"],
};
export const LUGARES = ["Tanto faz", "Salão", "Deck"];
export const SO_RESERVA = "Só uma reserva";
export const OCASIOES = [SO_RESERVA, "Aniversário", "Outra data especial"];
export const SITUACOES: [string, string][] = [["nova", "Nova"], ["aguardando", "Esperando mesa"], ["confirmada", "Confirmada"], ["cancelada", "Cancelada"]];

// ---------- Datas ----------
const DIAS = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];
const semana = (d: string) => new Date(`${d}T12:00:00Z`).getUTCDay();
/** "Sáb, 19/12" */
export const diaCurto = rotuloDoDia;
/** "Sábado, 19/12" */
export const diaLongo = (d: string) => `${DIAS[semana(d)]}, ${d.slice(8, 10)}/${d.slice(5, 7)}`;

export const DIAS_NA_FAIXA = 15;
/** A faixa anda de 15 em 15 dias a partir de hoje, sempre com o dia escolhido dentro. */
export const inicioDaFaixa = (hoje: string, dia: string) => somarDias(hoje, Math.floor(diasAte(hoje, dia) / DIAS_NA_FAIXA) * DIAS_NA_FAIXA);

// ---------- Lugares ----------
export const limiteDo = (limites: Limite[], turno: string): Limite =>
  limites.find((l) => l.turno === turno) ?? { turno, max_reservas: 30, max_pessoas: 120, grupo_grande: 12 };

export type Conta = { pessoas: number; reservas: number; lugares: number; maxReservas: number; pct: number; lotado: boolean };
/** A mesma conta do site (api/reservas): lugares e número de reservas do turno. */
export function contaDoTurno(ocupacao: Ocupacao[], limites: Limite[], data: string, turno: string): Conta {
  const l = limiteDo(limites, turno), dele = ocupacao.filter((o) => o.data === data && o.turno === turno);
  const pessoas = dele.reduce((s, o) => s + (Number(o.pessoas) || 0), 0);
  return {
    pessoas, reservas: dele.length, lugares: l.max_pessoas, maxReservas: l.max_reservas,
    pct: l.max_pessoas > 0 ? (pessoas * 100) / l.max_pessoas : 100,
    lotado: pessoas >= l.max_pessoas || dele.length >= l.max_reservas,
  };
}
export const lugaresTexto = (c: Conta) => `${c.pessoas} de ${c.lugares} lugares`;
/** Ainda cabe um grupo deste tamanho pela regra do site? */
export const cabeMais = (c: Conta, pessoas: number) => c.pessoas + pessoas <= c.lugares && c.reservas < c.maxReservas;

/** Por que o site não aceita reserva neste dia (ou turno). null = aceita, se houver lugar.
 *  `bloqueio` vem quando foi a equipe que fechou: esse dá para liberar aqui. */
export function porQueFechado(
  data: string, turno: string | null, bloqueios: Bloqueio[], feriados: Record<string, string>,
): { texto: string; bloqueio?: Bloqueio } | null {
  const b = bloqueios.find((x) => x.data === data && (x.turno === "Dia todo" || x.turno === turno));
  if (b) return { texto: `Fechado por vocês${b.motivo ? `: ${b.motivo}` : ""}`, bloqueio: b };
  if (feriados[data]) return { texto: `Fechado: ${feriados[data]}` };
  if (semana(data) === 0) return { texto: "Domingo não abre" };
  if (turno === "Rodízio" && ![5, 6].includes(semana(data))) return { texto: "Só na sexta e no sábado" };
  return null;
}

export type DiaDaFaixa = { data: string; semana: string; numero: number; pessoas: number; cheio: boolean; fechado: boolean };
export function faixaDeDias(inicio: string, ocupacao: Ocupacao[], limites: Limite[], bloqueios: Bloqueio[], feriados: Record<string, string>): DiaDaFaixa[] {
  return Array.from({ length: DIAS_NA_FAIXA }, (_, i) => {
    const data = somarDias(inicio, i), contas = TURNOS_RESERVA.map((t) => contaDoTurno(ocupacao, limites, data, t));
    return {
      data, semana: DIAS[semana(data)].slice(0, 3), numero: Number(data.slice(8, 10)),
      pessoas: contas.reduce((s, c) => s + c.pessoas, 0),
      cheio: contas.some((c) => c.reservas > 0 && (c.lotado || c.pct >= 95)),
      fechado: !!porQueFechado(data, null, bloqueios, feriados),
    };
  });
}

// ---------- A lista ----------
const minutos = (h: string | null) => { const m = /(\d{1,2})\D(\d{2})/.exec(h ?? ""); return m ? Number(m[1]) * 60 + Number(m[2]) : 9999; };
/** Almoço antes do rodízio e, dentro do turno, quem chega antes. */
export function porChegada<T extends { turno: string; chegada: string | null; criado_em?: string | null }>(a: T, b: T): number {
  return TURNOS_RESERVA.indexOf(a.turno) - TURNOS_RESERVA.indexOf(b.turno) || minutos(a.chegada) - minutos(b.chegada) || (a.criado_em ?? "").localeCompare(b.criado_em ?? "");
}
export const gente = (l: { pessoas: number }[]) => l.reduce((s, r) => s + (Number(r.pessoas) || 0), 0);
export const semResposta = (r: { status: string }) => r.status === "nova" || r.status === "aguardando";
export const temMesa = (r: { mesa: string | null }) => !!r.mesa?.trim();
export const especial = (r: { ocasiao: string | null }) => (r.ocasiao && r.ocasiao !== SO_RESERVA ? r.ocasiao : null);
export const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;
export const pessoasTexto = (n: number) => plural(n, "pessoa", "pessoas");
export const criancasTexto = (n: number | null) => (n ? plural(n, "criança", "crianças") : "");
/** "24 adultos e 1 criança" */
export const quemVai = (r: { pessoas: number; adultos: number | null; criancas: number | null }) =>
  [plural(r.adultos ?? r.pessoas, "adulto", "adultos"), criancasTexto(r.criancas)].filter(Boolean).join(" e ");
/** A segunda linha: "Aniversário. Perto da parede, se der" */
export const notaDaReserva = (r: { ocasiao: string | null; observacao: string | null }) => [especial(r), r.observacao?.trim()].filter(Boolean).join(". ");

export function situacaoDa(r: { status: string; chegou_em: string | null }): { texto: string; tom: "ok" | "neutra" | "urgente" | "marca" } {
  if (r.status === "cancelada") return { texto: "Cancelada", tom: "neutra" };
  if (r.chegou_em) return { texto: "Chegou", tom: "ok" };
  if (r.status === "aguardando") return { texto: "Esperando mesa", tom: "urgente" };
  if (r.status === "nova") return { texto: "Nova", tom: "marca" };
  return { texto: "Confirmada", tom: "neutra" };
}

/** Por onde a pessoa chegou ao site, quando deu para saber (migration 0326). */
export function origemTexto(r: { origem: string; canal?: string | null }): string {
  if (r.origem !== "site") return "Contato direto";
  const c = r.canal;
  if (!c) return "Site";
  return `Site, ${c === "anuncio_meta" ? "pelo anúncio do Instagram" : c === "anuncio_google" ? "pelo anúncio do Google" : c === "instagram_facebook" ? "por link do Instagram ou Facebook" : `por ${c}`}`;
}

/** "há 5 min", "há 3 h", "ontem", "em 28/11": quando a reserva chegou. */
export function haQuanto(iso: string, agora = Date.now()): string {
  const min = Math.max(0, Math.round((agora - new Date(iso).getTime()) / 60000));
  if (min < 60) return `há ${min} min`;
  if (min < 24 * 60) return `há ${Math.round(min / 60)} h`;
  if (min < 48 * 60) return "ontem";
  return `em ${new Date(iso).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit" })}`;
}

// ---------- WhatsApp ----------
// Cada mensagem pode ter um texto por turno (sugestão da equipe, 25/11/2026: a
// confirmação do almoço saía com os horários do rodízio). Chave
// "msg_confirmacao__almoco"; sem texto próprio do turno, vale o geral.
export const TIPOS_MSG = [["confirmacao", "Reserva confirmada"], ["aguardando", "Esperando mesa"], ["sem_mesa", "Não tem mesa"]] as const;
export type TipoMsg = (typeof TIPOS_MSG)[number][0];
const slugTurno = (t: string) => t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^a-z0-9]+/g, "_");
export const chaveMsg = (tipo: string, turno: string) => `msg_${tipo}__${slugTurno(turno)}`;
export const modeloDoTurno = (mensagens: Record<string, string>, tipo: string, turno: string) => mensagens[chaveMsg(tipo, turno)] || mensagens[`msg_${tipo}`] || "";
export function montarMsg(modelo: string, r: { nome: string; data: string; turno: string; pessoas: number }): string {
  return (modelo || "")
    .replaceAll("{nome}", r.nome).replaceAll("{data}", r.data.split("-").reverse().join("/"))
    .replaceAll("{turno}", r.turno).replaceAll("{pessoas}", String(r.pessoas));
}
/** Telefone no formato do WhatsApp: só dígitos, com o 55 na frente. */
function foneWhats(t: string) {
  const n = (t || "").replace(/\D/g, "");
  return n.length > 11 && n.startsWith("55") ? n : `55${n}`;
}
export const linkWhats = (r: Reserva, tipo: TipoMsg, mensagens: Record<string, string>) =>
  `https://web.whatsapp.com/send?phone=${foneWhats(r.telefone)}&text=${encodeURIComponent(montarMsg(modeloDoTurno(mensagens, tipo, r.turno), r))}`;
