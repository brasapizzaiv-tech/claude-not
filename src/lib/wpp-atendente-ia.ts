// Atendente (IA) do WhatsApp (migrations 0358 e 0361): só no servidor. A cada
// rodada lê as mensagens novas dos clientes, pergunta à IA o que ela
// responderia e GUARDA o rascunho em wpp_ia_rascunhos. No modo "silencioso"
// para aí. No modo "responde" (interruptor na tela Delivery → WhatsApp →
// Atendente) ela ENVIA a resposta quando decidirEnvio deixa: assunto liberado,
// mensagem recente, ninguém da equipe na conversa. As regras (vezes, textos,
// leitura da resposta, quando enviar) estão em wpp-atendente.ts.
// Etapa 4 (0362), interruptor "Anotar pedido pela conversa": a IA preenche o
// campo "pedido"; o sistema confere, manda o resumo com o total e só cria o
// pedido depois do SIM do cliente (wpp-pedido.ts e wpp-pedido-ia.ts).
import Anthropic from "@anthropic-ai/sdk";
import { createAdminClient } from "@/lib/supabase/admin";
import { buscarTodas } from "@/lib/supabase/todas";
import { mensagemDe } from "@/lib/saude";
import { foneChave } from "@/lib/telefone";
import { pedeSair } from "@/lib/wpp-botao";
import { linkCardapio } from "@/lib/whatsapp-marketing";
import { enviarTexto } from "@/lib/whatsapp";
import { equipeFora, estadoDelivery, lerConfigHorarios, situacaoDosPedidos } from "@/lib/delivery-horarios";
import { fechadosDoDelivery } from "@/lib/feriados-fechados";
import { lerTempos } from "@/lib/delivery-tempos";
import { lerModoTaxa, promosPossiveisHoje, type PromoTele } from "@/lib/delivery-areas";
import { lerCidades } from "@/lib/delivery-cidades";
import type { Horarios } from "@/lib/disponibilidade";
import { lerConfigPizzas } from "@/lib/pizzas-horario";
import { emFalta } from "@/lib/sabor-em-falta";
import { bordasDoTamanho } from "@/lib/pizza-borda";
import { aPartirDosCombos, type EtapaPreco } from "@/lib/combo-preco";
import {
  ESQUEMA_ATENDENTE, MAX_CORRECOES, MAX_ENVIOS_DIA_PEDIDO, MODELO_ATENDENTE, QUIETO_MS, QUIETO_RESPONDE_MS, VALIDADE_MS, avisoEquipeFora, comAutomaticas, custoAtendente, decidirEnvio, garantirAvisoFechado, instrucoesAtendente, juntarPorPreco, lerAssuntosLiberados, lerModoIA, lerRascunho, valoresDoPedido,
  montarConhecimento, montarConversa, montarCorrecoes, montarRefazer, perguntaDaVez, quandoNoLink, recadoEquipe, textosAutomaticos, tirarCumprimentoRepetido, vezesPendentes,
  type Assunto, type DadosDaCasa, type DiaPublicado, type Envio, type MarmitaDoDia, type ModoIA, type MsgConversa, type PedidoDoCliente, type Rascunho, type UsoIA, type Vez,
} from "@/lib/wpp-atendente";
import { mascarar, semMeioEmoji } from "@/lib/wpp-estudo";
import { marcasDoDia, MARMITAS, type Marmitas, type QualMarmita } from "@/lib/marmitas-marcas";
import { addDiasIso, diaSemanaIso } from "@/lib/dia-cardapio";
import { montarReservasCheias, turnosCheios, type LimiteTurno } from "@/lib/reservas-lotacao";
import { PIX_PRAZO_MIN } from "@/lib/delivery-pix-prazo";
import { lerPartes } from "@/lib/pagamento-dividido";
import { ESQUEMA_PEDIDO, PEDE_SIM, esperaSim, lerPedidoIA, linhaDaEntrega, montarBlocoPedir, montarParaPedido, montarResumo, pareceSim, textosDoPedidoCriado, type PedidoIA, type Proposta } from "@/lib/wpp-pedido";
import { agoraParaPedir, criarPedidoDaConversa, dadosParaPedir, enderecosDoCliente, entregaDoEndereco, montarProposta, type PropostaGuardada } from "@/lib/wpp-pedido-ia";

type Admin = ReturnType<typeof createAdminClient>;

export const atendenteConfigurada = () => !!process.env.ANTHROPIC_API_KEY;

const POR_RODADA = 24;        // rascunhos por empresa a cada rodada
const JUNTAS = 4;             // chamadas à IA ao mesmo tempo
const TEMPO_MAX_MS = 75_000;  // depois disso não começa outra (a rotina tem 120 s)
const JANELA_MS = 30 * 3600_000;

const diaSP = (ms: number) => new Date(ms).toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
const DIA_SEMANA = ["domingo", "segunda-feira", "terça-feira", "quarta-feira", "quinta-feira", "sexta-feira", "sábado"];
// O cardápio do dia é o do almoço, e o almoço mais tarde (sábado) vai até as 14:00.
const ALMOCO_ACABA = "14:00";
const horaSPde = (ms: number) => new Date(ms - 3 * 3600_000).toISOString().slice(11, 16);
const emLinhas = (t: string | null | undefined) => (t ?? "").split("\n").map((l) => l.trim()).filter(Boolean);

type LinhaDoDia = { data: string; proteinas: string | null; carboidratos: string | null; especial: string | null; marmitas: Marmitas | null; fora_do_buffet: string[] | null };
type GrupoMarmita = { item_id: string; nome: string; min: number | null; max: number | null; cardapio_fonte: string | null; cardapio_marmita: QualMarmita | null };

/**
 * O cardápio do dia que a IA pode citar: hoje (mesmo sem publicação, pra ela
 * saber que não tem) e o próximo dia publicado. As marmitas saem do próprio
 * cardápio publicado e das marcações de cada prato (a mesma regra da sincronia
 * do link, marmitas-marcas.ts), com a regra de escolha do grupo no cadastro.
 * Casa sem cardápio do dia e sem marmita ligada a ele: lista vazia.
 */
