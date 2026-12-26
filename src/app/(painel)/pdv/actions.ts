"use server";

import { createClient } from "@/lib/supabase/server";
import { lancarPedidoGarcomLinhas } from "@/app/(garcom)/garcom/actions";
import { reimprimirNaCozinha } from "@/lib/delivery-core";
import { exigirAcesso } from "@/lib/permissoes-server";
import { FORMAS_FIXAS_VENDA, codigoDaForma, naoEntraNoCaixa, tipoDe, tipoDoMovimento } from "@/lib/formas-pagamento";
import { formasParaTipo } from "@/lib/formas-pagamento-server";
import { conferirFormasEspeciais, lancarFormasEspeciais } from "@/lib/pagamento-especial";
import { camposTefDoMov, registrarTefDaVenda, type TefDaVenda } from "@/lib/tef-venda-server";
import { debitarVale, estornarBaixas, ligarBaixaAoMov, obsDaBaixa, type BaixaVale } from "@/lib/vale-presente-server";
import { fiadoDoCliente } from "@/lib/caixa-dados-server";
import { normalizarCodigo } from "@/lib/vale-presente";
import { descontoValido } from "@/lib/desconto-pdv";
import { linhasDaVenda, respostaDaGravada, type ItemVenda, type VendaGravada } from "@/lib/pdv-pedido";
import { buscarPorLotes } from "@/lib/supabase/todas";

type Banco = Awaited<ReturnType<typeof createClient>>;
// O rótulo da "mesa" vira o cabeçalho grande da comanda na cozinha — então
// "VIAGEM" aparece bem visível pra saberem que é pra embalar.
const MESAS = { aqui: "Balcão", viagem: "Balcão · VIAGEM" };

/** Um pagamento lançado na tela de pagamento (a mesma do caixa do salão e do delivery). */
export type PagamentoPdv = {
  forma: string;
  valor: number;
  bandeira?: string | null;
  observacao?: string | null;
  /** Já cobrado no pinpad (Pix na maquininha ou cartão), neste valor. */
  tef?: (TefDaVenda & { semContaId?: string | null }) | null;
  valeCodigo?: string | null;
  colaboradorId?: string | null;
};

