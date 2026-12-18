// Horários do delivery e agendamento — regra única, sem dependência de
// servidor (roda no /pedir, no painel e nos testes). Tudo em horário de
// São Paulo (o servidor roda em UTC e o celular do cliente pode estar errado).
//
// Cada TURNO tem: dias da semana, hora em que o AGENDAMENTO abre, e a janela
// de pedidos LIVRES (pra agora). Ex.: almoço seg–sáb — agendamento 08:30,
// livre 11:15–13:20; noite qua–sáb — agendamento 15:00, livre 18:30–22:00.
// Agendar = escolher um horário exato dentro da janela livre, de
// `intervaloMin` em `intervaloMin`, com no máximo `maxPorHorario` pedidos.

export type TurnoDelivery = {
  id: string;
  nome: string;
  dias: number[];        // 0 = domingo … 6 = sábado
  agendaAbre: string;    // "08:30" — a partir daí dá pra agendar pra este turno (no mesmo dia)
  livreAbre: string;     // "11:15" — pedidos pra agora
  livreFecha: string;    // "13:20"
};
export type ConfigHorarios = {
  turnos: TurnoDelivery[];
  intervaloMin: number;   // passo dos horários de agendamento
  maxPorHorario: number;  // quantos pedidos cabem em cada horário (0 = sem limite)
  pedidoMinimo: number;   // R$ (vale pra entrega e retirada)
  antecedenciaMin: number; // só deixa agendar pra daqui a pelo menos isto
};

export const HORARIOS_PADRAO: ConfigHorarios = {
  turnos: [
    { id: "almoco", nome: "Almoço", dias: [1, 2, 3, 4, 5, 6], agendaAbre: "08:30", livreAbre: "11:15", livreFecha: "13:20" },
    { id: "noite", nome: "Noite", dias: [5, 6], agendaAbre: "15:00", livreAbre: "18:30", livreFecha: "22:00" },
  ],
  intervaloMin: 15,
  maxPorHorario: 4,
  pedidoMinimo: 25,
  antecedenciaMin: 30,
};

const DIAS_NOME = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];

const hhmmOk = (s: unknown): s is string => typeof s === "string" && /^\d{2}:\d{2}$/.test(s);
const minutos = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));

// Lê o jsonb da config completando com o padrão (config antiga/vazia funciona).
export function lerConfigHorarios(json: unknown): ConfigHorarios {
  const j = (json && typeof json === "object" ? json : {}) as Partial<ConfigHorarios> & { horarios?: Partial<ConfigHorarios> };
  const h = (j.horarios ?? j) as Partial<ConfigHorarios>;
  const turnos = Array.isArray(h.turnos) && h.turnos.length
    ? h.turnos
        .filter((t) => t && typeof t === "object" && hhmmOk(t.agendaAbre) && hhmmOk(t.livreAbre) && hhmmOk(t.livreFecha))
        .map((t, i) => ({
          id: String(t.id || `t${i}`),
          nome: String(t.nome || `Turno ${i + 1}`),
          dias: Array.isArray(t.dias) ? t.dias.map(Number).filter((d) => d >= 0 && d <= 6) : [],
          agendaAbre: t.agendaAbre, livreAbre: t.livreAbre, livreFecha: t.livreFecha,
        }))
    : HORARIOS_PADRAO.turnos;
  const num = (v: unknown, padrao: number) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : padrao);
  return {
    turnos,
    intervaloMin: Math.max(5, num(h.intervaloMin, HORARIOS_PADRAO.intervaloMin)),
    maxPorHorario: num(h.maxPorHorario, HORARIOS_PADRAO.maxPorHorario),
    pedidoMinimo: num(h.pedidoMinimo, HORARIOS_PADRAO.pedidoMinimo),
    antecedenciaMin: num(h.antecedenciaMin, HORARIOS_PADRAO.antecedenciaMin),
  };
}