function cardapioDoDia(rows: LinhaDoDia[], hoje: string, almocoAcabou: boolean, grupos: GrupoMarmita[], itens: Map<string, { nome: string; preco: number }>): DiaPublicado[] {
  const ligados = grupos.filter((g) => g.cardapio_marmita && itens.has(g.item_id));
  if (rows.length === 0 && ligados.length === 0) return [];
  const rotulo = (data: string) => {
    const [, m, d] = data.split("-");
    const base = `${DIA_SEMANA[diaSemanaIso(data)]} ${d}/${m}`;
    return data === hoje ? `Hoje, ${base}` : data === addDiasIso(hoje, 1) ? `Amanhã, ${base}` : base[0].toUpperCase() + base.slice(1);
  };
  const umDia = (r: LinhaDoDia): DiaPublicado => {
    const prot = emLinhas(r.proteinas), carb = emLinhas(r.carboidratos);
    const fora = new Set(r.fora_do_buffet ?? []);
    const dow = diaSemanaIso(r.data);
    const marcas = marcasDoDia(r.marmitas, [...prot, ...carb], dow);
    const marmitas: MarmitaDoDia[] = [];
    for (const { k, soSabado } of MARMITAS) {
      if (soSabado && dow !== 6) continue;
      const gCarne = ligados.find((g) => g.cardapio_marmita === k && g.cardapio_fonte === "proteinas");
      const gPratos = ligados.find((g) => g.cardapio_marmita === k && g.cardapio_fonte === "carboidratos" && (!gCarne || g.item_id === gCarne.item_id));
      const itemId = (gCarne ?? gPratos)?.item_id;
      const item = itemId ? itens.get(itemId) : null;
      if (!item) continue;
      const vai = new Set(marcas[k]);
      const carnes = prot.filter((n) => vai.has(n)), pratos = carb.filter((n) => vai.has(n));
      // Marmita sem nenhum prato marcado nesse dia (a "Do Dia" antes de a cozinha marcar): não dá pra dizer o que tem.
      if (carnes.length === 0 && pratos.length === 0) continue;
      marmitas.push({
        nome: item.nome, preco: item.preco > 0 ? item.preco : null,
        carnes, maxCarnes: Math.max(1, Number(gCarne?.max) || 1),
        pratos, minPratos: Math.max(0, Number(gPratos?.min) || 0), maxPratos: Math.max(1, Number(gPratos?.max) || 1),
        extras: grupos.filter((g) => g.item_id === itemId && g.cardapio_fonte !== "proteinas" && g.cardapio_fonte !== "carboidratos").map((g) => g.nome.trim().replace(/[?.:]+$/, "")).filter(Boolean),
      });
    }
    return { rotulo: rotulo(r.data), buffet: { carnes: prot.filter((n) => !fora.has(n)), acompanhamentos: carb.filter((n) => !fora.has(n)), especial: emLinhas(r.especial) }, marmitas };
  };
  const out: DiaPublicado[] = [];
  const deHoje = rows.find((r) => r.data === hoje);
  out.push(deHoje ? { ...umDia(deHoje), passou: almocoAcabou } : { rotulo: rotulo(hoje), buffet: null, marmitas: [] });
  const proximo = rows.find((r) => r.data > hoje);
  if (proximo) out.push(umDia(proximo));
  return out;
}

/**
 * Os turnos dos próximos 60 dias em que não cabe mais reserva, pela mesma conta
 * do site. Se a agenda não puder ser lida, devolve null e ela segue sem o bloco.
 */
async function reservasCheias(admin: Admin, emp: string, hoje: string) {
  try {
    const ate = addDiasIso(hoje, 60);
    const [lim, bloq, reservas] = await Promise.all([
      admin.from("reservas_limites").select("turno, max_reservas, max_pessoas").eq("empresa_id", emp),
      admin.from("reservas_bloqueios").select("data, turno, motivo").eq("empresa_id", emp).gte("data", hoje).lte("data", ate).limit(500),
      buscarTodas<{ data: string; turno: string; pessoas: number }>(async (de, fim) => {
        const r = await admin.from("reservas").select("data, turno, pessoas").eq("empresa_id", emp).gte("data", hoje).lte("data", ate).neq("status", "cancelada").order("id").range(de, fim);
        // buscarTodas para calada no erro; aqui isso viraria "nenhum dia lotado".
        if (r.error) throw r.error;
        return r;
      }),
    ]);
    if (lim.error || bloq.error) return null;
    return turnosCheios((lim.data as LimiteTurno[] | null) ?? [], (bloq.data as { data: string; turno: string; motivo: string | null }[] | null) ?? [], reservas);
  } catch {
    return null;
  }
}

