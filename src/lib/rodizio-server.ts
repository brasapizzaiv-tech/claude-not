import { createAdminClient } from "@/lib/supabase/admin";
import { diaDoCardapio } from "@/lib/dia-cardapio";
import { kernDoDia } from "@/lib/marmitas-cardapio";
import { montarCardapioDia, type CardapioTv, type Db } from "@/lib/cardapio-dia-core";
import { apontamentosTv as apontamentosDaRevisao, type ApontamentoTv } from "@/lib/checklists-core";
import { PRONTO_SOME_SEG, type PedidoRodizio } from "@/lib/rodizio";
import { somarDias, type Feriado } from "@/lib/feriados";
import { diasFechados } from "@/lib/feriados-fechados";
import { empresaAtualId } from "@/lib/empresa";
import type { Evento } from "@/lib/eventos";

// Fila do rodízio pra TV (cliente administrativo: a TV não tem login).
// Pendentes e no forno das últimas 10 h + prontos recentes (a TV mostra por 90 s).
// Pedido esquecido de outra noite (ninguém marcou "Pronto") não prende mais a
// TV na tela das pizzas: some sozinho depois de 10 h (sábado 22h13 → segunda
// de manhã ainda na tela, 16/11/2026). O tablet da cozinha continua mostrando.
export const PEDIDO_ABERTO_MAX_H = 10;
export async function filaTv(): Promise<PedidoRodizio[]> {
  const admin = createAdminClient();
  const desde = new Date(Date.now() - (PRONTO_SOME_SEG + 30) * 1000).toISOString();
  const abertoDesde = new Date(Date.now() - PEDIDO_ABERTO_MAX_H * 3600 * 1000).toISOString();
  const { data, error } = await admin
    .from("pedidos_rodizio")
    .select("id, mesa, sabor, tipo, molho, fracao, quantidade, observacao, status, criado_em, forno_em, pronto_em, garcom")
    .or(`and(status.in.(pendente,forno),criado_em.gte.${abertoDesde}),and(status.eq.pronto,pronto_em.gte.${desde})`)
    .order("criado_em", { ascending: true })
    .limit(200);
  if (error) throw new Error(error.message);
  return (data as PedidoRodizio[]) ?? [];
}

export function chaveTvOk(chave: string | undefined) {
  const esperada = (process.env.RODIZIO_TV_CHAVE ?? "").trim();
  return { configurada: !!esperada, ok: !!esperada && (chave ?? "") === esperada };
}

/** As datas que vêm aí e o que a casa faz nelas. A TV mostra as duas mais
 *  próximas: é a pergunta que a equipe faz toda semana. */
export async function feriadosTv(): Promise<Feriado[]> {
  const admin = createAdminClient();
  const hoje = new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
  const { data } = await admin
    .from("feriados")
    .select("id, data, data_fim, nome, situacao, detalhe")
    // Um período em andamento continua valendo: a pergunta passa a ser "até
    // quando", e é justamente aí que a tela mais serve.
    .or(`data_fim.gte.${hoje},and(data_fim.is.null,data.gte.${hoje})`)
    .lte("data", somarDias(hoje, 120))
    .order("data")
    .limit(6);
  return ((data as Record<string, unknown>[]) ?? []).map((f) => ({
    id: String(f.id),
    data: String(f.data).slice(0, 10),
    dataFim: (f.data_fim as string | null) ?? null,
    nome: String(f.nome ?? ""),
    situacao: String(f.situacao ?? "indefinido") as Feriado["situacao"],
    detalhe: (f.detalhe as string | null) ?? null,
  }));
}

/** Os eventos marcados que vêm aí. Cancelado não vai pra TV: o que interessa
 *  na parede é o que ainda vai acontecer. */
export async function eventosTv(): Promise<Evento[]> {
  const admin = createAdminClient();
  const hoje = new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
  const { data } = await admin
    .from("eventos")
    .select("id, data, hora, titulo, pessoas, lugar, contato, telefone, cardapio, observacao, status")
    .neq("status", "cancelado")
    .gte("data", hoje)
    .lte("data", somarDias(hoje, 120))
    .order("data")
    .limit(6);
  return ((data as Record<string, unknown>[]) ?? []).map((e) => ({
    id: String(e.id),
    data: String(e.data).slice(0, 10),
    hora: (e.hora as string | null) ?? null,
    titulo: String(e.titulo ?? ""),
    pessoas: Number(e.pessoas ?? 0),
    lugar: (e.lugar as string | null) ?? null,
    contato: (e.contato as string | null) ?? null,
    telefone: (e.telefone as string | null) ?? null,
    cardapio: (e.cardapio as string | null) ?? null,
    observacao: (e.observacao as string | null) ?? null,
    status: String(e.status ?? "marcado") as Evento["status"],
  }));
}

// Hora atual (fora do componente por causa da regra de pureza do React).
export const agoraMs = () => Date.now();

// Recados ativos pra tela de descanso da TV (some sozinho depois da data "ate").
export async function recadosTv(): Promise<{ id: string; texto: string }[]> {
  const admin = createAdminClient();
  const hoje = new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
  const { data } = await admin
    .from("tv_recados")
    .select("id, texto, ordem, criado_em")
    .eq("ativo", true)
    .or(`ate.is.null,ate.gte.${hoje}`)
    .order("ordem")
    .order("criado_em")
    .limit(5);
  return ((data as { id: string; texto: string }[]) ?? []).map((r) => ({ id: r.id, texto: r.texto }));
}

