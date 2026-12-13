// Atendente (IA) do WhatsApp, MODO SILENCIOSO (migration 0358): só no
// servidor. A cada rodada lê as mensagens novas dos clientes, pergunta à IA o
// que ela responderia e GUARDA o rascunho em wpp_ia_rascunhos. NÃO envia nada
// ao cliente: quem compara e avalia é o dono, em Delivery → WhatsApp →
// Atendente. As regras (vezes, textos, leitura da resposta) estão em
// wpp-atendente.ts.
import Anthropic from "@anthropic-ai/sdk";
import { createAdminClient } from "@/lib/supabase/admin";
import { buscarTodas } from "@/lib/supabase/todas";
import { mensagemDe } from "@/lib/saude";
import { foneChave } from "@/lib/telefone";
import { pedeSair } from "@/lib/wpp-botao";
import { linkCardapio } from "@/lib/whatsapp-marketing";
import { estadoDelivery, lerConfigHorarios } from "@/lib/delivery-horarios";
import { lerTempos } from "@/lib/delivery-tempos";
import { lerModoTaxa } from "@/lib/delivery-areas";
import { lerCidades } from "@/lib/delivery-cidades";
import { resumoHorarios, type Horarios } from "@/lib/disponibilidade";
import { lerConfigPizzas } from "@/lib/pizzas-horario";
import { emFalta } from "@/lib/sabor-em-falta";
import { aPartirDosCombos, type EtapaPreco } from "@/lib/combo-preco";
import {
  ESQUEMA_ATENDENTE, MODELO_ATENDENTE, custoAtendente, instrucoesAtendente, lerRascunho, montarConhecimento,
  montarConversa, perguntaDaVez, vezesPendentes,
  type DadosDaCasa, type MsgConversa, type PedidoDoCliente, type Rascunho, type UsoIA, type Vez,
} from "@/lib/wpp-atendente";
import { semMeioEmoji } from "@/lib/wpp-estudo";

type Admin = ReturnType<typeof createAdminClient>;

export const atendenteConfigurada = () => !!process.env.ANTHROPIC_API_KEY;

const POR_RODADA = 24;        // rascunhos por empresa a cada rodada
const JUNTAS = 4;             // chamadas à IA ao mesmo tempo
const TEMPO_MAX_MS = 75_000;  // depois disso não começa outra (a rotina tem 120 s)
const JANELA_MS = 30 * 3600_000;