/** Tudo que a IA sabe sobre a casa, lido do cadastro na hora. */
export async function dadosDaCasa(admin: Admin, emp: string, sabe: { daCasa: string | null; jeito: string | null }, agora = Date.now()): Promise<{ dados: DadosDaCasa; situacao: string; /** Não tem ninguém da equipe na loja agora. */ fora: boolean }> {
  const [
    { data: empresa }, { data: cfg }, { data: areas }, { data: cats }, { data: itens },
    { data: grupos }, opcoes, { data: tamanhos }, { data: sabores }, { data: saborPrecos }, { data: cfgPizzas }, { data: doDiaRows }, fechados, { data: bordas }, { data: bordaPrecos }, cheios, { data: promosTele },
  ] = await Promise.all([
    admin.from("empresas").select("nome, nome_curto").eq("id", emp).maybeSingle(),
    admin.from("delivery_config").select("origem_endereco, taxa_base, preco_km, raio_max_km, tempo_preparo_min, aberto, config, aviso").eq("empresa_id", emp).maybeSingle(),
    admin.from("delivery_areas").select("id, nome, valor").eq("ativo", true).eq("empresa_id", emp).order("ordem"),
    admin.from("pdv_categorias").select("nome, ordem, horarios, canal_app, disponivel").eq("empresa_id", emp).order("ordem"),
    admin.from("pdv_itens").select("id, nome, categoria, preco, promo_preco, descricao, horarios, combo").eq("ativo", true).eq("canal_app", true).eq("disponivel", true).eq("empresa_id", emp).order("ordem", { nullsFirst: false }).order("nome").limit(1000),
    admin.from("pdv_item_grupos").select("id, item_id, nome, min, max, permite_repetir, media, ordem, cardapio_fonte, cardapio_marmita").eq("empresa_id", emp).order("ordem").limit(1000),
    buscarTodas<{ grupo_id: string; preco: number }>((de, ate) => admin.from("pdv_item_opcoes").select("grupo_id, preco").eq("ativo", true).eq("empresa_id", emp).order("id").range(de, ate)),
    admin.from("pdv_pizza_tamanhos").select("id, nome, max_sabores, fatias").eq("empresa_id", emp).order("ordem"),
    admin.from("pdv_pizza_sabores").select("id, nome, em_falta_ate").eq("ativo", true).eq("empresa_id", emp).order("ordem").limit(1000),
    buscarTodas<{ sabor_id: string; tamanho_id: string; preco: number }>((de, ate) => admin.from("pdv_pizza_sabor_precos").select("sabor_id, tamanho_id, preco").eq("empresa_id", emp).order("sabor_id").order("tamanho_id").range(de, ate)).then((data) => ({ data })),
    admin.from("pdv_config").select("chave, valor").eq("empresa_id", emp).like("chave", "pizzas_%"),
    // Cardápio do dia publicado: hoje e os próximos dias (a cozinha publica a véspera).
    admin.from("cardapio_dia").select("data, proteinas, carboidratos, especial, marmitas, fora_do_buffet")
      .eq("empresa_id", emp).eq("publicado", true).gte("data", diaSP(agora)).lte("data", addDiasIso(diaSP(agora), 3)).order("data").limit(4),
    fechadosDoDelivery(admin, emp, agora),
    admin.from("pdv_pizza_bordas").select("id, nome").eq("ativo", true).eq("empresa_id", emp).order("ordem").limit(200),
    admin.from("pdv_pizza_borda_precos").select("borda_id, tamanho_id, preco").eq("empresa_id", emp).limit(1000),
    reservasCheias(admin, emp, diaSP(agora)),
    admin.from("delivery_promocoes_tele").select("id, nome, tipo, valor, area_ids, pedido_minimo, dias, hora_ini, hora_fim, validade, ativo").eq("ativo", true).eq("empresa_id", emp),
  ]);

  const e = (empresa ?? {}) as { nome?: string | null; nome_curto?: string | null };
  const c = (cfg ?? {}) as { origem_endereco?: string | null; taxa_base?: number | null; preco_km?: number | null; raio_max_km?: number | null; tempo_preparo_min?: number | null; aberto?: boolean | null; config?: unknown; aviso?: string | null };
  const hcfg = lerConfigHorarios(c.config);
  const ligado = c.aberto !== false;
  const estado = estadoDelivery(hcfg, agora, fechados);
  const fora = equipeFora(hcfg, agora, fechados);
  const listaAreas = ((areas as { id: string; nome: string; valor: number }[] | null) ?? []).map((a) => ({ id: a.id, nome: a.nome, valor: Number(a.valor) || 0 }));
  const porArea = lerModoTaxa(c.config, listaAreas.length > 0) === "area";
  const promosEntrega = ((promosTele as PromoTele[] | null) ?? []).filter((p) => !p.validade || p.validade >= diaSP(agora)).flatMap((p) => {
    const alvo = p.area_ids?.length ? listaAreas.filter((a) => p.area_ids!.includes(a.id)) : null;
    // Promoção só de áreas que não existem mais (ou com a taxa por distância) não vale para ninguém.
    if (alvo && (alvo.length === 0 || !porArea)) return [];
    return [{
      tipo: p.tipo, valor: Number(p.valor) || 0, areas: alvo?.map((a) => ({ nome: a.nome, valor: a.valor })) ?? null, minimo: Number(p.pedido_minimo) > 0 ? Number(p.pedido_minimo) : null,
      dias: p.dias, ini: p.hora_ini, fim: p.hora_fim, vale: promosPossiveisHoje([p], alvo?.[0].id ?? null, agora).length > 0,
    }];
  });

  // Cardápio do app: o mesmo recorte do /pedir (ativo, no App e disponível),
  // mas sem esconder o que está fora do horário: a IA diz QUANDO tem.
  const categorias = (cats as { nome: string; horarios: Horarios; canal_app: boolean | null; disponivel: boolean | null }[] | null) ?? [];
  const bloqueada = new Set(categorias.filter((x) => x.canal_app === false || x.disponivel === false).map((x) => x.nome));
  const linhas = ((itens as { id: string; nome: string; categoria: string | null; preco: number; promo_preco: number | null; descricao: string | null; horarios: Horarios; combo: boolean | null }[] | null) ?? [])
    .filter((i) => !bloqueada.has(i.categoria || "Outros"))
    .map((i) => ({ ...i, categoria: i.categoria || "Outros", preco: Number(i.promo_preco ?? 0) > 0 ? Number(i.promo_preco) : Number(i.preco) || 0, combo: !!i.combo }));
  const aPartir = aPartirDosCombos(linhas, (grupos as (EtapaPreco & { item_id: string })[] | null) ?? [], opcoes);
  const ordemCat = [...categorias.map((x) => x.nome), ...linhas.map((i) => i.categoria)].filter((n, i, a) => a.indexOf(n) === i);
  const cardapio = ordemCat.map((nome) => ({
    categoria: nome,
    quando: quandoNoLink(categorias.find((x) => x.nome === nome)?.horarios, hcfg.turnos),
    itens: linhas.filter((i) => i.categoria === nome).map((i) => ({
      nome: i.nome, preco: aPartir.get(i.id) ?? i.preco, descricao: i.descricao, quando: quandoNoLink(i.horarios, hcfg.turnos), combo: i.combo,
    })),
  }));

  const pizzasCfg = lerConfigPizzas(Object.fromEntries(((cfgPizzas as { chave: string; valor: string }[] | null) ?? []).map((r) => [r.chave, r.valor])));
  const todosSabores = (sabores as { id: string; nome: string; em_falta_ate: string | null }[] | null) ?? [];
  const saboresOk = todosSabores.filter((s) => !emFalta(s.em_falta_ate, agora));
  const idsOk = new Set(saboresOk.map((s) => s.id));
  const precos = ((saborPrecos as { sabor_id: string; tamanho_id: string; preco: number }[] | null) ?? []).filter((p) => idsOk.has(p.sabor_id) && Number(p.preco) > 0);
  const tams = ((tamanhos as { id: string; nome: string; max_sabores: number; fatias: number | null }[] | null) ?? []).map((t) => {
    const vs = precos.filter((p) => p.tamanho_id === t.id).map((p) => Number(p.preco));
    return { nome: t.nome, fatias: t.fatias, maxSabores: Number(t.max_sabores) || 1, de: vs.length ? Math.min(...vs) : null, ate: vs.length ? Math.max(...vs) : null };
  });

  // O preço de cada sabor e de cada borda em cada tamanho, juntando os que custam igual.
  const tamRows = (tamanhos as { id: string; nome: string }[] | null) ?? [];
  const precoSabor = new Map(precos.map((p) => [`${p.tamanho_id}|${p.sabor_id}`, Number(p.preco)]));
  const bordaLinhas = (bordaPrecos as { borda_id: string; tamanho_id: string; preco: number }[] | null) ?? [];
  const bordaRows = (bordas as { id: string; nome: string }[] | null) ?? [];
  const bordasPor = new Map(tamRows.map((t) => [t.id, new Set(bordasDoTamanho(bordaRows, bordaLinhas, t.id).map((b) => b.id))]));
  const precosDosSabores = juntarPorPreco(saboresOk.map((s) => ({ nome: s.nome, precos: tamRows.map((t) => precoSabor.get(`${t.id}|${s.id}`) ?? null) })));
  const precosDasBordas = juntarPorPreco(bordaRows.map((b) => ({
    nome: b.nome, precos: tamRows.map((t) => (bordasPor.get(t.id)?.has(b.id) ? Number(bordaLinhas.find((p) => p.borda_id === b.id && p.tamanho_id === t.id)?.preco ?? 0) : null)),
  })));

  const dados: DadosDaCasa = {
    nome: e.nome_curto?.trim() || e.nome?.trim() || "restaurante",
    endereco: c.origem_endereco?.trim() || null,
    link: linkCardapio({}),
    deliveryLigado: ligado,
    turnos: hcfg.turnos.map((t) => ({ nome: t.nome, dias: t.dias, agendaAbre: t.agendaAbre, livreAbre: t.livreAbre, livreFecha: t.livreFecha })),
    pedidoMinimo: hcfg.pedidoMinimo,
    tempos: lerTempos(c),
    cidades: lerCidades(c.config),
    promosEntrega,
    taxa: porArea
      ? { modo: "area", areas: listaAreas }
      : { modo: "distancia", base: Number(c.taxa_base) || 0, porKm: Number(c.preco_km) || 0, raioKm: Number(c.raio_max_km) > 0 ? Number(c.raio_max_km) : null },
    aviso: c.aviso ?? null,
    diasFechados: [...fechados.keys()].filter((d) => d >= diaSP(agora)).sort(),
    // Dia em que a casa nem abre já está em diasFechados.
    reservas: montarReservasCheias(cheios?.filter((c) => !fechados.has(c.data)), diaSP(agora)),
    cardapio,
    doDia: cardapioDoDia(
      (doDiaRows as LinhaDoDia[] | null) ?? [], diaSP(agora), horaSPde(agora) >= ALMOCO_ACABA,
      (grupos as GrupoMarmita[] | null) ?? [], new Map(linhas.filter((i) => !i.combo).map((i) => [i.id, { nome: i.nome, preco: i.preco }])),
    ),
    pizzas: tams.length ? { quando: quandoNoLink(pizzasCfg.horarios, hcfg.turnos), ligadas: pizzasCfg.disponivel, tamanhos: tams, sabores: precosDosSabores, bordas: precosDasBordas, emFalta: todosSabores.filter((s) => emFalta(s.em_falta_ate, agora)).map((s) => s.nome) } : null,
    daCasa: sabe.daCasa,
    jeito: sabe.jeito,
  };
  const doLink = !ligado
    ? "Os pedidos pelo link estão desligados pela loja agora."
    : situacaoDosPedidos(estado);
  const situacao = [avisoEquipeFora(fora, estado.proximaAbertura?.texto ?? null), doLink].filter(Boolean).join(" ");
  return { dados, situacao, fora: fora !== null };
}

