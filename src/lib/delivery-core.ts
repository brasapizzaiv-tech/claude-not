// Núcleo do pedido de delivery — usado pelo painel (atendente logado) e pelo
// app público do cliente (/pedir, via admin client). Todo preço é resolvido
// AQUI no servidor; o navegador só manda ids.
import type { SupabaseClient } from "@supabase/supabase-js";
import { dividir } from "@/lib/pagamento-dividido";
import { geocodificarDetalhado, distanciaKm, temChaveMapa } from "@/lib/geo";
import { createAdminClient } from "@/lib/supabase/admin";
import { areaDoPonto, aplicarPromoTele, lerModoTaxa, promosPossiveisHoje, type AreaEntrega, type PromoTele } from "@/lib/delivery-areas";
import { cidadePrincipal, lerCidades } from "@/lib/delivery-cidades";
import { nomesDosSabores } from "@/lib/pizza-sabores";
import { bordaNoTamanho } from "@/lib/pizza-borda";
import { fmtKg } from "@/lib/peso-kg";
import { precoComEtapas, problemaDasEscolhas } from "@/lib/combo-preco";
import { moedaBR } from "@/lib/format";
import { lerTempos, tempoDoTipo } from "@/lib/delivery-tempos";
import { registrarErro } from "@/lib/saude";

// Aceita tanto o client do servidor (cookies/RLS) quanto o admin client.
// Tipagem estrutural mínima pra os dois passarem.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Db = SupabaseClient<any, any, any>;

export type LinhaPedido =
  | { kind: "item"; itemId: string; qtd: number; obs?: string }
  | { kind: "pizza"; tamanhoId: string; saborIds: string[]; bordaId: string | null; qtd: number; obs?: string }
  | { kind: "combo"; itemId: string; opcaoIds: string[]; qtd: number; obs?: string };

export type DadosPedidoDelivery = {
  clienteId?: string | null;
  nome: string;
  telefone: string;
  tipo: "entrega" | "retirada";
  endereco?: {
    logradouro?: string; numero?: string; complemento?: string; bairro?: string;
    cidade?: string; referencia?: string; cep?: string;
  };
  distanciaKm?: number | null;
  lat?: number | null;
  lng?: number | null;
  taxaEntrega: number;
  desconto: number;
  descontoMotivo?: string;
  formaPagamento: string;
  trocoPara?: number | null;
  origem: "app" | "whatsapp" | "instagram" | "telefone" | "balcao" | "convenio";
  observacao?: string;
  itens: LinhaPedido[];
  agendadoPara?: string | null; // ISO — pedido pra um horário marcado (senão é pra agora)
  areaId?: string | null;       // área de entrega em que o endereço caiu
  areaNome?: string | null;
  /** Pagamento dividido combinado (painel): o valor na forma principal e a 2ª forma (fica com o resto). */
  divisao?: { forma2: string; valor1: number } | null;
  /** Cupom com código (ex.: Juntos Sicredi) digitado no app: paga esse valor do
   *  pedido; o resto fica na formaPagamento. Cobrindo tudo, vira a forma do pedido. */
  vale?: { forma: string; valor: number; codigo: string } | null;
};

// O Pix pago no app (lib/delivery-pix.ts usa o mesmo nome pra achar os pedidos).
const PIX_DO_APP = "Pix online";

// combo/promo: pro cashback poder deixar de fora combos e itens em promoção.
type Linha = { descricao: string; qtd: number; preco: number; itemId: string | null; combo?: boolean; promo?: boolean; saborSemPreco?: boolean };

const r2 = (n: number) => Math.round(n * 100) / 100;

// Preço de venda: promoção ativa (promo_preco > 0) substitui o preço normal.
const precoVenda = (p: { preco?: number | null; promo_preco?: number | null } | null) => { const promo = Number(p?.promo_preco ?? 0); return promo > 0 ? promo : Number(p?.preco ?? 0); };

async function resolverPizza(db: Db, tamanhoId: string, saborIds: string[], bordaId: string | null): Promise<Linha | null> {
  if (!tamanhoId || saborIds.length === 0) return null;
  const [{ data: tam }, { data: sabPrecos }, { data: sabores }] = await Promise.all([
    db.from("pdv_pizza_tamanhos").select("nome, max_sabores").eq("id", tamanhoId).single(),
    db.from("pdv_pizza_sabor_precos").select("sabor_id, preco").eq("tamanho_id", tamanhoId).in("sabor_id", saborIds),
    db.from("pdv_pizza_sabores").select("id, nome").in("id", saborIds),
  ]);
  if (!tam) return null;
  const ids = saborIds.slice(0, tam.max_sabores);
  const precoDe = new Map((sabPrecos ?? []).map((p: { sabor_id: string; preco: number }) => [p.sabor_id, Number(p.preco)]));
  const nomeDe = new Map((sabores ?? []).map((s: { id: string; nome: string }) => [s.id, s.nome]));
  const usados = ids.filter((id) => precoDe.has(id));
  if (usados.length === 0) return null;
  const media = usados.reduce((s, id) => s + (precoDe.get(id) || 0), 0) / usados.length;
  let bordaNome = "", bordaPreco = 0;
  if (bordaId) {
    // Borda sem preço neste tamanho não é vendida nele: a pizza sai sem borda.
    const b = await bordaNoTamanho(db, bordaId, tamanhoId);
    if (b) { bordaNome = b.nome; bordaPreco = b.preco; }
  }
  const preco = r2(media + bordaPreco);
  const nomes = nomesDosSabores(usados, (id) => nomeDe.get(id) || "?");
  // DEL-07: sabor sem preço neste tamanho saía da pizza calado (o garçom segue assim; o delivery recusa).
  return { descricao: `${tam.nome} — ${nomes}` + (bordaNome ? ` · borda ${bordaNome}` : ""), qtd: 1, preco, itemId: null, saborSemPreco: usados.length < ids.length };
}

