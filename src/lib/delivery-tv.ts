// Painel do DELIVERY na TV da cozinha (pedido do Rafael, 27/11/2026, olhando a
// TV da Beeis): contador do turno (marmitas no almoço, pizzas à noite) com a
// meta, entrega × retirada, quantos em produção, maior tempo na cozinha,
// motoboys na rua, maior espera por motoboy e os ATRASADOS em destaque.
// Convênio (Kern) fica fora: é produção à parte, sai por etiqueta.
import { createAdminClient } from "@/lib/supabase/admin";
import { estadoDelivery, lerConfigHorarios } from "@/lib/delivery-horarios";
import { fechadosDoDelivery } from "@/lib/feriados-fechados";
import { lerMetaTv, metaDoDia } from "@/lib/meta-tv";
import { metaDoSalao, type LinhaMeta } from "@/lib/metas-salao";
import { buscarPorLotes } from "@/lib/supabase/todas";

export type PedidoTv = { numero: number | null; nome: string; itens: string; min: number; hora?: string; retirada?: boolean };
export type DeliveryTv = {
  ativo: boolean;
  // Na TV: "fixo" durante a janela de pedidos (11:15–13:20, 18:30–22:00),
  // "alterna" com o cardápio antes dela (ou depois, se sobrou pedido na
  // cozinha) e "nao" depois que fechou e não tem mais nada pra sair.
  modo: "fixo" | "alterna" | "nao";
  turno: "almoco" | "noite";
  rotulo: string;           // "marmitas" | "pizzas"
  contador: number;
  meta: number | null;
  /** Quando o contador passou da meta (null = ainda não). */
  metaBatidaEm?: string | null;
  /** Metas do turno: salão (buffet/rodízio) e delivery, com a hora em que bateu. */
  metas?: LinhaMeta[];
  /** Vídeo da comemoração da empresa (config.videoMeta), roda antes da animação. */
  videoMeta?: string | null;
  entrega: number;
  retirada: number;
  emProducao: number;
  maiorCozinha: PedidoTv | null;
  motoboysNaRua: number;
  pedidosNaRua: number;
  esperaMotoboy: PedidoTv | null;
  atrasados: PedidoTv[];
  proximos: PedidoTv[];   // ainda no prazo, na ordem de saída
};

const SP_MS = 3 * 3600 * 1000;
// Atrasado só DEPOIS do horário combinado (agendado ou previsão): marcar antes
// punha na lista pedido que estava no prazo (27/11/2026).
const ANTECEDENCIA_SAIDA_MIN = 0;
// Agendado conta "tempo na cozinha" a partir de 45 min antes do horário (a
// mesma meta do painel), não desde a hora em que imprimiu (10:30).
const PREPARO_AGENDADO_MIN = 45;

type Ped = {
  id: string; numero_turno: number | null; nome: string; tipo: string; status: string;
  agendado_para: string | null; previsao_em: string | null; preparo_em: string | null; pronto_em: string | null;
  entregador_id: string | null; comanda_id: string | null; criado_em: string;
};

const contarMarmitas = (nome: string) => (/duas\s+marmitas/i.test(nome) ? 2 : (nome.match(/marmita/gi) ?? []).length);