type Chamada = { ok: true; rascunho: Rascunho; pedido: PedidoIA | null; uso: UsoIA } | { ok: false; erro: string; uso: UsoIA; guardar: boolean };

// Com o interruptor do pedido ligado, a resposta ganha o campo "pedido".
const ESQUEMA_COM_PEDIDO = {
  ...ESQUEMA_ATENDENTE,
  properties: { ...ESQUEMA_ATENDENTE.properties, pedido: ESQUEMA_PEDIDO },
  required: [...ESQUEMA_ATENDENTE.required, "pedido"],
};

/** Uma pergunta à IA. `guardar` = a falha é da resposta (não adianta repetir). */
async function perguntar(client: Anthropic, sistema: string, conversa: string, comPedido = false): Promise<Chamada> {
  let uso: UsoIA = { entrada: 0, saida: 0, cacheLeitura: 0, cacheEscrita: 0 };
  try {
    const r = await client.messages.create({
      model: MODELO_ATENDENTE,
      max_tokens: 4000,
      output_config: { effort: "medium", format: { type: "json_schema", schema: comPedido ? ESQUEMA_COM_PEDIDO : ESQUEMA_ATENDENTE } },
      // As instruções e o cardápio são iguais pra todos os clientes da rodada.
      // Texto cortado no meio de um emoji faz a IA recusar o pedido inteiro.
      system: [{ type: "text", text: semMeioEmoji(sistema), cache_control: { type: "ephemeral" } }],
      messages: [{ role: "user", content: semMeioEmoji(conversa) }],
    });
    uso = {
      entrada: r.usage.input_tokens ?? 0, saida: r.usage.output_tokens ?? 0,
      cacheLeitura: r.usage.cache_read_input_tokens ?? 0, cacheEscrita: r.usage.cache_creation_input_tokens ?? 0,
    };
    if (r.stop_reason === "refusal" || r.stop_reason === "max_tokens") return { ok: false, erro: `a IA parou (${r.stop_reason})`, uso, guardar: true };
    const texto = r.content.map((b) => (b.type === "text" ? b.text : "")).join("");
    const rascunho = lerRascunho(texto);
    if (!rascunho) return { ok: false, erro: "a IA devolveu algo que não deu pra ler", uso, guardar: true };
    let pedido: PedidoIA | null = null;
    if (comPedido) { try { pedido = lerPedidoIA((JSON.parse(texto) as { pedido?: unknown }).pedido); } catch { pedido = null; } }
    return { ok: true, rascunho, pedido, uso };
  } catch (e) {
    return { ok: false, erro: e instanceof Error ? e.message.slice(0, 300) : "falhou", uso, guardar: false };
  }
}

type LinhaMsg = {
  id: string; direcao: "entrada" | "saida"; telefone: string; texto: string | null; template: string | null; status: string | null;
  payload: { nome?: string | null; tipo?: string | null; origem?: string | null; espera?: boolean | null } | null; criado_em: string;
};
const CAMPOS_MSG = "id, direcao, telefone, texto, template, status, payload, criado_em";

/** Uma linha de whatsapp_mensagens como as regras leem. */
const paraConversa = (m: LinhaMsg): MsgConversa => ({
  id: m.id, direcao: m.direcao, texto: m.texto, tipo: m.direcao === "entrada" ? m.payload?.tipo ?? "text" : null, em: Date.parse(m.criado_em), modelo: m.template,
  origem: m.direcao === "saida" ? m.payload?.origem ?? null : null, espera: m.direcao === "saida" && m.payload?.espera === true,
});
/**
 * Se a Meta devolver como "resposta do celular" uma mensagem que a própria
 * atendente mandou (mesmo telefone, mesmo texto, até 2 min de diferença), ela
 * não é da equipe: sem isto a atendente se calaria por uma hora a cada resposta.
 */
function semEcoDaIA(linhas: LinhaMsg[]): LinhaMsg[] {
  const daIA = linhas.filter((m) => m.direcao === "saida" && m.payload?.origem === "ia");
  if (daIA.length === 0) return linhas;
  return linhas.filter((m) => !(m.direcao === "saida" && m.payload?.origem === "celular"
    && daIA.some((i) => i.texto === m.texto && foneChave(i.telefone) === foneChave(m.telefone) && Math.abs(Date.parse(i.criado_em) - Date.parse(m.criado_em)) <= 120_000)));
}
// Mensagem da loja que a Meta recusou nunca chegou ao cliente: não conta como resposta.
const naoChegou = (m: LinhaMsg) => m.direcao === "saida" && m.status === "failed";

/** Como a atendente está ligada numa empresa (wpp_config). */
export type ConfigAtendente = { daCasa: string | null; jeito: string | null; modo?: ModoIA; assuntos?: Assunto[]; avisaEspera?: boolean; /** Anotar pedido pela conversa (etapa 4). */ pedidos?: boolean };

/** As últimas respostas que o dono corrigiu na tela, como exemplos pra IA. */
async function correcoesDoDono(admin: Admin, emp: string): Promise<string> {
  const { data } = await admin.from("wpp_ia_rascunhos").select("pergunta, resposta, resposta_corrigida, avaliacao_nota")
    .eq("empresa_id", emp).eq("avaliacao", "corrigida").not("resposta_corrigida", "is", null).order("avaliado_em", { ascending: false }).limit(MAX_CORRECOES);
  const linhas = (data as { pergunta: string; resposta: string | null; resposta_corrigida: string; avaliacao_nota: string | null }[] | null) ?? [];
  // O que o cliente escreveu vai sem telefone, e-mail ou documento.
  return montarCorrecoes(linhas.map((l) => ({ pergunta: mascarar(l.pergunta), resposta: l.resposta, corrigida: l.resposta_corrigida, explicacao: l.avaliacao_nota })));
}

/**
 * O dono explicou na tela o que a resposta tinha de errado: a IA escreve de
 * novo, com as mesmas instruções, o mesmo cadastro e as correções que a rotina
 * usa. Nada é enviado ao cliente nem gravado aqui: o texto volta pra tela e o
 * dono confere antes de salvar como correção.
 */