// Item com etapas: combo do delivery ou marmita com complementos (migration
// 0263). Preço = item + etapas (src/lib/combo-preco.ts): etapa comum soma,
// etapa de pizza cobra a média dos sabores. Confere mínimo/máximo/repetição.
// No combo a cozinha recebe uma linha por etapa ("Grande: Calabresa / Brasa");
// nos complementos, uma linha por opção, como sempre foi.
export async function resolverCombo(db: Db, itemId: string, opcaoIds: string[], faltou?: string[]): Promise<Linha | null> {
  const { data: item } = await db.from("pdv_itens").select("nome, preco, promo_preco, combo").eq("id", itemId).single();
  if (!item) return null;
  const ehCombo = !!(item as { combo?: boolean }).combo;
  const { data: gs } = await db.from("pdv_item_grupos").select("id, nome, min, max, permite_repetir, media, ordem, pdv_pizza_tamanhos(nome)").eq("item_id", itemId).order("ordem");
  type G = { id: string; nome: string; min: number; max: number; permite_repetir: boolean; media: boolean; pdv_pizza_tamanhos: { nome: string } | { nome: string }[] | null };
  const grupos = (gs as G[] | null) ?? [];
  const ops = opcaoIds.length && grupos.length
    ? (((await db.from("pdv_item_opcoes").select("id, grupo_id, nome, preco").in("id", [...new Set(opcaoIds)]).in("grupo_id", grupos.map((g) => g.id)).eq("ativo", true)).data) as { id: string; grupo_id: string; nome: string; preco: number }[] | null) ?? []
    : [];
  const opDe = new Map(ops.map((o) => [o.id, o]));
  // Escolha que saiu do cardápio depois que o cliente abriu o app (as opções da
  // marmita seguem o cardápio do dia): antes sumia calada e a marmita ia pra
  // cozinha faltando prato (pedido nº 8 de 28/11/2026). Quem pede `faltou`
  // (delivery) recebe os nomes e o pedido volta pro cliente escolher de novo.
  if (faltou) {
    const sumiram = [...new Set(opcaoIds)].filter((id) => !opDe.has(id));
    if (sumiram.length) {
      const { data: nomes } = await db.from("pdv_item_opcoes").select("nome").in("id", sumiram);
      faltou.push(...(((nomes as { nome: string }[] | null) ?? []).map((n) => n.nome)), ...(nomes?.length ? [] : ["uma opção"]));
      return null;
    }
  }
  const porGrupo: Record<string, string[]> = {};
  for (const id of opcaoIds) { const o = opDe.get(id); if (o) (porGrupo[o.grupo_id] ??= []).push(id); }
  if (problemaDasEscolhas(grupos, porGrupo)) return null;
  const preco = precoComEtapas(precoVenda(item), grupos, Object.fromEntries(Object.entries(porGrupo).map(([g, ids]) => [g, ids.map((id) => Number(opDe.get(id)!.preco))])));
  const linhas: string[] = [];
  for (const g of grupos) {
    const ids = porGrupo[g.id] ?? [];
    if (ids.length === 0) continue;
    // Complementos (marmita): o nome da etapa vira um título na comanda
    // ("» Carne", "» Salada") pra cozinha separar (27/11/2026).
    // Combo: a pizza (etapa de média) continua numa linha "Grande: A / B";
    // as outras etapas (marmita do combo, bebida) viram título + uma linha por
    // escolha, igual à marmita avulsa (o combo saía embolado — 27/11/2026).
    if (!ehCombo || !g.media) linhas.push(`» ${tituloDaEtapa(g.nome)}`);
    if (ehCombo && g.media) {
      const tam = Array.isArray(g.pdv_pizza_tamanhos) ? g.pdv_pizza_tamanhos[0] : g.pdv_pizza_tamanhos;
      const nomes = nomesDosSabores(ids, (id) => opDe.get(id)?.nome ?? "?");
      linhas.push(`${tam?.nome ?? g.nome}: ${nomes}`);
    } else {
      const cont = new Map<string, number>();
      for (const id of ids) cont.set(id, (cont.get(id) || 0) + 1);
      for (const [id, n] of cont) { const o = opDe.get(id)!; const p = Number(o.preco); linhas.push(`${n > 1 ? `${n}× ` : ""}${o.nome}${p > 0 ? ` (+${p})` : ""}`); }
    }
  }
  const descricao = linhas.length ? `${item.nome}\n${linhas.map((n) => (n.startsWith("» ") ? n : `- ${n}`)).join("\n")}` : item.nome;
  // combo = só o que é COMBO no cardápio: marmita avulsa também passa por aqui
  // (tem etapas) e ficava sem cashback ("Combos ficam de fora") — 05/12/2026.
  return { descricao, qtd: 1, preco, itemId, combo: !!(item as { combo?: boolean | null }).combo, promo: Number(item.promo_preco ?? 0) > 0 };
}