// Finaliza uma venda de balcão: cria a comanda "Balcão" + itens + manda pra
// cozinha (reaproveita o garçom) e, se veio pagamento, cobra o valor cheio
// (sem serviço de garçom), lança no caixa aberto e fecha a venda.
// Desde 08/12/2026 o pagamento vem da tela única: VÁRIOS pagamentos (um
// movimento no caixa por pagamento, cada cartão com o seu registro do pinpad),
// desconto (digitado, convênio, funcionário, 5% do dinheiro) e acréscimo.
// "Compra da equipe" pede o funcionário (vai pra Compras internas) e "Saldo
// cliente" pede o cliente (vai pro fiado dele): mesmo código do caixa.
export async function finalizarVendaPdv(
  itens: ItemVenda[],
  obs: string,
  pagamento: {
    pagamentos: PagamentoPdv[];
    clienteId?: string | null;
    /** Cashback que a tela usou: o servidor confere o saldo e nunca passa disso. */
    cashback?: number;
    desconto?: number;
    acrescimo?: number;
    /** "Convênio MBRF 10%" ou "Funcionário (item)": vai na observação do caixa. */
    rotuloDesconto?: string | null;
  } | null,
  local: "aqui" | "viagem" = "aqui",
  /** Marca do pedido, criada na tela. A mesma marca de novo (a internet caiu e a
   *  pessoa repetiu) devolve o que já está gravado: não vai duas vezes pra cozinha
   *  nem cobra outra vez. */
  lancId?: string,
) {
  await exigirAcesso("/pdv");
  const cartoes = pagamento ? pagamento.pagamentos.flatMap((x) => x.tef?.idAgente ?? []) : null;
  const antes = lancId ? await vendaGravada(await createClient(), lancId) : null;
  if (antes) return respostaDaGravada(antes, cartoes);
  const r2 = (n: number) => Math.round(n * 100) / 100;
  const dinheiro = (n: number) => n.toFixed(2).replace(".", ",");
  // Desconto em reais, conferido antes de mandar pra cozinha.
  const desconto = r2(Math.max(0, Number(pagamento?.desconto ?? 0)));
  const acrescimo = r2(Math.max(0, Number(pagamento?.acrescimo ?? 0)));
  const estimado = r2(itens.reduce((t, i) => t + r2(Number(i.preco) * Number(i.qtd)), 0));
  if (!descontoValido(estimado, desconto)) {
    return { ok: false as const, mensagem: "O desconto precisa ficar abaixo do total da venda. Pra dar de graça, use Cortesia." };
  }
  const pagamentos = (pagamento?.pagamentos ?? [])
    .map((x) => ({
      forma: String(x?.forma ?? "").trim(),
      valor: r2(Number(x?.valor)),
      bandeira: (x?.bandeira ?? "").toString().trim().slice(0, 30) || null,
      observacao: (x?.observacao ?? "").toString().trim().slice(0, 200) || null,
      tef: x?.tef ?? null,
      valeCodigo: (x?.valeCodigo ?? "").toString().trim() || null,
      colaboradorId: (x?.colaboradorId ?? "").toString().trim() || null,
    }))
    .filter((x) => x.forma && Number.isFinite(x.valor) && x.valor > 0);
  if (pagamentos.length > 12) return { ok: false as const, mensagem: "Pagamentos demais numa venda só (máximo 12)." };
  const clienteId = pagamento?.clienteId ?? null;
  const formasT = pagamento ? await formasParaTipo() : [];
  const tipo = (forma: string) => tipoDe(forma, formasT);

  // Tudo que dá pra conferir ANTES de mandar pra cozinha (senão a comanda vai
  // e fica aberta): forma, motivo, código, vale, funcionário, cliente e limite.
  if (pagamento) {
    const sb = await createClient();
    for (const pg of pagamentos) {
      const fo = formasT.find((x) => x.nome === pg.forma);
      if (!fo && !FORMAS_FIXAS_VENDA.some((x) => x.nome === pg.forma)) return { ok: false as const, mensagem: `Forma "${pg.forma}" não encontrada.` };
      // Cortesia / vale-presente pedem o motivo (o código do vale já é o registro).
      if (naoEntraNoCaixa(tipo(pg.forma)) && !pg.observacao && !pg.valeCodigo) {
        return { ok: false as const, mensagem: `Escreva o motivo da ${pg.forma} (ex.: aniversário, nº do vale).` };
      }
      // Forma que exige código (ex.: cupom do Juntos Sicredi).
      if (codigoDaForma(pg.forma, formasT) && !pg.observacao) return { ok: false as const, mensagem: `Preencha o código do ${pg.forma}.` };
      // Vale-presente com código: o saldo tem que cobrir a parte lançada nele.
      if (pg.valeCodigo && tipo(pg.forma) === "vale_presente") {
        // Vale de item (0351) não tem saldo: vale uma vez, pelo valor lançado.
        const { data: vs } = await sb.from("vales_presente").select("saldo, item, usado_em").eq("codigo", normalizarCodigo(pg.valeCodigo)).maybeSingle();
        if (!vs) return { ok: false as const, mensagem: "Código de vale não encontrado." };
        const valeItem = vs as { saldo?: number; item?: string | null; usado_em?: string | null };
        if (valeItem.item && valeItem.usado_em) return { ok: false as const, mensagem: `O vale (${valeItem.item}) já foi usado. Tire esse pagamento e receba de outra forma.` };
        const saldoVale = Number(valeItem.saldo ?? 0);
        if (!valeItem.item && saldoVale < pg.valor - 0.005) return { ok: false as const, mensagem: `O vale tem ${dinheiro(saldoVale)} de saldo e foram lançados ${dinheiro(pg.valor)} nele. Tire esse pagamento e lance de novo.` };
      }
    }
    const conferencia = await conferirFormasEspeciais(sb, { pagamentos, clienteId, formas: formasT });
    if (!conferencia.ok) return { ok: false as const, mensagem: conferencia.mensagem };
    // "Recebido sem conta" usado aqui: ainda está livre? (Senão contaria o mesmo dinheiro duas vezes.)
    const semContaIds = pagamentos.map((x) => x.tef?.semContaId).filter((x): x is string => !!x);
    if (semContaIds.length > 0) {
      const { data: livres } = await sb.from("tef_transacoes").select("id").in("id", semContaIds).is("mov_id", null);
      if (((livres as { id: string }[] | null) ?? []).length < new Set(semContaIds).size) {
        return { ok: false as const, mensagem: "Um pagamento de \"Recebido sem conta\" já foi usado em outra venda. Tire ele desta venda e confira a lista." };
      }
    }
  }

  // E a conta da própria tela tem que fechar ANTES da cozinha: pagamento que
  // sobrou (ex.: lançou dinheiro e depois o cashback cobriu) não vira comanda aberta.
  if (pagamento) {
    const esperado = r2(Math.max(0, estimado - desconto + acrescimo - Math.max(0, Number(pagamento.cashback ?? 0))));
    const lancado = r2(pagamentos.reduce((s, x) => s + x.valor, 0));
    if (Math.abs(lancado - esperado) > 0.009) {
      return { ok: false as const, mensagem: `Os pagamentos somam ${dinheiro(lancado)}, mas a venda é ${dinheiro(esperado)}. Confira os pagamentos lançados.` };
    }
  }

  const linhas = linhasDaVenda(itens);
  if (linhas.length === 0) return { ok: false as const, mensagem: "O pedido está vazio." };
  const r = await lancarPedidoGarcomLinhas(MESAS[local] ?? MESAS.aqui, linhas, obs, undefined, lancId);
  if (!r.ok || !r.comandaId) return r;
  // As duas tentativas chegaram juntas: quem chegou depois não cobra.
  if ("jaLancado" in r && r.jaLancado && lancId) {
    const v = await vendaGravada(await createClient(), lancId);
    if (v) return respostaDaGravada(v, cartoes);
  }

  if (!pagamento) {
    return { ok: true as const, numero: r.numero, comandaId: r.comandaId, pago: false, semCaixa: false };
  }
  // Daqui pra frente o pedido JÁ foi pra cozinha: o que falhar deixa a comanda
  // aberta pra receber no caixa (`naCozinha` avisa a tela pra limpar o pedido,
  // senão um segundo "Finalizar" mandaria tudo de novo).
  const ficouAberta = (mensagem: string) => ({ ok: false as const, naCozinha: true as const, mensagem: `${mensagem} A comanda #${r.numero} foi pra cozinha e ficou aberta pra receber no caixa.` });

  const supabase = await createClient();

  const { data: rows } = await supabase
    .from("pdv_comanda_itens")
    .select("id, qtd, preco_unit")
    .eq("comanda_id", r.comandaId);

  let total = 0;
  const payables: { id: string; payable: number }[] = [];
  for (const it of rows ?? []) {
    const payable = r2(Number(it.qtd) * Number(it.preco_unit));
    total += payable;
    payables.push({ id: it.id as string, payable });
  }
  total = r2(total);
  // O total do banco manda: preço que mudou no meio não pode virar venda de graça.
  if (!descontoValido(total, desconto)) return ficouAberta("O desconto ficou maior que o total.");
  const aposDesconto = r2(total - desconto + acrescimo);

  const { data: cx } = await supabase
    .from("pdv_caixas")
    .select("id")
    .eq("status", "aberto")
    .order("aberto_em", { ascending: false })
    .limit(1)
    .maybeSingle();

  // Cashback (só com cliente vinculado — é opcional no balcão). O usado sai do
  // valor cobrado; o ganho entra depois da venda fechar. Compra da equipe não usa.
  const temEquipe = pagamentos.some((x) => tipo(x.forma) === "equipe");
  let cashbackUsado = 0;
  type CbCfg = { ativo: boolean; max_resgate: number | null; canais: string[]; sem_promos: boolean };
  let cbCfg: CbCfg | null = null;
  if (clienteId) {
    const { data } = await supabase.from("cashback_config").select("ativo, max_resgate, canais, sem_promos").maybeSingle();
    cbCfg = (data as CbCfg | null) ?? null;
  }
  const cashbackNoPdv = !!(cbCfg?.ativo && (cbCfg.canais ?? []).includes("pdv"));
  const cashbackPedido = r2(Math.max(0, Number(pagamento.cashback ?? 0)));
  if (clienteId && cashbackNoPdv && cashbackPedido > 0 && !temEquipe) {
    const { data: saldo } = await supabase.rpc("cashback_saldo", { p_cliente: clienteId });
    const teto = cbCfg?.max_resgate != null ? Number(cbCfg.max_resgate) : Infinity;
    const desejado = r2(Math.max(0, Math.min(Number(saldo ?? 0), teto, cashbackPedido, aposDesconto)));
    if (desejado > 0) {
      const { data: usado } = await supabase.rpc("cashback_resgatar_ref", { p_cliente: clienteId, p_pedido: null, p_comanda: r.comandaId, p_valor: desejado });
      cashbackUsado = r2(Number(usado ?? 0));
    }
  }
  const cobrar = r2(aposDesconto - cashbackUsado);
  const baixas = new Map<number, BaixaVale>();
  const voltar = async (motivo: string) => {
    await estornarBaixas(supabase, [...baixas.values()], motivo);
    if (cashbackUsado > 0) await supabase.rpc("cashback_estornar_resgate_comanda", { p_comanda: r.comandaId });
  };

  // O que foi lançado (e cobrado no pinpad) tem que bater com o que o servidor
  // calculou. Não bateu (preço ou cashback mudou no meio)? Não fecha: a tela
  // desfaz a cobrança e a comanda fica aberta pra receber no caixa.
  const soma = r2(pagamentos.reduce((s, x) => s + x.valor, 0));
  if (Math.abs(soma - cobrar) > 0.009) {
    await voltar("venda não fechou");
    return ficouAberta(`O valor mudou (agora ${dinheiro(cobrar)}).`);
  }

  // Vale-presente com código: baixa no saldo antes de marcar pago.
  for (const [i, pg] of pagamentos.entries()) {
    if (!pg.valeCodigo || tipo(pg.forma) !== "vale_presente") continue;
    const b = await debitarVale(supabase, pg.valeCodigo, pg.valor, "pdv", r.comandaId);
    if (!b.ok) {
      await voltar("venda não fechou");
      return ficouAberta(b.mensagem);
    }
    baixas.set(i, b.baixa);
  }

  // Funcionário / cliente antes de marcar qualquer coisa como paga: se faltar
  // alguém, a comanda fica aberta e o caixa recebe depois.
  const esp = await lancarFormasEspeciais(supabase, {
    pagamentos,
    clienteId,
    rotulo: `PDV Balcão #${r.numero}`,
    comandaId: r.comandaId,
    caixaId: cx?.id ?? null,
    formas: formasT,
  });
  if (!esp.ok) {
    await voltar("venda não fechou");
    return ficouAberta(esp.mensagem);
  }

  for (const p of payables) {
    await supabase.from("pdv_comanda_itens").update({ valor_pago: p.payable, base_pago: p.payable, pago: true }).eq("id", p.id);
  }

  // Um movimento no caixa por pagamento; cada cartão com o seu registro do pinpad.
  const rotulo = (pagamento.rotuloDesconto ?? "").trim().slice(0, 60);
  const descricao = `PDV Balcão #${r.numero}${desconto > 0 ? ` · desconto ${dinheiro(desconto)}` : ""}${acrescimo > 0 ? ` · acréscimo ${dinheiro(acrescimo)}` : ""}${cashbackUsado > 0 ? ` · cashback ${dinheiro(cashbackUsado)}` : ""}`;
  const tefRegistros: { idAgente: string; transacaoId: string }[] = [];
  for (const [i, pg] of pagamentos.entries()) {
    const baixa = baixas.get(i);
    let movId: string | null = null;
    if (cx?.id) {
      const { data: mov } = await supabase.from("pdv_caixa_mov").insert({
        caixa_id: cx.id,
        // Cortesia / vale-presente: movimento próprio, fora do caixa e do faturamento.
        tipo: tipoDoMovimento(tipo(pg.forma)),
        observacao: [(baixa ? obsDaBaixa(baixa) : "") || pg.observacao || "", rotulo].filter(Boolean).join(" · ").slice(0, 200) || null,
        descricao,
        forma_pagamento: pg.forma,
        valor: pg.valor,
        comanda_id: r.comandaId,
        ...(pg.tef ? camposTefDoMov(pg.tef, pg.bandeira) : pg.bandeira ? { bandeira: pg.bandeira } : {}),
      }).select("id").maybeSingle();
      movId = (mov as { id?: string } | null)?.id ?? null;
      if (baixa) await ligarBaixaAoMov(supabase, baixa, movId);
    }
    // Pinpad: a transação nasce "aprovada"; a tela confirma no pinpad e fecha.
    if (pg.tef) {
      const transacaoId = await registrarTefDaVenda(supabase, { caixaId: cx?.id ?? null, movId, comandaIds: [r.comandaId], valor: pg.valor, tef: pg.tef });
      if (transacaoId) tefRegistros.push({ idAgente: pg.tef.idAgente, transacaoId });
    }
  }

  // Forma da comanda: uma só, ou "Dinheiro + Crédito" (cada forma uma vez).
  const formasUsadas = [...new Set(pagamentos.map((x) => x.forma))];
  const formaComanda = formasUsadas.join(" + ") || null;
  await supabase
    .from("pdv_comandas")
    .update({
      status: "fechada",
      fechada_em: new Date().toISOString(),
      forma_pagamento: formaComanda,
      servico: 0,
      // Sai na NFC-e (migration 0273): a nota fica no valor pago, não no cheio.
      // Cashback usado também é desconto da loja (Rafael, 08/11/2026). O
      // acréscimo abate do desconto, como no caixa do salão.
      desconto_nota: r2(Math.max(0, desconto - acrescimo) + cashbackUsado),
      ...(clienteId ? { cliente_id: clienteId } : {}),
    })
    .eq("id", r.comandaId);

  // Cashback ganho nesta venda (SEC-09, migration 0312): o banco calcula pelos
  // itens da comanda fechada (sem os em promoção, se a config manda), tirando
  // o desconto e o cashback usado. Nada do valor vem da tela. A forma que conta
  // (a config pode excluir formas) é a do maior pagamento.
  let cashbackGanho = 0;
  const maior = [...pagamentos].sort((a, b) => b.valor - a.valor)[0];
  if (clienteId && cashbackNoPdv && maior && !temEquipe && !pagamentos.every((x) => naoEntraNoCaixa(tipo(x.forma))) && total > 0) {
    const { data: ganho } = await supabase.rpc("cashback_creditar_venda", { p_cliente: clienteId, p_comanda: r.comandaId, p_base: null, p_forma: maior.forma });
    cashbackGanho = r2(Number(ganho ?? 0));
  }

  return { ok: true as const, numero: r.numero, comandaId: r.comandaId, pago: true, semCaixa: !cx?.id, total: cobrar, desconto, cashbackUsado, cashbackGanho, tefRegistros };
}