// Data/hora em São Paulo.
export function partesSP(ms: number) {
  const f = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Sao_Paulo", hour12: false, weekday: "short", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit",
  }).formatToParts(new Date(ms));
  const g = (t: string) => f.find((p) => p.type === t)?.value ?? "00";
  const dow = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(g("weekday"));
  return { iso: `${g("year")}-${g("month")}-${g("day")}`, dow: dow < 0 ? 0 : dow, min: (Number(g("hour")) % 24) * 60 + Number(g("minute")) };
}
// "2026-09-13" + minutos do dia → timestamp (SP = UTC−3, sem horário de verão).
export function msDeSP(iso: string, minutosDia: number): number {
  const h = String(Math.floor(minutosDia / 60)).padStart(2, "0"), m = String(minutosDia % 60).padStart(2, "0");
  return Date.parse(`${iso}T${h}:${m}:00-03:00`);
}
export function addDiasIso(iso: string, n: number): string {
  const [a, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(a, m - 1, d + n)).toISOString().slice(0, 10);
}
const dowDe = (iso: string) => { const [a, m, d] = iso.split("-").map(Number); return new Date(Date.UTC(a, m - 1, d)).getUTCDay(); };
export const hhmmDe = (ms: number) => {
  const p = partesSP(ms);
  return `${String(Math.floor(p.min / 60)).padStart(2, "0")}:${String(p.min % 60).padStart(2, "0")}`;
};

/**
 * Dias ("AAAA-MM-DD") marcados como "Fechado" em Feriados (feriados-fechados.ts):
 * nesses dias nenhum turno vale, mesmo que o dia da semana tenha horário.
 */
export type DiasFechados = { has(iso: string): boolean };
const NENHUM: DiasFechados = { has: () => false };
/** Até quantos dias à frente procura a próxima abertura (as férias coletivas cabem aqui). */
export const DIAS_A_FRENTE = 45;

export type EstadoDelivery = {
  fechadoHoje: boolean;                 // hoje está marcado como fechado em Feriados
  livre: boolean;                       // dá pra pedir "pra agora"
  turnoLivre: TurnoDelivery | null;
  agendamentoAberto: boolean;           // algum turno de hoje já abriu o agendamento
  fechaEm: string | null;               // "13:20" — quando a janela livre atual fecha
  proximaAbertura: { texto: string; ms: number } | null; // "hoje às 18:30" / "quarta às 18:30"
  /** Com o agendamento ainda fechado: quando ele abre ("hoje às 08:30"), se for antes dos pedidos pra agora. */
  proximoAgendamento: string | null;
};

// Situação agora: aberto pra pedidos livres? quando abre de novo?
export function estadoDelivery(cfg: ConfigHorarios, agora = Date.now(), fechados: DiasFechados = NENHUM): EstadoDelivery {
  const p = partesSP(agora);
  const fechadoHoje = fechados.has(p.iso);
  let turnoLivre: TurnoDelivery | null = null;
  let agendamentoAberto = false;
  for (const t of cfg.turnos) {
    if (fechadoHoje || !t.dias.includes(p.dow)) continue;
    if (p.min >= minutos(t.livreAbre) && p.min < minutos(t.livreFecha)) turnoLivre = t;
    if (p.min >= minutos(t.agendaAbre) && p.min < minutos(t.livreFecha)) agendamentoAberto = true;
  }
  // Próxima abertura: hoje (turno que ainda vai abrir) ou nos próximos dias.
  let proxima: { texto: string; ms: number } | null = null;
  let proximoAgendamento: string | null = null;
  for (let d = 0; d < DIAS_A_FRENTE && !proxima; d++) {
    const iso = addDiasIso(p.iso, d), dow = dowDe(iso);
    if (fechados.has(iso)) continue;
    const cands = cfg.turnos
      .filter((t) => t.dias.includes(dow) && (d > 0 || minutos(t.livreAbre) > p.min))
      .sort((a, b) => minutos(a.livreAbre) - minutos(b.livreAbre));
    if (cands[0]) {
      const t = cands[0];
      // De uma semana em diante só o nome do dia confunde ("segunda" qual?): vai com a data.
      const quando = d === 0 ? "hoje" : d === 1 ? "amanhã" : d < 7 ? DIAS_NOME[dow] : `${DIAS_NOME[dow]}, ${iso.slice(8, 10)}/${iso.slice(5, 7)},`;
      proxima = { texto: `${quando} às ${t.livreAbre}`, ms: msDeSP(iso, minutos(t.livreAbre)) };
      if (!agendamentoAberto && minutos(t.agendaAbre) < minutos(t.livreAbre)) proximoAgendamento = `${quando} às ${t.agendaAbre}`;
    }
  }
  return { fechadoHoje, livre: !!turnoLivre, turnoLivre, agendamentoAberto, fechaEm: turnoLivre?.livreFecha ?? null, proximaAbertura: proxima, proximoAgendamento };
}