// "Escolhas seus pratos quentes" → "Pratos quentes"; "Deseja salada?" → "Salada".
export function tituloDaEtapa(nome: string): string {
  // "1ª Marmita do Dia: Escolhas seus pratos quentes" → "1ª Marmita do Dia · Pratos quentes"
  const dois = nome.split(/:\s*/);
  if (dois.length > 1 && dois[0].trim() && dois.slice(1).join(":").trim()) return `${dois[0].trim()} · ${tituloDaEtapa(dois.slice(1).join(": "))}`;
  const t = nome
    .replace(/^\s*(selecione|escolha|escolhas|escolher)\s+(a\s+sua|o\s+seu|as\s+suas|os\s+seus|seus|suas|sua|seu|a|o)?\s*/i, "")
    .replace(/^\s*deseja\s+/i, "")
    .replace(/[\s?.:!]+$/, "")
    .trim() || nome.trim();
  return t.charAt(0).toUpperCase() + t.slice(1);
}

// "2× Guaraná / Coca" (uma etapa de lista no combo).
function contarNomes(ids: string[], nomeDe: (id: string) => string) {
  const cont = new Map<string, number>();
  for (const id of ids) cont.set(id, (cont.get(id) || 0) + 1);
  return [...cont].map(([id, n]) => `${n > 1 ? `${n}× ` : ""}${nomeDe(id)}`).join(" / ");
}

// Áreas ativas e promoções ativas (carregadas juntas; poucas linhas).
export async function areasEPromos(db: Db) {
  const [{ data: areas }, { data: promos }] = await Promise.all([
    db.from("delivery_areas").select("id, nome, cor, valor, taxa_motoboy, tempo_min, poligono, ativo").eq("ativo", true).order("ordem"),
    db.from("delivery_promocoes_tele").select("id, nome, tipo, valor, area_ids, pedido_minimo, dias, hora_ini, hora_fim, validade, ativo").eq("ativo", true),
  ]);
  return {
    areas: ((areas as unknown as AreaEntrega[]) ?? []).map((a) => ({ ...a, valor: Number(a.valor) })),
    promos: ((promos as unknown as PromoTele[]) ?? []).map((p) => ({ ...p, valor: Number(p.valor), pedido_minimo: p.pedido_minimo != null ? Number(p.pedido_minimo) : null })),
  };
}

// Taxa de entrega: por ÁREA desenhada no mapa (fora de todas = não
// entregamos) OU pela distância até o restaurante, conforme o que o
// restaurante escolheu na Config (lerModoTaxa) — nunca os dois misturados.
// Devolve também a promoção que pode valer hoje.
export async function calcularTaxaEntrega(db: Db, endereco: {
  logradouro?: string; numero?: string; bairro?: string; cidade?: string; cep?: string;
}) {
  const { data: cfg } = await db
    .from("delivery_config")
    .select("origem_lat, origem_lng, taxa_base, preco_km, raio_max_km, config")
    .maybeSingle();
  const c = cfg as { origem_lat?: number; origem_lng?: number; taxa_base?: number; preco_km?: number; raio_max_km?: number; config?: unknown } | null;
  const { areas, promos } = await areasEPromos(db);
  const modo = lerModoTaxa(c?.config, areas.length > 0);
  // Por área não precisa do ponto do restaurante; pela distância, sim.
  if (modo === "distancia" && (c?.origem_lat == null || c?.origem_lng == null)) {
    return { ok: false as const, mensagem: "Configure o endereço do restaurante em Delivery → Config." };
  }
  if (modo === "area" && areas.length === 0) {
    return { ok: false as const, mensagem: "A entrega está por área, mas nenhuma área foi desenhada ainda (Delivery → Áreas de entrega)." };
  }
  const partes = [endereco.logradouro, endereco.numero, endereco.bairro, (endereco.cidade || "").trim() || cidadePrincipal(lerCidades(c?.config)), "RS", endereco.cep]
    .map((x) => (x || "").trim()).filter(Boolean);
  // CRN-02: endereço já calculado não vai de novo ao Google (cada chamada é paga).
  const chave = partes.join(", ").toLowerCase().replace(/\s+/g, " ").slice(0, 300);
  const cacheDb = createAdminClient();
  const { data: emCache } = await cacheDb.from("geo_cache").select("lat, lng").eq("endereco", chave).maybeSingle();
  const geo: Awaited<ReturnType<typeof geocodificarDetalhado>> = emCache
    ? { ok: true, coord: { lat: Number((emCache as { lat: number }).lat), lng: Number((emCache as { lng: number }).lng) } }
    : await geocodificarDetalhado(partes.join(", "));
  if (geo.ok && !emCache) await cacheDb.from("geo_cache").upsert({ endereco: chave, lat: geo.coord.lat, lng: geo.coord.lng });
  if (!geo.ok) {
    return {
      ok: false as const,
      mensagem: geo.motivo === "falhou"
        ? "O mapa não respondeu agora. Tente de novo em alguns segundos."
        : "Não encontrei esse endereço no mapa. Confira a rua/número.",
    };
  }
  const destino = geo.coord;

  if (modo === "area") {
    const area = areaDoPonto(areas, destino.lat, destino.lng);
    if (!area) {
      return { ok: true as const, distanciaKm: null, taxa: 0, foraDeArea: true, lat: destino.lat, lng: destino.lng, aproximado: !temChaveMapa(), areaId: null, areaNome: null, tempoMin: null, promosHoje: [] as PromoTele[] };
    }
    return {
      ok: true as const, distanciaKm: null, taxa: r2(area.valor), foraDeArea: false,
      lat: destino.lat, lng: destino.lng, aproximado: !temChaveMapa(),
      areaId: area.id, areaNome: area.nome, tempoMin: area.tempo_min,
      promosHoje: promosPossiveisHoje(promos, area.id, Date.now()),
    };
  }

  const km = await distanciaKm({ lat: Number(c!.origem_lat), lng: Number(c!.origem_lng) }, destino);
  if (km == null) return { ok: false as const, mensagem: "Não consegui medir a distância." };

  const taxa = r2(Number(c!.taxa_base ?? 0) + Number(c!.preco_km ?? 0) * km);
  const raio = Number(c!.raio_max_km ?? 0);
  return {
    ok: true as const,
    distanciaKm: km, taxa,
    foraDeArea: raio > 0 && km > raio,
    lat: destino.lat, lng: destino.lng,
    aproximado: !temChaveMapa(),
    areaId: null, areaNome: null, tempoMin: null,
    promosHoje: promosPossiveisHoje(promos, null, Date.now()),
  };
}