export async function refazerResposta(
  admin: Admin, emp: string, sabe: { daCasa: string | null; jeito: string | null },
  p: { pergunta: string; em: number; resposta: string | null; equipe: string[]; explicacao: string },
): Promise<{ ok: true; texto: string; faltou: string; uso: UsoIA } | { ok: false; erro: string; uso: UsoIA }> {
  const agora = Date.now();
  const [{ dados, situacao }, correcoes] = await Promise.all([
    dadosDaCasa(admin, emp, sabe, agora),
    correcoesDoDono(admin, emp).catch(() => ""),
  ]);
  const sistema = `${instrucoesAtendente(dados.nome)}\n\n${montarConhecimento(dados)}${correcoes ? `\n\n${correcoes}` : ""}`;
  // O que o cliente e a equipe escreveram vai sem telefone, e-mail ou documento.
  const conversa = montarRefazer({ pergunta: mascarar(p.pergunta), em: p.em, agora, situacao, resposta: p.resposta, equipe: p.equipe.map((e) => mascarar(e)), explicacao: p.explicacao });
  const r = await perguntar(new Anthropic({ timeout: 45_000, maxRetries: 1 }), sistema, conversa);
  if (!r.ok) return { ok: false, erro: r.erro, uso: r.uso };
  if (!r.rascunho.resposta) return { ok: false, erro: "a IA não escreveu uma resposta nova", uso: r.uso };
  return { ok: true, texto: r.rascunho.resposta, faltou: r.rascunho.faltou, uso: r.uso };
}

/**
 * Modo "responde": manda a resposta ao cliente, se ainda puder. Lê a conversa de
 * novo na hora (alguém da equipe ou o próprio cliente pode ter escrito enquanto
 * a IA pensava). Devolve o que guardar no rascunho.
 */
type CfgEnvio = { assuntos: Assunto[]; avisaEspera: boolean; maxEnvios?: number; /** Textos que o WhatsApp do celular manda sozinho (textosAutomaticos). */ automaticos?: Set<string>; /** Não tem ninguém da equipe na loja agora. */ fora?: boolean };
type ItemFila = { chave: string; telefone: string; nome: string | null; vez: Vez };

/** Lê a conversa de novo, na hora, e decide outra vez se esta resposta ainda pode ir. */
async function conferirAntesDeEnviar(admin: Admin, emp: string, item: Pick<ItemFila, "chave" | "vez">, rascunho: Rascunho, cfg: CfgEnvio): Promise<Envio> {
  const { data, error } = await admin.from("whatsapp_mensagens").select(CAMPOS_MSG)
    .eq("empresa_id", emp).gte("criado_em", new Date(Date.now() - 25 * 3600_000).toISOString()).like("telefone", `%${item.chave.slice(-8)}`).order("criado_em").limit(1000);
  if (error) return { enviar: false, motivo: "Não deu pra conferir a conversa antes de enviar." };
  const lida = semEcoDaIA(((data as LinhaMsg[] | null) ?? []).filter((m) => foneChave(m.telefone) === item.chave && !naoChegou(m))).map(paraConversa);
  // A saudação automática pode ter chegado só agora, enquanto a IA pensava.
  const conversa = comAutomaticas(lida, new Set([...(cfg.automaticos ?? []), ...textosAutomaticos([lida])]));
  // Sem a própria mensagem do cliente na leitura, a conferência não vale: não envia.
  if (!conversa.some((m) => m.id === item.vez.ultima.id)) return { enviar: false, motivo: "Não deu pra conferir a conversa antes de enviar." };
  return decidirEnvio({ rascunho, vez: item.vez, conversa, agora: Date.now(), assuntos: cfg.assuntos, avisaEspera: cfg.avisaEspera, maxEnvios: cfg.maxEnvios });
}

type FimDoEnvio = {
  envio: "enviada" | "falhou" | null; envio_motivo: string | null; envio_wa_id?: string | null; envio_em?: string;
  resposta?: string; faltou?: string | null; pedido?: PropostaGuardada | null; pedido_passo?: "resumo" | "criado" | "falhou" | null; pedido_id?: string | null;
};

/**
 * O cliente disse SIM ao resumo: confere a conversa, cria o pedido e manda a
 * confirmação (com Pix, o código vai sozinho numa segunda mensagem). Se alguma
 * coisa mudou desde o resumo, não cria: manda o que mudou.
 */
async function criarEEnviar(admin: Admin, emp: string, item: ItemFila, rascunho: Rascunho, rascunhoId: string, cfg: CfgEnvio, guardada: Pick<Proposta, "entrada" | "total">): Promise<FimDoEnvio> {
  const d = await conferirAntesDeEnviar(admin, emp, item, rascunho, cfg);
  if (!d.enviar) return { envio: null, envio_motivo: d.motivo || null, resposta: "[não criou o pedido]", pedido_passo: null };
  const mandar = (texto: string, extra?: Record<string, unknown>) => enviarTexto(item.telefone, texto, null, { empresaId: emp, payload: { origem: "ia", rascunho_id: rascunhoId, ...extra } });
  const c = await criarPedidoDaConversa(admin, emp, guardada, { telefone: item.telefone, nomeWpp: item.nome });
  if (!c.ok) {
    const texto = c.mudou ? `Uma coisa mudou desde o resumo que te mandei, então confere de novo:\n\n${montarResumo(c.mudou).replace(/^Confere o seu pedido:\n\n/, "")}`
      : c.interno ? recadoEquipe(cfg.fora === true) : c.mensagem;
    const r = await mandar(texto, c.interno ? { espera: true } : undefined);
    return {
      resposta: texto, ...(c.mudou ? { pedido: c.mudou, pedido_passo: "resumo" as const } : { pedido_passo: "falhou" as const }), ...(c.interno ? { faltou: c.mensagem.slice(0, 500) } : {}),
      ...(r.ok ? { envio: "enviada" as const, envio_motivo: null, envio_wa_id: r.waId, envio_em: new Date().toISOString() } : { envio: "falhou" as const, envio_motivo: `A Meta recusou: ${r.erro}`.slice(0, 300) }),
    };
  }
  const textos = textosDoPedidoCriado({
    numero: c.numero, total: c.total, valorPix: c.pix?.valor ?? null, copiaECola: c.pix?.copiaECola ?? null, prazoMin: PIX_PRAZO_MIN,
    pixFalhou: c.pixFalhou, aceito: c.aceito, agendado: c.agendado, link: `${linkCardapio({})}/acompanhar/${c.id}`,
  });
  const r = await mandar(textos[0], { pedido_id: c.id });
  // O código do Pix vai sozinho, pra copiar com um toque.
  const r2 = textos[1] ? await mandar(textos[1], { pedido_id: c.id }) : null;
  const falhou = !r.ok ? r.erro : r2 && !r2.ok ? `o código do Pix não foi (${r2.erro})` : null;
  return {
    resposta: textos[0], pedido_passo: "criado", pedido_id: c.id,
    ...(falhou ? { envio: "falhou" as const, envio_motivo: `O pedido foi criado, mas a mensagem falhou: ${falhou}`.slice(0, 300) } : { envio: "enviada" as const, envio_motivo: null, envio_wa_id: r.ok ? r.waId : null, envio_em: new Date().toISOString() }),
  };
}

async function enviarResposta(admin: Admin, emp: string, item: ItemFila, rascunho: Rascunho, rascunhoId: string, cfg: CfgEnvio): Promise<FimDoEnvio> {
  const d = await conferirAntesDeEnviar(admin, emp, item, rascunho, cfg);
  if (!d.enviar) return { envio: null, envio_motivo: d.motivo || null };
  const r = await enviarTexto(item.telefone, d.texto, null, { empresaId: emp, payload: { origem: "ia", rascunho_id: rascunhoId, ...(d.espera ? { espera: true } : {}) } });
  if (!r.ok) return { envio: "falhou", envio_motivo: `A Meta recusou: ${r.erro}`.slice(0, 300) };
  return { envio: "enviada", envio_motivo: null, envio_wa_id: r.waId, envio_em: new Date().toISOString() };
}

