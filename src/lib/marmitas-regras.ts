// Regras do app das marmitas da Kern que não dependem do banco: qual semana
// vale, qual o próximo dia de entrega e se dá para pedir agora. Saíram da rota
// /api/marmitas (21/12/2026) para a rotina de avisos usar a mesma conta.
// Sem import de propósito: o teste roda direto no node.

export const DIAS = ["dom", "seg", "ter", "qua", "qui", "sex", "sab"];

export function agoraBR() {
  const t = new Date(Date.now() - 3 * 3600 * 1000);
  const p = (n: number) => String(n).padStart(2, "0");
  return { data: `${t.getUTCFullYear()}-${p(t.getUTCMonth() + 1)}-${p(t.getUTCDate())}`, hora: `${p(t.getUTCHours())}:${p(t.getUTCMinutes())}` };
}
export function diaSemana(data: string) { const [y, m, d] = data.split("-").map(Number); return DIAS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]; }
export function parseLista(v: unknown): string[] { try { const a = JSON.parse((v as string) || "[]"); return Array.isArray(a) ? a : []; } catch { return []; } }

export function parseObj<T>(v: unknown, def: T): T { try { const o = JSON.parse((v as string) || "null"); return o && typeof o === "object" ? o : def; } catch { return def; } }

export function limpaLista(v: unknown, max: number): string[] { const a = (Array.isArray(v) ? v : []).map((x) => String(x).trim()).filter(Boolean); return max ? a.slice(0, max) : a; }

export function semanasVazias() {
  const diaVazio = () => ({ pratos: [], proteinas: [], salada: "" });
  const dias = () => ({ seg: diaVazio(), ter: diaVazio(), qua: diaVazio(), qui: diaVazio(), sex: diaVazio(), sab: diaVazio() });
  return [1, 2, 3, 4].map((n) => ({ id: "s" + n, nome: "Semana " + n, dias: dias() }));
}

export type Cfg = {
  nomeConvenio: string; horaLimite: string; horaAbertura: string; horaEntrega: string; bloquearAposLimite: boolean;
  filiais: string[]; usuarios: { id: string; nome: string; senha: string; permissoes: string[] }[];
  colaboradores: { id: string; nome: string; matricula?: string }[];
  // Dias sem marmita (feriados): o app pula esses dias.
  bloqueios: { data: string; motivo: string }[];
  // Feriados com a casa fechada (tela /feriados). Somam aos bloqueios acima,
  // mas não são gravados junto: apagar o feriado lá libera aqui (MAR-02).
  feriados: { data: string; motivo: string }[];
  cardapios: {
    semanas: { id: string; nome: string; dias: Record<string, { pratos: string[]; proteinas: string[]; salada: string }> }[];
    ativo: string | null;
    // segunda-feira (YYYY-MM-DD) → id da semana que vale a partir dali
    programacao?: Record<string, string>;
  };
  // Exceção por data (marmitas_dia_excecao): a cozinha trocou o cardápio SÓ
  // desse dia, sem mexer na rotação. Gravada pelo painel/app da equipe.
  excecoes: Record<string, { pratos: string[]; proteinas: string[]; salada: string }>;
};

export function bloqueado(cfg: Cfg, data: string) {
  return cfg.bloqueios.find((b) => b.data === data) ?? cfg.feriados.find((b) => b.data === data) ?? null;
}
// Bloqueios do app + feriados fechados, sem repetir data (pro aviso na tela).
export function todosBloqueios(cfg: Cfg) {
  const vistos = new Set(cfg.bloqueios.map((b) => b.data));
  return [...cfg.bloqueios, ...cfg.feriados.filter((f) => !vistos.has(f.data))];
}

