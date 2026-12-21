import { type NextRequest, NextResponse } from "next/server";
import type { createAdminClient } from "@/lib/supabase/admin";
import { buscarPorLotes, buscarTodas } from "@/lib/supabase/todas";
import { lerExcecaoMarmita, podeEditarMarmita, salvarExcecaoMarmita } from "@/lib/marmitas-cardapio";
import {
  addDias, agoraBR, bloqueado, diaSemana, janelaPedido, limpaLista, proximoDiaEntrega, resolveCardapioHoje,
  segundaDe, semanaPara, semEntrega, todosBloqueios, type Cfg,
} from "@/lib/marmitas-regras";
import type { AcessoKern } from "@/lib/kern-acesso";

// Consultas e gravações das telas novas da administração do Kern (Delivery →
// Kern e /kern). A rota /api/marmitas confere quem entrou e chama aqui.
type Db = ReturnType<typeof createAdminClient>;
type Cardapios = Cfg["cardapios"];

const json = (o: unknown, s = 200) => NextResponse.json(o, { status: s });
const erro = (m: string, s = 400) => json({ erro: m }, s);
const DIA = /^\d{4}-\d{2}-\d{2}$/;
const DIAS_SEMANA = ["seg", "ter", "qua", "qui", "sex", "sab"];
const dataValida = (v: unknown): v is string => typeof v === "string" && DIA.test(v) && !Number.isNaN(Date.parse(v));

/** O convênio só lança para um dia que ainda vai ser entregue e contado. */
export function podeLancarDoKern(cfg: Cfg, data: string, ag = agoraBR()): string | null {
  if (data < ag.data || (data === ag.data && ag.hora > cfg.horaLimite)) return `Os pedidos desse dia encerraram às ${cfg.horaLimite}. Fale com o Brasa.`;
  if (semEntrega(cfg, data)) return "Nesse dia não tem entrega de marmita.";
  return null;
}

/** Grava as 4 semanas e a programação, com a poda e a âncora da rotação (MAR-01). */
export async function salvarCardapios(db: Db, cfg: Cfg, body: { semanas?: unknown; programacao?: unknown; ativo?: unknown } | null) {
  const estaSeg = segundaDe(agoraBR().data);
  const semanas = Array.isArray(body?.semanas) ? (body.semanas as Cardapios["semanas"]) : cfg.cardapios.semanas;
  const limpo = semanas.slice(0, 4).map((s, idx) => {
    const dias: Record<string, { pratos: string[]; proteinas: string[]; salada: string }> = {};
    for (const dk of DIAS_SEMANA) {
      const d = (s.dias && s.dias[dk]) || { pratos: [], proteinas: [], salada: "" };
      dias[dk] = { pratos: limpaLista(d.pratos, 5), proteinas: limpaLista(d.proteinas, 2), salada: String(d.salada || "").trim() };
    }
    return { id: s.id || "s" + (idx + 1), nome: String(s.nome || "Semana " + (idx + 1)).trim(), dias };
  });
  const ids = new Set(limpo.map((s) => s.id));
  // Programação por segunda-feira (YYYY-MM-DD → id). Guarda só as últimas 12 semanas.
  const progIn = body?.programacao && typeof body.programacao === "object" ? (body.programacao as Record<string, unknown>) : cfg.cardapios.programacao || {};
  const completa: Record<string, string> = {};
  for (const [k, v] of Object.entries(progIn)) {
    if (DIA.test(k) && ids.has(String(v))) completa[segundaDe(k)] = String(v);
  }
  const programacao: Record<string, string> = {};
  for (const [k, v] of Object.entries(completa)) if (k >= addDias(estaSeg, -84)) programacao[k] = v;
  // A poda das semanas antigas não pode apagar a âncora da rotação (MAR-01 da
  // auditoria, 08/11/2026): se não sobrou nenhuma até esta semana, ancora a
  // semana atual com o que a programação COMPLETA dá pra ela — e não com o
  // "ativo" guardado, que pode estar semanas atrasado.
  if (!Object.keys(programacao).some((k) => k <= estaSeg) && Object.keys(completa).length) {
    const atual = semanaPara({ ...cfg, cardapios: { semanas: limpo, ativo: cfg.cardapios.ativo, programacao: completa } }, estaSeg)?.id;
    if (atual) programacao[estaSeg] = atual;
  }
  // Compatibilidade com o "ativar semana" antigo (manda só `ativo`): vale pra esta semana.
  const ativoBody = typeof body?.ativo === "string" ? body.ativo : null;
  if (ativoBody && ids.has(ativoBody) && ativoBody !== cfg.cardapios.ativo && !(body?.programacao)) programacao[estaSeg] = ativoBody;
  // Sem programação nenhuma, fixa a semana atual pra rotação partir dela.
  if (!Object.keys(programacao).length && cfg.cardapios.ativo && ids.has(cfg.cardapios.ativo)) programacao[estaSeg] = cfg.cardapios.ativo;
  const ativo = semanaPara({ ...cfg, cardapios: { semanas: limpo, ativo: cfg.cardapios.ativo, programacao } }, estaSeg)?.id ?? null;
  await db.from("mkt_config").upsert({ chave: "cardapios", valor: JSON.stringify({ semanas: limpo, ativo, programacao }) });
  return json({ ok: true, ativo });
}