/** Tudo que a IA sabe sobre a casa, lido do cadastro na hora. */
export async function dadosDaCasa(admin: Admin, emp: string, sabe: { daCasa: string | null; jeito: string | null }, agora = Date.now()): Promise<{ dados: DadosDaCasa; situacao: string }> {
  const [
    { data: empresa }, { data: cfg }, { data: areas }, { data: cats }, { data: itens },
    { data: grupos }, opcoes, { data: tamanhos }, { data: sabores }, { data: saborPrecos }, { data: cfgPizzas },
  ] = await Promise.all([
    admin.from("empresas").select("nome, nome_curto").eq("id", emp).maybeSingle(),
    admin.from("delivery_config").select("origem_endereco, taxa_base, preco_km, raio_max_km, tempo_preparo_min, aberto, config, aviso").eq("empresa_id", emp).maybeSingle(),
    admin.from("delivery_areas").select("nome, valor").eq("ativo", true).eq("empresa_id", emp).order("ordem"),
    admin.from("pdv_categorias").select("nome, ordem, horarios, canal_app, disponivel").eq("empresa_id", emp).order("ordem"),
    admin.from("pdv_itens").select("id, nome, categoria, preco, promo_preco, descricao, horarios, combo").eq("ativo", true).eq("canal_app", true).eq("disponivel", true).eq("empresa_id", emp).order("ordem", { nullsFirst: false }).order("nome").limit(1000),
    admin.from("pdv_item_grupos").select("id, item_id, min, max, permite_repetir, media").eq("empresa_id", emp).limit(1000),
    buscarTodas<{ grupo_id: string; preco: number }>((de, ate) => admin.from("pdv_item_opcoes").select("grupo_id, preco").eq("ativo", true).eq("empresa_id", emp).order("id").range(de, ate)),
    admin.from("pdv_pizza_tamanhos").select("id, nome, max_sabores, fatias").eq("empresa_id", emp).order("ordem"),
    admin.from("pdv_pizza_sabores").select("id, nome, em_falta_ate").eq("ativo", true).eq("empresa_id", emp).order("ordem").limit(1000),
    buscarTodas<{ sabor_id: string; tamanho_id: string; preco: number }>((de, ate) => admin.from("pdv_pizza_sabor_precos").select("sabor_id, tamanho_id, preco").eq("empresa_id", emp).order("sabor_id").order("tamanho_id").range(de, ate)).then((data) => ({ data })),
    admin.from("pdv_config").select("chave, valor").eq("empresa_id", emp).like("chave", "pizzas_%"),
  ]);

  const e = (empresa ?? {}) as { nome?: string | null; nome_curto?: string | null };
  const c = (cfg ?? {}) as { origem_endereco?: string | null; taxa_base?: number | null; preco_km?: number | null; raio_max_km?: number | null; tempo_preparo_min?: number | null; aberto?: boolean | null; config?: unknown; aviso?: string | null };
  const hcfg = lerConfigHorarios(c.config);
  const ligado = c.aberto !== false;
  const estado = estadoDelivery(hcfg, agora);
  const listaAreas = ((areas as { nome: string; valor: number }[] | null) ?? []).map((a) => ({ nome: a.nome, valor: Number(a.valor) || 0 }));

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
    quando: resumoHorarios(categorias.find((x) => x.nome === nome)?.horarios ?? null),
    itens: linhas.filter((i) => i.categoria === nome).map((i) => ({
      nome: i.nome, preco: aPartir.get(i.id) ?? i.preco, descricao: i.descricao, quando: resumoHorarios(i.horarios), combo: i.combo,
    })),
  }));

  const pizzasCfg = lerConfigPizzas(Object.fromEntries(((cfgPizzas as { chave: string; valor: string }[] | null) ?? []).map((r) => [r.chave, r.valor])));
  const saboresOk = ((sabores as { id: string; nome: string; em_falta_ate: string | null }[] | null) ?? []).filter((s) => !emFalta(s.em_falta_ate, agora));
  const idsOk = new Set(saboresOk.map((s) => s.id));
  const precos = ((saborPrecos as { sabor_id: string; tamanho_id: string; preco: number }[] | null) ?? []).filter((p) => idsOk.has(p.sabor_id) && Number(p.preco) > 0);
  const tams = ((tamanhos as { id: string; nome: string; max_sabores: number; fatias: number | null }[] | null) ?? []).map((t) => {
    const vs = precos.filter((p) => p.tamanho_id === t.id).map((p) => Number(p.preco));
    return { nome: t.nome, fatias: t.fatias, maxSabores: Number(t.max_sabores) || 1, de: vs.length ? Math.min(...vs) : null, ate: vs.length ? Math.max(...vs) : null };
  });

  const dados: DadosDaCasa = {
    nome: e.nome_curto?.trim() || e.nome?.trim() || "restaurante",
    endereco: c.origem_endereco?.trim() || null,
    link: linkCardapio({}),
    deliveryLigado: ligado,
    turnos: hcfg.turnos.map((t) => ({ nome: t.nome, dias: t.dias, agendaAbre: t.agendaAbre, livreAbre: t.livreAbre, livreFecha: t.livreFecha })),
    pedidoMinimo: hcfg.pedidoMinimo,
    tempos: lerTempos(c),
    cidades: lerCidades(c.config),
    taxa: lerModoTaxa(c.config, listaAreas.length > 0) === "area"
      ? { modo: "area", areas: listaAreas }
      : { modo: "distancia", base: Number(c.taxa_base) || 0, porKm: Number(c.preco_km) || 0, raioKm: Number(c.raio_max_km) > 0 ? Number(c.raio_max_km) : null },
    aviso: c.aviso ?? null,
    cardapio,
    pizzas: tams.length ? { quando: resumoHorarios(pizzasCfg.horarios), ligadas: pizzasCfg.disponivel, tamanhos: tams, sabores: saboresOk.map((s) => s.nome) } : null,
    daCasa: sabe.daCasa,
    jeito: sabe.jeito,
  };
  const situacao = !ligado
    ? "Os pedidos pelo link estão desligados pela loja agora."
    : estado.livre
      ? `O link está aceitando pedidos para agora, até as ${estado.fechaEm}.`
      : `O link não aceita pedido para agora${estado.proximaAbertura ? `; volta a aceitar ${estado.proximaAbertura.texto}` : ""}.${estado.agendamentoAberto ? " Já dá para agendar pelo link." : ""}`;
  return { dados, situacao };
}

type Chamada = { ok: true; rascunho: Rascunho; uso: UsoIA } | { ok: false; erro: string; uso: UsoIA; guardar: boolean };