export function addDias(data: string, n: number) {
  const [y, m, d] = data.split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + n));
  const p = (x: number) => String(x).padStart(2, "0");
  return `${t.getUTCFullYear()}-${p(t.getUTCMonth() + 1)}-${p(t.getUTCDate())}`;
}
export function segundaDe(data: string) {
  const [y, m, d] = data.split("-").map(Number);
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return addDias(data, dow === 0 ? -6 : 1 - dow);
}
export const DIAS_NOME = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];
export function fmtDia(data: string) {
  const [y, m, d] = data.split("-").map(Number);
  return `${DIAS_NOME[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]} ${String(d).padStart(2, "0")}/${String(m).padStart(2, "0")}`;
}
// Qual semana do cadastro vale para uma data. A programação guarda, por
// segunda-feira, a semana escolhida; a partir da última programada a rotação
// segue sozinha (1→2→3→4→1). Sem programação, a "ativa" vale pra semana atual.
// Isso resolve o sábado às 14h: os pedidos de segunda já abrem com a semana
// seguinte, sem depender de alguém "ativar" na mão antes.
export function semanaPara(cfg: Cfg, data: string) {
  const semanas = cfg.cardapios.semanas;
  if (!semanas.length) return null;
  const seg = segundaDe(data);
  let ancDesde: string | null = null;
  let ancId: string | null = null;
  for (const [desde, id] of Object.entries(cfg.cardapios.programacao || {})) {
    if (desde <= seg && (!ancDesde || desde > ancDesde)) { ancDesde = desde; ancId = id; }
  }
  if (!ancDesde) { ancDesde = segundaDe(agoraBR().data); ancId = cfg.cardapios.ativo; }
  const idx = semanas.findIndex((s) => s.id === ancId);
  if (idx < 0) return null;
  const dif = Math.round((Date.parse(seg + "T00:00:00Z") - Date.parse(ancDesde + "T00:00:00Z")) / (7 * 86400000));
  const n = semanas.length;
  return semanas[(((idx + dif) % n) + n) % n];
}
export function resolveCardapioHoje(cfg: Cfg, data: string) {
  const exc = cfg.excecoes[data];
  if (exc) return { pratos: exc.pratos, proteinas: exc.proteinas, salada: exc.salada };
  const sem = semanaPara(cfg, data);
  const dia = sem && sem.dias ? sem.dias[diaSemana(data)] : null;
  return dia ? { pratos: dia.pratos || [], proteinas: dia.proteinas || [], salada: dia.salada || "" } : { pratos: [], proteinas: [], salada: "" };
}
export function temCardapio(cfg: Cfg, data: string) {
  const c = resolveCardapioHoje(cfg, data);
  return c.pratos.length > 0 || c.proteinas.length > 0;
}
// Dia sem entrega: domingo ou dia bloqueado (feriado). Um dia sem cardápio NÃO
// é pulado (antes era, e o pedido ia parar até uma semana à frente, com o
// cardápio velho daquele dia) — fica "aguardando cardápio".
export function semEntrega(cfg: Cfg, data: string) {
  return diaSemana(data) === "dom" || !!bloqueado(cfg, data);
}
export function proximoDiaEntrega(cfg: Cfg, data: string) {
  let d = data;
  for (let i = 0; i < 30 && semEntrega(cfg, d); i++) d = addDias(d, 1);
  return d;
}
// Janela de pedido: para o dia de ENTREGA D, os pedidos abrem às `horaAbertura`
// do último dia de entrega antes de D (sábado, no caso da segunda; ou a
// véspera do feriado) e fecham às `horaLimite` de D. Descobre para qual dia
// dá pra pedir agora e se está aberto.
export function janelaPedido(cfg: Cfg, ag: { data: string; hora: string }) {
  // Ainda dá pra pedir para HOJE (abriu ontem, fecha hoje no limite)?
  if (!semEntrega(cfg, ag.data) && ag.hora <= cfg.horaLimite) {
    return { alvo: ag.data, aberto: true };
  }
  const alvo = proximoDiaEntrega(cfg, addDias(ag.data, 1));
  let vespera = addDias(alvo, -1);
  for (let i = 0; i < 30 && semEntrega(cfg, vespera); i++) vespera = addDias(vespera, -1);
  const aberto = ag.data > vespera || (ag.data === vespera && ag.hora >= cfg.horaAbertura);
  return { alvo, aberto };
}
// Itens do pedido que não estão no cardápio do dia (tela desatualizada).
export function itensForaDoCardapio(card: { pratos: string[]; proteinas: string[] }, p: { pratos: string[]; proteina: string }) {
  const n = (s: string) => s.trim().toLowerCase();
  const pratos = new Set(card.pratos.map(n));
  const prots = new Set(card.proteinas.map(n));
  const fora = p.pratos.filter((x) => !pratos.has(n(x)));
  if (p.proteina && !prots.has(n(p.proteina))) fora.push(p.proteina);
  return fora;
}