/** O que a tela do cardápio mostra além das 4 semanas. */
export function cardapiosExtra(cfg: Cfg) {
  const hoje = agoraBR().data, estaSeg = segundaDe(hoje);
  const proprios = new Set(cfg.bloqueios.map((b) => b.data));
  return {
    hoje,
    proximas: Array.from({ length: 4 }, (_, i) => addDias(estaSeg, 7 * i)).map((inicio) => ({ inicio, id: semanaPara(cfg, inicio)?.id ?? null })),
    excecoes: Object.fromEntries(Object.entries(cfg.excecoes).filter(([d]) => d >= estaSeg)),
    fechados: todosBloqueios(cfg).filter((b) => b.data >= estaSeg).map((b) => ({ ...b, feriado: !proprios.has(b.data) })),
  };
}

/** Quais pedidos já foram para a impressora (e a hora da última impressão). */
async function etiquetas(db: Db, data: string, ids: string[]) {
  const linhas = await buscarPorLotes<{ ref_id: string; impresso_em: string | null; descartado_em: string | null }>(ids, (lote) =>
    db.from("impressao_fila").select("ref_id, impresso_em, descartado_em").eq("tipo", "marmita").gte("solicitado_em", addDias(data, -5)).in("ref_id", lote),
  );
  const estado = new Map<string, "fila" | "impressa">();
  let ultima: string | null = null;
  for (const l of linhas) {
    if (l.impresso_em) {
      estado.set(l.ref_id, "impressa");
      if (!ultima || l.impresso_em > ultima) ultima = l.impresso_em;
    } else if (!l.descartado_em && !estado.has(l.ref_id)) estado.set(l.ref_id, "fila");
  }
  return { estado, ultima };
}

type Linha = { id: string; data: string; numero: number | null; filial: string; colaborador_id: string | null; cliente: string; matricula: string | null };

