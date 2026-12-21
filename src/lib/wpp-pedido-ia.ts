// Pedido pela conversa (etapa 4 da atendente do WhatsApp, migration 0362): a
// parte que fala com o banco. A IA só anota (wpp-pedido.ts); aqui o sistema
// confere contra o cadastro de HOJE, calcula taxa e total, e cria o pedido pelo
// MESMO núcleo do link (criarPedidoDeliveryCore), com origem "whatsapp".
// Quem mexer nas regras do link (src/app/pedir/actions.ts, enviarPedidoPublico:
// horário, só retirada, cidade, área, pedido mínimo, Pix, aceite) confere aqui.
import type { createAdminClient } from "@/lib/supabase/admin";
import { areasEPromos, calcularTaxaEntrega, criarPedidoDeliveryCore, resolverLinhas, tituloDaEtapa, type LinhaPedido } from "@/lib/delivery-core";
import { aplicarPromoTele, promosPossiveisHoje } from "@/lib/delivery-areas";
import { disponivelAgora, type Horarios } from "@/lib/disponibilidade";
import { estadoDelivery, lerConfigHorarios, slotsAgendamento, textoAbertura } from "@/lib/delivery-horarios";
import { fechadosDoDelivery } from "@/lib/feriados-fechados";
import { lerTempos, tempoDoTipo } from "@/lib/delivery-tempos";
import { cidadeDaLista, cidadePrincipal, lerCidades, precisaEscolherCidade } from "@/lib/delivery-cidades";
import { entregaBloqueada } from "@/lib/delivery-so-retirada";
import { garantirMarmitasDeHoje } from "@/lib/marmitas-do-cardapio";
import { marcasDoDia, MARMITAS, type Marmitas, type QualMarmita } from "@/lib/marmitas-marcas";
import { diaSemanaIso } from "@/lib/dia-cardapio";
import { FORMAS_PADRAO, type TipoForma } from "@/lib/formas-pagamento";
import { cancelarCobrancaPix, criarCobrancaPix, gerarTxid, pixConfigurado } from "@/lib/pix";
import { PIX_PRAZO_MIN } from "@/lib/delivery-pix-prazo";
import { FORMA_PIX_APP, registrarCobrancaApp } from "@/lib/delivery-pix";
import { aceitarPedidoAuto, aceiteAutomaticoLigado } from "@/lib/delivery-aceite";
import { foneCandidatos, foneDigitos } from "@/lib/telefone";
import { moedaBR } from "@/lib/format";
import { lerConfigPizzas, pizzasAgora } from "@/lib/pizzas-horario";
import { bordasDoTamanho } from "@/lib/pizza-borda";
import { emFalta } from "@/lib/sabor-em-falta";
import { buscarTodas } from "@/lib/supabase/todas";
import {
  acharNome, horariosPerto, lerHorario, normNome, resolverItens,
  type DadosPedir, type EntregaCalculada, type EscolhaPedir, type FormaPedir, type PedidoIA, type PizzaPedir, type ProdutoPedir, type Proposta,
} from "@/lib/wpp-pedido";

type Admin = ReturnType<typeof createAdminClient>;

const r2 = (v: number) => Math.round(v * 100) / 100;
const diaSP = (ms: number) => new Date(ms).toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
const emLinhas = (t: string | null | undefined) => (t ?? "").split("\n").map((l) => l.trim()).filter(Boolean);

type CfgDelivery = { aberto?: boolean | null; config?: unknown; tempo_preparo_min?: number | null };

/**
 * As pizzas à venda na hora `quando` (a do pedido: agora ou a agendada), como o
 * link mostra: dentro do horário das pizzas, sem sabor em falta, e só o que tem
 * preço naquele tamanho.
 */
