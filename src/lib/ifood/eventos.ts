// O que o iFood avisa (webhook) vira pedido no board do Delivery. Só no servidor.
//
// 1. guardarEventos(): cada aviso entra em ifood_eventos pelo id do iFood (ele
//    manda "pelo menos uma vez": o repetido não entra de novo).
// 2. processarEventos(): trata os que ainda não foram tratados, do mais antigo
//    pro mais novo. Pedido novo (PLC) → busca o pedido inteiro no iFood e cria
//    a comanda + o pedido "pendente" (ou já aceito, se a loja aceita sozinho).
//    Mudança de etapa feita em outro lugar (Gestor de Pedidos, app do iFood,
//    cliente cancelou) → a etapa daqui acompanha, só pra frente.
// Falhou? Fica sem "processado_em" e a rotina de 1 em 1 minuto tenta de novo.
import { createAdminClient } from "@/lib/supabase/admin";
import { adminDaEmpresa } from "@/lib/supabase/admin-empresa";
import { detalhePedido } from "@/lib/ifood/api";
import { avisarIfood } from "@/lib/ifood/saida";
import { ETAPAS_PEDIDO, lerPedidoIfood, proximoStatus, STATUS_DO_EVENTO, type EventoIfood, type PedidoIfood } from "@/lib/ifood/pedido";
import { imprimirComandaDoPedido, type Db } from "@/lib/delivery-core";
import { imprimirAgendadoSeLiberado } from "@/lib/delivery-agendados";
import { lerTempos, tempoDoTipo } from "@/lib/delivery-tempos";
import { registrarErro } from "@/lib/saude";

const MAX_TENTATIVAS = 15;

type Loja = { empresa_id: string; merchant_id: string; aceitar_sozinho: boolean };

async function lojasAtivas(): Promise<Map<string, Loja>> {
  const { data } = await createAdminClient().from("ifood_lojas").select("empresa_id, merchant_id, aceitar_sozinho").eq("ativo", true);
  return new Map(((data as Loja[] | null) ?? []).map((l) => [l.merchant_id, l]));
}

/** Guarda os avisos que chegaram. Devolve os ids (inclusive os repetidos). */
export async function guardarEventos(eventos: EventoIfood[]): Promise<string[]> {
  const validos = eventos.filter((e) => e && typeof e.id === "string" && e.id && (e.code ?? "").toUpperCase() !== "KEEPALIVE");
  if (validos.length === 0) return [];
  const lojas = await lojasAtivas();
  const linhas = validos.map((e) => ({
    id: e.id as string,
    empresa_id: lojas.get(e.merchantId ?? "")?.empresa_id ?? null,
    merchant_id: e.merchantId ?? null,
    pedido_id: e.orderId ?? null,
    codigo: (e.code ?? "").toUpperCase().slice(0, 12) || null,
    nome: (e.fullCode ?? "").slice(0, 60) || null,
    criado_em: e.createdAt && !Number.isNaN(Date.parse(e.createdAt)) ? new Date(e.createdAt).toISOString() : null,
    dados: e,
  }));
  const { error } = await createAdminClient().from("ifood_eventos").upsert(linhas, { onConflict: "id", ignoreDuplicates: true });
  if (error) throw new Error(`Não gravei os avisos do iFood: ${error.message}`);
  return linhas.map((l) => l.id);
}

type EventoGuardado = { id: string; merchant_id: string | null; pedido_id: string | null; codigo: string | null; tentativas: number; dados: EventoIfood | null };
type PedidoDaqui = { id: string; status: string; comanda_id: string | null; agendado_para: string | null; ifood_status: string | null; ifood: Record<string, unknown> | null };

const CAMPOS_PEDIDO = "id, status, comanda_id, agendado_para, ifood_status, ifood";

/**
 * Trata os avisos ainda não tratados. `ids`: só estes (o webhook, logo depois
 * de responder). Sem `ids`: a rotina, que deixa os últimos 20 segundos pro
 * webhook terminar de tratar.
 */