// O que o banco sabe do pedido mandado com esta marca (null = não chegou). Sem
// resposta do banco dá erro: "não sei" nunca pode virar "não gravou".
async function vendaGravada(db: Banco, lancId: string): Promise<VendaGravada | null> {
  if (!/^[0-9a-f-]{36}$/i.test(lancId)) return null;
  const { data: item, error } = await db.from("pdv_comanda_itens").select("comanda_id").eq("lancamento_id", lancId).limit(1).maybeSingle();
  if (error) throw new Error("sem resposta do banco");
  const comandaId = (item as { comanda_id?: string } | null)?.comanda_id;
  if (!comandaId) return null;
  const [com, mov, tef] = await Promise.all([
    db.from("pdv_comandas").select("numero, status").eq("id", comandaId).maybeSingle(),
    db.from("pdv_caixa_mov").select("id").eq("comanda_id", comandaId).limit(1),
    db.from("tef_transacoes").select("id, id_agente, status").overlaps("comanda_ids", [comandaId]),
  ]);
  if (com.error || mov.error || tef.error || !com.data) throw new Error("sem resposta do banco");
  const paga = com.data.status === "fechada";
  return {
    numero: Number(com.data.numero) || 0,
    comandaId,
    paga,
    semCaixa: paga && (mov.data ?? []).length === 0,
    tefs: ((tef.data ?? []) as { id: string; id_agente: string | null; status: string }[]).map((t) => ({ idAgente: t.id_agente ?? "", transacaoId: t.id, status: t.status })),
  };
}