/** Uma rodada de UMA empresa (soTelefones = só estas conversas, por foneChave): devolve quantos rascunhos guardou, quantas respostas enviou e quantas falharam. */
export async function rodarAtendenteDaEmpresa(admin: Admin, emp: string, sabe: ConfigAtendente, inicio = Date.now(), soTelefones?: Set<string>): Promise<{ rascunhos: number; enviadas: number; falhas: number; erro: string | null }> {
  const agora = Date.now();
  const responde = sabe.modo === "responde";
  const anota = sabe.pedidos === true;
  const cfgEnvio: CfgEnvio = { assuntos: sabe.assuntos ?? [], avisaEspera: sabe.avisaEspera === true, ...(anota ? { maxEnvios: MAX_ENVIOS_DIA_PEDIDO } : {}) };
  const desde = new Date(agora - JANELA_MS).toISOString();
  // A rotina roda a cada minuto: sem cliente escrevendo nas últimas horas, nem lê as conversas.
  const { data: recente, error: erroRecente } = await admin.from("whatsapp_mensagens").select("id")
    .eq("empresa_id", emp).eq("direcao", "entrada").gte("criado_em", new Date(agora - VALIDADE_MS - 30 * 60_000).toISOString()).limit(1);
  if (!erroRecente && (recente ?? []).length === 0) return { rascunhos: 0, enviadas: 0, falhas: 0, erro: null };
  const [todas, feitos] = await Promise.all([
    buscarTodas<LinhaMsg>((de, ate) => admin.from("whatsapp_mensagens").select(CAMPOS_MSG)
      .eq("empresa_id", emp).gte("criado_em", desde).order("criado_em").order("id").range(de, ate)),
    buscarTodas<{ telefone: string; ate_em: string }>((de, ate) => admin.from("wpp_ia_rascunhos").select("telefone, ate_em")
      .eq("empresa_id", emp).gte("ate_em", desde).order("ate_em").order("id").range(de, ate)),
  ]);
  const msgs = semEcoDaIA(todas.filter((m) => !naoChegou(m)));

  const jaFoiAte = new Map<string, number>();
  for (const f of feitos) {
    const k = foneChave(f.telefone);
    if (k) jaFoiAte.set(k, Math.max(jaFoiAte.get(k) ?? 0, Date.parse(f.ate_em)));
  }
  const porFone = new Map<string, { telefone: string; nome: string | null; msgs: MsgConversa[] }>();
  for (const m of msgs) {
    const k = foneChave(m.telefone);
    if (!k) continue;
    // "SAIR" já é tratado na hora pelo webhook: não é pergunta pra IA.
    if (m.direcao === "entrada" && pedeSair(m.texto ?? "")) continue;
    const g = porFone.get(k) ?? { telefone: m.telefone, nome: null, msgs: [] };
    if (m.direcao === "entrada") { g.telefone = m.telefone; g.nome = m.payload?.nome ?? g.nome; }
    g.msgs.push(paraConversa(m));
    porFone.set(k, g);
  }

  // Saudação que o WhatsApp do celular manda sozinho não é alguém da equipe.
  const automaticos = textosAutomaticos([...porFone.values()].map((g) => g.msgs));
  for (const g of porFone.values()) g.msgs = comAutomaticas(g.msgs, automaticos);
  cfgEnvio.automaticos = automaticos;

  const fila: ItemFila[] = [];
  for (const [chave, g] of porFone) {
    if (soTelefones && !soTelefones.has(chave)) continue;
    for (const vez of vezesPendentes(g.msgs, { depoisDe: jaFoiAte.get(chave) ?? 0, agora, quietoMs: responde ? QUIETO_RESPONDE_MS : QUIETO_MS })) fila.push({ chave, telefone: g.telefone, nome: g.nome, vez });
  }
  if (fila.length === 0) return { rascunhos: 0, enviadas: 0, falhas: 0, erro: null };
  // Respondendo de verdade, quem acabou de escrever vem primeiro (ninguém espera atrás de mensagem velha).
  fila.sort((a, b) => (responde ? b.vez.ateEm - a.vez.ateEm : a.vez.ateEm - b.vez.ateEm));
  const lote = fila.slice(0, POR_RODADA);

  const [{ dados, situacao, fora }, { data: peds }, correcoes, paraPedir, comPedido] = await Promise.all([
    dadosDaCasa(admin, emp, { daCasa: sabe.daCasa, jeito: sabe.jeito }, agora),
    admin.from("delivery_pedidos").select("telefone, numero_turno, status, tipo, criado_em, agendado_para, previsao_em, pix_status, forma_pagamento, comanda_id, taxa_entrega, desconto, pagamentos, troco_para, pago")
      .eq("empresa_id", emp).gte("criado_em", new Date(agora - 48 * 3600_000).toISOString()).order("criado_em", { ascending: false }).limit(1000),
    correcoesDoDono(admin, emp).catch(() => ""),
    anota ? dadosParaPedir(admin, emp, agora) : null,
    // Rascunhos recentes com pedido: o mais novo de cada telefone diz se há um resumo esperando o SIM.
    anota ? admin.from("wpp_ia_rascunhos").select("telefone, ate_em, pedido, pedido_passo, envio, envio_em")
      .eq("empresa_id", emp).not("pedido_passo", "is", null).gte("ate_em", new Date(agora - 3 * 3600_000).toISOString()).order("ate_em").limit(1000) : null,
  ]);
  cfgEnvio.fora = fora;
  // Resumo que vale: foi enviado de verdade, há menos de 40 minutos, e nada de pedido veio depois dele.
  type LinhaPedido = { telefone: string; ate_em: string; pedido: PropostaGuardada | null; pedido_passo: string | null; envio: string | null; envio_em: string | null };
  const ultimoPedido = new Map<string, LinhaPedido>();
  for (const l of ((comPedido?.data as LinhaPedido[] | null) ?? [])) { const k = foneChave(l.telefone); if (k) ultimoPedido.set(k, l); }
  const resumoPendente = (chave: string): PropostaGuardada | null => {
    const l = ultimoPedido.get(chave);
    if (!l || l.pedido_passo !== "resumo" || l.envio !== "enviada" || !l.pedido || !l.envio_em) return null;
    return agora - Date.parse(l.envio_em) <= 40 * 60_000 ? l.pedido : null;
  };
  const agoraPedir = paraPedir ? agoraParaPedir(paraPedir.cfg, agora, paraPedir.fechados) : null;
  const horaSP = (iso: string) => new Date(iso).toLocaleTimeString("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" });
  const pedidosDe = new Map<string, PedidoDoCliente[]>();
  type LinhaPed = {
    telefone: string | null; numero_turno: number | null; status: string; tipo: string | null; criado_em: string; agendado_para: string | null; previsao_em: string | null; pix_status: string | null;
    forma_pagamento: string | null; comanda_id: string | null; taxa_entrega: number | null; desconto: number | null; pagamentos: unknown; troco_para: number | null; pago: boolean | null;
  };
  // Só de quem está na fila desta rodada: os itens e o valor de cada pedido (para "quanto deu?").
  const naFila = new Set(lote.map((i) => i.chave));
  const comValor: { ped: PedidoDoCliente; linha: LinhaPed }[] = [];
  for (const p of (peds as LinhaPed[] | null) ?? []) {
    const k = foneChave(p.telefone);
    if (!k) continue;
    const lista = pedidosDe.get(k) ?? [];
    if (lista.length < 3) {
      const ped: PedidoDoCliente = {
        numero: p.numero_turno != null ? `nº ${p.numero_turno}` : null, status: p.status, tipo: p.tipo, em: Date.parse(p.criado_em),
        agendadoPara: p.agendado_para ? Date.parse(p.agendado_para) : null, previsaoEm: p.previsao_em ? Date.parse(p.previsao_em) : null,
        esperandoPix: p.pix_status === "aguardando",
      };
      lista.push(ped);
      if (naFila.has(k) && p.comanda_id) comValor.push({ ped, linha: p });
    }
    pedidosDe.set(k, lista);
  }
  if (comValor.length > 0) {
    // Falhou ou veio cortado (1000 linhas): os pedidos ficam sem valor e a IA passa para a equipe.
    const { data: its, error: erroItens } = await admin.from("pdv_comanda_itens").select("comanda_id, descricao, qtd, preco_unit")
      .in("comanda_id", comValor.map((c) => c.linha.comanda_id as string)).order("criado_em").limit(1000);
    const linhas = (its as { comanda_id: string; descricao: string | null; qtd: number; preco_unit: number }[] | null) ?? [];
    if (!erroItens && linhas.length < 1000) {
      const porComanda = new Map<string, typeof linhas>();
      for (const i of linhas) { const l = porComanda.get(i.comanda_id) ?? []; l.push(i); porComanda.set(i.comanda_id, l); }
      for (const { ped, linha } of comValor) {
        ped.valores = valoresDoPedido({
          itens: porComanda.get(linha.comanda_id as string) ?? [], taxa: linha.taxa_entrega, desconto: linha.desconto,
          forma: linha.forma_pagamento, partes: lerPartes(linha.pagamentos), trocoPara: linha.troco_para, pago: linha.pago === true,
        });
      }
    }
  }

  const sistema = `${instrucoesAtendente(dados.nome, { anotaPedido: anota })}\n\n${montarConhecimento(dados)}${paraPedir ? `\n\n${montarBlocoPedir(paraPedir)}` : ""}${correcoes ? `\n\n${correcoes}` : ""}`;
  const client = new Anthropic({ timeout: 30_000, maxRetries: 1 });
  const total: UsoIA = { entrada: 0, saida: 0, cacheLeitura: 0, cacheEscrita: 0 };
  let rascunhos = 0, enviadas = 0, falhas = 0, chamadas = 0;
  let primeiroErro: string | null = null;
  let proximo = 0;

  const trabalhar = async () => {
    while (proximo < lote.length && Date.now() - inicio < TEMPO_MAX_MS) {
      const item = lote[proximo++];
      const pendente = anota ? resumoPendente(item.chave) : null;
      // Confirmação é regra do sistema, não opinião da IA: há um resumo enviado esperando, a última mensagem
      // da loja pediu o SIM, e o cliente respondeu só com o aceite (sem mudar nem perguntar nada). Nem chama a IA.
      const ultimaDaLoja = [...item.vez.contexto].reverse().find((m) => m.direcao === "saida" && m.origem !== "automatica");
      const confirma = responde && !!pendente && esperaSim(ultimaDaLoja?.texto) && pareceSim(perguntaDaVez(item.vez));
      let paraPedido: string | null = null;
      if (agoraPedir && !confirma) {
        const enderecos = await enderecosDoCliente(admin, emp, item.telefone).catch(() => []);
        const l = ultimoPedido.get(item.chave);
        paraPedido = montarParaPedido({ ...agoraPedir, enderecos, resumoEsperando: pendente && l?.envio_em ? { hora: horaSP(l.envio_em), total: pendente.total } : null });
      }
      const conversa = montarConversa(item.vez, { nome: item.nome, agora, situacao, pedidos: pedidosDe.get(item.chave) ?? [], paraPedido });
      const r: Chamada = confirma
        ? { ok: true, rascunho: { assunto: "fazer_pedido", acao: "responder", resposta: "[criando o pedido]", faltou: "" }, pedido: null, uso: { entrada: 0, saida: 0, cacheLeitura: 0, cacheEscrita: 0 } }
        : await perguntar(client, sistema, conversa, anota);
      if (!confirma) chamadas++;
      total.entrada += r.uso.entrada; total.saida += r.uso.saida; total.cacheLeitura += r.uso.cacheLeitura; total.cacheEscrita += r.uso.cacheEscrita;
      if (!r.ok) {
        falhas++;
        primeiroErro ??= r.erro;
        if (!r.guardar) continue; // rede ou chave: a próxima rodada tenta de novo
      }
      // Pedido pela conversa: no "fechar" o texto da IA dá lugar ao resumo do sistema (com o total);
      // no "confirmar", com o SIM do cliente a um resumo enviado, o pedido é criado depois de guardar o rascunho.
      let rasc: Rascunho | null = r.ok ? garantirAvisoFechado({ ...r.rascunho, resposta: tirarCumprimentoRepetido(r.rascunho.resposta, item.vez) }, fora) : null;
      let colunasPedido: { pedido?: PropostaGuardada; pedido_passo?: "resumo" | "criando" } = {};
      let criar: PropostaGuardada | null = null;
      if (r.ok && rasc && anota) {
        const base = rasc;
        // O que o sistema escreve sobre o pedido vai sempre no assunto "fazer pedido" (um interruptor só manda nisso).
        const escreve = (resposta: string): Rascunho => ({ ...base, assunto: "fazer_pedido", acao: "responder", resposta });
        const passo = r.pedido?.passo ?? "nenhum";
        if (confirma && pendente) { criar = pendente; colunasPedido = { pedido: pendente, pedido_passo: "criando" }; }
        else if (r.pedido && base.acao === "responder" && (passo === "fechar" || passo === "confirmar")) {
          // A IA achou que era confirmação, mas não foi um SIM limpo ao resumo: pede o SIM.
          if (passo === "confirmar" && pendente) rasc = escreve(PEDE_SIM);
          // "Confirmar" logo depois de um pedido já criado (um segundo "sim", um "obrigado"): vale o que ela escreveu, sem resumo novo.
          else if (passo === "confirmar" && ultimoPedido.get(item.chave)?.pedido_passo === "criado") { /* resposta normal */ }
          else {
            const c = await montarProposta(admin, emp, r.pedido, { telefone: item.telefone, nomeWpp: item.nome }).catch((e) => ({ ok: false as const, interno: true, mensagem: mensagemDe(e).slice(0, 300) }));
            if (c.ok) { rasc = escreve(montarResumo(c.proposta)); colunasPedido = { pedido: c.proposta, pedido_passo: "resumo" }; }
            else if (c.interno) rasc = { ...base, acao: "chamar_pessoa", resposta: recadoEquipe(fora), faltou: c.mensagem.slice(0, 500) };
            else rasc = escreve(c.mensagem);
          }
        }
      }
      // Já tem o endereço: o valor da entrega vai na hora, sem esperar o resumo. É do sistema, como o total.
      if (r.ok && rasc && paraPedir && !pendente && r.pedido?.passo === "montando" && rasc.acao === "responder" && rasc.resposta && !agoraPedir?.soRetirada) {
        const e = await entregaDoEndereco(admin, r.pedido, paraPedir.cidades).catch(() => null);
        if (e) {
          const { linha, chave } = linhaDaEntrega(r.pedido, e);
          if (!item.vez.contexto.some((m) => m.direcao === "saida" && m.texto?.includes(chave))) rasc = { ...rasc, resposta: `${rasc.resposta.trim()}\n\n${linha}` };
        }
      }
      // Antes de guardar já dá pra saber se nem vale tentar enviar (e por quê).
      const previa: Envio | null = responde && rasc
        ? decidirEnvio({ rascunho: rasc, vez: item.vez, conversa: porFone.get(item.chave)?.msgs ?? [], agora: Date.now(), assuntos: cfgEnvio.assuntos, avisaEspera: cfgEnvio.avisaEspera, maxEnvios: cfgEnvio.maxEnvios })
        : null;
      // Não vai poder enviar: o pedido não é criado, e o rascunho diz por quê.
      if (criar && !previa?.enviar) { criar = null; colunasPedido = {}; rasc = rasc ? { ...rasc, resposta: "[não criou o pedido]" } : rasc; }
      const { data: guardado, error } = await admin.from("wpp_ia_rascunhos").insert({
        empresa_id: emp, telefone: item.telefone, nome: item.nome, ultima_msg_id: item.vez.ultima.id,
        de_em: new Date(item.vez.deEm).toISOString(), ate_em: new Date(item.vez.ateEm).toISOString(),
        pergunta: perguntaDaVez(item.vez) || "[sem texto]",
        ...(rasc ? { assunto: rasc.assunto, acao: rasc.acao, resposta: rasc.resposta || null, faltou: rasc.faltou || null, ...colunasPedido } : { erro: r.ok ? null : r.erro }),
        modelo: MODELO_ATENDENTE, tokens_entrada: r.uso.entrada + r.uso.cacheLeitura + r.uso.cacheEscrita, tokens_saida: r.uso.saida, custo_usd: custoAtendente(r.uso),
        // "enviando" = esta rodada vai mandar. Só quem conseguiu guardar o rascunho envia (a vez é única no banco),
        // então duas rodadas ao mesmo tempo nunca respondem a mesma mensagem duas vezes.
        ...(previa ? (previa.enviar ? { envio: "enviando" } : { envio_motivo: previa.motivo || null }) : {}),
      }).select("id").maybeSingle();
      // 23505 = outra rodada já guardou esta vez.
      if (!error && r.ok) rascunhos++;
      else if (error && error.code !== "23505") { falhas++; primeiroErro ??= error.message; }
      const id = (guardado as { id: string } | null)?.id;
      if (!error && id && rasc && previa?.enviar) {
        let fim: FimDoEnvio;
        try { fim = criar ? await criarEEnviar(admin, emp, item, rasc, id, cfgEnvio, criar) : await enviarResposta(admin, emp, item, rasc, id, cfgEnvio); }
        catch (e) { fim = { envio: "falhou", envio_motivo: mensagemDe(e).slice(0, 300), ...(criar ? { pedido_passo: "falhou" as const } : {}) }; }
        await admin.from("wpp_ia_rascunhos").update(fim).eq("id", id);
        if (fim.envio === "enviada") enviadas++;
        else if (fim.envio === "falhou") { falhas++; primeiroErro ??= fim.envio_motivo; }
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(JUNTAS, lote.length) }, trabalhar));

  if (chamadas > 0) {
    // Custo no mesmo registro do Ajudante (sem pessoa e sem texto de cliente).
    try {
      await admin.from("ajudante_uso").insert({
        empresa_id: emp, user_id: null, pergunta: `[atendente WhatsApp] ${chamadas} rascunho(s)${responde ? `, ${enviadas} enviada(s)` : " no modo silencioso"}`, tela: "/delivery/whatsapp/atendente",
        modelo: MODELO_ATENDENTE, tokens_entrada: total.entrada, tokens_cache_escrita: total.cacheEscrita, tokens_cache_leitura: total.cacheLeitura,
        tokens_saida: total.saida, custo_usd: custoAtendente(total), erro: primeiroErro,
      });
    } catch { /* registrar o custo é extra */ }
  }
  return { rascunhos, enviadas, falhas, erro: primeiroErro };
}