export async function processarEventos(opts?: { ids?: string[] }): Promise<{ tratados: number; falhas: number }> {
  const admin = createAdminClient();
  let q = admin.from("ifood_eventos")
    .select("id, merchant_id, pedido_id, codigo, tentativas, dados")
    .is("processado_em", null)
    .lt("tentativas", MAX_TENTATIVAS)
    .order("criado_em", { ascending: true, nullsFirst: true })
    .limit(60);
  if (opts?.ids) {
    if (opts.ids.length === 0) return { tratados: 0, falhas: 0 };
    q = q.in("id", opts.ids);
  } else {
    q = q.lt("recebido_em", new Date(Date.now() - 20_000).toISOString());
  }
  const { data } = await q;
  const eventos = (data as EventoGuardado[] | null) ?? [];
  if (eventos.length === 0) return { tratados: 0, falhas: 0 };
  const lojas = await lojasAtivas();
  let tratados = 0, falhas = 0;
  for (const ev of eventos) {
    try {
      const nota = await tratarEvento(ev, lojas.get(ev.merchant_id ?? "") ?? null);
      await admin.from("ifood_eventos").update({ processado_em: new Date().toISOString(), erro: nota }).eq("id", ev.id);
      tratados++;
    } catch (e) {
      falhas++;
      const n = ev.tentativas + 1;
      const mensagem = (e instanceof Error ? e.message : String(e)).slice(0, 300);
      await admin.from("ifood_eventos").update({ tentativas: n, erro: mensagem }).eq("id", ev.id);
      // Pedido novo que não entrou é grave (o iFood cancela em 8 minutos): avisa
      // na 3ª tentativa e de novo quando desistir.
      if (n === 3 || n === MAX_TENTATIVAS) {
        await registrarErro("ifood:evento", mensagem, { evento: ev.id, codigo: ev.codigo, pedido: ev.pedido_id, tentativa: n }, lojas.get(ev.merchant_id ?? "")?.empresa_id ?? null);
      }
    }
  }
  return { tratados, falhas };
}