/** Uma pergunta à IA. `guardar` = a falha é da resposta (não adianta repetir). */
async function perguntar(client: Anthropic, sistema: string, conversa: string): Promise<Chamada> {
  let uso: UsoIA = { entrada: 0, saida: 0, cacheLeitura: 0, cacheEscrita: 0 };
  try {
    const r = await client.messages.create({
      model: MODELO_ATENDENTE,
      max_tokens: 4000,
      output_config: { effort: "medium", format: { type: "json_schema", schema: ESQUEMA_ATENDENTE } },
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
    return { ok: true, rascunho, uso };
  } catch (e) {
    return { ok: false, erro: e instanceof Error ? e.message.slice(0, 300) : "falhou", uso, guardar: false };
  }
}

type LinhaMsg = { id: string; direcao: "entrada" | "saida"; telefone: string; texto: string | null; template: string | null; payload: { nome?: string | null; tipo?: string | null } | null; criado_em: string };

/** Uma rodada de UMA empresa: devolve quantos rascunhos guardou e quantas falharam. */
export async function rodarAtendenteDaEmpresa(admin: Admin, emp: string, sabe: { daCasa: string | null; jeito: string | null }, inicio = Date.now()): Promise<{ rascunhos: number; falhas: number; erro: string | null }> {
  const agora = Date.now();
  const desde = new Date(agora - JANELA_MS).toISOString();
  const [msgs, feitos] = await Promise.all([
    buscarTodas<LinhaMsg>((de, ate) => admin.from("whatsapp_mensagens").select("id, direcao, telefone, texto, template, payload, criado_em")
      .eq("empresa_id", emp).gte("criado_em", desde).order("criado_em").order("id").range(de, ate)),
    buscarTodas<{ telefone: string; ate_em: string }>((de, ate) => admin.from("wpp_ia_rascunhos").select("telefone, ate_em")
      .eq("empresa_id", emp).gte("ate_em", desde).order("ate_em").order("id").range(de, ate)),
  ]);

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
    g.msgs.push({ id: m.id, direcao: m.direcao, texto: m.texto, tipo: m.direcao === "entrada" ? m.payload?.tipo ?? "text" : null, em: Date.parse(m.criado_em), modelo: m.template });
    porFone.set(k, g);
  }

  const fila: { chave: string; telefone: string; nome: string | null; vez: Vez }[] = [];
  for (const [chave, g] of porFone) {
    for (const vez of vezesPendentes(g.msgs, { depoisDe: jaFoiAte.get(chave) ?? 0, agora })) fila.push({ chave, telefone: g.telefone, nome: g.nome, vez });
  }
  if (fila.length === 0) return { rascunhos: 0, falhas: 0, erro: null };
  fila.sort((a, b) => a.vez.ateEm - b.vez.ateEm);
  const lote = fila.slice(0, POR_RODADA);

  const [{ dados, situacao }, { data: peds }] = await Promise.all([
    dadosDaCasa(admin, emp, sabe, agora),
    admin.from("delivery_pedidos").select("telefone, numero_turno, status, tipo, criado_em, agendado_para, previsao_em, pix_status, forma_pagamento")
      .eq("empresa_id", emp).gte("criado_em", new Date(agora - 48 * 3600_000).toISOString()).order("criado_em", { ascending: false }).limit(1000),
  ]);
  const pedidosDe = new Map<string, PedidoDoCliente[]>();
  for (const p of (peds as { telefone: string | null; numero_turno: number | null; status: string; tipo: string | null; criado_em: string; agendado_para: string | null; previsao_em: string | null; pix_status: string | null }[] | null) ?? []) {
    const k = foneChave(p.telefone);
    if (!k) continue;
    const lista = pedidosDe.get(k) ?? [];
    if (lista.length < 3) lista.push({
      numero: p.numero_turno != null ? `nº ${p.numero_turno}` : null, status: p.status, tipo: p.tipo, em: Date.parse(p.criado_em),
      agendadoPara: p.agendado_para ? Date.parse(p.agendado_para) : null, previsaoEm: p.previsao_em ? Date.parse(p.previsao_em) : null,
      esperandoPix: p.pix_status === "aguardando",
    });
    pedidosDe.set(k, lista);
  }

  const sistema = `${instrucoesAtendente(dados.nome)}\n\n${montarConhecimento(dados)}`;
  const client = new Anthropic({ timeout: 30_000, maxRetries: 1 });
  const total: UsoIA = { entrada: 0, saida: 0, cacheLeitura: 0, cacheEscrita: 0 };
  let rascunhos = 0, falhas = 0, chamadas = 0;
  let primeiroErro: string | null = null;
  let proximo = 0;

  const trabalhar = async () => {
    while (proximo < lote.length && Date.now() - inicio < TEMPO_MAX_MS) {
      const item = lote[proximo++];
      const conversa = montarConversa(item.vez, { nome: item.nome, agora, situacao, pedidos: pedidosDe.get(item.chave) ?? [] });
      const r = await perguntar(client, sistema, conversa);
      chamadas++;
      total.entrada += r.uso.entrada; total.saida += r.uso.saida; total.cacheLeitura += r.uso.cacheLeitura; total.cacheEscrita += r.uso.cacheEscrita;
      if (!r.ok) {
        falhas++;
        primeiroErro ??= r.erro;
        if (!r.guardar) continue; // rede ou chave: a próxima rodada tenta de novo
      }
      const { error } = await admin.from("wpp_ia_rascunhos").insert({
        empresa_id: emp, telefone: item.telefone, nome: item.nome, ultima_msg_id: item.vez.ultima.id,
        de_em: new Date(item.vez.deEm).toISOString(), ate_em: new Date(item.vez.ateEm).toISOString(),
        pergunta: perguntaDaVez(item.vez) || "[sem texto]",
        ...(r.ok ? { assunto: r.rascunho.assunto, acao: r.rascunho.acao, resposta: r.rascunho.resposta || null, faltou: r.rascunho.faltou || null } : { erro: r.erro }),
        modelo: MODELO_ATENDENTE, tokens_entrada: r.uso.entrada + r.uso.cacheLeitura + r.uso.cacheEscrita, tokens_saida: r.uso.saida, custo_usd: custoAtendente(r.uso),
      });
      // 23505 = outra rodada já guardou esta vez.
      if (!error && r.ok) rascunhos++;
      else if (error && error.code !== "23505") { falhas++; primeiroErro ??= error.message; }
    }
  };
  await Promise.all(Array.from({ length: Math.min(JUNTAS, lote.length) }, trabalhar));

  if (chamadas > 0) {
    // Custo no mesmo registro do Ajudante (sem pessoa e sem texto de cliente).
    try {
      await admin.from("ajudante_uso").insert({
        empresa_id: emp, user_id: null, pergunta: `[atendente WhatsApp] ${chamadas} rascunho(s) no modo silencioso`, tela: "/delivery/whatsapp/atendente",
        modelo: MODELO_ATENDENTE, tokens_entrada: total.entrada, tokens_cache_escrita: total.cacheEscrita, tokens_cache_leitura: total.cacheLeitura,
        tokens_saida: total.saida, custo_usd: custoAtendente(total), erro: primeiroErro,
      });
    } catch { /* registrar o custo é extra */ }
  }
  return { rascunhos, falhas, erro: primeiroErro };
}

/** A rotina: todas as empresas com o modo silencioso ligado. */
export async function rodarAtendente(): Promise<{ ok: boolean; motivo?: string; empresas: number; rascunhos: number; falhas: number; erro?: string | null }> {
  const admin = createAdminClient();
  const { data: cfgs } = await admin.from("wpp_config").select("empresa_id, ia_conhecimento, ia_jeito").eq("ia_modo", "silencioso");
  const lista = (cfgs as { empresa_id: string; ia_conhecimento: string | null; ia_jeito: string | null }[] | null) ?? [];
  if (lista.length === 0) return { ok: true, motivo: "atendente desligada", empresas: 0, rascunhos: 0, falhas: 0 };
  if (!atendenteConfigurada()) return { ok: true, motivo: "falta a chave da IA (ANTHROPIC_API_KEY)", empresas: lista.length, rascunhos: 0, falhas: 0 };
  const inicio = Date.now();
  let rascunhos = 0, falhas = 0;
  let erro: string | null = null;
  for (const c of lista) {
    try {
      const r = await rodarAtendenteDaEmpresa(admin, c.empresa_id, { daCasa: c.ia_conhecimento, jeito: c.ia_jeito }, inicio);
      rascunhos += r.rascunhos; falhas += r.falhas; erro ??= r.erro;
    } catch (e) {
      falhas++;
      erro ??= mensagemDe(e).slice(0, 300);
    }
  }
  // Tudo falhando (chave errada, IA fora do ar) acende o aviso na Saúde do sistema.
  return { ok: falhas === 0 || rascunhos > 0, empresas: lista.length, rascunhos, falhas, erro };
}