export async function rotaAdmin(
  db: Db, cfg: Cfg, user: AcessoKern, path: string, method: string, url: NextRequest["nextUrl"], body: Record<string, unknown> | null,
  saidaPedido: (r: never) => Record<string, unknown>,
): Promise<NextResponse | null> {
  const pode = (p: string) => user.permissoes.includes(p);

  // Tudo o que a tela de Pedidos precisa, numa ida só ao servidor.
  if (path === "/api/dia" && method === "GET") {
    const ag = agoraBR(), pedida = url.searchParams.get("data");
    const data = dataValida(pedida) ? pedida : diaSemana(ag.data) === "dom" ? proximoDiaEntrega(cfg, ag.data) : ag.data;
    const janela = janelaPedido(cfg, ag);
    const imprime = pode("pedidos_edit");
    const [{ data: rows, error }, { count }, { data: imp }] = await Promise.all([
      db.from("mkt_pedidos").select("*").eq("data", data),
      db.from("mkt_pedidos").select("id", { count: "exact", head: true }).eq("data", janela.alvo),
      imprime ? db.from("impressoras").select("nome").eq("recebe_marmitas", true).eq("ativo", true).limit(1).maybeSingle() : Promise.resolve({ data: null }),
    ]);
    // Consulta que falhou não pode virar "ninguém pediu".
    if (error) throw new Error(error.message);
    const linhas = (rows as Linha[]) ?? [];
    // Dia que já passou não precisa de etiqueta, e a fila antiga pode ter sido limpa.
    const conta = imprime && data >= ag.data;
    const et = conta ? await etiquetas(db, data, linhas.map((l) => l.id)) : null;
    const ordem = new Map(cfg.filiais.map((f, i) => [f, i]));
    const pedidos = [...linhas]
      .sort((a, b) => (ordem.get(a.filial) ?? 99) - (ordem.get(b.filial) ?? 99) || a.filial.localeCompare(b.filial, "pt-BR") || (a.numero ?? 9999) - (b.numero ?? 9999) || a.cliente.localeCompare(b.cliente, "pt-BR"))
      .map((l) => ({ ...saidaPedido(l as never), ...(et ? { etiqueta: et.estado.get(l.id) ?? null } : {}) }));
    return json({
      hoje: ag.data, hora: ag.hora, data, semana: semanaPara(cfg, data)?.nome ?? null, soNesteDia: !!cfg.excecoes[data],
      bloqueio: bloqueado(cfg, data)?.motivo ?? null, cardapio: resolveCardapioHoje(cfg, data),
      convenio: cfg.nomeConvenio, filiais: cfg.filiais, horaLimite: cfg.horaLimite, horaAbertura: cfg.horaAbertura, horaEntrega: cfg.horaEntrega,
      janela: { ...janela, pedidos: count ?? 0 }, impressora: (imp as { nome: string } | null)?.nome ?? null, ultimaEtiqueta: et?.ultima ?? null,
      permissoes: user.permissoes, pedidos,
    });
  }

  if (path === "/api/pessoas" && method === "GET") {
    if (!pode("colaboradores")) return erro("Sem permissão para ver os funcionários.", 403);
    const hoje = agoraBR().data;
    const linhas = await buscarTodas<{ data: string; filial: string; colaborador_id: string }>((ini, fim) =>
      db.from("mkt_pedidos").select("data, filial, colaborador_id").gte("data", addDias(hoje, -60)).not("colaborador_id", "is", null).order("id").range(ini, fim),
    );
    const por = new Map<string, { ultimo: string; filiais: Record<string, number> }>();
    for (const l of linhas) {
      const o = por.get(l.colaborador_id) ?? { ultimo: "", filiais: {} };
      if (l.data > o.ultimo) o.ultimo = l.data;
      o.filiais[l.filial] = (o.filiais[l.filial] ?? 0) + 1;
      por.set(l.colaborador_id, o);
    }
    return json({
      hoje,
      pessoas: cfg.colaboradores.map((c) => {
        const o = por.get(c.id);
        return { id: c.id, nome: c.nome, matricula: c.matricula || "", ultimo: o?.ultimo ?? null, filial: o ? Object.entries(o.filiais).sort((a, b) => b[1] - a[1])[0][0] : null };
      }).sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR")),
    });
  }

  // Um dia de uma das 4 semanas. Relê o cadastro (cfg é desta requisição) e troca
  // só esse dia: duas pessoas editando dias diferentes não se atropelam.
  if (path === "/api/cardapio-dia" && method === "POST") {
    if (!pode("cardapio")) return erro("Sem permissão para mudar o cardápio.", 403);
    const dia = String(body?.dia ?? "");
    if (!DIAS_SEMANA.includes(dia) || !cfg.cardapios.semanas.some((s) => s.id === body?.semana)) return erro("Escolha a semana e o dia.");
    const novo = { pratos: limpaLista(body?.pratos, 5), proteinas: limpaLista(body?.proteinas, 2), salada: String(body?.salada ?? "").trim() };
    return salvarCardapios(db, cfg, { semanas: cfg.cardapios.semanas.map((s) => (s.id === body?.semana ? { ...s, dias: { ...s.dias, [dia]: novo } } : s)) });
  }
  // Só numa data (marmitas_dia_excecao). Listas vazias = volta ao cardápio da semana.
  if (path === "/api/cardapio-data" && method === "POST") {
    if (!pode("cardapio")) return erro("Sem permissão para mudar o cardápio.", 403);
    if (!dataValida(body?.data)) return erro("Escolha a data.");
    const pratos = limpaLista(body?.pratos, 0), proteinas = limpaLista(body?.proteinas, 0);
    if (!body?.voltar && !pratos.length && !proteinas.length) return erro("Escreva pelo menos um prato.");
    if (body?.voltar && !(await lerExcecaoMarmita(db, body.data))) return json({ ok: true });
    const r = await salvarExcecaoMarmita(body.data, body?.voltar ? { pratos: [], proteinas: [], salada: "" } : { pratos, proteinas, salada: String(body?.salada ?? "") }, user.nome);
    return r.ok ? json({ ok: true }) : erro(r.mensagem, 409);
  }
  if (path === "/api/cardapio-data" && method === "GET") {
    const data = url.searchParams.get("data");
    if (!pode("cardapio") || !dataValida(data)) return erro("Escolha a data.");
    const r = await podeEditarMarmita(data);
    return json({ pode: r.ok, motivo: r.ok ? null : r.motivo });
  }
  // Qual das 4 semanas vale na segunda indicada (esta ou a próxima).
  if (path === "/api/semana" && method === "POST") {
    if (!pode("cardapio")) return erro("Sem permissão para mudar o cardápio.", 403);
    const esta = segundaDe(agoraBR().data), pedidas = (body?.semanas ?? {}) as Record<string, unknown>;
    const programacao: Record<string, string> = { ...(cfg.cardapios.programacao ?? {}) };
    for (const [inicio, id] of Object.entries(pedidas)) {
      if (![esta, addDias(esta, 7)].includes(inicio) || !cfg.cardapios.semanas.some((s) => s.id === id)) return erro("Escolha a semana.");
      programacao[inicio] = String(id);
    }
    return salvarCardapios(db, cfg, { programacao });
  }
  return null;
}