/** A internet caiu no "Receber": a venda chegou? Só pergunta, não grava nada. */
export async function conferirVendaPdv(lancId: string, cartoes: string[] | null) {
  await exigirAcesso("/pdv");
  const v = await vendaGravada(await createClient(), lancId);
  if (!v) return { situacao: "nao" as const };
  return { situacao: v.paga ? ("paga" as const) : ("aberta" as const), resposta: respostaDaGravada(v, cartoes) };
}

export type VendaDoDia = {
  comandaId: string; numero: number; hora: string; viagem: boolean; aberta: boolean;
  itens: { descricao: string; qtd: number }[];
  total: number; formas: string[]; notas: string[]; cartoes: string[];
};

// "Últimas vendas": o que o balcão vendeu hoje, da mais nova pra mais antiga. O
// pedido de balcão lançado no app do garçom não entra (não tem usuário do sistema).
export async function ultimasVendasPdv() {
  await exigirAcesso("/pdv");
  const db = await createClient();
  const hoje = new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
  const { data, error } = await db.from("pdv_comandas").select("id, numero, mesa, status, aberta_em")
    .in("mesa", Object.values(MESAS)).gte("aberta_em", `${hoje}T00:00:00-03:00`).order("aberta_em", { ascending: false }).limit(300);
  if (error) return { ok: false as const, mensagem: "Não deu para carregar. Confira a internet e tente de novo." };
  const comandas = (data ?? []) as { id: string; numero: number; mesa: string; status: string; aberta_em: string }[];
  const ids = comandas.map((c) => c.id);
  type Item = { comanda_id: string; descricao: string; qtd: number; preco_unit: number; criado_por: string | null };
  const [itens, movs, notas, tefs] = ids.length ? await Promise.all([
    buscarPorLotes<Item>(ids, (l) => db.from("pdv_comanda_itens").select("comanda_id, descricao, qtd, preco_unit, criado_por").in("comanda_id", l).order("criado_em").order("id"), 50),
    buscarPorLotes<{ comanda_id: string; forma_pagamento: string | null; valor: number }>(ids, (l) => db.from("pdv_caixa_mov").select("comanda_id, forma_pagamento, valor").in("comanda_id", l).order("criado_em"), 50),
    buscarPorLotes<{ comanda_id: string; numero: string | number | null }>(ids, (l) => db.from("nfce_emitidas").select("comanda_id, numero").in("comanda_id", l).eq("status", "autorizado"), 50),
    buscarPorLotes<{ id: string; comanda_ids: string[] | null; via_cliente: string[] | null }>(ids, (l) => db.from("tef_transacoes").select("id, comanda_ids, via_cliente").overlaps("comanda_ids", l).eq("status", "confirmada"), 50),
  ]) : [[], [], [], []];
  const r2 = (n: number) => Math.round(n * 100) / 100;
  const vendas = comandas.flatMap((c): VendaDoDia[] => {
    const meus = itens.filter((i) => i.comanda_id === c.id);
    if (!meus.some((i) => i.criado_por)) return [];
    const pagos = movs.filter((m) => m.comanda_id === c.id);
    return [{
      comandaId: c.id, numero: c.numero, viagem: c.mesa === MESAS.viagem, aberta: c.status === "aberta",
      hora: new Date(c.aberta_em).toLocaleTimeString("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" }),
      itens: meus.map((i) => ({ descricao: i.descricao, qtd: Number(i.qtd) })),
      // O que entrou; em aberto (ou vendida sem caixa), o valor do pedido.
      total: r2(pagos.length ? pagos.reduce((s, m) => s + Number(m.valor), 0) : meus.reduce((s, i) => s + r2(Number(i.qtd) * Number(i.preco_unit)), 0)),
      formas: [...new Set(pagos.flatMap((m) => m.forma_pagamento ?? []))],
      notas: notas.filter((n) => n.comanda_id === c.id).flatMap((n) => (n.numero != null ? String(n.numero) : [])),
      cartoes: tefs.filter((t) => t.comanda_ids?.includes(c.id) && (t.via_cliente ?? []).length > 0).map((t) => t.id),
    }];
  });
  return { ok: true as const, vendas: vendas.slice(0, 100) };
}