/** O pedido está gravado, mas não entrou na fila da impressora (diferente de 0:
 *  nenhuma impressora recebe aquilo). Quem tem tela avisa; sempre vai pra Saúde. */
export const FILA_FALHOU = -1;
export const AVISO_SEM_PAPEL = "O pedido está salvo, mas não foi para a impressora. Abra o pedido e toque em Reimprimir.";

async function filaFalhou(erro: unknown, contexto: Record<string, unknown>) {
  await registrarErro("impressao:fila", erro, contexto);
  return FILA_FALHOU;
}

// Enfileira a comanda de um lançamento nas impressoras de cozinha (vias por produto).
// temPizza: o lançamento tem pizza montada (item_id nulo) → vai também pra
// impressora marcada "recebe pizzas".
export async function enfileirarCozinha(db: Db, lancamentoId: string, itemIds: string[], temPizza = false) {
  const { data: cozinhas, error } = await db
    .from("impressoras").select("id, comanda_produtos, recebe_pizzas").eq("ativo", true).eq("recebe_comandas", true);
  if (error) return filaFalhou(error, { lancamentoId });
  const jobs = ((cozinhas as { id: string; comanda_produtos: string[] | null; recebe_pizzas: boolean | null }[]) ?? [])
    .filter((im) => im.comanda_produtos === null || itemIds.some((id) => im.comanda_produtos!.includes(id)) || (temPizza && !!im.recebe_pizzas))
    .map((im) => ({ tipo: "comanda", ref_id: lancamentoId, impressora_id: im.id }));
  if (jobs.length > 0) {
    // Sem repetir sozinho: se a resposta só se perdeu, sairia papel em dobro na cozinha.
    const { error: naoFoi } = await db.from("impressao_fila").insert(jobs);
    if (naoFoi) return filaFalhou(naoFoi, { lancamentoId });
  }
  return jobs.length;
}

// Quais itens alguma impressora da cozinha recebe (mesma regra do enfileirarCozinha).
// Bebida que ninguém imprime não conta como "ainda não foi para a cozinha".
export async function itensDaCozinha<T extends { item_id: string | null }>(db: Db, itens: T[]): Promise<T[]> {
  if (itens.length === 0) return [];
  const vai = await regraDaCozinha(db);
  return itens.filter((i) => vai(i.item_id));
}

/** A mesma regra pronta para perguntar item por item (null = pizza montada). */
export async function regraDaCozinha(db: Db): Promise<(itemId: string | null) => boolean> {
  const { data } = await db.from("impressoras").select("comanda_produtos, recebe_pizzas").eq("ativo", true).eq("recebe_comandas", true);
  const cozinhas = (data as { comanda_produtos: string[] | null; recebe_pizzas: boolean | null }[] | null) ?? [];
  return (itemId) => cozinhas.some((im) => im.comanda_produtos === null || (itemId ? im.comanda_produtos.includes(itemId) : !!im.recebe_pizzas));
}

// Reimprime (ou imprime pela 1ª vez) a comanda de um pedido já criado.
// qual: "cozinha" (comanda), "entrega" (via do caixa) ou "ambas" (padrão).
export async function imprimirComandaDoPedido(db: Db, pedidoId: string, qual: "cozinha" | "entrega" | "ambas" = "ambas") {
  const { data: ped, error: e1 } = await db.from("delivery_pedidos").select("comanda_id").eq("id", pedidoId).single();
  if (e1) return filaFalhou(e1, { pedidoId });
  const comandaId = (ped as { comanda_id: string | null } | null)?.comanda_id;
  if (!comandaId) return 0;
  const { data: item, error: e2 } = await db
    .from("pdv_comanda_itens").select("lancamento_id").eq("comanda_id", comandaId).order("criado_em").limit(1).maybeSingle();
  if (e2) return filaFalhou(e2, { pedidoId });
  const lanc = (item as { lancamento_id: string | null } | null)?.lancamento_id;
  if (!lanc) return 0;
  const n = qual === "entrega" ? 0 : await enfileirarLancamento(db, lanc);
  if (qual === "cozinha") return n;
  // Via de entrega no caixa (impressora da NFC-e): cliente, endereço, valores
  // e o QR do motoboy — a comanda da cozinha não leva mais o QR (27/11/2026).
  const { data: caixas, error: e3 } = await db.from("impressoras").select("id").eq("ativo", true).eq("recebe_nfce", true).eq("recebe_comandas", false);
  if (e3) return filaFalhou(e3, { pedidoId });
  const vias = ((caixas as { id: string }[] | null) ?? []).map((im) => ({ tipo: "comanda", ref_id: lanc, impressora_id: im.id }));
  if (vias.length) {
    const { error: e4 } = await db.from("impressao_fila").insert(vias);
    if (e4) return filaFalhou(e4, { pedidoId });
  }
  return n < 0 ? n : n + vias.length;
}