// Devolve uma anotação (ou null) pra ficar no evento; estoura = tentar de novo.
async function tratarEvento(ev: EventoGuardado, loja: Loja | null): Promise<string | null> {
  const codigo = (ev.codigo ?? "").toUpperCase();
  if (!ev.pedido_id) return "sem pedido";
  if (!loja) return "loja do iFood não cadastrada aqui";
  const db = adminDaEmpresa(loja.empresa_id) as Db;
  const statusDoEvento = STATUS_DO_EVENTO[codigo];

  const { data: achado } = await db.from("delivery_pedidos").select(CAMPOS_PEDIDO).eq("ifood_pedido_id", ev.pedido_id).maybeSingle();
  let ped = achado as PedidoDaqui | null;

  if (!ped) {
    // Os avisos chegam fora de ordem: qualquer aviso de um pedido que ainda não
    // está aqui faz o pedido entrar (menos o que já nasce cancelado/concluído).
    if (codigo !== "PLC" && !statusDoEvento) return "pedido que não está aqui";
    if (statusDoEvento === "cancelado" || statusDoEvento === "entregue") return "pedido que nunca entrou aqui";
    // O aviso de "cancelado"/"concluído" pode ter chegado ANTES deste (fora de
    // ordem, ou o pedido novo falhou na primeira tentativa): pedido que o
    // iFood já encerrou não entra, senão ficaria no board sem ter como sair.
    const { data: fim } = await createAdminClient().from("ifood_eventos").select("id").eq("pedido_id", ev.pedido_id).in("codigo", ["CAN", "CON"]).limit(1);
    if (((fim as { id: string }[] | null) ?? []).length > 0) return "pedido já encerrado no iFood";
    const detalhe = await detalhePedido(ev.pedido_id, codigo === "PLC" ? 4 : 2);
    if (!detalhe) throw new Error("O iFood ainda não liberou os dados do pedido.");
    ped = await criarPedidoDoIfood(db, detalhe);
  }

  if (codigo === "PLC") {
    if (loja.aceitar_sozinho && ped.status === "pendente") {
      const r = await avisarIfood(ped.id, "aceito");
      if (!r.ok) throw new Error(`Não confirmei no iFood: ${r.mensagem}`);
      await aplicarStatus(db, ped, "aceito", null);
    }
    return null;
  }

  if (statusDoEvento) {
    // O iFood está nesta etapa (por nós ou por outro sistema): anota e acompanha.
    if (statusDoEvento !== "cancelado") {
      const antes = ETAPAS_PEDIDO.slice(0, ETAPAS_PEDIDO.indexOf(statusDoEvento));
      await db.from("delivery_pedidos").update({ ifood_status: statusDoEvento })
        .eq("id", ped.id).or(`ifood_status.is.null,ifood_status.in.(${antes.join(",")})`);
    }
    const novo = proximoStatus(ped.status, statusDoEvento);
    if (novo) await aplicarStatus(db, ped, novo, novo === "cancelado" ? motivoDoCancelamento(ev.dados) : null);
    return null;
  }

  const meta = (ev.dados?.metadata ?? {}) as Record<string, unknown>;
  if (codigo === "CARF") {
    // O iFood recusou o cancelamento que pedimos: o pedido continua valendo.
    const pedido = (ped.ifood?.cancelamento ?? {}) as Record<string, unknown>;
    await juntarNoResumo(db, ped, { cancelamento: { ...pedido, recusado: String(meta.CANCELLATION_REQUEST_FAILED_REASON ?? "recusado pelo iFood").slice(0, 160), recusadoEm: new Date().toISOString() } });
    return null;
  }
  if (codigo === "HSD") {
    // O cliente (ou o iFood) pediu cancelamento/negociação: a tela mostra e a loja responde.
    const m = meta as { disputeId?: string; id?: string; action?: string; message?: string; expiresAt?: string; handshakeType?: string; metadata?: { acceptCancellationReasons?: string[] }; alternatives?: unknown[] };
    await juntarNoResumo(db, ped, {
      disputa: {
        id: String(m.disputeId ?? m.id ?? ""),
        acao: String(m.action ?? ""),
        tipo: String(m.handshakeType ?? ""),
        mensagem: String(m.message ?? "").slice(0, 400),
        expiraEm: m.expiresAt ?? null,
        motivosAceite: Array.isArray(m.metadata?.acceptCancellationReasons) ? m.metadata!.acceptCancellationReasons : [],
        alternativas: Array.isArray(m.alternatives) ? m.alternatives : [],
        aberta: true,
        chegouEm: new Date().toISOString(),
      },
    });
    return null;
  }
  if (codigo === "HSS") {
    const atual = (ped.ifood?.disputa ?? null) as Record<string, unknown> | null;
    if (atual) await juntarNoResumo(db, ped, { disputa: { ...atual, aberta: false, resultado: String((meta as { status?: string }).status ?? "").slice(0, 40), fechouEm: new Date().toISOString() } });
    return null;
  }
  if (codigo === "DDCS") {
    // Entrega da casa: o iFood avisa que o código do cliente foi conferido
    // (pelo nosso app ou por outro caminho, como o link de confirmação do iFood).
    await juntarNoResumo(db, ped, (atual) => {
      const entrega = (atual.entrega ?? {}) as Record<string, unknown>;
      if (entrega.conferidoEm) return null;
      return { entrega: { ...entrega, conferidoEm: ev.dados?.createdAt ?? new Date().toISOString(), conferidoPor: "ifood" } };
    });
    return null;
  }
  if (codigo === "ADR") {
    // Entrega do iFood: quem vem buscar.
    const m = meta as { workerName?: string; workerVehicleType?: string };
    if (m.workerName) await juntarNoResumo(db, ped, { entregadorIfood: { nome: String(m.workerName).slice(0, 80), veiculo: String(m.workerVehicleType ?? "").slice(0, 30) } });
    return null;
  }
  return null; // os demais ficam guardados em ifood_eventos, sem ação aqui
}

function motivoDoCancelamento(ev: EventoIfood | null): string {
  const m = (ev?.metadata ?? {}) as Record<string, unknown>;
  const motivo = String(m.CANCEL_REASON ?? m.CANCEL_CODE_DESCRIPTION ?? "").trim();
  return `Cancelado no iFood${motivo ? `: ${motivo}` : ""}`.slice(0, 200);
}