/**
 * O turno em que o app aceita pedido neste momento (para agora ou agendado), ou
 * null com a casa fechada. Dois momentos do mesmo turno devolvem o mesmo texto.
 */
export function turnoAberto(cfg: ConfigHorarios, ms = Date.now(), fechados: DiasFechados = NENHUM): string | null {
  const p = partesSP(ms);
  if (fechados.has(p.iso)) return null;
  const t = cfg.turnos.find((x) => x.dias.includes(p.dow) && p.min >= Math.min(minutos(x.agendaAbre), minutos(x.livreAbre)) && p.min < minutos(x.livreFecha));
  return t ? `${p.iso}|${t.id}` : null;
}

/**
 * Lembrete de carrinho (e o cupom dele) só faz sentido se a pessoa PODIA ter
 * pedido e não pediu: montou com a casa aceitando pedido, e o mesmo turno ainda
 * aceita. Quem montou com a casa fechada não abandonou nada (Rafael, 17/12/2026).
 */
export function lembrarCarrinho(cfg: ConfigHorarios, montadoEm: number, agora = Date.now(), fechados: DiasFechados = NENHUM): boolean {
  const t = turnoAberto(cfg, agora, fechados);
  return t !== null && turnoAberto(cfg, montadoEm, fechados) === t;
}

// A equipe chega antes de abrir (cozinha) e fica um pouco depois de fechar.
const EQUIPE_CHEGA_MIN = 180;
const EQUIPE_SAI_MIN = 60;
/** Por que não tem ninguém da equipe na loja agora; null = tem gente. */
export type EquipeFora = "dia_fechado" | "encerrou" | "nao_abriu" | "intervalo" | null;
export function equipeFora(cfg: ConfigHorarios, agora = Date.now(), fechados: DiasFechados = NENHUM): EquipeFora {
  // Sem dia nenhum cadastrado não dá pra saber: não inventa que não tem ninguém.
  if (!cfg.turnos.some((t) => t.dias.length > 0)) return null;
  const p = partesSP(agora);
  const doDia = fechados.has(p.iso) ? [] : cfg.turnos.filter((t) => t.dias.includes(p.dow));
  if (doDia.length === 0) return "dia_fechado";
  const janelas = doDia.map((t) => ({ de: minutos(t.livreAbre) - EQUIPE_CHEGA_MIN, ate: minutos(t.livreFecha) + EQUIPE_SAI_MIN }));
  if (janelas.some((j) => p.min >= j.de && p.min < j.ate)) return null;
  if (janelas.every((j) => p.min < j.de)) return "nao_abriu";
  return janelas.every((j) => p.min >= j.ate) ? "encerrou" : "intervalo";
}

/** "dá pra agendar a partir de hoje às 08:30; sem agendar, a partir de hoje às 11:00": pro app e pra conversa. "" = não sabe. */
export function textoAbertura(e: Pick<EstadoDelivery, "proximaAbertura" | "proximoAgendamento">): string {
  const livre = e.proximaAbertura?.texto;
  if (!livre) return "";
  return e.proximoAgendamento ? `dá pra agendar a partir de ${e.proximoAgendamento}; sem agendar, a partir de ${livre}` : `abrimos ${livre}`;
}