// Manda (de novo) um pedido pra cozinha: cada impressora recebe só o que é
// dela (produtos marcados, pizzas). Devolve quantas vias entraram na fila.
export async function enfileirarLancamento(db: Db, lanc: string) {
  const { data: itens, error } = await db.from("pdv_comanda_itens").select("item_id").eq("lancamento_id", lanc);
  if (error) return filaFalhou(error, { lancamentoId: lanc });
  const todos = (itens ?? []) as { item_id: string | null }[];
  if (todos.length === 0) return 0;
  const itemIds = todos.map((i) => i.item_id).filter(Boolean) as string[];
  return enfileirarCozinha(db, lanc, itemIds, todos.some((i) => i.item_id === null));
}

// "Reimprimir na cozinha" (garçom e comanda do caixa). Item lançado pela tela
// da comanda no caixa não tem lançamento (nunca foi pra cozinha): ganha um
// agora, juntando os soltos daquela comanda que são da cozinha, e vai.
export async function reimprimirNaCozinha(db: Db, comandaId: string, lancamentoId: string | null) {
  let lanc = lancamentoId;
  if (!lanc) {
    const { data: soltos } = await db.from("pdv_comanda_itens").select("id, item_id").eq("comanda_id", comandaId).is("lancamento_id", null);
    if (!soltos?.length) return { ok: false as const, mensagem: "Nada pra mandar pra cozinha." };
    // Só o que alguma impressora recebe. A cerveja lançada junto fica como está:
    // marcada com o pedido, a tela diria que ela está "na cozinha" (26/12/2026).
    const ids = (await itensDaCozinha(db, soltos as { id: string; item_id: string | null }[])).map((x) => x.id);
    if (ids.length === 0) return { ok: false as const, mensagem: "Nenhuma impressora da cozinha recebe esses itens (confira em Impressoras)." };
    lanc = crypto.randomUUID();
    // Só os que continuam soltos: dois cliques juntos não mandam o mesmo item duas vezes.
    const { data: juntou, error } = await db.from("pdv_comanda_itens").update({ lancamento_id: lanc }).in("id", ids).is("lancamento_id", null).select("id");
    if (error) return { ok: false as const, mensagem: "Não consegui mandar para a cozinha. Confira a internet e tente de novo." };
    if (!juntou?.length) return { ok: false as const, mensagem: "Esses itens já foram mandados para a cozinha." };
  } else {
    const { data: dono } = await db.from("pdv_comanda_itens").select("id").eq("lancamento_id", lanc).eq("comanda_id", comandaId).limit(1).maybeSingle();
    if (!dono) return { ok: false as const, mensagem: "Esse pedido não é desta comanda." };
  }
  const vias = await enfileirarLancamento(db, lanc);
  if (vias < 0) {
    // Não foi: o item volta a ficar "ainda não foi para a cozinha", como estava.
    if (!lancamentoId) await db.from("pdv_comanda_itens").update({ lancamento_id: null }).eq("lancamento_id", lanc);
    return { ok: false as const, mensagem: "Não consegui mandar para a impressora. Confira a internet e tente de novo." };
  }
  if (vias === 0) return { ok: false as const, mensagem: "Nenhuma impressora da cozinha recebe esses itens (confira em Impressoras)." };
  return { ok: true as const, vias };
}

// Resolve as linhas do pedido (item simples / pizza / combo) com preço do
// servidor e observação por item. Usado pelo delivery E pelo garçom.
// DEL-07: `falhas` (opcional) recebe o que não deu pra montar — o delivery
// recusa o pedido dizendo o quê; o garçom continua só pulando.
export async function resolverLinhas(db: Db, itens: LinhaPedido[], falhas?: string[]): Promise<Linha[]> {
  const linhas: Linha[] = [];
  for (const it of itens) {
    const q = Math.max(1, Math.round(Number((it as { qtd?: number }).qtd) || 1));
    const obsItem = ((it as { obs?: string }).obs || "").trim().slice(0, 200);
    const comObs = (l: Linha): Linha => (obsItem ? { ...l, descricao: `${l.descricao}\nObs: ${obsItem}` } : l);
    if (it.kind === "item") {
      const { data: prod } = await db.from("pdv_itens").select("nome, preco, promo_preco, por_kg").eq("id", it.itemId).maybeSingle();
      if (!prod) { falhas?.push("um item que saiu do cardápio"); continue; }
      // Vendido por kg (migration 0259): a quantidade é o peso (0,452) e a descrição leva os kg.
      const porKg = !!(prod as { por_kg?: boolean }).por_kg;
      const kg = porKg ? Math.round(Math.min(20, Math.max(0, Number((it as { qtd?: number }).qtd) || 0)) * 1000) / 1000 : 0;
      if (porKg && kg <= 0) { falhas?.push(`"${(prod as { nome: string }).nome}" (falta o peso)`); continue; }
      const nome = (prod as { nome: string }).nome;
      linhas.push(comObs({ descricao: porKg ? `${nome} (${fmtKg(kg)})` : nome, qtd: porKg ? kg : q, preco: r2(precoVenda(prod as { preco?: number; promo_preco?: number })), itemId: it.itemId, promo: Number((prod as { promo_preco?: number | null }).promo_preco ?? 0) > 0 }));
    } else if (it.kind === "pizza") {
      const l = await resolverPizza(db, it.tamanhoId, it.saborIds, it.bordaId);
      if (!l || l.saborSemPreco) falhas?.push(l ? `a pizza "${l.descricao}" (um sabor não tem preço nesse tamanho)` : "uma pizza (tamanho ou sabores mudaram)");
      if (l) { const { saborSemPreco: _s, ...semMarca } = l; void _s; linhas.push(comObs({ ...semMarca, qtd: q })); }
    } else {
      // Delivery (falhas) não aceita escolha que saiu do cardápio: avisa qual.
      const faltou: string[] | undefined = falhas ? [] : undefined;
      const l = await resolverCombo(db, it.itemId, it.opcaoIds, faltou);
      if (!l && faltou?.length) {
        const { data: prod } = await db.from("pdv_itens").select("nome").eq("id", it.itemId).maybeSingle();
        falhas?.push(`"${(prod as { nome?: string } | null)?.nome ?? "item"}" (${faltou.join(", ")} acabou agora)`);
      } else if (!l) falhas?.push("um combo (as escolhas mudaram ou não fecham)");
      if (l) linhas.push(comObs({ ...l, qtd: q }));
    }
  }
  return linhas;
}