/** Reimprime na cozinha o pedido de uma venda do balcão. */
export async function reimprimirVendaPdv(comandaId: string) {
  await exigirAcesso("/pdv");
  const db = await createClient();
  const { data: com } = await db.from("pdv_comandas").select("mesa").eq("id", comandaId).maybeSingle();
  if (!Object.values(MESAS).includes((com?.mesa as string | null) ?? "")) return { ok: false as const, mensagem: "Essa venda não é do balcão." };
  const { data } = await db.from("pdv_comanda_itens").select("lancamento_id").eq("comanda_id", comandaId);
  const lancs = [...new Set(((data ?? []) as { lancamento_id: string | null }[]).flatMap((i) => i.lancamento_id ?? []))];
  let vias = 0;
  let erro = "";
  for (const l of lancs.length ? lancs : [null]) {
    const r = await reimprimirNaCozinha(db, comandaId, l);
    if (r.ok) vias += r.vias; else erro ||= r.mensagem;
  }
  return vias > 0 ? { ok: true as const, vias } : { ok: false as const, mensagem: erro };
}

/** Cliente vinculado no balcão: quanto já deve e o limite (pro "Saldo cliente"). */
export async function fiadoClientePdv(clienteId: string) {
  await exigirAcesso("/pdv");
  return fiadoDoCliente(await createClient(), clienteId);
}