// `mais` pode ser uma função do resumo lido agora (null = não muda nada).
async function juntarNoResumo(db: Db, ped: PedidoDaqui, mais: Record<string, unknown> | ((atual: Record<string, unknown>) => Record<string, unknown> | null)) {
  // Lê de novo antes de juntar: o painel (cancelar, responder ao cliente) grava
  // no mesmo campo e não pode ser atropelado por uma leitura velha.
  const { data } = await db.from("delivery_pedidos").select("ifood").eq("id", ped.id).maybeSingle();
  const atual = ((data as { ifood: PedidoDaqui["ifood"] } | null)?.ifood ?? ped.ifood ?? {}) as Record<string, unknown>;
  const extra = typeof mais === "function" ? mais(atual) : mais;
  if (!extra) return;
  const novo = { ...atual, ...extra } as NonNullable<PedidoDaqui["ifood"]>;
  await db.from("delivery_pedidos").update({ ifood: novo }).eq("id", ped.id);
  ped.ifood = novo;
}

const CARIMBO: Record<string, string> = {
  aceito: "aceito_em", em_preparo: "preparo_em", pronto: "pronto_em", saiu: "saiu_em", entregue: "entregue_em", cancelado: "cancelado_em",
};

// Muda a etapa AQUI por causa do iFood. Uma vez só: se o painel mudou no mesmo
// instante, o update não pega linha e nada imprime duas vezes. Sem WhatsApp: o
// telefone do iFood é mascarado e quem avisa o cliente é o próprio iFood.
async function aplicarStatus(db: Db, ped: PedidoDaqui, novo: string, motivo: string | null) {
  const agora = new Date().toISOString();
  const patch: Record<string, unknown> = { status: novo, [CARIMBO[novo]]: agora };
  if (novo === "cancelado") patch.cancelado_motivo = motivo ?? "Cancelado no iFood";
  const { data: mudou } = await db.from("delivery_pedidos").update(patch).eq("id", ped.id).eq("status", ped.status).select("id");
  if (!mudou || mudou.length === 0) return;
  const anterior = ped.status;
  ped.status = novo;
  // Vai pra cozinha quando sai de "pendente" (aceito aqui ou em outro sistema).
  // Agendado guardado ("aceito") que o iFood passou pra "em preparo": imprime
  // também — o painel pede o preparo ao iFood ANTES de mudar a etapa, e se este
  // aviso chegar primeiro é ele quem faz a passagem (e o papel).
  const agendadoSolto = !!ped.agendado_para && anterior === "aceito" && novo === "em_preparo";
  if (agendadoSolto) {
    try { await imprimirComandaDoPedido(db, ped.id, "ambas"); } catch { /* reimprime pelo painel */ }
  } else if (anterior === "pendente" && novo !== "cancelado" && novo !== "entregue") {
    try {
      if (!ped.agendado_para) await imprimirComandaDoPedido(db, ped.id, "ambas");
      else if (novo === "aceito") await imprimirAgendadoSeLiberado(db, ped.id);
      else await imprimirComandaDoPedido(db, ped.id, "ambas");
    } catch { /* reimprime pelo painel */ }
  }
  if (ped.comanda_id && (novo === "entregue" || novo === "cancelado")) {
    await db.from("pdv_comandas").update({ status: "fechada", fechada_em: agora }).eq("id", ped.comanda_id);
  }
}