export async function pizzasParaPedir(admin: Admin, emp: string, quando = Date.now()): Promise<PizzaPedir[]> {
  const { data: cfg } = await admin.from("pdv_config").select("chave, valor").eq("empresa_id", emp).like("chave", "pizzas_%");
  const config = lerConfigPizzas(Object.fromEntries(((cfg as { chave: string; valor: string }[] | null) ?? []).map((r) => [r.chave, r.valor])));
  if (!pizzasAgora(config, quando)) return [];
  const [{ data: tams }, { data: sabs }, precos, { data: bords }, { data: bPrecos }] = await Promise.all([
    admin.from("pdv_pizza_tamanhos").select("id, nome, max_sabores").eq("empresa_id", emp).order("ordem"),
    admin.from("pdv_pizza_sabores").select("id, nome, em_falta_ate").eq("ativo", true).eq("empresa_id", emp).order("ordem").limit(1000),
    buscarTodas<{ sabor_id: string; tamanho_id: string; preco: number }>((de, ate) => admin.from("pdv_pizza_sabor_precos").select("sabor_id, tamanho_id, preco").eq("empresa_id", emp).order("sabor_id").order("tamanho_id").range(de, ate)),
    admin.from("pdv_pizza_bordas").select("id, nome").eq("ativo", true).eq("empresa_id", emp).order("ordem").limit(200),
    admin.from("pdv_pizza_borda_precos").select("borda_id, tamanho_id, preco").eq("empresa_id", emp).limit(1000),
  ]);
  const sabores = ((sabs as { id: string; nome: string; em_falta_ate: string | null }[] | null) ?? []).filter((s) => !emFalta(s.em_falta_ate));
  const bordas = (bords as { id: string; nome: string }[] | null) ?? [];
  const precosBorda = (bPrecos as { borda_id: string; tamanho_id: string; preco: number }[] | null) ?? [];
  const preco = new Map(precos.map((p) => [`${p.tamanho_id}|${p.sabor_id}`, Number(p.preco) || 0]));
  return ((tams as { id: string; nome: string; max_sabores: number | null }[] | null) ?? []).map((t) => ({
    id: t.id, nome: t.nome.trim(), maxSabores: Math.max(1, Number(t.max_sabores) || 1),
    sabores: sabores.map((s) => ({ id: s.id, nome: s.nome.trim(), preco: preco.get(`${t.id}|${s.id}`) ?? 0 })).filter((s) => s.preco > 0),
    bordas: bordasDoTamanho(bordas, precosBorda, t.id).map((b) => ({ id: b.id, nome: b.nome.trim(), preco: Number(precosBorda.find((p) => p.borda_id === b.id && p.tamanho_id === t.id)?.preco ?? 0) })),
  })).filter((t) => t.sabores.length > 0);
}