// Saldo de cashback do cliente vinculado no balcão (pra mostrar e oferecer usar).
export async function cashbackClientePdv(clienteId: string) {
  await exigirAcesso("/pdv");
  const supabase = await createClient();
  const { data: cfg } = await supabase.from("cashback_config").select("ativo, percentual, max_resgate, canais").maybeSingle();
  const c = cfg as { ativo: boolean; percentual: number; max_resgate: number | null; canais: string[] } | null;
  if (!c?.ativo || !(c.canais ?? []).includes("pdv")) return null;
  const { data: saldo } = await supabase.rpc("cashback_saldo", { p_cliente: clienteId });
  return { saldo: Number(saldo ?? 0), percentual: Number(c.percentual), maxResgate: c.max_resgate != null ? Number(c.max_resgate) : null };
}

// Cliente no balcão (nome, CPF/CNPJ ou telefone) — pro "Saldo cliente" e pro cashback.
export async function buscarClientesPdv(termo: string) {
  await exigirAcesso("/pdv");
  const q = (termo || "").trim();
  if (q.length < 2) return [];
  const supabase = await createClient();
  const soDigitos = q.replace(/\D/g, "");
  let busca = supabase.from("clientes").select("id, nome, cpf_cnpj, telefone").eq("ativo", true);
  busca = soDigitos.length >= 3
    ? busca.or(`nome.ilike.%${q}%,cpf_cnpj.ilike.%${soDigitos}%,telefone.ilike.%${soDigitos}%`)
    : busca.ilike("nome", `%${q}%`);
  const { data } = await busca.order("nome").limit(8);
  return ((data as { id: string; nome: string; cpf_cnpj: string | null; telefone: string | null }[]) ?? []);
}