// Cria o pedido: comanda + itens (mesmo lançamento) + registro do delivery.
// status "aceito" (painel) imprime na hora; "pendente" (app do cliente) só
// imprime quando o restaurante aceitar.
export async function criarPedidoDeliveryCore(
  db: Db,
  d: DadosPedidoDelivery,
  opts: {
    status: "pendente" | "aceito";
    atendenteId: string | null;
    criadoPor: string | null;
    // Cupom já validado (ativo/validade/usos) — o desconto é calculado AQUI,
    // sobre o subtotal real resolvido no servidor.
    cupom?: { codigo: string; tipo: "percent" | "valor"; valor: number; minimo: number | null } | null;
    // Pedido mínimo (R$, sem a taxa) — conferido sobre o subtotal REAL.
    pedidoMinimo?: number;
    // De qual restaurante é este pedido. Obrigatório quando quem chama usa a
    // chave administrativa (o cardápio público), porque aí as regras do banco
    // não filtram nada. Do painel pode vir vazio: o banco já filtra.
    empresaId?: string | null;
    // Cliente quer usar o saldo de cashback neste pedido (só o app, por ora).
    usarCashback?: boolean;
  },
) {
  const empresaId = opts.empresaId ?? null;
  const validos = (d.itens ?? []).filter((i) => Math.round(Number((i as { qtd?: number }).qtd) || 1) > 0);
  if (validos.length === 0) return { ok: false as const, mensagem: "Pedido sem itens." };
  if (!d.nome.trim()) return { ok: false as const, mensagem: "Informe o nome do cliente." };

  const falhas: string[] = [];
  const linhas = await resolverLinhas(db, validos, falhas);
  if (falhas.length) return { ok: false as const, mensagem: `Não consegui montar ${falhas.join(", ")}. Tire do carrinho e escolha de novo.` };
  if (linhas.length === 0) return { ok: false as const, mensagem: "Não consegui montar os itens." };
  if (opts.pedidoMinimo && opts.pedidoMinimo > 0) {
    const sub = r2(linhas.reduce((s, l) => s + l.preco * l.qtd, 0));
    if (sub < opts.pedidoMinimo) {
      return { ok: false as const, mensagem: `O pedido mínimo é ${moedaBR(opts.pedidoMinimo)} (sem contar a entrega). Faltam ${moedaBR(opts.pedidoMinimo - sub)}.` };
    }
  }

  // Desconto do cupom sobre o subtotal REAL (resolvido acima). O desconto
  // digitado fica entre 0 e o subtotal (SEC-11: antes dava total negativo).
  const subtotalReal = r2(linhas.reduce((s, l) => s + l.preco * l.qtd, 0));
  let desconto = r2(Math.min(subtotalReal, Math.max(0, Number(d.desconto) || 0)));
  let descontoMotivo = (d.descontoMotivo || "").trim() || null;
  if (opts.cupom) {
    const subtotal = r2(linhas.reduce((s, l) => s + l.preco * l.qtd, 0));
    if (opts.cupom.minimo != null && subtotal < Number(opts.cupom.minimo)) {
      return { ok: false as const, mensagem: `O cupom ${opts.cupom.codigo} vale só pra pedidos a partir de ${moedaBR(Number(opts.cupom.minimo))}.` };
    }
    const valorCupom = opts.cupom.tipo === "percent"
      ? r2(subtotal * Number(opts.cupom.valor) / 100)
      : Math.min(subtotal, r2(Number(opts.cupom.valor)));
    desconto = r2(Math.min(subtotalReal, desconto + valorCupom));
    descontoMotivo = [descontoMotivo, `Cupom ${opts.cupom.codigo}`].filter(Boolean).join(" · ");
  }

  // Promoção da tele (grátis / % / R$) — decidida AQUI, sobre o subtotal real.
  let taxaEntrega = d.tipo === "retirada" ? 0 : r2(Number(d.taxaEntrega) || 0);
  let taxaMotivo: string | null = null;
  if (d.tipo === "entrega" && taxaEntrega > 0) {
    const { promos } = await areasEPromos(db);
    const subtotalPromo = r2(linhas.reduce((s, l) => s + l.preco * l.qtd, 0));
    const ap = aplicarPromoTele(taxaEntrega, promos, { areaId: d.areaId ?? null, subtotal: subtotalPromo, agora: Date.now() });
    taxaEntrega = ap.taxa; taxaMotivo = ap.motivo;
  }

  // Cashback: config da empresa (uma linha) e, se o cliente quer usar, quanto.
  const subtotalItens = r2(linhas.reduce((s, l) => s + l.preco * l.qtd, 0));
  const cbQuery = db.from("cashback_config").select("ativo, max_resgate, canais, sem_combos, sem_promos");
  const { data: cbRow } = await (empresaId ? cbQuery.eq("empresa_id", empresaId) : cbQuery).maybeSingle();
  const cb = cbRow as { ativo: boolean; max_resgate: number | null; canais: string[]; sem_combos: boolean; sem_promos: boolean } | null;
  let cashbackDesejado = 0;
  if (opts.usarCashback && cb?.ativo && d.clienteId && (cb.canais ?? []).includes(d.origem === "app" ? "app" : "delivery")) {
    const { data: saldo } = await db.rpc("cashback_saldo", { p_cliente: d.clienteId });
    const teto = cb.max_resgate != null ? Number(cb.max_resgate) : Infinity;
    cashbackDesejado = r2(Math.max(0, Math.min(Number(saldo ?? 0), teto, subtotalItens - desconto)));
  }
  if (cashbackDesejado > 0) {
    desconto = r2(desconto + cashbackDesejado);
    descontoMotivo = [descontoMotivo, "Cashback"].filter(Boolean).join(" · ");
  }
  // Base do cashback que este pedido VAI gerar na entrega: itens elegíveis,
  // sem a taxa, com a parte proporcional dos descontos (cupom + cashback usado).
  const elegivel = r2(linhas
    .filter((l) => !(cb?.sem_combos !== false && l.combo) && !(cb?.sem_promos !== false && l.promo))
    .reduce((s, l) => s + l.preco * l.qtd, 0));
  const cashbackBase = subtotalItens > 0 ? r2(Math.max(0, elegivel * (1 - Math.min(desconto, subtotalItens) / subtotalItens))) : 0;

  const mesa = `${d.nome.trim().split(" ")[0]} · ${d.tipo === "retirada" ? "RETIRADA" : "ENTREGA"}`;
  const { data: com } = await db
    .from("pdv_comandas")
    .insert({ mesa, peso: 0, tara: 0, valor_buffet: 0, livre: false })
    .select("id, numero")
    .single();
  const comandaId = (com as { id: string } | null)?.id;
  if (!comandaId) return { ok: false as const, mensagem: "Não foi possível criar a comanda." };

  const lancamentoId = crypto.randomUUID();
  const obs = (d.observacao || "").trim();
  const rows = linhas.map((l, idx) => ({
    comanda_id: comandaId,
    item_id: l.itemId,
    descricao: l.descricao + (idx === 0 && obs ? `\nObs: ${obs}` : ""),
    qtd: l.qtd,
    preco_unit: l.preco,
    criado_por: opts.criadoPor,
    lancamento_id: lancamentoId,
  }));
  // DEL-08: falha ao gravar os itens não deixa comanda vazia nem "Pedido enviado!" falso.
  const { error: erroItens } = await db.from("pdv_comanda_itens").insert(rows);
  if (erroItens) {
    await db.from("pdv_comandas").delete().eq("id", comandaId);
    return { ok: false as const, mensagem: "Não consegui gravar o pedido. Confira a internet e tente de novo." };
  }

  // Painel e cardápio público chamam este mesmo núcleo. Quando vem do
  // cardápio, o acesso é com a chave administrativa e não passa pelas regras
  // do banco — então a empresa entra escrita. Quando vem do painel, o banco
  // já filtra e o mesmo filtro só confirma.
  const cfgQuery = db.from("delivery_config").select("tempo_preparo_min, config");
  const { data: cfg } = await (empresaId ? cfgQuery.eq("empresa_id", empresaId) : cfgQuery).maybeSingle();
  // Tempo do topo do Delivery: retirada e entrega separados (27/11/2026).
  const preparoMin = tempoDoTipo(lerTempos(cfg as { tempo_preparo_min?: number; config?: unknown } | null), d.tipo);
  // Agendado: a previsão É o horário marcado.
  const previsaoEm = d.agendadoPara ? new Date(d.agendadoPara).toISOString() : new Date(Date.now() + preparoMin * 60000).toISOString();

  // Como o pedido vai ser pago: uma forma, duas formas (divisao) ou cupom com
  // código + o resto. O cupom fica na frente das partes, com o valor fixo — se
  // o total mudar depois, é o resto que acompanha. Com Pix do app o Pix fica na
  // frente (é pelo nome da forma que a rotina do Pix acha o pedido).
  const pagamentoDe = (total: number) => {
    const v = d.vale && d.vale.valor > 0 && total > 0 ? d.vale : null;
    if (!v) return { forma: d.formaPagamento || null, partes: d.divisao ? dividir(total, d.formaPagamento, d.divisao.valor1, d.divisao.forma2) : null, codigo: null as string | null };
    const codigo = v.codigo.trim().slice(0, 120);
    const valor = r2(v.valor);
    if (valor >= total - 0.009 || !d.formaPagamento) return { forma: v.forma, partes: null, codigo };
    if (d.formaPagamento === PIX_DO_APP) return { forma: PIX_DO_APP, partes: dividir(total, PIX_DO_APP, r2(total - valor), v.forma), codigo };
    return { forma: v.forma, partes: dividir(total, v.forma, valor, d.formaPagamento), codigo };
  };
  const pagInicial = pagamentoDe(r2(subtotalItens + taxaEntrega - desconto));
  let pagFinal = pagInicial;

  const { data: ped } = await db
    .from("delivery_pedidos")
    .insert({
      comanda_id: comandaId,
      cliente_id: d.clienteId ?? null,
      nome: d.nome.trim(),
      telefone: d.telefone.trim(),
      tipo: d.tipo,
      logradouro: d.endereco?.logradouro ?? null,
      numero: d.endereco?.numero ?? null,
      complemento: d.endereco?.complemento ?? null,
      bairro: d.endereco?.bairro ?? null,
      cidade: d.endereco?.cidade ?? null,
      referencia: d.endereco?.referencia ?? null,
      cep: d.endereco?.cep ?? null,
      distancia_km: d.distanciaKm ?? null,
      lat: d.lat ?? null,
      lng: d.lng ?? null,
      previsao_em: previsaoEm,
      agendado_para: d.agendadoPara ? new Date(d.agendadoPara).toISOString() : null,
      taxa_entrega: taxaEntrega,
      taxa_motivo: taxaMotivo,
      area_id: d.areaId ?? null,
      area_nome: d.areaNome ?? null,
      desconto,
      desconto_motivo: descontoMotivo,
      cashback_base: cashbackBase,
      forma_pagamento: pagInicial.forma,
      pagamentos: pagInicial.partes,
      pagamento_codigo: pagInicial.codigo,
      troco_para: d.trocoPara ?? null,
      origem: d.origem,
      status: opts.status,
      aceito_em: opts.status === "aceito" ? new Date().toISOString() : null,
      atendente_id: opts.atendenteId,
      observacao: obs || null,
    })
    .select("id, numero_turno")
    .single();
  if (!ped) {
    // DEL-08: sem o registro do delivery, a comanda e os itens não ficam soltos.
    await db.from("pdv_comanda_itens").delete().eq("comanda_id", comandaId);
    await db.from("pdv_comandas").delete().eq("id", comandaId);
    return { ok: false as const, mensagem: "Não consegui gravar o pedido. Confira a internet e tente de novo." };
  }

  // Cashback usado: consome do saldo agora (o que vence antes primeiro). Se
  // outro pedido gastou no meio-tempo e veio menos, acerta o desconto.
  const pedidoId = (ped as { id: string } | null)?.id ?? null;
  if (pedidoId && cashbackDesejado > 0 && d.clienteId) {
    const { data: usado } = await db.rpc("cashback_resgatar", { p_cliente: d.clienteId, p_pedido: pedidoId, p_valor: cashbackDesejado });
    const real = r2(Number(usado ?? 0));
    if (real !== cashbackDesejado) {
      desconto = r2(desconto - cashbackDesejado + real);
      if (real <= 0) descontoMotivo = (descontoMotivo ?? "").split(" · ").filter((m) => m !== "Cashback").join(" · ") || null;
      // O total mudou: as partes do pagamento acompanham.
      pagFinal = pagamentoDe(r2(subtotalItens + taxaEntrega - desconto));
      await db.from("delivery_pedidos").update({
        desconto, desconto_motivo: descontoMotivo, cashback_resgate: real,
        forma_pagamento: pagFinal.forma, pagamentos: pagFinal.partes, pagamento_codigo: pagFinal.codigo,
      }).eq("id", pedidoId);
    } else {
      await db.from("delivery_pedidos").update({ cashback_resgate: real }).eq("id", pedidoId);
    }
    cashbackDesejado = real;
  }

  // Agendado NÃO imprime agora: a cozinha recebe quando o pedido for pra "em preparo".
  // Cozinha E via do caixa (endereço/valor pro motoboy), igual ao pedido do
  // app — antes o pedido manual só mandava a cozinha (27/11/2026).
  // Convênio (Kern) continua só com a cozinha, como antes.
  let semPapel = false;
  if (opts.status === "aceito" && !d.agendadoPara && pedidoId) {
    semPapel = 0 > await imprimirComandaDoPedido(db, pedidoId, d.origem === "convenio" ? "cozinha" : "ambas");
  }

  const subtotalLinhas = r2(linhas.reduce((s, l) => s + l.preco * l.qtd, 0));
  const taxaFinal = taxaEntrega;
  return {
    ok: true as const,
    semPapel,
    id: (ped as { id: string } | null)?.id as string,
    // Nº do delivery é o do turno (migration 0237); o da comanda é a reserva.
    numero: ((ped as { numero_turno?: number | null } | null)?.numero_turno ?? (com as { numero?: number } | null)?.numero) as number | undefined,
    taxa: taxaFinal,
    taxaMotivo,
    desconto,
    cashbackUsado: cashbackDesejado,
    total: r2(subtotalLinhas + taxaFinal - desconto),
    // Como ficou o pagamento (o app usa pra saber quanto cobrar no Pix).
    forma: pagFinal.forma,
    partes: pagFinal.partes,
  };
}