export async function deliveryTv(empresaId?: string | null, agora = Date.now()): Promise<DeliveryTv> {
  const admin = createAdminClient();
  const local = new Date(agora - SP_MS);
  // Madrugada (até as 6h) ainda é a noite de ontem: o banco grava o pedido
  // da noite com a data do dia em que ela começou (revisão 29/11/2026: depois
  // da meia-noite a TV virava "almoço" e os pedidos da noite sumiam).
  const h = local.getUTCHours();
  const hoje = (h < 6 ? new Date(local.getTime() - 86400000) : local).toISOString().slice(0, 10);
  const turno: "almoco" | "noite" = h >= 6 && h < 16 ? "almoco" : "noite";

  let qc = admin.from("delivery_config").select("config").limit(1);
  if (empresaId) qc = qc.eq("empresa_id", empresaId);
  const { data: cfg } = await qc.maybeSingle();
  const estado = estadoDelivery(lerConfigHorarios((cfg as { config?: unknown } | null)?.config), agora, await fechadosDoDelivery(admin, empresaId ?? null, agora));
  // Meta do dia da semana (vazio = padrão).
  const metaN = Number(metaDoDia(lerMetaTv((cfg as { config?: unknown } | null)?.config), new Date(`${hoje}T12:00:00Z`).getUTCDay(), turno) ?? NaN);

  let q = admin
    .from("delivery_pedidos")
    .select("id, numero_turno, nome, tipo, status, agendado_para, previsao_em, preparo_em, pronto_em, entregador_id, comanda_id, criado_em")
    .eq("turno_data", hoje)
    .ilike("turno", turno === "almoco" ? "almo%" : "noite%")
    .neq("status", "cancelado")
    .neq("origem", "convenio")
    .limit(400);
  if (empresaId) q = q.eq("empresa_id", empresaId);
  const { data } = await q;
  const peds = (data as Ped[] | null) ?? [];

  // Itens (pra contar e pra mostrar no atrasado).
  const comandas = peds.map((p) => p.comanda_id).filter(Boolean) as string[];
  const itensDe = new Map<string, { nome: string; qtd: number; pizza: boolean; itemId: string | null }[]>();
  if (comandas.length) {
    // Em lotes: a Supabase corta em 1000 linhas por busca (contador ficava baixo calado).
    const its = await buscarPorLotes<{ comanda_id: string; descricao: string; qtd: number; item_id: string | null }>(comandas, (lote) =>
      admin.from("pdv_comanda_itens").select("comanda_id, descricao, qtd, item_id").in("comanda_id", lote).limit(1000));
    for (const i of its) {
      const l = itensDe.get(i.comanda_id) ?? [];
      l.push({ nome: String(i.descricao || "").split("\n")[0].trim(), qtd: Number(i.qtd) || 0, pizza: i.item_id === null, itemId: i.item_id });
      itensDe.set(i.comanda_id, l);
    }
  }
  // Pizzas dentro dos combos (pedido do Rafael, 28/11/2026: conta o que a
  // cozinha montou): cada etapa de pizza do combo vale 1 se é uma pizza com
  // vários sabores (média) ou a quantidade fixa de pizzas (ex.: 5 minis).
  const pizzasNoCombo = new Map<string, number>();
  const idsItens = [...new Set([...itensDe.values()].flat().map((i) => i.itemId).filter(Boolean))] as string[];
  if (turno === "noite" && idsItens.length) {
    const { data: gs } = await admin.from("pdv_item_grupos").select("item_id, min, max, media, tamanho_id").in("item_id", idsItens).not("tamanho_id", "is", null);
    for (const g of (gs as { item_id: string; min: number; max: number; media: boolean }[] | null) ?? []) {
      pizzasNoCombo.set(g.item_id, (pizzasNoCombo.get(g.item_id) ?? 0) + (g.media ? 1 : Math.max(1, Number(g.min) || Number(g.max) || 1)));
    }
  }
  const pizzasDo = (i: { pizza: boolean; itemId: string | null }) => (i.pizza ? 1 : pizzasNoCombo.get(i.itemId ?? "") ?? 0);
  let contador = 0;
  // Hora em que a meta foi batida: o pedido que fez a conta passar da meta
  // (a TV comemora em tela cheia logo depois — 28/11/2026).
  const metaOk = Number.isFinite(metaN) && metaN > 0 ? Math.round(metaN) : null;
  let metaBatidaEm: string | null = null;
  for (const p of [...peds].sort((a, b) => a.criado_em.localeCompare(b.criado_em))) {
    for (const i of itensDe.get(p.comanda_id ?? "") ?? []) {
      contador += turno === "almoco" ? contarMarmitas(i.nome) * i.qtd : pizzasDo(i) * i.qtd;
    }
    if (metaOk && !metaBatidaEm && contador >= metaOk) metaBatidaEm = p.criado_em;
  }
  const resumoItens = (p: Ped) => {
    const l = itensDe.get(p.comanda_id ?? "") ?? [];
    const principais = l.filter((i) => (turno === "almoco" ? contarMarmitas(i.nome) > 0 : pizzasDo(i) > 0));
    return (principais.length ? principais : l).map((i) => `${Number.isInteger(i.qtd) && i.qtd > 1 ? `${i.qtd}× ` : ""}${i.nome}`).join(", ");
  };
  const minDesde = (iso: string) => Math.max(0, Math.floor((agora - Date.parse(iso)) / 60000));
  const tv = (p: Ped, min: number): PedidoTv => ({ numero: p.numero_turno, nome: p.nome, itens: resumoItens(p), min });

  const emPreparo = peds.filter((p) => p.status === "em_preparo");
  const inicioCozinha = (p: Ped) => {
    const prep = p.preparo_em ? Date.parse(p.preparo_em) : agora;
    return p.agendado_para ? Math.max(prep, Date.parse(p.agendado_para) - PREPARO_AGENDADO_MIN * 60000) : prep;
  };
  const maior = emPreparo.filter((p) => p.preparo_em && inicioCozinha(p) <= agora).sort((a, b) => inicioCozinha(a) - inicioCozinha(b))[0];
  const prontos = peds.filter((p) => p.status === "pronto" && p.tipo === "entrega" && p.pronto_em).sort((a, b) => Date.parse(a.pronto_em!) - Date.parse(b.pronto_em!));
  const naRua = peds.filter((p) => p.status === "saiu");

  const atrasados: PedidoTv[] = [];
  const proximos: (PedidoTv & { t: number })[] = [];
  const hhmm = (ms: number) => new Date(ms).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });
  for (const p of peds) {
    if (!["aceito", "em_preparo", "pronto"].includes(p.status)) continue;
    if (p.tipo === "retirada" && p.status === "pronto") continue; // pronto no balcão: é com o cliente
    const alvo = p.agendado_para ?? p.previsao_em;
    if (!alvo) continue;
    const limite = Date.parse(alvo) - (p.tipo === "entrega" ? ANTECEDENCIA_SAIDA_MIN * 60000 : 0);
    if (agora > limite) atrasados.push(tv(p, Math.floor((agora - limite) / 60000)));
    else proximos.push({ ...tv(p, 0), hora: hhmm(limite), retirada: p.tipo === "retirada", t: limite });
  }
  proximos.sort((a, b) => a.t - b.t);
  atrasados.sort((a, b) => b.min - a.min);

  const naCozinha = peds.some((p) => ["aceito", "em_preparo", "pronto"].includes(p.status));
  const modo: DeliveryTv["modo"] = peds.length === 0 ? "nao" : estado.livre ? "fixo" : estado.agendamentoAberto || naCozinha ? "alterna" : "nao";
  // Metas do turno (salão + delivery): o mural mostra e a TV comemora cada uma.
  const salao = await metaDoSalao(admin, empresaId ?? null, (cfg as { config?: unknown } | null)?.config, agora).catch(() => null);
  const metas: LinhaMeta[] = [
    ...(salao ? [salao] : []),
    { chave: turno, rotulo: turno === "almoco" ? "marmitas no delivery" : "pizzas no delivery", contador, meta: metaOk, batidaEm: metaBatidaEm },
  ];
  return {
    metas,
    ativo: peds.length > 0,
    modo,
    turno,
    rotulo: turno === "almoco" ? "marmitas" : "pizzas",
    contador,
    meta: metaOk,
    metaBatidaEm,
    videoMeta: (() => { const v = ((cfg as { config?: { videoMeta?: unknown } } | null)?.config?.videoMeta); return typeof v === "string" && /^https:\/\//.test(v) ? v : null; })(),
    entrega: peds.filter((p) => p.tipo === "entrega").length,
    retirada: peds.filter((p) => p.tipo === "retirada").length,
    emProducao: emPreparo.length,
    maiorCozinha: maior ? tv(maior, Math.max(0, Math.floor((agora - inicioCozinha(maior)) / 60000))) : null,
    motoboysNaRua: new Set(naRua.map((p) => p.entregador_id ?? `sem:${p.id}`)).size,
    pedidosNaRua: naRua.length,
    esperaMotoboy: prontos[0] ? tv(prontos[0], minDesde(prontos[0].pronto_em!)) : null,
    atrasados,
    proximos: proximos.slice(0, 8).map((p) => ({ numero: p.numero, nome: p.nome, itens: p.itens, min: p.min, hora: p.hora, retirada: p.retirada })),
  };
}