/**
 * O que dizer (à IA) sobre pedir agora: pedido pra agora e pedido agendado são
 * coisas diferentes. Antes ia só "volta às 11:00", e às 8:16 a IA disse que não
 * dava pra pedir antes disso, com o agendamento abrindo às 8:30 (17/12/2026).
 * E a hora em que o agendamento JÁ abriu não interessa mais: às 20:42 ela disse
 * "ou agendar um horário a partir das 15h" (18/12/2026).
 */
export function situacaoDosPedidos(e: EstadoDelivery): string {
  const jaAbriu = " O agendamento deste turno já abriu: não diga ao cliente a hora em que ele abriu, porque ela já passou.";
  if (e.livre) return `O link está aceitando pedidos para agora, até as ${e.fechaEm}.${jaAbriu}`;
  const livre = e.proximaAbertura?.texto;
  if (e.agendamentoAberto) return `O cliente JÁ PODE pedir pelo link neste momento, agendando um horário de hoje.${livre ? ` Pedido para agora, sem horário marcado, só ${livre}.` : ""}${jaAbriu}`;
  if (!livre) return "O link não aceita pedido agora.";
  return e.proximoAgendamento
    ? `O link não aceita pedido neste momento. Pedido agendado (o cliente escolhe um horário daquele dia) abre ${e.proximoAgendamento}; pedido para agora, sem horário marcado, abre ${livre}.`
    : `O link não aceita pedido neste momento; volta a aceitar ${livre}.`;
}

export type SlotAgendamento = { iso: string; label: string; turno: string; ms: number };

/** Quantos minutos à frente o primeiro horário de agendamento pode estar. */
export const folgaAgendamento = (cfg: Pick<ConfigHorarios, "antecedenciaMin">, tempoDoTipoMin = 0) =>
  Math.max(Number(cfg.antecedenciaMin) || 0, Number(tempoDoTipoMin) || 0);

// Horários exatos que o cliente pode escolher AGORA: só do dia de hoje, dos
// turnos cujo agendamento já abriu, dentro da janela livre, de intervaloMin em
// intervaloMin, e com pelo menos antecedenciaMin de folga.
// folgaMin: o tempo de entrega/retirada do dia (topo do Delivery). Vale o MAIOR
// dos dois: com a entrega em 60 min, agendar pra daqui a 30 furava a fila
// (aviso do Rafael, 12/12/2026).
export function slotsAgendamento(cfg: ConfigHorarios, agora = Date.now(), folgaMin = 0, fechados: DiasFechados = NENHUM): SlotAgendamento[] {
  const folga = folgaAgendamento(cfg, folgaMin);
  const p = partesSP(agora);
  if (fechados.has(p.iso)) return [];
  const out: SlotAgendamento[] = [];
  for (const t of cfg.turnos) {
    if (!t.dias.includes(p.dow)) continue;
    if (p.min < minutos(t.agendaAbre)) continue;
    for (let m = minutos(t.livreAbre); m <= minutos(t.livreFecha); m += cfg.intervaloMin) {
      const ms = msDeSP(p.iso, m);
      if (ms < agora + folga * 60000) continue;
      const label = `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
      out.push({ iso: new Date(ms).toISOString(), label, turno: t.nome, ms });
    }
  }
  return out.sort((a, b) => a.ms - b.ms);
}

// "sáb 12:15" pra rótulos.
export function rotuloAgendado(iso: string): string {
  const ms = Date.parse(iso);
  const p = partesSP(ms);
  const hoje = partesSP(Date.now()).iso;
  const dia = p.iso === hoje ? "hoje" : DIAS_NOME[p.dow].slice(0, 3);
  return `${dia} ${hhmmDe(ms)}`;
}