/**
 * Chegou mensagem de cliente (webhook): espera ele parar de escrever e responde
 * na hora, sem esperar a rotina de minuto em minuto. Só onde "Responder os
 * clientes sozinha" está ligado. Se ele escreveu mais, quem responde é o aviso da
 * última mensagem; se algo falhar aqui, a rotina pega na rodada seguinte.
 */
export async function responderNaHora(telefones: string[]): Promise<void> {
  const chaves = new Set(telefones.map((t) => foneChave(t)).filter((k): k is string => !!k));
  if (chaves.size === 0 || !atendenteConfigurada()) return;
  const { count } = await createAdminClient().from("wpp_config").select("empresa_id", { count: "exact", head: true }).eq("ia_modo", "responde");
  if (!count) return;
  await new Promise((r) => setTimeout(r, QUIETO_RESPONDE_MS + 1_000));
  await rodarAtendente({ soTelefones: chaves });
}

/** A rotina: todas as empresas com a atendente ligada (silenciosa ou respondendo). Com soTelefones, só as que respondem e só essas conversas. */
export async function rodarAtendente(opts?: { soTelefones?: Set<string> }): Promise<{ ok: boolean; motivo?: string; empresas: number; rascunhos: number; enviadas: number; falhas: number; erro?: string | null }> {
  const admin = createAdminClient();
  const { data: cfgs } = await admin.from("wpp_config").select("empresa_id, ia_modo, ia_conhecimento, ia_jeito, ia_assuntos, ia_avisa_espera, ia_pedidos").in("ia_modo", opts?.soTelefones ? ["responde"] : ["silencioso", "responde"]);
  const lista = (cfgs as { empresa_id: string; ia_modo: string; ia_conhecimento: string | null; ia_jeito: string | null; ia_assuntos: unknown; ia_avisa_espera: boolean | null; ia_pedidos: boolean | null }[] | null) ?? [];
  if (lista.length === 0) return { ok: true, motivo: "atendente desligada", empresas: 0, rascunhos: 0, enviadas: 0, falhas: 0 };
  if (!atendenteConfigurada()) return { ok: true, motivo: "falta a chave da IA (ANTHROPIC_API_KEY)", empresas: lista.length, rascunhos: 0, enviadas: 0, falhas: 0 };
  const inicio = Date.now();
  let rascunhos = 0, enviadas = 0, falhas = 0;
  let erro: string | null = null;
  for (const c of lista) {
    try {
      const r = await rodarAtendenteDaEmpresa(admin, c.empresa_id, {
        daCasa: c.ia_conhecimento, jeito: c.ia_jeito, modo: lerModoIA(c.ia_modo), assuntos: lerAssuntosLiberados(c.ia_assuntos), avisaEspera: c.ia_avisa_espera === true, pedidos: c.ia_pedidos === true,
      }, inicio, opts?.soTelefones);
      rascunhos += r.rascunhos; enviadas += r.enviadas; falhas += r.falhas; erro ??= r.erro;
    } catch (e) {
      falhas++;
      erro ??= mensagemDe(e).slice(0, 300);
    }
  }
  // Tudo falhando (chave errada, IA fora do ar) acende o aviso na Saúde do sistema.
  return { ok: falhas === 0 || rascunhos > 0, empresas: lista.length, rascunhos, enviadas, falhas, erro };
}