// Temperatura em Ivoti (Open-Meteo, grátis e sem chave). O relógio de parede
// que a TV substituiu mostrava a temperatura; sem sensor, vale a da previsão.
// Guardada 10 min; se a consulta falhar, a TV simplesmente não mostra.
// CRN-03: com uma temperatura já guardada, espera no máximo 1,5 s (senão fica
// a antiga) — o Open-Meteo lento travava a atualização completa da TV.
let climaCache: { temp: number | null; em: number } = { temp: null, em: 0 };
export async function temperaturaIvoti(): Promise<number | null> {
  if (Date.now() - climaCache.em < 10 * 60 * 1000) return climaCache.temp;
  try {
    const r = await fetch("https://api.open-meteo.com/v1/forecast?latitude=-29.5906&longitude=-51.1606&current=temperature_2m&timezone=America%2FSao_Paulo", { signal: AbortSignal.timeout(climaCache.temp == null ? 4000 : 1500), cache: "no-store" });
    const j = (await r.json()) as { current?: { temperature_2m?: number } };
    const t = j.current?.temperature_2m;
    climaCache = { temp: typeof t === "number" ? t : null, em: Date.now() };
  } catch {
    climaCache = { temp: climaCache.temp, em: Date.now() - 8 * 60 * 1000 }; // tenta de novo em 2 min
  }
  return climaCache.temp;
}

// Aniversariantes do mês (colaboradores ativos com data de nascimento), pra
// tela de descanso da TV. Só nome e dia — nada de idade nem data completa.
export type AniversarianteTv = { nome: string; dia: number; hoje: boolean };
export async function aniversariantesMes(): Promise<AniversarianteTv[]> {
  const admin = createAdminClient();
  const hojeIso = new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
  const mes = Number(hojeIso.slice(5, 7)), diaHoje = Number(hojeIso.slice(8, 10));
  const { data } = await admin.from("colaboradores").select("nome, nascimento").eq("ativo", true).not("nascimento", "is", null);
  return ((data as { nome: string; nascimento: string }[]) ?? [])
    .filter((c) => Number(c.nascimento.slice(5, 7)) === mes)
    .map((c) => ({ nome: c.nome.trim().split(/\s+/).slice(0, 2).join(" "), dia: Number(c.nascimento.slice(8, 10)), hoje: Number(c.nascimento.slice(8, 10)) === diaHoje }))
    .sort((a, b) => a.dia - b.dia);
}

// Cardápio que a TV mostra fora da fila — montado pela regra compartilhada
// (src/lib/cardapio-dia-core.ts: buffet + saladas + marmitas Kern) pro dia que
// VALE AGORA (diaDoCardapio: vira às 13:30, pula domingo). Guardado 30 s: a TV
// pergunta a cada 3 s e isso não muda de segundo em segundo.
let cardapioCache: { dia: string; em: number; valor: CardapioTv } | null = null;
// Feriados fechados (pula na virada, como o domingo). Guardado 10 min.
let fechadosCache: { em: number; valor: Map<string, string> } | null = null;
async function fechadosTv(agora: number) {
  if (fechadosCache && agora - fechadosCache.em < 600_000) return fechadosCache.valor;
  const hoje = new Date(agora).toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
  const valor = await diasFechados(createAdminClient() as Db, await empresaAtualId().catch(() => null), hoje, somarDias(hoje, 70)).catch(() => new Map<string, string>());
  fechadosCache = { em: agora, valor };
  return valor;
}
export async function cardapioTv(agora = Date.now()): Promise<CardapioTv> {
  const dia = diaDoCardapio(agora, await fechadosTv(agora));
  if (cardapioCache && cardapioCache.dia === dia && agora - cardapioCache.em < 30_000) return cardapioCache.valor;
  const valor = await montarCardapioDia(createAdminClient() as Db, dia, await kernDoDia(dia).catch(() => null));
  cardapioCache = { dia, em: agora, valor };
  return valor;
}

// Pontos de atenção da revisão dos checklists que estão valendo agora (dentro
// do prazo e não resolvidos). Mesmo caminho dos recados: some sozinho no prazo.
export async function apontamentosTv(): Promise<ApontamentoTv[]> {
  try {
    return await apontamentosDaRevisao(createAdminClient() as unknown as Parameters<typeof apontamentosDaRevisao>[0]);
  } catch {
    return [];
  }
}

// Última mexida no rodízio (criado/forno/pronto/cancelado): a TV só volta pro
// cardápio depois de TV_SEM_PEDIDO_MIN sem nada aberto.
export async function ultimaAtividadeRodizio(): Promise<string | null> {
  const admin = createAdminClient();
  const desde = new Date(Date.now() - 6 * 3600 * 1000).toISOString();
  const { data } = await admin
    .from("pedidos_rodizio")
    .select("criado_em, forno_em, pronto_em, cancelado_em")
    .gte("criado_em", desde)
    .order("criado_em", { ascending: false })
    .limit(50);
  let max = 0;
  for (const r of (data as Record<string, string | null>[]) ?? []) {
    for (const k of ["criado_em", "forno_em", "pronto_em", "cancelado_em"]) {
      const t = r[k] ? Date.parse(r[k] as string) : 0;
      if (t > max) max = t;
    }
  }
  return max ? new Date(max).toISOString() : null;
}