// Comanda + itens + pedido "pendente", com os valores do iFood (nada é
// recalculado pelo cardápio daqui).
async function criarPedidoDoIfood(db: Db, detalhe: PedidoIfood): Promise<PedidoDaqui> {
  const p = lerPedidoIfood(detalhe);
  if (!p.ifoodId) throw new Error("O iFood mandou um pedido sem identificação.");
  if (p.linhas.length === 0) throw new Error("O iFood mandou um pedido sem itens.");

  const mesa = `${p.nome.split(" ")[0]} · ${p.tipo === "retirada" ? "RETIRADA" : "ENTREGA"}`;
  const { data: com, error: erroCom } = await db.from("pdv_comandas")
    .insert({ mesa, peso: 0, tara: 0, valor_buffet: 0, livre: false }).select("id").single();
  const comandaId = (com as { id: string } | null)?.id;
  if (!comandaId) throw new Error(`Não criei a comanda do pedido do iFood${erroCom ? `: ${erroCom.message}` : ""}.`);
  const desfazer = async () => {
    await db.from("pdv_comanda_itens").delete().eq("comanda_id", comandaId);
    await db.from("pdv_comandas").delete().eq("id", comandaId);
  };

  // Item do iFood cadastrado lá com o código do produto daqui: liga os dois
  // (a impressora certa da cozinha e, depois, o imposto do produto).
  const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const codigos = [...new Set(p.linhas.map((l) => l.codigoPdv).filter((c): c is string => !!c && UUID.test(c)))];
  const daqui = new Set<string>();
  if (codigos.length) {
    const { data: itens } = await db.from("pdv_itens").select("id").in("id", codigos);
    for (const i of (itens as { id: string }[] | null) ?? []) daqui.add(i.id);
  }

  const lancamentoId = crypto.randomUUID();
  const { error: erroItens } = await db.from("pdv_comanda_itens").insert(p.linhas.map((l, idx) => ({
    comanda_id: comandaId,
    item_id: l.codigoPdv && daqui.has(l.codigoPdv.toLowerCase()) ? l.codigoPdv.toLowerCase() : null,
    descricao: l.descricao + (idx === 0 && p.observacao ? `\nObs: ${p.observacao}` : ""),
    qtd: l.qtd,
    preco_unit: l.preco,
    lancamento_id: lancamentoId,
  })));
  if (erroItens) { await desfazer(); throw new Error(`Não gravei os itens do pedido do iFood: ${erroItens.message}`); }

  const { data: cfg } = await db.from("delivery_config").select("tempo_preparo_min, config").maybeSingle();
  const preparoMin = tempoDoTipo(lerTempos(cfg as { tempo_preparo_min?: number; config?: unknown } | null), p.tipo);
  const hora = (iso: string | null) => (iso && !Number.isNaN(Date.parse(iso)) ? new Date(iso).toISOString() : null);
  const agendado = hora(p.agendadoPara);
  const previsao = agendado ?? hora(p.previsao) ?? new Date(Date.now() + preparoMin * 60000).toISOString();
  const observacao = [p.observacao, p.resumo.obsEntrega ? `Entrega: ${p.resumo.obsEntrega}` : ""].filter(Boolean).join(" · ").slice(0, 500) || null;

  const { data: ped, error: erroPed } = await db.from("delivery_pedidos").insert({
    comanda_id: comandaId,
    cliente_id: null,
    nome: p.nome,
    telefone: p.telefone,
    tipo: p.tipo,
    logradouro: p.endereco?.logradouro || null,
    numero: p.endereco?.numero || null,
    complemento: p.endereco?.complemento || null,
    bairro: p.endereco?.bairro || null,
    cidade: p.endereco?.cidade || null,
    referencia: p.endereco?.referencia || null,
    cep: p.endereco?.cep || null,
    lat: p.lat,
    lng: p.lng,
    previsao_em: previsao,
    agendado_para: agendado,
    taxa_entrega: p.taxa,
    taxa_motivo: p.taxaMotivo,
    desconto: p.desconto,
    desconto_motivo: p.descontoMotivo,
    cashback_base: 0,
    forma_pagamento: p.formaPagamento,
    // Tudo pago pelo app do iFood: nasce pago (nada a cobrar nem a receber no
    // caixa; o dinheiro vem no repasse). Senão o pedido entregue ficaria
    // "falta receber" e travaria o fechamento do caixa.
    pago: p.aCobrar <= 0.005,
    pagamentos: p.partes,
    troco_para: p.trocoPara,
    origem: "ifood",
    status: "pendente",
    observacao,
    ifood_pedido_id: p.ifoodId,
    ifood_numero: p.numero || null,
    ifood: p.resumo,
  }).select(CAMPOS_PEDIDO).single();
  if (!ped) {
    await desfazer();
    // O mesmo pedido entrou por outro aviso no mesmo instante: usa o que ficou.
    const { data: outro } = await db.from("delivery_pedidos").select(CAMPOS_PEDIDO).eq("ifood_pedido_id", p.ifoodId).maybeSingle();
    if (outro) return outro as PedidoDaqui;
    throw new Error(`Não gravei o pedido do iFood${erroPed ? `: ${erroPed.message}` : ""}.`);
  }
  return ped as PedidoDaqui;
}