/** O que dá para anotar HOJE: marmitas com o cardápio do dia publicado e itens sem escolha à venda agora. */
export async function dadosParaPedir(admin: Admin, emp: string, agora = Date.now()): Promise<DadosPedir & { cfg: CfgDelivery | null; /** Dias marcados "Fechado" em Feriados. */ fechados: Map<string, string> }> {
  // As opções das marmitas seguem o cardápio do dia (mesma chamada que o link faz ao abrir).
  try { await garantirMarmitasDeHoje(admin, emp); } catch { /* segue com o que está no cadastro */ }
  const hoje = diaSP(agora);
  const [{ data: cats }, { data: itens }, { data: grupos }, { data: formas }, { data: cfg }, { data: dia }, fechados, pizzas] = await Promise.all([
    admin.from("pdv_categorias").select("nome, horarios, canal_app, disponivel").eq("empresa_id", emp),
    admin.from("pdv_itens").select("id, nome, categoria, preco, promo_preco, horarios, combo, por_kg").eq("ativo", true).eq("canal_app", true).eq("disponivel", true).eq("empresa_id", emp).order("ordem", { nullsFirst: false }).order("nome").limit(1000),
    admin.from("pdv_item_grupos").select("id, item_id, nome, min, max, permite_repetir, media, ordem, cardapio_fonte, cardapio_marmita").eq("empresa_id", emp).order("ordem").limit(1000),
    admin.from("formas_pagamento").select("nome, tipo, nome_app, pede_codigo, ativo, no_app").eq("empresa_id", emp).order("ordem").order("criado_em"),
    admin.from("delivery_config").select("aberto, config, tempo_preparo_min").eq("empresa_id", emp).maybeSingle(),
    admin.from("cardapio_dia").select("proteinas, carboidratos, marmitas").eq("empresa_id", emp).eq("data", hoje).eq("publicado", true).maybeSingle(),
    fechadosDoDelivery(admin, emp, agora),
    pizzasParaPedir(admin, emp, agora),
  ]);

  const catRows = (cats as { nome: string; horarios: Horarios; canal_app: boolean | null; disponivel: boolean | null }[] | null) ?? [];
  const catH = new Map(catRows.map((c) => [c.nome, c.horarios]));
  const bloqueada = new Set(catRows.filter((c) => c.canal_app === false || c.disponivel === false).map((c) => c.nome));
  type Item = { id: string; nome: string; categoria: string | null; preco: number; promo_preco: number | null; horarios: Horarios; combo: boolean | null; por_kg: boolean | null };
  const aVenda = ((itens as Item[] | null) ?? []).filter((i) => {
    const cat = i.categoria || "Outros";
    return !i.combo && !i.por_kg && !bloqueada.has(cat) && disponivelAgora(i.horarios, agora) && disponivelAgora(catH.get(cat) ?? null, agora);
  });
  type Grupo = { id: string; item_id: string; nome: string; min: number | null; max: number | null; permite_repetir: boolean | null; media: boolean | null; cardapio_fonte: string | null; cardapio_marmita: QualMarmita | null };
  const gruposDe = new Map<string, Grupo[]>();
  for (const g of (grupos as Grupo[] | null) ?? []) gruposDe.set(g.item_id, [...(gruposDe.get(g.item_id) ?? []), g]);

  // Marmita só entra com o cardápio de HOJE publicado e com prato marcado pra ela.
  const d = dia as { proteinas: string | null; carboidratos: string | null; marmitas: Marmitas | null } | null;
  const dow = diaSemanaIso(hoje);
  const marcas = d ? marcasDoDia(d.marmitas, [...emLinhas(d.proteinas), ...emLinhas(d.carboidratos)], dow) : null;
  const marmitas = aVenda.filter((i) => {
    const gs = gruposDe.get(i.id) ?? [];
    return gs.length > 0 && gs.some((g) => g.cardapio_marmita) && !gs.some((g) => g.media);
  });
  const idsGrupos = marmitas.flatMap((i) => (gruposDe.get(i.id) ?? []).map((g) => g.id));
  const { data: ops } = idsGrupos.length
    ? await admin.from("pdv_item_opcoes").select("id, grupo_id, nome, preco").eq("ativo", true).in("grupo_id", idsGrupos).order("ordem").order("nome").limit(1000)
    : { data: [] };
  const opcoesDe = new Map<string, { id: string; nome: string; preco: number }[]>();
  for (const o of (ops as { id: string; grupo_id: string; nome: string; preco: number }[] | null) ?? []) {
    opcoesDe.set(o.grupo_id, [...(opcoesDe.get(o.grupo_id) ?? []), { id: o.id, nome: o.nome.trim(), preco: Number(o.preco) || 0 }]);
  }

  const preco = (i: Item) => (Number(i.promo_preco ?? 0) > 0 ? Number(i.promo_preco) : Number(i.preco) || 0);
  const produtos: ProdutoPedir[] = [];
  for (const i of marmitas) {
    const gs = gruposDe.get(i.id) ?? [];
    const qual = gs.find((g) => g.cardapio_marmita)?.cardapio_marmita ?? null;
    if (!marcas || !qual || (MARMITAS.find((m) => m.k === qual)?.soSabado && dow !== 6)) continue;
    const vai = new Set(marcas[qual].map(normNome));
    const escolhas: EscolhaPedir[] = gs.map((g) => {
      const papel: EscolhaPedir["papel"] = g.cardapio_fonte === "carboidratos" ? "pratos" : g.cardapio_fonte === "proteinas" ? "carnes" : "outras";
      const todas = opcoesDe.get(g.id) ?? [];
      return {
        id: g.id, titulo: tituloDaEtapa(g.nome), papel, min: Math.max(0, Number(g.min) || 0), max: Math.max(0, Number(g.max) || 0), repete: g.permite_repetir === true,
        opcoes: papel === "outras" ? todas : todas.filter((o) => vai.has(normNome(o.nome))),
      };
    });
    // Sem prato nem carne de hoje não é marmita que dê pra vender; etapa obrigatória vazia também não.
    if (!escolhas.some((e) => e.papel !== "outras" && e.opcoes.length > 0)) continue;
    if (escolhas.some((e) => e.min > 0 && e.opcoes.length < e.min && !e.repete)) continue;
    produtos.push({ id: i.id, nome: i.nome.trim(), preco: preco(i), escolhas: escolhas.filter((e) => e.opcoes.length > 0 || e.min > 0) });
  }
  for (const i of aVenda) {
    if ((gruposDe.get(i.id) ?? []).length === 0 && preco(i) > 0) produtos.push({ id: i.id, nome: i.nome.trim(), preco: preco(i), escolhas: [] });
  }

  // Formas do app do cliente (a conversa vende como o link). Cupom com código fica de fora.
  type FormaRow = { nome: string; tipo: TipoForma; nome_app: string | null; pede_codigo: string | null; ativo: boolean; no_app: boolean };
  const cadastradas = (formas as FormaRow[] | null) ?? [];
  const doApp: FormaPedir[] = cadastradas.length
    ? cadastradas.filter((f) => f.ativo && f.no_app && !f.pede_codigo?.trim()).map((f) => ({ nome: f.nome, rotulo: f.nome_app?.trim() || f.nome, tipo: f.tipo }))
    : FORMAS_PADRAO.app.filter((f) => !f.pedeCodigo).map((f) => ({ nome: f.nome, rotulo: f.label ?? f.nome, tipo: f.tipo }));
  for (const f of doApp) if (f.tipo === "dinheiro") f.explica = "pergunte se precisa de troco e para quanto";
  const listaFormas: FormaPedir[] = [
    ...(pixConfigurado() ? [{ nome: FORMA_PIX_APP, rotulo: "Pix agora", tipo: "pix", explica: `o cliente recebe o código copia e cola aqui na conversa e tem ${PIX_PRAZO_MIN} minutos para pagar; a cozinha só começa depois de o Pix cair` }] : []),
    ...doApp.filter((f) => f.nome !== FORMA_PIX_APP),
  ];
  const c = (cfg as CfgDelivery | null) ?? null;
  return { pizzas, produtos, formas: listaFormas, cidades: lerCidades(c?.config), cfg: c, fechados };
}

/** geo.taxaCheia = a taxa do endereço antes da promoção da tele (o núcleo aplica a promoção por conta própria ao criar). */
export type PropostaGuardada = Proposta & { geo: { distanciaKm: number | null; lat: number | null; lng: number | null; areaId: string | null; areaNome: string | null; taxaCheia: number } | null };
export type Conferida = { ok: true; proposta: PropostaGuardada } | { ok: false; mensagem: string; interno?: boolean };
export type QuemPede = { telefone: string; nomeWpp: string | null; agora?: number; /** Na hora de criar: o horário agendado do resumo ainda vale com uns minutos a menos de folga. */ tolerancia?: boolean };

/**
 * Confere o que a IA anotou e devolve o pedido pronto para o resumo. Nada é
 * gravado. Toda recusa volta como mensagem para o cliente (o que falta ou o que
 * não dá); `interno` = problema de configuração, que é assunto da equipe.
 */
export async function montarProposta(admin: Admin, emp: string, p: PedidoIA, quem: QuemPede): Promise<Conferida> {
  const agora = quem.agora ?? Date.now();
  const dados = await dadosParaPedir(admin, emp, agora);
  const cfg = dados.cfg;
  if (cfg && cfg.aberto === false) return { ok: false, mensagem: "Os pedidos estão fechados agora. Assim que a casa abrir de novo eu anoto." };

  const res = resolverItens(p.itens, dados.produtos, dados.pizzas);
  if (!res.ok) return res;
  if (p.tipo !== "entrega" && p.tipo !== "retirada") return { ok: false, mensagem: "É para entrega ou para retirar no balcão?" };

  // Para agora ou agendado num horário que o sistema oferece (só de hoje), como no link.
  const hcfg = lerConfigHorarios(cfg?.config);
  const tempo = tempoDoTipo(lerTempos(cfg), p.tipo);
  const slots = slotsAgendamento(hcfg, agora, quem.tolerancia ? tempo - 10 : tempo, dados.fechados);
  const horario = lerHorario(p.horario);
  if (horario === null) return { ok: false, mensagem: `Não entendi o horário. ${slots.length ? `Hoje dá para agendar: ${horariosPerto(slots.map((s) => s.label), "", 8).join(", ")}.` : "Me diz se é para agora?"}` };
  let agendadoPara: string | null = null;
  let quando: string;
  if (horario) {
    const slot = slots.find((s) => s.label === horario);
    if (!slot) {
      return { ok: false, mensagem: slots.length
        ? `Para as ${horario} não dá (${p.tipo === "retirada" ? "a retirada" : "a entrega"} está em média em ${tempo} min). Os horários mais perto: ${horariosPerto(slots.map((s) => s.label), horario).join(", ")}. Qual fica melhor?`
        : "Hoje não tem mais horário para agendar." };
    }
    if (hcfg.maxPorHorario > 0) {
      const { count } = await admin.from("delivery_pedidos").select("id", { count: "exact", head: true }).eq("empresa_id", emp).eq("agendado_para", slot.iso).neq("status", "cancelado");
      if ((count ?? 0) >= hcfg.maxPorHorario) {
        return { ok: false, mensagem: `O horário das ${slot.label} lotou. Os mais perto: ${horariosPerto(slots.filter((s) => s.label !== slot.label).map((s) => s.label), horario).join(", ")}. Qual fica melhor?` };
      }
    }
    agendadoPara = slot.iso;
    quando = `hoje às ${slot.label}`;
  } else {
    const estado = estadoDelivery(hcfg, agora, dados.fechados);
    if (!estado.livre) {
      return { ok: false, mensagem: slots.length
        ? `Para agora ainda não estamos aceitando pedido, mas dá para agendar para hoje: ${horariosPerto(slots.map((s) => s.label), "", 8).join(", ")}. Qual horário você quer?`
        : `Estamos fechados agora${textoAbertura(estado) ? `: ${textoAbertura(estado)}` : ""}.` };
    }
    quando = `agora (${p.tipo === "retirada" ? "pronto para retirar" : "entrega"} em média em ${tempo} min)`;
  }

  // Agendado: a pizza tem que estar à venda naquela hora, não só agora (a mesma regra do link).
  if (agendadoPara && res.linhas.some((l) => l.kind === "pizza") && (await pizzasParaPedir(admin, emp, Date.parse(agendadoPara))).length === 0) {
    return { ok: false, mensagem: `Para as ${horario} não temos pizza. Quer outro horário?` };
  }

  if (p.tipo === "entrega" && entregaBloqueada(cfg?.config, agendadoPara, agora)) {
    return { ok: false, mensagem: "Agora estamos só com retirada no balcão. Pode ser para retirar?" };
  }

  // Pagamento: uma das formas do app, pelo nome ou pelo jeito que o cliente chama.
  const forma = (() => {
    const nomes = dados.formas.flatMap((f) => (f.rotulo !== f.nome ? [{ nome: f.nome, f }, { nome: f.rotulo, f }] : [{ nome: f.nome, f }]));
    const a = acharNome(nomes, p.pagamento);
    if (a && "um" in a) return a.um.f;
    if (a && "varios" in a && a.varios.every((x) => x.f === a.varios[0].f)) return a.varios[0].f;
    const dito = normNome(p.pagamento);
    if (/\bpix\b/.test(dito)) return dados.formas.find((f) => f.tipo === "pix") ?? null;
    if (/\b(dinheiro|especie)\b/.test(dito)) return dados.formas.find((f) => f.tipo === "dinheiro") ?? null;
    if (/\b(cartao|credito|debito|maquininha)\b/.test(dito)) return dados.formas.find((f) => ["cartao", "credito", "debito"].includes(f.tipo)) ?? null;
    return null;
  })();
  if (!forma) return { ok: false, mensagem: `Como você prefere pagar? Temos: ${dados.formas.map((f) => f.rotulo).join(", ")}.` };

  // Entrega: endereço completo e a taxa calculada AQUI (a IA nunca diz valor de taxa).
  let endereco: PropostaGuardada["endereco"] = null;
  let geo: PropostaGuardada["geo"] = null;
  let taxa = 0;
  if (p.tipo === "entrega") {
    if (!p.rua || !p.numero) return { ok: false, mensagem: "Para a entrega eu preciso da rua, do número e do bairro." };
    let cidade = cidadePrincipal(dados.cidades);
    if (precisaEscolherCidade(dados.cidades)) {
      const c = cidadeDaLista(dados.cidades, p.cidade);
      if (!c) return { ok: false, mensagem: `Em qual cidade é a entrega? Atendemos ${dados.cidades.join(", ")}.` };
      cidade = c;
    }
    endereco = { logradouro: p.rua, numero: p.numero, complemento: p.complemento, bairro: p.bairro, cidade, referencia: p.referencia };
    const calc = await calcularTaxaEntrega(admin, { logradouro: p.rua, numero: p.numero, bairro: p.bairro, cidade });
    if (!calc.ok) {
      // "Configure…" é recado para a loja, não para o cliente.
      if (/configure|nenhuma área/i.test(calc.mensagem)) return { ok: false, interno: true, mensagem: calc.mensagem };
      return { ok: false, mensagem: /mapa não respondeu/i.test(calc.mensagem)
        ? "Não consegui calcular a entrega agora. Me manda o endereço de novo daqui a pouco?"
        : "Não encontrei esse endereço no mapa. Me confirma a rua, o número e o bairro?" };
    }
    if (calc.foraDeArea) return { ok: false, mensagem: "Esse endereço fica fora da nossa área de entrega. Se quiser, dá para retirar no balcão." };
    taxa = calc.taxa;
    geo = { distanciaKm: calc.distanciaKm, lat: calc.lat, lng: calc.lng, areaId: calc.areaId ?? null, areaNome: calc.areaNome ?? null, taxaCheia: calc.taxa };
  }

  // Preço de cada linha pelo cadastro, pelo mesmo caminho que o pedido usa ao nascer.
  const falhas: string[] = [];
  const linhas = await resolverLinhas(admin, res.linhas as LinhaPedido[], falhas);
  if (falhas.length || linhas.length !== res.linhas.length) {
    return { ok: false, mensagem: `Não consegui fechar ${falhas.join(", ") || "o pedido"}: o cardápio mudou agora há pouco. Me diz de novo o que você quer?` };
  }
  const subtotal = r2(linhas.reduce((s, l) => s + l.preco * l.qtd, 0));
  if (hcfg.pedidoMinimo > 0 && subtotal < hcfg.pedidoMinimo) {
    return { ok: false, mensagem: `O pedido mínimo é ${moedaBR(hcfg.pedidoMinimo)} (sem contar a entrega). Faltam ${moedaBR(hcfg.pedidoMinimo - subtotal)}. Quer acrescentar alguma coisa?` };
  }
  let taxaMotivo: string | null = null;
  if (p.tipo === "entrega" && taxa > 0) {
    const { promos } = await areasEPromos(admin);
    const ap = aplicarPromoTele(taxa, promos, { areaId: geo?.areaId ?? null, subtotal, agora });
    taxa = ap.taxa; taxaMotivo = ap.motivo;
  }
  const total = r2(subtotal + taxa);
  const troco = forma.tipo === "dinheiro" && p.trocoPara > 0 ? p.trocoPara : null;
  if (troco != null && troco < total) return { ok: false, mensagem: `O total fica em ${moedaBR(total)}. O troco é para quanto?` };

  const nome = (p.nome || quem.nomeWpp || "").replace(/[^\p{L}\p{N} .'-]/gu, " ").replace(/\s+/g, " ").trim().slice(0, 60) || "Cliente";
  return {
    ok: true,
    proposta: {
      entrada: p, linhas: res.linhas, itens: res.itens.map((i, k) => ({ ...i, preco: linhas[k].preco })),
      nome, tipo: p.tipo, endereco, geo, subtotal, taxa, taxaMotivo, total,
      forma: forma.nome, formaRotulo: forma.rotulo, pix: forma.nome === FORMA_PIX_APP, trocoPara: troco, agendadoPara, quando,
    },
  };
}

/**
 * Quanto fica a entrega no endereço que o cliente já passou, antes de o pedido
 * estar completo. null = ainda não dá para dizer (falta a rua, o número ou a
 * cidade, só retirada agora, ou o mapa não respondeu).
 */
export async function entregaDoEndereco(admin: Admin, p: PedidoIA, cidades: string[], agora = Date.now()): Promise<EntregaCalculada | null> {
  if (p.tipo !== "entrega" || !p.rua || !p.numero) return null;
  const dita = precisaEscolherCidade(cidades) ? cidadeDaLista(cidades, p.cidade) : cidadePrincipal(cidades);
  // Quase todo mundo manda rua, número e bairro sem a cidade: a conta sai com a cidade da casa, e a linha avisa.
  // Cidade escrita que não atendemos, ou endereço sem o bairro, não vira palpite.
  const cidade = dita ?? (!p.cidade.trim() && p.bairro.trim() ? cidadePrincipal(cidades) : null);
  if (!cidade) return null;
  const c = await calcularTaxaEntrega(admin, { logradouro: p.rua, numero: p.numero, bairro: p.bairro, cidade });
  if (!dita && (!c.ok || c.foraDeArea)) return null;
  if (!c.ok) return /não encontrei/i.test(c.mensagem) ? { tipo: "nao_achei" } : null;
  if (c.foraDeArea) return { tipo: "fora" };
  // O pedido ainda não tem valor: só vale a promoção que não depende dele; a que depende é avisada.
  const { promos } = await areasEPromos(admin);
  const areaId = c.areaId ?? null;
  const { taxa } = aplicarPromoTele(c.taxa, promos, { areaId, subtotal: 0, agora });
  const acima = promosPossiveisHoje(promos, areaId, agora).filter((x) => x.tipo === "gratis" && Number(x.pedido_minimo) > 0).map((x) => Number(x.pedido_minimo));
  return { tipo: "valor", taxa, gratisAcimaDe: taxa > 0 && acima.length ? Math.min(...acima) : null, seForEm: dita ? null : cidade };
}

export type Criado =
  | { ok: true; id: string; numero: string; total: number; pix: { copiaECola: string; valor: number } | null; pixFalhou: boolean; aceito: boolean; agendado: string | null }
  | { ok: false; mensagem: string; interno?: boolean; mudou?: PropostaGuardada };

/**
 * O cliente disse SIM: confere tudo de novo e cria o pedido. Se o total mudou
 * desde o resumo (preço, taxa, promoção), NÃO cria: devolve o pedido novo para o
 * cliente ver e confirmar de novo.
 */
export async function criarPedidoDaConversa(admin: Admin, emp: string, guardada: Pick<Proposta, "entrada" | "total">, quem: QuemPede): Promise<Criado> {
  const nova = await montarProposta(admin, emp, guardada.entrada, { ...quem, tolerancia: true });
  if (!nova.ok) return nova;
  const pr = nova.proposta;
  if (Math.abs(pr.total - Number(guardada.total)) > 0.009) return { ok: false, mensagem: "O valor mudou desde o resumo.", mudou: pr };

  // O telefone do WhatsApp é de quem escreve: acha (ou cadastra) o cliente por ele.
  const fone = foneDigitos(quem.telefone);
  let clienteId: string | null = null;
  const candidatos = foneCandidatos(fone);
  const { data: cli } = candidatos.length
    ? await admin.from("clientes").select("id").eq("empresa_id", emp).in("telefone_digitos", candidatos).limit(1).maybeSingle()
    : { data: null };
  const end = pr.endereco;
  if (cli?.id) {
    clienteId = cli.id as string;
    if (end) await admin.from("clientes").update({ logradouro: end.logradouro, numero: end.numero || null, complemento: end.complemento || null, bairro: end.bairro || null, municipio: end.cidade || null }).eq("id", clienteId);
  } else {
    const { data: novo } = await admin.from("clientes").insert({
      empresa_id: emp, nome: pr.nome, telefone: fone,
      logradouro: end?.logradouro ?? null, numero: end?.numero || null, complemento: end?.complemento || null, bairro: end?.bairro || null, municipio: end?.cidade || null,
    }).select("id").single();
    clienteId = (novo?.id as string) ?? null;
  }

  const hcfg = lerConfigHorarios((await admin.from("delivery_config").select("config").eq("empresa_id", emp).maybeSingle()).data?.config);
  const r = await criarPedidoDeliveryCore(admin, {
    clienteId, nome: pr.nome, telefone: fone, tipo: pr.tipo,
    endereco: end ? { ...end } : undefined,
    distanciaKm: pr.geo?.distanciaKm ?? null, lat: pr.geo?.lat ?? null, lng: pr.geo?.lng ?? null,
    taxaEntrega: end ? pr.geo?.taxaCheia ?? pr.taxa : 0,
    desconto: 0, formaPagamento: pr.forma, trocoPara: pr.trocoPara,
    origem: "whatsapp", itens: pr.linhas as LinhaPedido[], agendadoPara: pr.agendadoPara,
    areaId: pr.geo?.areaId ?? null, areaNome: pr.geo?.areaNome ?? null,
  }, { status: "pendente", atendenteId: null, criadoPor: null, cupom: null, pedidoMinimo: hcfg.pedidoMinimo, empresaId: emp, usarCashback: false });
  if (!r.ok) return { ok: false, mensagem: "Não consegui fechar o pedido agora: alguma coisa mudou no cardápio. Me diz de novo o que você quer?" };
  const numero = r.numero != null ? String(r.numero) : "";
  const total = r.total ?? pr.total;

  // Pix agora: a cobrança nasce aqui e o código vai na conversa. Falhou: o
  // pedido segue como Pix na entrega, igual ao link.
  let pix: { copiaECola: string; valor: number } | null = null;
  let pixFalhou = false;
  if (pr.pix && pixConfigurado() && total > 0) {
    try {
      const { data: e } = await admin.from("empresas").select("nome, nome_curto").eq("id", emp).maybeSingle();
      const casa = (e as { nome?: string | null; nome_curto?: string | null } | null)?.nome_curto?.trim() || (e as { nome?: string | null } | null)?.nome?.trim() || "";
      const cob = await criarCobrancaPix({ txid: gerarTxid(), valor: total, nomeDevedor: pr.nome, expiracaoSeg: PIX_PRAZO_MIN * 60, descricao: `Pedido ${casa} #${numero}`.replace(/\s+/g, " ").trim() });
      const registrou = await registrarCobrancaApp(admin, { empresaId: emp, txid: cob.txid, valor: total, copiaECola: cob.copiaECola, descricao: `Delivery #${numero || "?"} · ${pr.nome} (WhatsApp)` });
      if (!registrou) {
        try { await cancelarCobrancaPix(cob.txid); } catch { /* sem código na conversa de qualquer jeito */ }
        throw new Error("cobrança sem registro");
      }
      await admin.from("delivery_pedidos").update({ pix_txid: cob.txid, pix_copia_cola: cob.copiaECola, pix_status: "aguardando", pix_criado_em: new Date().toISOString() }).eq("id", r.id);
      pix = { copiaECola: cob.copiaECola, valor: total };
    } catch {
      pixFalhou = true;
      await admin.from("delivery_pedidos").update({ forma_pagamento: "Pix", pix_status: "erro" }).eq("id", r.id);
    }
  }

  // Aceite automático como no link: Pix esperando só entra quando o Pix cair.
  let aceito = false;
  try {
    if (!pix && (await aceiteAutomaticoLigado(admin, emp))) {
      // A confirmação vai pela própria conversa: marcado como já avisado, o aviso automático de
      // "pedido confirmado" não repete a mesma notícia numa segunda mensagem.
      await admin.from("delivery_pedidos").update({ wpp_avisos: { confirmado: new Date().toISOString() } }).eq("id", r.id);
      aceito = await aceitarPedidoAuto(admin, r.id);
      if (!aceito) await admin.from("delivery_pedidos").update({ wpp_avisos: {} }).eq("id", r.id);
    }
  } catch { /* fica pendente no painel */ }
  return { ok: true, id: r.id, numero, total, pix, pixFalhou, aceito, agendado: pr.agendadoPara ? pr.quando : null };
}

/** Os últimos endereços em que este telefone recebeu (pra IA oferecer em vez de pedir tudo de novo). */
export async function enderecosDoCliente(admin: Admin, emp: string, telefone: string): Promise<string[]> {
  const cand = foneCandidatos(foneDigitos(telefone));
  if (cand.length === 0) return [];
  const { data } = await admin.from("delivery_pedidos").select("logradouro, numero, complemento, bairro, cidade")
    .eq("empresa_id", emp).eq("tipo", "entrega").neq("status", "cancelado").in("telefone", cand.flatMap((t) => [t, `55${t}`]))
    .order("criado_em", { ascending: false }).limit(8);
  const vistos = new Set<string>();
  const out: string[] = [];
  for (const r of (data as { logradouro: string | null; numero: string | null; complemento: string | null; bairro: string | null; cidade: string | null }[] | null) ?? []) {
    const rua = (r.logradouro ?? "").trim();
    if (!rua) continue;
    const k = normNome(`${rua} ${r.numero ?? ""}`);
    if (vistos.has(k)) continue;
    vistos.add(k);
    out.push([`${rua}${r.numero ? `, ${r.numero}` : ""}`, r.complemento, r.bairro, r.cidade].map((x) => (x ?? "").trim()).filter(Boolean).join(" - ").slice(0, 160));
    if (out.length === 2) break;
  }
  return out;
}

/** O que vale agora pra anotar (para já? horários de hoje? só retirada?), igual pra todos os clientes da rodada. */
export function agoraParaPedir(cfg: CfgDelivery | null, agora = Date.now(), fechados?: Map<string, string>) {
  const hcfg = lerConfigHorarios(cfg?.config);
  const tempos = lerTempos(cfg);
  const estado = estadoDelivery(hcfg, agora, fechados);
  const ligado = cfg?.aberto !== false;
  return {
    paraJa: ligado && estado.livre, fechaEm: estado.fechaEm, tempoEntrega: tempos.entrega, tempoRetirada: tempos.retirada,
    horarios: ligado ? slotsAgendamento(hcfg, agora, Math.min(tempos.entrega, tempos.retirada), fechados).map((s) => s.label) : [],
    soRetirada: entregaBloqueada(cfg?.config, null, agora),
  };
}
