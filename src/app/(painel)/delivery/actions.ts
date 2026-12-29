"use server";

import { exigirAcesso } from "@/lib/permissoes-server";
import { esperandoPix } from "@/lib/delivery-pix-prazo";
import { dinheiroOuZero, lerDinheiro } from "@/lib/dinheiro";
import { precosPorTamanho, valorIlegivel } from "@/lib/precos-tamanho";
import { agendadoLiberado, imprimirAgendadoSeLiberado, lerLibera } from "@/lib/delivery-agendados";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { FORMAS_FIXAS_VENDA, codigoDaForma, naoEntraNoCaixa, tipoDe, tipoDoMovimento } from "@/lib/formas-pagamento";
import { formasParaTipo } from "@/lib/formas-pagamento-server";
import { conferirFormasEspeciais, lancarFormasEspeciais } from "@/lib/pagamento-especial";
import { debitarVale, estornarBaixas, ligarBaixaAoMov, obsDaBaixa, type BaixaVale } from "@/lib/vale-presente-server";
import { API as GRAPH, avisarPedido, enviarTemplate, enviarTexto, esquecerCredWpp, listarModelos, whatsappConfigurado } from "@/lib/whatsapp";
import { empresaAtualId } from "@/lib/empresa";
import { createAdminClient } from "@/lib/supabase/admin";
import { pedirHistoricoWpp } from "@/lib/wpp-historico-meta";
import { geocodificar } from "@/lib/geo";
import { AVISO_SEM_PAPEL, criarPedidoDeliveryCore, imprimirComandaDoPedido, enfileirarLancamento, calcularTaxaEntrega, resolverLinhas, areasEPromos, type DadosPedidoDelivery, type LinhaPedido } from "@/lib/delivery-core";
import { aplicarPromoTele } from "@/lib/delivery-areas";
import { cidadesDoTexto } from "@/lib/delivery-cidades";
import { camposTefDoMov, registrarTefDaVenda, type TefDaVenda } from "@/lib/tef-venda-server";
import { FORMA_DIVIDIDA, contaDoMotoboy, formasDoMotoboy, pedidosComMotoboy } from "@/lib/caixa-motoboy";
import { FORMA_PIX_APP, confirmarPixApp } from "@/lib/delivery-pix";
import { cancelarCobrancaPix } from "@/lib/pix";
import { foneCandidatos, foneDigitos } from "@/lib/telefone";
import { perfilDaSessao } from "@/lib/sessao";
import { lerTempos, tempoDoTipo } from "@/lib/delivery-tempos";
import { fimDoTurno } from "@/lib/delivery-so-retirada";
import { fimDaFalta } from "@/lib/sabor-em-falta";
import { COLUNAS_META } from "@/lib/meta-tv";
import { dividir, lerPartes, nomesPartes, somaPartes, type Parte } from "@/lib/pagamento-dividido";
import { avisarIfood, avisarIfoodDepois } from "@/lib/ifood/saida";
import { FORMA_IFOOD } from "@/lib/ifood/pedido";
import { hojeSP } from "@/lib/etiqueta-vencimentos";
import { descontoDoCupom, type CupomAplicado } from "@/lib/cupom";
import { COLUNAS_ENDERECO, ordenarEnderecos, type EnderecoCliente } from "@/lib/cliente-enderecos";

// Pedido do iFood: itens, valores, endereço e cliente são os que o iFood
// mandou (e é por eles que o iFood repassa o dinheiro). Não se edita aqui.
const TRAVA_IFOOD = "Este pedido veio do iFood: itens, valores e endereço são os do iFood e não dá pra mudar por aqui. Se precisar, cancele o pedido (ou fale com o cliente pelo iFood).";
async function ehDoIfood(supabase: Awaited<ReturnType<typeof createClient>>, id: string): Promise<boolean> {
  const { data } = await supabase.from("delivery_pedidos").select("origem").eq("id", id).maybeSingle();
  return (data as { origem?: string } | null)?.origem === "ifood";
}

export type { LinhaPedido, DadosPedidoDelivery } from "@/lib/delivery-core";

// Cria o pedido pelo painel (atendente): já nasce "aceito" e imprime na cozinha.
// Cupom lançado pelo painel (pedido do Rafael, 12/12/2026: o cliente não
// conseguiu usar o cupom no app e a tela de editar só tinha o desconto à mão).
// As mesmas regras do app: ativo, validade, limite de usos, pedido mínimo,
// cliente sem benefícios e "uma vez por cliente" (pelo telefone).
type CupomLido = CupomAplicado & { id: string };
async function cupomParaPedido(
  supabase: Awaited<ReturnType<typeof createClient>>,
  codigo: string,
  ctx: { telefone: string; clienteId: string | null; subtotal: number | null; pedidoId?: string | null },
): Promise<{ ok: true; cupom: CupomLido } | { ok: false; mensagem: string }> {
  const cod = String(codigo ?? "").trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (!cod) return { ok: false, mensagem: "Digite o código do cupom." };
  const { data } = await supabase.from("cupons")
    .select("id, codigo, tipo, valor, minimo, validade, max_usos, usos, ativo, uma_vez_por_cliente")
    .ilike("codigo", cod).limit(1).maybeSingle();
  const c = data as { id: string; codigo: string; tipo: "percent" | "valor"; valor: number; minimo: number | null; validade: string | null; max_usos: number | null; usos: number; ativo: boolean; uma_vez_por_cliente: boolean } | null;
  if (!c) return { ok: false, mensagem: `Não achei o cupom ${cod}. Confira o código em Delivery → Cupons.` };
  if (!c.ativo) return { ok: false, mensagem: `O cupom ${c.codigo} está desativado. Pra usar, toque em Ativar em Delivery → Cupons.` };
  if (c.validade && c.validade < hojeSP()) {
    return { ok: false, mensagem: `O cupom ${c.codigo} venceu em ${c.validade.split("-").reverse().join("/")}. Pra voltar a valer, mude a data em Delivery → Cupons.` };
  }
  if (c.max_usos != null && c.usos >= c.max_usos) return { ok: false, mensagem: `O cupom ${c.codigo} esgotou (${c.max_usos} usos).` };
  const dinheiro = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  if (ctx.subtotal != null && c.minimo != null && ctx.subtotal < Number(c.minimo)) {
    return { ok: false, mensagem: `O cupom ${c.codigo} vale só pra pedidos a partir de ${dinheiro(Number(c.minimo))} em itens.` };
  }
  if (ctx.clienteId) {
    const { data: sb } = await supabase.from("clientes").select("sem_beneficios").eq("id", ctx.clienteId).maybeSingle();
    if ((sb as { sem_beneficios?: boolean } | null)?.sem_beneficios) return { ok: false, mensagem: `O cupom ${c.codigo} não vale pra este cliente (cadastro sem benefícios).` };
  }
  const fones = foneCandidatos(ctx.telefone);
  if (c.uma_vez_por_cliente && fones.length) {
    let q = supabase.from("delivery_pedidos").select("id", { count: "exact", head: true })
      .eq("cupom_id", c.id).neq("status", "cancelado").in("telefone", fones.flatMap((f) => [f, `55${f}`]));
    if (ctx.pedidoId) q = q.neq("id", ctx.pedidoId);
    const { count } = await q;
    if ((count ?? 0) > 0) return { ok: false, mensagem: `Este cliente já usou o cupom ${c.codigo}. Ele vale uma vez por cliente.` };
  }
  return { ok: true, cupom: { id: c.id, codigo: c.codigo, tipo: c.tipo, valor: Number(c.valor), minimo: c.minimo != null ? Number(c.minimo) : null } };
}

/** Botão "Aplicar" do cupom no Novo pedido e no Editar pedido: confere e devolve a regra do desconto. */
export async function conferirCupomPainel(codigo: string, ctx: { telefone: string; clienteId: string | null; subtotal: number; pedidoId?: string | null }) {
  await exigirAcesso("/delivery");
  const supabase = await createClient();
  const r = await cupomParaPedido(supabase, codigo, { telefone: String(ctx.telefone ?? ""), clienteId: ctx.clienteId ?? null, subtotal: Number(ctx.subtotal) || 0, pedidoId: ctx.pedidoId ?? null });
  if (!r.ok) return r;
  const cupom: CupomAplicado = { codigo: r.cupom.codigo, tipo: r.cupom.tipo, valor: r.cupom.valor, minimo: r.cupom.minimo };
  return { ok: true as const, cupom };
}

export async function criarPedidoDelivery(d: DadosPedidoDelivery & { cupom?: string | null }) {
  await exigirAcesso("/delivery");
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  const uid = auth.user?.id ?? null;
  // Cliente novo pelo telefone (pedido do Rafael, 04/12/2026): antes o pedido
  // de quem não estava no cadastro saía sem cliente e, na próxima ligação,
  // tinha que digitar tudo de novo. Agora acha pelo número (com ou sem o 9)
  // ou cadastra; e guarda o endereço da entrega no cadastro.
  if (d.nome.trim() && foneCandidatos(d.telefone).length) {
    d = { ...d, clienteId: await garantirClienteDoPedido(supabase, d) };
  }
  // Cupom: conferido de novo aqui e o uso é somado ANTES do pedido (como no
  // app); o desconto é calculado no core, sobre os itens resolvidos no servidor.
  let cupomLido: CupomLido | null = null;
  if (String(d.cupom ?? "").trim()) {
    const rc = await cupomParaPedido(supabase, String(d.cupom), { telefone: d.telefone, clienteId: d.clienteId ?? null, subtotal: null });
    if (!rc.ok) return { ok: false as const, mensagem: rc.mensagem };
    const { data: reservou } = await createAdminClient().rpc("cupom_usar", { p_cupom: rc.cupom.id });
    if (reservou !== true) return { ok: false as const, mensagem: `O cupom ${rc.cupom.codigo} esgotou.` };
    cupomLido = rc.cupom;
  }
  const r = await criarPedidoDeliveryCore(supabase, d, {
    status: "aceito", atendenteId: uid, criadoPor: uid,
    cupom: cupomLido ? { codigo: cupomLido.codigo, tipo: cupomLido.tipo, valor: cupomLido.valor, minimo: cupomLido.minimo } : null,
  });
  if (cupomLido) {
    if (r.ok) await supabase.from("delivery_pedidos").update({ cupom_id: cupomLido.id }).eq("id", r.id);
    else await createAdminClient().rpc("cupom_devolver", { p_cupom: cupomLido.id });
  }
  if (r.ok) {
    // Lançado pelo painel já nasce aceito: o cliente recebe o "confirmado" com
    // o resumo (antes não ia nada — pedido da Nelsi, 27/11/2026).
    await avisarPedido(r.id, "confirmado");
    // Agendado lançado depois da liberação do turno: imprime na hora.
    await imprimirAgendadoSeLiberado(supabase, r.id);
    revalidatePath("/delivery");
    if (r.semPapel) return { ...r, aviso: AVISO_SEM_PAPEL };
  }
  return r;
}

async function garantirClienteDoPedido(supabase: Awaited<ReturnType<typeof createClient>>, d: DadosPedidoDelivery): Promise<string | null> {
  const e = d.tipo === "entrega" && (d.endereco?.logradouro || "").trim() ? d.endereco! : null;
  const endereco = e ? {
    logradouro: e.logradouro?.trim() || null, numero: e.numero?.trim() || null, complemento: e.complemento?.trim() || null,
    bairro: e.bairro?.trim() || null, municipio: e.cidade?.trim() || null, cep: e.cep?.replace(/\D/g, "").slice(0, 8) || null,
  } : null;
  try {
    let id = d.clienteId ?? null;
    if (!id) {
      const { data: cli } = await supabase.from("clientes").select("id").in("telefone_digitos", foneCandidatos(d.telefone)).limit(1).maybeSingle();
      id = (cli as { id: string } | null)?.id ?? null;
    }
    if (id) {
      // Endereço mais recente fica no cadastro (a próxima ligação já vem pronta).
      if (endereco) await supabase.from("clientes").update(endereco).eq("id", id);
      return id;
    }
    const { data: novo } = await supabase.from("clientes")
      .insert({ nome: d.nome.trim().slice(0, 120), telefone: d.telefone.trim(), ...(endereco ?? {}) })
      .select("id").single();
    return (novo as { id: string } | null)?.id ?? null;
  } catch {
    // Cadastro não pode travar o pedido: sai sem cliente, como antes.
    return d.clienteId ?? null;
  }
}

// O cashback que o pedido usou entra no desconto. Se o desconto do pedido não
// cobre mais o que foi usado (alguém apagou o desconto no Editar), o usado volta
// pro saldo do cliente (12/12/2026: o desconto saía e o cashback ficava gasto,
// e o pedido continuava preso ao cliente). A devolução só o servidor faz (0312).
// Se a segunda gravação falhar, a próxima chamada conserta: devolver de novo não
// devolve duas vezes.
async function devolverCashbackDoPedido(supabase: Awaited<ReturnType<typeof createClient>>, pedidoId: string): Promise<boolean> {
  const { error } = await createAdminClient().rpc("cashback_estornar_resgate", { p_pedido: pedidoId });
  if (error) return false;
  const { error: erroPed } = await supabase.from("delivery_pedidos").update({ cashback_resgate: 0 }).eq("id", pedidoId);
  return !erroPed;
}
const semCashbackNoMotivo = (motivo: string | null) => (motivo ?? "").split(" · ").filter((m) => m.trim().toLowerCase() !== "cashback").join(" · ") || null;

// Editar o pedido depois de lançado (pedido do Rafael, 27/11/2026): itens
// (quantidade, tirar, pôr; trocar sabor = tirar a pizza e montar de novo),
// endereço/taxa, desconto, pagamento e observação. Se o pedido já foi pra
// cozinha, sai papel novo com "PEDIDO ALTERADO" (itens mudaram → cozinha e
// via do caixa; só endereço/pagamento → só a via do caixa).
export async function editarPedidoDelivery(id: string, d: {
  nome: string;
  tipo: "entrega" | "retirada";
  endereco: { logradouro: string; numero: string; complemento: string; bairro: string; cidade: string; referencia: string; cep?: string } | null;
  geo: { distanciaKm: number | null; lat: number; lng: number; areaId: string | null; areaNome: string | null } | null;
  taxaEntrega: number;
  /** A taxa é o preço cheio da área (calculada de novo, ou gravada sem promoção): a promoção da tele entra, como no pedido novo. */
  taxaCheia?: boolean;
  desconto: number;
  descontoMotivo: string;
  formaPagamento: string;
  trocoPara: number | null;
  observacao: string;
  divisao?: { forma2: string; valor1: number } | null;
  /** Horário de entrega/retirada (ISO). Vazio = pra agora; sem o campo = não mexe. */
  agendadoPara?: string | null;
  /**
   * Código do cupom do pedido (vazio/null = sem cupom). Com este campo, o
   * "desconto" é só o dado à mão: o do cupom é calculado aqui. Sem o campo
   * (tela antiga aberta), o desconto vem inteiro e o cupom não é mexido.
   */
  cupom?: string | null;
  existentes: { id: string; qtd: number }[];
  novos: LinhaPedido[];
}): Promise<{ ok: true; aviso?: string } | { ok: false; mensagem: string }> {
  await exigirAcesso("/delivery");
  const supabase = await createClient();
  const { data: pedRaw } = await supabase
    .from("delivery_pedidos")
    .select("id, status, pago, forma_pagamento, comanda_id, cliente_id, tipo, taxa_entrega, desconto, observacao, agendado_para, logradouro, numero, complemento, bairro, cidade, referencia, cep, troco_para, empresa_id, pix_status, origem, cashback_resgate, cupom_id, telefone")
    .eq("id", id).maybeSingle();
  const ped = pedRaw as {
    status: string; pago: boolean; forma_pagamento: string | null; comanda_id: string | null; cliente_id: string | null; tipo: string; taxa_entrega: number | null;
    desconto: number | null; observacao: string | null; agendado_para: string | null; logradouro: string | null; numero: string | null;
    complemento: string | null; bairro: string | null; cidade: string | null; referencia: string | null; cep: string | null; troco_para: number | null; empresa_id: string | null;
    pix_status: string | null; origem: string | null; cashback_resgate: number | null; cupom_id: string | null; telefone: string | null;
  } | null;
  if (!ped || !ped.comanda_id) return { ok: false, mensagem: "Pedido não encontrado." };
  if (ped.origem === "ifood") return { ok: false, mensagem: TRAVA_IFOOD };
  if (["saiu", "entregue", "cancelado"].includes(ped.status)) return { ok: false, mensagem: "Este pedido já saiu (ou foi encerrado): não dá mais pra editar." };
  if (!d.nome.trim()) return { ok: false, mensagem: "Informe o nome do cliente." };

  const { data: atuaisRaw } = await supabase.from("pdv_comanda_itens").select("id, descricao, qtd, preco_unit, criado_em").eq("comanda_id", ped.comanda_id).order("criado_em").order("id");
  const atuais = ((atuaisRaw as { id: string; descricao: string; qtd: number; preco_unit: number | null; criado_em: string }[]) ?? []);
  const qtdNova = new Map(d.existentes.map((e) => [e.id, Math.max(0, Number(e.qtd) || 0)]));
  const falhas: string[] = [];
  const novas = await resolverLinhas(supabase, d.novos ?? [], falhas);
  if (falhas.length) return { ok: false, mensagem: `Não deu pra montar: ${falhas.join(", ")}.` };

  const r2 = (n: number) => Math.round(n * 100) / 100;
  const ficam = atuais.map((a) => ({ ...a, qtdNova: qtdNova.has(a.id) ? qtdNova.get(a.id)! : Number(a.qtd) }));
  const subAntes = r2(atuais.reduce((s, a) => s + Number(a.qtd) * Number(a.preco_unit ?? 0), 0));
  const subDepois = r2(ficam.reduce((s, a) => s + a.qtdNova * Number(a.preco_unit ?? 0), 0) + novas.reduce((s, l) => s + l.preco * l.qtd, 0));
  if (subDepois <= 0) return { ok: false, mensagem: "O pedido ficou sem itens. Para desistir dele, use Cancelar." };
  let taxa = d.tipo === "retirada" ? 0 : r2(Math.max(0, Number(d.taxaEntrega) || 0));
  // Pix do app ainda esperando (revisão 29/11/2026): o QR do cliente tem o
  // valor antigo — mudar o total aqui faria ele pagar a menos (ou a mais).
  const pixEsperando = !ped.pago && ped.pix_status === "aguardando";
  // Taxa cheia (calculada de novo, ou gravada sem promoção): a tele grátis /
  // desconto do dia entra aqui, com a mesma conta do pedido novo — a tela já
  // mostrou esse valor (07/12/2026: editar devolvia a taxa num dia de tele
  // grátis). Taxa escrita à mão, ou que já tem promoção nela, fica como veio.
  let taxaMotivo: string | null | undefined; // undefined = promoção não foi olhada
  if (d.taxaCheia && d.tipo === "entrega" && taxa > 0 && !ped.pago && !pixEsperando) {
    const { promos } = await areasEPromos(supabase);
    const ap = aplicarPromoTele(taxa, promos, { areaId: d.geo?.areaId ?? null, subtotal: subDepois, agora: Date.now() });
    taxa = ap.taxa; taxaMotivo = ap.motivo;
  }
  // O desconto escrito na tela (com o campo do cupom, é só o dado à mão).
  const descontoEscrito = r2(Math.max(0, Number(d.desconto) || 0));
  let desconto = descontoEscrito;
  // Cupom: o desconto dele é calculado aqui, sobre os itens como ficaram.
  let motivoCupom: string | null = null;
  let cupomIdNovo: string | null | undefined; // undefined = não mexe no cupom do pedido
  let cupomAReservar: string | null = null;    // cupom novo: o uso é somado antes de gravar
  if (d.cupom !== undefined) {
    const cod = String(d.cupom ?? "").trim().toUpperCase();
    let atual: CupomLido | null = null;
    if (ped.cupom_id) {
      const { data: ca } = await supabase.from("cupons").select("id, codigo, tipo, valor, minimo").eq("id", ped.cupom_id).maybeSingle();
      const x = ca as { id: string; codigo: string; tipo: "percent" | "valor"; valor: number; minimo: number | null } | null;
      if (x) atual = { id: x.id, codigo: x.codigo, tipo: x.tipo, valor: Number(x.valor), minimo: x.minimo != null ? Number(x.minimo) : null };
    }
    if (!cod) cupomIdNovo = null;
    else if (atual && atual.codigo.toUpperCase() === cod) {
      // O cupom que já estava no pedido: só refaz a conta (não confere validade de novo).
      if (atual.minimo != null && subDepois < atual.minimo) {
        return { ok: false, mensagem: `O cupom ${atual.codigo} vale só pra pedidos a partir de ${brlTxt(atual.minimo)} em itens. Tire o cupom ou ajuste os itens.` };
      }
      desconto = r2(desconto + descontoDoCupom(atual, subDepois));
      motivoCupom = `Cupom ${atual.codigo}`;
      cupomIdNovo = atual.id;
    } else {
      const rc = await cupomParaPedido(supabase, cod, { telefone: ped.telefone ?? "", clienteId: ped.cliente_id, subtotal: subDepois, pedidoId: id });
      if (!rc.ok) return { ok: false, mensagem: rc.mensagem };
      desconto = r2(desconto + descontoDoCupom(rc.cupom, subDepois));
      motivoCupom = `Cupom ${rc.cupom.codigo}`;
      cupomIdNovo = rc.cupom.id;
      cupomAReservar = rc.cupom.id;
    }
  }
  // O desconto à mão ficou menor que o cashback usado: o cashback volta pro cliente.
  const cashbackUsado = r2(Number(ped.cashback_resgate ?? 0));
  const devolveCashback = cashbackUsado > 0.005 && descontoEscrito < cashbackUsado - 0.005;
  const totalAntes = r2(subAntes + Number(ped.taxa_entrega ?? 0) - Number(ped.desconto ?? 0));
  const totalDepois = r2(subDepois + taxa - desconto);
  if (totalDepois < 0) return { ok: false, mensagem: "O desconto ficou maior que o pedido." };
  // Já recebido (Pix do app, caixa…): o dinheiro não muda junto.
  if (ped.pago && Math.abs(totalDepois - totalAntes) > 0.009) {
    return { ok: false, mensagem: `Este pedido já foi pago (${ped.forma_pagamento ?? "recebido"}). O total mudaria de ${brlTxt(totalAntes)} para ${brlTxt(totalDepois)}: ajuste pra fechar no mesmo valor, ou cancele e lance outro.` };
  }
  if (pixEsperando && Math.abs(totalDepois - totalAntes) > 0.009) {
    return { ok: false, mensagem: `O cliente ainda vai pagar o Pix de ${brlTxt(totalAntes)} pelo app. Pra mudar o total, primeiro use "Aceitar sem o Pix" (cancela o QR) e depois edite.` };
  }
  // Cupom novo: soma o uso agora (confere o limite no banco). Se algo falhar
  // daqui pra frente, o uso é devolvido.
  if (cupomAReservar) {
    const { data: reservou } = await createAdminClient().rpc("cupom_usar", { p_cupom: cupomAReservar });
    if (reservou !== true) return { ok: false, mensagem: "Esse cupom esgotou." };
  }
  const desfazCupom = async () => { if (cupomAReservar) await createAdminClient().rpc("cupom_devolver", { p_cupom: cupomAReservar }); };
  // Forma de pagamento: pedido pago fica com a forma em que foi recebido (é o
  // que está no caixa); Pix esperando continua Pix até aceitar sem ele.
  const formaFinal = ped.pago || pixEsperando ? ped.forma_pagamento : (d.formaPagamento || ped.forma_pagamento);

  const itensMudaram = novas.length > 0 || ficam.some((a) => a.qtdNova !== Number(a.qtd));
  const lanc = crypto.randomUUID();
  const { data: auth } = await supabase.auth.getUser();
  // Pedido já pago (mesmo total): os itens novos e as quantidades novas também
  // ficam pagos, senão a comanda mostra item "a receber" num pedido quitado.
  const pagoItem = (v: number) => (ped.pago ? { pago: true, valor_pago: r2(v), base_pago: r2(v) } : {});
  const tirar = ficam.filter((a) => a.qtdNova === 0).map((a) => a.id);
  // Tira primeiro: se falhar, nada foi acrescentado (o total não sobe calado).
  if (tirar.length) {
    const { error } = await supabase.from("pdv_comanda_itens").delete().in("id", tirar);
    if (error) { await desfazCupom(); return { ok: false, mensagem: "Não consegui tirar os itens. Confira a internet e tente de novo." }; }
  }
  if (novas.length) {
    const { error } = await supabase.from("pdv_comanda_itens").insert(novas.map((l) => ({
      comanda_id: ped.comanda_id, item_id: l.itemId, descricao: l.descricao, qtd: l.qtd, preco_unit: l.preco, criado_por: auth.user?.id ?? null, lancamento_id: lanc,
      ...pagoItem(l.preco * l.qtd),
    })));
    if (error) { await desfazCupom(); return { ok: false, mensagem: "Não consegui gravar os itens novos. Confira a internet e tente de novo." }; }
  }
  for (const a of ficam.filter((x) => x.qtdNova > 0 && x.qtdNova !== Number(x.qtd))) {
    const { error } = await supabase.from("pdv_comanda_itens").update({ qtd: a.qtdNova, ...pagoItem(a.qtdNova * Number(a.preco_unit ?? 0)) }).eq("id", a.id);
    if (error) { await desfazCupom(); return { ok: false, mensagem: "Não consegui mudar a quantidade. Confira a internet e tente de novo." }; }
  }

  // Observação do pedido: ela também vai no fim do 1º item (é assim que sai na
  // cozinha). Tira a antiga e põe a nova no 1º item que sobrou.
  const obsAntes = (ped.observacao ?? "").trim();
  const obsNova = (d.observacao ?? "").trim().slice(0, 500);
  const { data: restoRaw } = await supabase.from("pdv_comanda_itens").select("id, descricao").eq("comanda_id", ped.comanda_id).order("criado_em").order("id");
  const resto = (restoRaw as { id: string; descricao: string }[]) ?? [];
  if (obsAntes !== obsNova || (obsNova && !resto.some((r) => r.descricao.endsWith(`\nObs: ${obsNova}`)))) {
    for (const r of resto) {
      if (obsAntes && r.descricao.endsWith(`\nObs: ${obsAntes}`)) {
        r.descricao = r.descricao.slice(0, -`\nObs: ${obsAntes}`.length);
        await supabase.from("pdv_comanda_itens").update({ descricao: r.descricao }).eq("id", r.id);
      }
    }
    if (obsNova && resto[0]) await supabase.from("pdv_comanda_itens").update({ descricao: `${resto[0].descricao}\nObs: ${obsNova}` }).eq("id", resto[0].id);
  }
  // Tudo no mesmo lançamento: o papel novo sai com o pedido inteiro.
  await supabase.from("pdv_comandas").update({ mesa: `${d.nome.trim().split(" ")[0]} · ${d.tipo === "retirada" ? "RETIRADA" : "ENTREGA"}` }).eq("id", ped.comanda_id);
  await supabase.from("pdv_comanda_itens").update({ lancamento_id: lanc }).eq("comanda_id", ped.comanda_id);

  const e = d.tipo === "entrega" ? d.endereco : null;
  const patch: Record<string, unknown> = {
    nome: d.nome.trim().slice(0, 120),
    tipo: d.tipo,
    logradouro: e?.logradouro?.trim() || null, numero: e?.numero?.trim() || null, complemento: e?.complemento?.trim() || null,
    bairro: e?.bairro?.trim() || null, cidade: e?.cidade?.trim() || null, referencia: e?.referencia?.trim() || null,
    cep: e?.cep?.replace(/\D/g, "").slice(0, 8) || null,
    taxa_entrega: taxa,
    // Motivo da taxa: o da promoção aplicada agora; taxa trocada sem promoção perde o motivo antigo.
    ...(taxaMotivo !== undefined ? { taxa_motivo: taxaMotivo } : Math.abs(taxa - Number(ped.taxa_entrega ?? 0)) > 0.009 ? { taxa_motivo: null } : {}),
    desconto,
    desconto_motivo: desconto > 0
      ? [devolveCashback ? semCashbackNoMotivo((d.descontoMotivo || "").trim()) : (d.descontoMotivo || "").trim() || null, motivoCupom].filter(Boolean).join(" · ") || null
      : null,
    ...(cupomIdNovo !== undefined ? { cupom_id: cupomIdNovo } : {}),
    // O desconto que o caixa tinha dado (0348) já veio somado no campo da tela
    // de editar: daqui pra frente é tudo desconto do pedido.
    desconto_caixa: 0,
    desconto_caixa_motivo: null,
    forma_pagamento: formaFinal,
    troco_para: d.trocoPara && d.trocoPara > 0 ? r2(d.trocoPara) : null,
    observacao: obsNova || null,
    // Dividido combinado: recalculado com o total novo (pago fica como estava).
    ...(ped.pago || pixEsperando ? {} : { pagamentos: d.divisao ? dividir(totalDepois, formaFinal || "", d.divisao.valor1, d.divisao.forma2) : null }),
  };
  const mudouEndereco = ["tipo", "logradouro", "numero", "bairro", "cidade"].some((k) => String((ped as Record<string, unknown>)[k] ?? "") !== String(patch[k] ?? ""));
  if (d.geo) Object.assign(patch, { distancia_km: d.geo.distanciaKm, lat: d.geo.lat, lng: d.geo.lng, area_id: d.geo.areaId, area_nome: d.geo.areaNome });
  // Endereço mudou sem localizar de novo: tira o ponto velho do mapa (o
  // motoboy ia pro endereço antigo); a taxa/área ficam como o atendente deixou.
  else if (mudouEndereco) Object.assign(patch, { lat: null, lng: null, distancia_km: null });
  // Horário de entrega/retirada (pedido do Rafael, 04/12/2026: esqueceu de
  // pôr ao lançar e o Editar não tinha). Agendado vira a previsão.
  const { data: cfg } = await supabase.from("delivery_config").select("tempo_preparo_min, config").limit(1).maybeSingle();
  let mudouHorario = false;
  if (d.agendadoPara !== undefined) {
    const t = d.agendadoPara ? Date.parse(d.agendadoPara) : NaN;
    if (d.agendadoPara && !Number.isFinite(t)) { await desfazCupom(); return { ok: false, mensagem: "Horário inválido. Escolha de novo." }; }
    const novoAg = d.agendadoPara ? new Date(t).toISOString() : null;
    // Compara no minuto (o campo da tela não tem segundos).
    const min = (iso: string | null) => (iso ? Math.floor(Date.parse(iso) / 60000) : null);
    mudouHorario = min(novoAg) !== min(ped.agendado_para);
    if (mudouHorario) {
      patch.agendado_para = novoAg;
      patch.previsao_em = novoAg ?? new Date(Date.now() + tempoDoTipo(lerTempos(cfg as { tempo_preparo_min?: number; config?: unknown } | null), d.tipo) * 60000).toISOString();
    }
  }
  const mudouOutra = ["tipo", "logradouro", "numero", "complemento", "bairro", "cidade", "referencia", "forma_pagamento", "troco_para"]
    .some((k) => String((ped as Record<string, unknown>)[k] ?? "") !== String(patch[k] ?? ""))
    || Math.abs(totalDepois - totalAntes) > 0.009 || obsAntes !== obsNova || mudouHorario;
  // Já foi pra cozinha? Papel novo, marcado "PEDIDO ALTERADO". Antes de ir
  // (pendente, agendado guardado) não tem papel velho: não marca alterado.
  const libera = lerLibera((cfg as { config?: unknown } | null)?.config);
  const naCozinha = ped.status === "em_preparo" || ped.status === "pronto"
    || (ped.status === "aceito" && (!ped.agendado_para || agendadoLiberado(ped.agendado_para, libera)));
  if (naCozinha && (itensMudaram || mudouOutra)) patch.alterado_em = new Date().toISOString();
  // Já impresso e ganhou horário: sai de "aceito" pra rotina dos agendados não
  // imprimir o mesmo pedido de novo na hora do turno.
  if (naCozinha && mudouHorario && patch.agendado_para && ped.status === "aceito") {
    Object.assign(patch, { status: "em_preparo", preparo_em: new Date().toISOString() });
  }
  const { error: erroPed } = await supabase.from("delivery_pedidos").update(patch).eq("id", id);
  if (erroPed) { await desfazCupom(); return { ok: false, mensagem: explicarErroSimples(erroPed.message) }; }
  // O cupom que estava no pedido saiu (tirado ou trocado por outro): devolve o uso dele.
  if (cupomIdNovo !== undefined && ped.cupom_id && ped.cupom_id !== cupomIdNovo) {
    await createAdminClient().rpc("cupom_devolver", { p_cupom: ped.cupom_id });
  }
  if (devolveCashback && !(await devolverCashbackDoPedido(supabase, id))) {
    return { ok: false, mensagem: "O pedido foi salvo sem o desconto, mas não consegui devolver o cashback pro saldo do cliente. Abra o Editar pedido e salve de novo." };
  }
  // Endereço corrigido aqui também fica no cadastro, como no pedido novo
  // (07/12/2026): senão a próxima ligação puxava de novo o endereço errado.
  if (ped.cliente_id && e?.logradouro?.trim() && ["logradouro", "numero", "complemento", "bairro", "cidade"].some((k) => String((ped as Record<string, unknown>)[k] ?? "") !== String(patch[k] ?? ""))) {
    await supabase.from("clientes").update({
      logradouro: patch.logradouro, numero: patch.numero, complemento: patch.complemento, bairro: patch.bairro, municipio: patch.cidade, cep: patch.cep,
      ...(String(ped.cidade ?? "").trim().toLowerCase() !== String(patch.cidade ?? "").trim().toLowerCase() ? { cod_municipio: null } : {}),
    }).eq("id", ped.cliente_id);
  }

  // Agendado ainda guardado (não foi pra cozinha) e o horário mudou: se agora
  // é "pra agora" ou o turno novo já liberou, vai pra cozinha na hora.
  if (!naCozinha && mudouHorario && ped.status === "aceito" && ped.origem !== "convenio") {
    if (patch.agendado_para) await imprimirAgendadoSeLiberado(supabase, id);
    else {
      const { data: pegou } = await supabase.from("delivery_pedidos")
        .update({ status: "em_preparo", preparo_em: new Date().toISOString() })
        .eq("id", id).eq("status", "aceito").select("id");
      if (pegou && pegou.length) await imprimirComandaDoPedido(supabase, id);
    }
  }

  let vias = 0;
  if (naCozinha && (itensMudaram || mudouOutra)) {
    // Convênio (Kern) só tem papel da cozinha, nunca via de entrega.
    const convenio = ped.origem === "convenio";
    if (convenio) { if (itensMudaram || obsAntes !== obsNova) vias = await imprimirComandaDoPedido(supabase, id, "cozinha"); }
    else vias = await imprimirComandaDoPedido(supabase, id, itensMudaram || obsAntes !== obsNova ? "ambas" : "entrega");
  }
  revalidatePath("/delivery");
  revalidatePath(`/delivery/${id}`);
  return vias < 0 ? { ok: true, aviso: AVISO_SEM_PAPEL } : { ok: true };
}

// "Virou retirada" (pedido do Rafael, 03/12/2026): o cliente ligou dizendo que
// vem buscar. Um clique tira a taxa e o motoboy, sem abrir o Editar. Pedido já
// pago com taxa não muda calado (o dinheiro no caixa ficaria a mais).
export async function trocarParaRetirada(id: string): Promise<{ ok: true } | { ok: false; mensagem: string }> {
  await exigirAcesso("/delivery");
  const supabase = await createClient();
  const { data: pedRaw } = await supabase
    .from("delivery_pedidos")
    .select("id, status, tipo, pago, pix_status, forma_pagamento, taxa_entrega, desconto, comanda_id, pagamentos, agendado_para, nome")
    .eq("id", id).maybeSingle();
  const ped = pedRaw as {
    status: string; tipo: string; pago: boolean; pix_status: string | null; forma_pagamento: string | null; taxa_entrega: number | null;
    desconto: number | null; comanda_id: string | null; pagamentos: unknown; agendado_para: string | null; nome: string | null;
  } | null;
  if (!ped) return { ok: false, mensagem: "Pedido não encontrado." };
  if (await ehDoIfood(supabase, id)) return { ok: false, mensagem: TRAVA_IFOOD };
  if (ped.tipo === "retirada") return { ok: true };
  if (["saiu", "entregue", "cancelado"].includes(ped.status)) return { ok: false, mensagem: "Este pedido já saiu com o motoboy (ou foi encerrado): não dá mais pra trocar pra retirada." };
  const taxa = Number(ped.taxa_entrega ?? 0);
  if (ped.pago && taxa > 0) {
    return { ok: false, mensagem: `Este pedido já foi pago com a taxa de entrega (${brlTxt(taxa)}). Use "Desfazer recebimento", troque pra retirada e receba de novo.` };
  }
  if (!ped.pago && ped.pix_status === "aguardando" && taxa > 0) {
    return { ok: false, mensagem: `O cliente ainda vai pagar o Pix pelo app com a taxa de entrega. Primeiro use "Aceitar sem o Pix" (cancela o QR) e depois troque pra retirada.` };
  }
  const r2 = (n: number) => Math.round(n * 100) / 100;
  const patch: Record<string, unknown> = { tipo: "retirada", taxa_entrega: 0, entregador_id: null, lat: null, lng: null, distancia_km: null };
  // Dividido combinado: a 1ª parte fica, o resto encolhe junto com a taxa.
  const partes = lerPartes(ped.pagamentos);
  if (partes && !ped.pago && ped.comanda_id) {
    const { data: its } = await supabase.from("pdv_comanda_itens").select("qtd, preco_unit").eq("comanda_id", ped.comanda_id);
    const sub = ((its as { qtd: number; preco_unit: number | null }[]) ?? []).reduce((s, i) => s + Number(i.qtd) * Number(i.preco_unit ?? 0), 0);
    patch.pagamentos = dividir(r2(sub - Number(ped.desconto ?? 0)), partes[0].forma, partes[0].valor, partes[1].forma);
  }
  const { data: cfg } = await supabase.from("delivery_config").select("config").limit(1).maybeSingle();
  const libera = lerLibera((cfg as { config?: unknown } | null)?.config);
  const naCozinha = ped.status === "em_preparo" || ped.status === "pronto"
    || (ped.status === "aceito" && (!ped.agendado_para || agendadoLiberado(ped.agendado_para, libera)));
  if (naCozinha) patch.alterado_em = new Date().toISOString();
  // Só troca se ainda não saiu (dois cliques / motoboy saindo agora).
  const { data: trocou, error } = await supabase.from("delivery_pedidos").update(patch).eq("id", id).not("status", "in", "(saiu,entregue,cancelado)").select("id");
  if (error) return { ok: false, mensagem: "Não consegui trocar. Confira a internet e tente de novo." };
  if (!trocou || trocou.length === 0) return { ok: false, mensagem: "O pedido acabou de sair com o motoboy: não dá mais pra trocar." };
  if (ped.comanda_id) await supabase.from("pdv_comandas").update({ mesa: `${(ped.nome ?? "").trim().split(" ")[0]} · RETIRADA` }).eq("id", ped.comanda_id);
  // Papel novo só no caixa (a cozinha não muda nada): sai "RETIRADA", sem taxa.
  if (naCozinha) await imprimirComandaDoPedido(supabase, id, "entrega");
  revalidatePath("/delivery");
  revalidatePath(`/delivery/${id}`);
  return { ok: true };
}

// Busca no banco os produtos simples (sem complemento, combo ou kg) pro
// "Adicionar item" da retirada — nunca carrega o cardápio todo na tela.
export async function buscarItensAvulsos(termo: string): Promise<{ id: string; nome: string; preco: number }[]> {
  await exigirAcesso("/delivery");
  const t = termo.trim().toLowerCase().normalize("NFD").replace(/[^\x20-\x7e]/g, "").replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").slice(0, 60);
  if (t.length < 2) return [];
  // "agua" acha "Água" (vogal e c com ou sem acento); "coca lata" acha
  // "Coca Cola Lata" (as palavras na ordem, com o que for no meio).
  const VAR: Record<string, string> = { a: "[aáàâã]", e: "[eéê]", i: "[ií]", o: "[oóôõ]", u: "[uúü]", c: "[cç]" };
  const padrao = [...t].map((ch) => (ch === " " ? ".*" : VAR[ch] ?? ch)).join("");
  const supabase = await createClient();
  const { data } = await supabase
    .from("pdv_itens")
    .select("id, nome, preco, promo_preco")
    .eq("ativo", true).eq("disponivel", true).eq("combo", false).eq("por_kg", false)
    .filter("nome", "imatch", padrao)
    .order("nome").limit(20);
  const achados = (data as { id: string; nome: string; preco: number; promo_preco: number | null }[]) ?? [];
  if (achados.length === 0) return [];
  const { data: grupos } = await supabase.from("pdv_item_grupos").select("item_id").in("item_id", achados.map((a) => a.id));
  const comGrupo = new Set(((grupos as { item_id: string }[]) ?? []).map((g) => g.item_id));
  return achados
    .filter((a) => !comGrupo.has(a.id))
    .slice(0, 12)
    .map((a) => ({ id: a.id, nome: a.nome, preco: Number(a.promo_preco ?? 0) > 0 ? Number(a.promo_preco) : Number(a.preco) || 0 }));
}

// "Adicionar item" na hora de pagar a retirada (pedido do Rafael, 03/12/2026):
// o cliente chegou e quer levar uma bebida. Entra na mesma conta, mesmo depois
// de "Cliente retirou", enquanto não foi pago. Bebida pega no balcão não vai
// pra cozinha; com "Mandar pra cozinha" sai papel só do que foi acrescentado.
export async function adicionarItensRetirada(id: string, itens: { itemId: string; qtd: number }[], mandarCozinha: boolean): Promise<{ ok: true; aviso?: string } | { ok: false; mensagem: string }> {
  await exigirAcesso("/delivery");
  const linhasPedidas = (itens ?? []).filter((i) => i.itemId && Number(i.qtd) > 0).slice(0, 30);
  if (linhasPedidas.length === 0) return { ok: false, mensagem: "Escolha pelo menos um item." };
  const supabase = await createClient();
  const { data: pedRaw } = await supabase
    .from("delivery_pedidos")
    .select("id, status, tipo, pago, pix_status, comanda_id, pagamentos, desconto")
    .eq("id", id).maybeSingle();
  const ped = pedRaw as { status: string; tipo: string; pago: boolean; pix_status: string | null; comanda_id: string | null; pagamentos: unknown; desconto: number | null } | null;
  if (!ped || !ped.comanda_id) return { ok: false, mensagem: "Pedido não encontrado." };
  if (await ehDoIfood(supabase, id)) return { ok: false, mensagem: TRAVA_IFOOD };
  if (ped.tipo !== "retirada") return { ok: false, mensagem: "Adicionar aqui é só pra retirada. Pedido de entrega: use Editar pedido." };
  if (ped.status === "cancelado") return { ok: false, mensagem: "Este pedido foi cancelado." };
  if (ped.pago) return { ok: false, mensagem: "Este pedido já foi pago. Lance o item novo numa venda no PDV." };
  if (ped.pix_status === "aguardando") return { ok: false, mensagem: `O cliente ainda vai pagar o Pix pelo app com o valor antigo. Primeiro use "Aceitar sem o Pix" e depois adicione.` };

  const falhas: string[] = [];
  const novas = await resolverLinhas(supabase, linhasPedidas.map((i) => ({ kind: "item" as const, itemId: i.itemId, qtd: Math.min(99, Math.round(Number(i.qtd))) })), falhas);
  if (falhas.length || novas.length === 0) return { ok: false, mensagem: `Não deu pra lançar: ${falhas.join(", ") || "item não encontrado"}.` };

  // Sem cozinha: entra no lançamento do pedido (reimpressão e via do caixa
  // saem com ele). Com cozinha: lançamento próprio, só ele vai pro papel.
  const { data: primeiro } = await supabase.from("pdv_comanda_itens").select("lancamento_id").eq("comanda_id", ped.comanda_id).order("criado_em").limit(1).maybeSingle();
  const lancPedido = (primeiro as { lancamento_id: string | null } | null)?.lancamento_id ?? null;
  const lanc = mandarCozinha || !lancPedido ? crypto.randomUUID() : lancPedido;
  const { data: auth } = await supabase.auth.getUser();
  const { error } = await supabase.from("pdv_comanda_itens").insert(novas.map((l) => ({
    comanda_id: ped.comanda_id, item_id: l.itemId, descricao: l.descricao, qtd: l.qtd, preco_unit: l.preco, criado_por: auth.user?.id ?? null, lancamento_id: lanc,
  })));
  if (error) return { ok: false, mensagem: "Não consegui adicionar. Confira a internet e tente de novo." };

  // Dividido combinado: a 1ª parte fica, o resto cresce com o item novo.
  const partes = lerPartes(ped.pagamentos);
  if (partes) {
    const { data: its } = await supabase.from("pdv_comanda_itens").select("qtd, preco_unit").eq("comanda_id", ped.comanda_id);
    const sub = ((its as { qtd: number; preco_unit: number | null }[]) ?? []).reduce((s, i) => s + Number(i.qtd) * Number(i.preco_unit ?? 0), 0);
    const total = Math.round((sub - Number(ped.desconto ?? 0)) * 100) / 100;
    await supabase.from("delivery_pedidos").update({ pagamentos: dividir(total, partes[0].forma, partes[0].valor, partes[1].forma) }).eq("id", id);
  }
  const vias = mandarCozinha ? await enfileirarLancamento(supabase, lanc) : 0;
  revalidatePath("/delivery");
  revalidatePath(`/delivery/${id}`);
  return vias < 0 ? { ok: true, aviso: AVISO_SEM_PAPEL } : { ok: true };
}

const brlTxt = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const explicarErroSimples = (m: string) => (m ? "Não consegui salvar. Confira a internet e tente de novo." : "Não consegui salvar.");

/** O que o FormSalvar espera: só diz que salvou quando salvou. */
type Salvou = { ok: true; aviso?: string } | { ok: false; mensagem: string };

const CARIMBO: Record<string, string> = {
  aceito: "aceito_em", em_preparo: "preparo_em", pronto: "pronto_em",
  saiu: "saiu_em", entregue: "entregue_em", cancelado: "cancelado_em",
};

// extra.tempoMin: ao ACEITAR, o tempo prometido (a previsão vira agora + tempo;
// pedido agendado mantém o horário marcado). extra.motivo: ao CANCELAR.
export async function definirStatusDelivery(id: string, status: string, extra?: { tempoMin?: number; motivo?: string; cancelarPago?: boolean; aceitarSemPix?: boolean }) {
  await exigirAcesso("/delivery");
  const supabase = await createClient();
  if (!(status in CARIMBO) && status !== "pendente") return { ok: false as const };
  const { data: ped, error: erroLer } = await supabase.from("delivery_pedidos").select("entregador_id, comanda_id, status, agendado_para, pago, forma_pagamento, cupom_id, origem").eq("id", id).single();
  // Sem ler o pedido, as travas de baixo (Pix, iFood, já pago) não valeriam.
  if (erroLer || !ped) return { ok: false as const, mensagem: "Não consegui abrir o pedido. Confira a internet e tente de novo." };
  // Motoboy não é mais obrigatório pra despachar (14/10/2026): convênio como o
  // Kern é levado por quem a casa mandar, sem entregador cadastrado.
  const doIfood = ped?.origem === "ifood";
  // Pedido novo esperando o Pix do app: só anda (para qualquer etapa) se a pessoa
  // confirmar. A regra mora aqui para valer em toda tela: a lista e o detalhe
  // aceitavam sem avisar, e "Mudar etapa" ainda deixava o QR vivo no banco.
  const semPixAinda = !doIfood && esperandoPix(ped?.status, ped?.forma_pagamento, ped?.pago);
  if (semPixAinda && status !== "pendente" && status !== "cancelado" && !extra?.aceitarSemPix) {
    return { ok: false as const, precisaConfirmar: true as const, semPix: true as const, mensagem: "O Pix deste pedido ainda não caiu. Aceitar sem esperar?" };
  }
  // iFood: o cancelamento é pedido ao iFood com um dos motivos que ELE aceita
  // (cancelarPedidoIfood); o pedido só vira cancelado quando o iFood confirma.
  if (doIfood && status === "cancelado") return { ok: false as const, mensagem: "Pedido do iFood: use \"Cancelar no iFood\" e escolha o motivo da lista." };
  // iFood: primeiro o iFood fica sabendo (confirmado, em preparo, pronto,
  // saiu). Se ele recusar, a etapa não muda aqui — senão o board mostraria
  // aceito um pedido que o iFood vai cancelar sozinho em 8 minutos.
  // "Entregue" nunca fica preso no iFood (quem conclui lá é o próprio iFood):
  // avisa o que der e a rotina cobre o resto.
  if (doIfood && status === "entregue") await avisarIfoodDepois(id);
  else if (doIfood && status !== "pendente") {
    const r = await avisarIfood(id, status);
    if (!r.ok) return { ok: false as const, mensagem: r.mensagem };
  }
  if (status === "cancelado" && !(extra?.motivo || "").trim()) return { ok: false as const, mensagem: "Informe o motivo do cancelamento." };
  // DEL-06: cancelar pedido JÁ RECEBIDO não devolve o dinheiro nem tira a venda
  // do caixa (nem o fiado/compra da equipe). Antes cancelava calado; agora a
  // tela pergunta e só segue com "Cancelar mesmo assim".
  if (status === "cancelado" && ped?.pago && !extra?.cancelarPago) {
    const pixApp = ped.forma_pagamento === FORMA_PIX_APP;
    return {
      ok: false as const,
      precisaConfirmar: true as const,
      mensagem: pixApp
        ? "Este pedido foi pago com Pix pelo app. Cancelar não devolve o dinheiro: devolva em Caixa → Pix: toque no Pix e use Devolver ao cliente."
        : `Este pedido já foi recebido${ped.forma_pagamento ? ` (${ped.forma_pagamento})` : ""}. Cancelar não devolve o dinheiro ao cliente nem tira a venda do caixa ou do fiado.`,
    };
  }

  // "Aceitar sem o Pix" (pedido do app esperando o Pix): o cliente vai pagar de
  // outro jeito. Antes de aceitar confere no banco — se o Pix já caiu, segue
  // como pago; senão CANCELA o QR no banco (não dá mais pra pagar) e o pedido
  // fica sem forma, pra escolher na hora de receber (28/11/2026).
  let semPix = false;
  let avisoPix: string | null = null;
  if (semPixAinda && status !== "pendente" && status !== "cancelado") {
    const { data: px } = await supabase.from("delivery_pedidos").select("pix_txid, pix_status").eq("id", id).maybeSingle();
    const txid = (px as { pix_txid?: string | null } | null)?.pix_txid ?? null;
    if (txid && (px as { pix_status?: string | null }).pix_status === "aguardando") {
      const conf = await confirmarPixApp(createAdminClient(), id).catch(() => null);
      if (conf?.pago) {
        // O Pix caiu: com o aceite automático ligado, o confirmarPixApp já
        // aceitou (e imprimiu); desligado, o pedido segue pro aceite normal
        // daqui (antes voltava sem aceitar e o pedido ficava parado).
        const { data: agora } = await supabase.from("delivery_pedidos").select("status").eq("id", id).maybeSingle();
        const etapa = (agora as { status?: string } | null)?.status;
        // Já aceito sozinho e a pessoa pediu uma etapa mais à frente: segue até ela.
        if (etapa !== "pendente" && (status === "aceito" || etapa !== "aceito")) {
          revalidatePath("/delivery");
          return { ok: true as const, aviso: "O Pix já tinha caído: o pedido entrou pago." };
        }
        avisoPix = "O Pix já tinha caído: o pedido entrou pago.";
      } else {
        // Revisão 29/11/2026: só segue se o banco cancelou mesmo o QR. Se não,
        // o cliente ainda pode pagar por ele — e o Pix ficaria no banco sem
        // virar venda (o sistema só confere cobrança "aguardando").
        try {
          await cancelarCobrancaPix(txid);
        } catch {
          return { ok: false as const, mensagem: "Não consegui cancelar o QR do Pix no banco, e o cliente ainda pode pagar por ele. Espere um minuto e tente de novo (ou espere o Pix cair)." };
        }
        await createAdminClient().from("pix_cobrancas").update({ status: "cancelado", status_banco: "cancelado no banco (aceito sem o Pix)" }).eq("txid", txid).eq("status", "aguardando");
        semPix = true;
      }
    }
  }
  // 27/12/2026: a etapa só conta como mudada se o banco gravou. Antes, uma falha
  // passava calada: a tela seguia e o pedido ficava onde estava.
  const naoMudou = { ok: false as const, mensagem: `Não consegui mudar a etapa do pedido.${doIfood ? " O iFood já foi avisado: tente de novo para acertar aqui." : " Confira a internet e tente de novo."}` };
  let vias = 0;
  const patch: Record<string, unknown> = { status };
  if (semPix) Object.assign(patch, { pix_status: "cancelado", forma_pagamento: null });
  if (status in CARIMBO) patch[CARIMBO[status]] = new Date().toISOString();
  if (status === "aceito" && extra?.tempoMin && extra.tempoMin > 0 && !ped?.agendado_para) {
    patch.previsao_em = new Date(Date.now() + Math.round(extra.tempoMin) * 60000).toISOString();
  }
  if (status === "cancelado") {
    const jaPago = ped?.pago ? ` (já estava pago${ped.forma_pagamento ? `: ${ped.forma_pagamento}` : ""})` : "";
    patch.cancelado_motivo = `${(extra?.motivo || "").trim().slice(0, 160)}${jaPago}`;
  }
  if (status === "cancelado") {
    // Cancelamento conferido no próprio update: se o Pix do app (ou o caixa)
    // marcou pago entre a leitura e aqui, não cancela sem a pergunta; e dois
    // cliques juntos não devolvem o cupom duas vezes.
    let q = supabase.from("delivery_pedidos").update(patch).eq("id", id).neq("status", "cancelado");
    if (!extra?.cancelarPago) q = q.eq("pago", false);
    const { data: cancelou, error } = await q.select("id");
    if (error) return naoMudou;
    if (!cancelou || cancelou.length === 0) {
      const { data: agora } = await supabase.from("delivery_pedidos").select("status, pago").eq("id", id).maybeSingle();
      if ((agora as { status: string } | null)?.status === "cancelado") return { ok: true as const };
      return { ok: false as const, precisaConfirmar: true as const, mensagem: "Este pedido acabou de ser pago. Cancelar não devolve o dinheiro." };
    }
    // DEL-11: cancelou → o uso do cupom volta.
    if (ped?.cupom_id) await createAdminClient().rpc("cupom_devolver", { p_cupom: ped.cupom_id });
  } else if (status === "em_preparo" && (ped.agendado_para || ped.status === "pendente")) {
    // Ainda não foi pro papel: o agendado, e o pedido novo que pula o "aceito"
    // direto pra "em preparo" (27/12/2026: esse não imprimia). A rotina dos
    // agendados ou outro clique pode ter passado na frente (e imprimido): só
    // imprime quem fez a passagem agora.
    const { data: passou, error } = await supabase.from("delivery_pedidos").update(patch).eq("id", id).in("status", ped.agendado_para ? ["pendente", "aceito"] : ["pendente"]).select("id");
    if (error) return naoMudou;
    if (passou && passou.length > 0) vias = await imprimirComandaDoPedido(supabase, id, ped.origem === "convenio" ? "cozinha" : "ambas");
    else {
      const { data: foi, error: e2 } = await supabase.from("delivery_pedidos").update(patch).eq("id", id).select("id");
      if (e2 || !foi?.length) return naoMudou;
    }
  } else if (doIfood && status === "aceito" && ped?.status === "pendente") {
    // O aviso de "confirmado" do próprio iFood pode chegar no mesmo instante e
    // aceitar (e imprimir) antes: só segue quem fez a passagem.
    const { data: passou, error } = await supabase.from("delivery_pedidos").update(patch).eq("id", id).eq("status", "pendente").select("id");
    if (error) return naoMudou;
    if (!passou || passou.length === 0) {
      revalidatePath("/delivery");
      revalidatePath(`/delivery/${id}`);
      return { ok: true as const };
    }
  } else {
    const { data: foi, error } = await supabase.from("delivery_pedidos").update(patch).eq("id", id).select("id");
    if (error || !foi?.length) return naoMudou;
  }

  // Pedido do app: ao ACEITAR (saindo de pendente), imprime na cozinha.
  // Agendado: imprime só quando vai pra "em preparo" (acima; senão o papel
  // fica horas na bancada e a cozinha faz cedo demais).
  if (status === "aceito" && ped?.status === "pendente" && !ped?.agendado_para) {
    vias = await imprimirComandaDoPedido(supabase, id, ped.origem === "convenio" ? "cozinha" : "ambas");
  }
  // Agendado aceito depois da liberação do turno (10:30 / 18:00): sai na hora.
  if (status === "aceito" && ped?.status === "pendente" && ped?.agendado_para) {
    await imprimirAgendadoSeLiberado(supabase, id);
  }

  // WhatsApp pro cliente (só com a API configurada; nunca trava o status).
  if (status === "aceito") await avisarPedido(id, "confirmado");
  else if (status === "pronto") await avisarPedido(id, "pronto");
  else if (status === "saiu") await avisarPedido(id, "saiu");
  else if (status === "entregue") await avisarPedido(id, "entregue");

  // Fecha/reabre a comanda junto do ciclo.
  if (ped?.comanda_id) {
    if (status === "entregue" || status === "cancelado") {
      await supabase.from("pdv_comandas").update({ status: "fechada", fechada_em: new Date().toISOString() }).eq("id", ped.comanda_id);
    } else {
      await supabase.from("pdv_comandas").update({ status: "aberta", fechada_em: null }).eq("id", ped.comanda_id);
    }
  }
  // Convênio / fiado ("Saldo cliente", ex.: Kern): ao ENTREGAR já é venda do
  // dia — lança no caixa aberto e na conta a receber do cliente, sem esperar
  // alguém clicar em Receber (antes os pedidos do Kern ficavam entregues e
  // nunca recebidos, fora do caixa e do faturamento).
  let aviso: string | undefined = vias < 0 ? [avisoPix, AVISO_SEM_PAPEL].filter(Boolean).join(" ") : avisoPix ?? undefined;
  if (status === "entregue" && ped && !ped.pago && ped.forma_pagamento && tipoDe(ped.forma_pagamento, await formasParaTipo()) === "saldo") {
    const r = await receberDelivery(id, { forma: ped.forma_pagamento });
    if (!r.ok) aviso = `Entregue, mas não lançou no caixa: ${r.mensagem} Use "Receber" no pedido quando resolver.`;
  }

  revalidatePath("/delivery");
  revalidatePath(`/delivery/${id}`);
  return { ok: true as const, aviso };
}

export async function definirEntregador(id: string, entregadorId: string | null) {
  await exigirAcesso("/delivery");
  const supabase = await createClient();
  const { data: foi, error } = await supabase.from("delivery_pedidos").update({ entregador_id: entregadorId }).eq("id", id).select("id");
  if (error || !foi?.length) return { ok: false as const, mensagem: "O motoboy não foi trocado. Confira a internet e tente de novo." };
  revalidatePath("/delivery");
  revalidatePath(`/delivery/${id}`);
  return { ok: true as const };
}

// Desfazer o recebimento (30/11/2026: a caixa recebeu em Dinheiro, o cliente
// queria cartão; o "Desmarcar" só tirava a etiqueta, o dinheiro ficava no caixa
// e o pinpad depois recusava porque a comanda já estava paga). Agora tira a
// venda do caixa e volta os itens pra "não pago", pra receber de novo na forma
// certa. Não desfaz o que precisa de estorno (cartão/Pix da maquininha, Pix do
// app), fiado/equipe, nota fiscal autorizada nem caixa já fechado.
export async function desfazerRecebimentoDelivery(id: string) {
  await exigirAcesso("/delivery");
  const supabase = await createClient();
  const { data: ped } = await supabase.from("delivery_pedidos").select("id, comanda_id, pago, pix_mov_id, desconto, desconto_caixa, origem, forma_pagamento").eq("id", id).maybeSingle();
  const p = ped as { comanda_id: string | null; pago: boolean; pix_mov_id: string | null; desconto: number | null; desconto_caixa: number | null; origem: string | null; forma_pagamento: string | null } | null;
  if (!p) return { ok: false as const, mensagem: "Pedido não encontrado." };
  if (!p.pago) return { ok: false as const, mensagem: "Este pedido não está recebido. Atualize a tela." };
  // Pago pelo app do iFood: não houve recebimento no caixa pra desfazer.
  if (p.origem === "ifood" && p.forma_pagamento === FORMA_IFOOD) return { ok: false as const, mensagem: "Este pedido foi pago pelo app do iFood: não tem recebimento no caixa pra desfazer." };
  if (p.pix_mov_id) return { ok: false as const, mensagem: "Foi pago no Pix do app: esse dinheiro já caiu na conta e não dá pra desfazer aqui." };
  // O desconto dado na tela de pagamento sai junto: ele dependia da forma (5% do
  // dinheiro, funcionário 30% ou 20%) e o próximo recebimento pode ser em outra.
  const semDescontoCaixa = { desconto: descontoComCaixa(p, 0).total, desconto_caixa: 0, desconto_caixa_motivo: null };
  if (!p.comanda_id) {
    await supabase.from("delivery_pedidos").update({ pago: false, pagamentos: null, ...semDescontoCaixa }).eq("id", id);
    revalidatePath(`/delivery/${id}`);
    return { ok: true as const };
  }
  const { data: movsRaw } = await supabase
    .from("pdv_caixa_mov")
    .select("id, caixa_id, forma_pagamento, tef_nsu, descricao")
    .eq("comanda_id", p.comanda_id)
    // Cortesia e vale-presente têm movimento próprio (fora do caixa), mas são do mesmo recebimento.
    .in("tipo", ["venda", "cortesia", "vale_presente"]);
  const movs = ((movsRaw as { id: string; caixa_id: string; forma_pagamento: string | null; tef_nsu: string | null; descricao: string | null }[]) ?? [])
    .filter((m) => (m.descricao ?? "").startsWith("Delivery #"));
  if (movs.length === 0) {
    return { ok: false as const, mensagem: "Este pedido foi recebido no caixa do salão. Desfaça por lá (Caixa → Movimentações)." };
  }
  if (movs.some((m) => m.tef_nsu)) {
    return { ok: false as const, mensagem: "Foi cobrado na maquininha: estorne em Caixa → Cartões TEF. Não dá pra só desfazer, o dinheiro já saiu do cartão do cliente." };
  }
  const tipos = await formasParaTipo();
  if (movs.some((m) => ["equipe", "saldo"].includes(tipoDe(m.forma_pagamento ?? "", tipos)))) {
    return { ok: false as const, mensagem: "Foi lançado na conta (fiado ou compra da equipe). Desfaça na conta da pessoa." };
  }
  const { data: caixas } = await supabase.from("pdv_caixas").select("id, status").in("id", [...new Set(movs.map((m) => m.caixa_id))]);
  if (((caixas as { status: string }[]) ?? []).some((c) => c.status !== "aberto")) {
    return { ok: false as const, mensagem: "O caixa desse recebimento já foi fechado. Não dá pra desfazer depois do fechamento." };
  }
  const { data: notas } = await supabase.from("nfce_emitidas").select("id").eq("status", "autorizado").or(`comanda_id.eq.${p.comanda_id},mov_id.in.(${movs.map((m) => m.id).join(",")})`).limit(1);
  if (notas && notas.length) {
    return { ok: false as const, mensagem: "Já saiu nota fiscal desse recebimento. Cancele a nota antes (Fiscal → Notas emitidas)." };
  }

  // Vale-presente com código usado neste recebimento: o saldo volta pro vale.
  const { data: usosVale } = await supabase.from("vales_presente_usos").select("id").in("caixa_mov_id", movs.map((m) => m.id));

  // Trava: só um clique desfaz (duas telas juntas apagariam e marcariam duas vezes).
  const { data: pegou } = await supabase.from("delivery_pedidos").update({ pago: false, pagamentos: null }).eq("id", id).eq("pago", true).select("id");
  if (!pegou || pegou.length === 0) return { ok: false as const, mensagem: "Este pedido acabou de mudar (em outra tela?). Atualize a tela." };
  // Itens primeiro (guardando como estavam); a venda sai do caixa por último.
  const { data: antes } = await supabase.from("pdv_comanda_itens").select("id, pago, valor_pago, base_pago").eq("comanda_id", p.comanda_id);
  const { error: erroItens } = await supabase.from("pdv_comanda_itens").update({ pago: false, valor_pago: 0, base_pago: 0 }).eq("comanda_id", p.comanda_id);
  if (erroItens) {
    await supabase.from("delivery_pedidos").update({ pago: true }).eq("id", id);
    return { ok: false as const, mensagem: "Não consegui desfazer. Confira a internet e tente de novo." };
  }
  const { error: erroDel } = await supabase.from("pdv_caixa_mov").delete().in("id", movs.map((m) => m.id));
  if (erroDel) {
    for (const i of (antes as { id: string; pago: boolean; valor_pago: number; base_pago: number }[]) ?? []) {
      await supabase.from("pdv_comanda_itens").update({ pago: i.pago, valor_pago: i.valor_pago, base_pago: i.base_pago }).eq("id", i.id);
    }
    await supabase.from("delivery_pedidos").update({ pago: true }).eq("id", id);
    return { ok: false as const, mensagem: "Não consegui tirar a venda do caixa. Confira a internet e tente de novo." };
  }
  for (const u of ((usosVale as { id: string }[] | null) ?? [])) {
    await supabase.rpc("vale_presente_estornar", { p_uso: u.id, p_obs: "recebimento do delivery desfeito" });
  }
  await supabase.from("delivery_pedidos").update(semDescontoCaixa).eq("id", id);
  revalidatePath("/delivery");
  revalidatePath(`/delivery/${id}`);
  revalidatePath("/salao/caixa");
  return { ok: true as const };
}

export async function definirPagoDelivery(id: string, pago: boolean) {
  await exigirAcesso("/delivery");
  const supabase = await createClient();
  const { data: foi, error } = await supabase.from("delivery_pedidos").update({ pago }).eq("id", id).select("id");
  if (error || !foi?.length) return { ok: false as const, mensagem: "Não consegui salvar. Confira a internet e tente de novo." };
  revalidatePath("/delivery");
  revalidatePath(`/delivery/${id}`);
  return { ok: true as const };
}

export async function definirPrevisao(id: string, previsaoISO: string | null) {
  await exigirAcesso("/delivery");
  const supabase = await createClient();
  const { data: foi, error } = await supabase.from("delivery_pedidos").update({ previsao_em: previsaoISO }).eq("id", id).select("id");
  if (error || !foi?.length) return { ok: false as const, mensagem: "Não consegui salvar. Confira a internet e tente de novo." };
  revalidatePath(`/delivery/${id}`);
  return { ok: true as const };
}

// Botão "Enviar status no WhatsApp": manda de novo a mensagem da etapa atual
// (confirmado sai com o resumo de agora — serve depois de mexer no pedido).
export async function enviarStatusWhatsapp(id: string) {
  await exigirAcesso("/delivery");
  const supabase = await createClient();
  const { data } = await supabase.from("delivery_pedidos").select("status").eq("id", id).maybeSingle();
  const status = (data as { status: string } | null)?.status;
  if (!status) return { ok: false as const, mensagem: "Pedido não encontrado." };
  if (status === "cancelado") return { ok: false as const, mensagem: "Pedido cancelado não tem mensagem de status." };
  const { data: tp } = await supabase.from("delivery_pedidos").select("tipo").eq("id", id).maybeSingle();
  const retirada = (tp as { tipo?: string } | null)?.tipo === "retirada";
  const evento = status === "pendente" ? "recebido" : status === "saiu" ? "saiu" : status === "entregue" ? "entregue" : status === "pronto" && retirada ? "pronto" : "confirmado";
  const r = await avisarPedido(id, evento, { forcar: true });
  if (!r.ok) return { ok: false as const, mensagem: `Não enviou: ${r.erro ?? "erro"}` };
  const nome = { recebido: "pedido recebido", confirmado: "pedido confirmado (com o resumo)", pronto: "pronto pra retirar", saiu: "saiu pra entrega", entregue: "pedido entregue" }[evento];
  return { ok: true as const, aviso: `Enviado no WhatsApp do cliente: ${nome}.` };
}

export async function reimprimirDelivery(id: string, qual: "cozinha" | "entrega" | "ambas" = "ambas") {
  await exigirAcesso("/delivery");
  const supabase = await createClient();
  const q = qual === "cozinha" || qual === "entrega" ? qual : "ambas";
  const enviado = await imprimirComandaDoPedido(supabase, id, q);
  return { ok: enviado > 0, enviado, ...(enviado > 0 ? {} : { mensagem: enviado < 0 ? "Não consegui mandar para a impressora. Confira a internet e tente de novo." : "Nada foi pra impressora (sem impressora dessa via ligada?)." }) } as { ok: boolean; enviado: number; mensagem?: string };
}

// ---------- Entregadores ----------
// Turnos em que o entregador trabalha (migration 0261): caixinhas "almoço" e
// "noite"; sem nenhuma marcada vale os dois.
function turnosDoForm(formData: FormData) {
  const dia = formData.get("trabalha_dia") === "1", noite = formData.get("trabalha_noite") === "1";
  return dia || noite ? { trabalha_dia: dia, trabalha_noite: noite } : { trabalha_dia: true, trabalha_noite: true };
}

const FALHOU = "Não consegui salvar. Confira a internet e tente de novo.";
type Criou = { ok: true; id: string } | { ok: false; mensagem: string };
const ehId = (v: string) => /^[0-9a-f-]{36}$/i.test(v);
const tokenNovo = () => Array.from(crypto.getRandomValues(new Uint8Array(12))).map((b) => b.toString(16).padStart(2, "0")).join("");

export async function criarEntregador(formData: FormData): Promise<Criou> {
  await exigirAcesso("/delivery");
  const supabase = await createClient();
  const nome = ((formData.get("nome") as string) || "").trim();
  const telefone = ((formData.get("telefone") as string) || "").trim();
  if (!nome) return { ok: false, mensagem: "Escreva o nome do entregador." };
  // Link pessoal do app do entregador (/entrega/{token}).
  const { data, error } = await supabase.from("entregadores").insert({ nome, telefone: telefone || null, token: tokenNovo(), ...turnosDoForm(formData) }).select("id").single();
  if (error) return { ok: false, mensagem: FALHOU };
  revalidatePath("/delivery/entregadores");
  return { ok: true, id: (data as { id: string }).id };
}

// Puxa um boy fixo de Colaboradores (migration 0260): nome e WhatsApp vêm de
// lá e já nasce com a regra dos fixos (almoço 70 com 10 grátis, da 11ª em
// diante R$ 3; noite 50 + área) nos turnos marcados. Os valores ficam editáveis no painel dele.
export async function criarEntregadorDoColaborador(formData: FormData): Promise<Criou> {
  await exigirAcesso("/delivery");
  const supabase = await createClient();
  const colaboradorId = String(formData.get("colaborador_id") ?? "");
  if (!ehId(colaboradorId)) return { ok: false, mensagem: "Escolha quem é, na lista da equipe." };
  // O telefone é dado pessoal (SEC-04): pelo servidor, já com a permissão do delivery conferida.
  const { data: c, error: erroCol } = await createAdminClient().from("colaboradores").select("id, nome, nome_social, whatsapp, telefone").eq("id", colaboradorId).eq("empresa_id", (await empresaAtualId()) ?? "").maybeSingle();
  const { data: ja, error: erroJa } = await supabase.from("entregadores").select("id").eq("colaborador_id", colaboradorId).limit(1);
  if (erroCol || erroJa) return { ok: false, mensagem: FALHOU };
  const col = c as { id: string; nome: string; nome_social: string | null; whatsapp: string | null; telefone: string | null } | null;
  if (!col) return { ok: false, mensagem: "Não achei essa pessoa na equipe. Atualize a tela." };
  if (ja?.length) return { ok: false, mensagem: "Essa pessoa já está nos entregadores. Se não aparece, veja em Desativados." };
  const { data, error } = await supabase.from("entregadores").insert({
    nome: (col.nome_social || col.nome).trim(), telefone: col.whatsapp || col.telefone || null, token: tokenNovo(), colaborador_id: col.id,
    valor_fixo_dia: 70, valor_fixo_noite: 50, gratis_incluidas_dia: 10, valor_gratis_extra_dia: 3, ...turnosDoForm(formData),
  }).select("id").single();
  if (error) return { ok: false, mensagem: FALHOU };
  revalidatePath("/delivery/entregadores");
  return { ok: true, id: (data as { id: string }).id };
}

// SEC-19: troca o LINK pessoal (/entrega/{token}) — vazou, ou o celular foi
// perdido/trocado. O link antigo para de abrir na hora e o app pede um código
// novo (já sai gerado aqui, pra mandar pro entregador).
export async function trocarLinkEntregador(id: string): Promise<Salvou> {
  await exigirAcesso("/delivery");
  if (!ehId(id)) return { ok: false, mensagem: "Atualize a tela e tente de novo." };
  const supabase = await createClient();
  const { data: codigo } = await supabase.rpc("gerar_codigo_entregador");
  // token/código não são da sessão (SEC-04): grava pelo servidor, preso à empresa.
  const { data, error } = await createAdminClient().from("entregadores").update({
    token: tokenNovo(),
    ...(typeof codigo === "string" ? { codigo, codigo_ate: new Date(Date.now() + 7 * 86400000).toISOString() } : { codigo: null, codigo_ate: null }),
  }).eq("id", id).eq("empresa_id", (await empresaAtualId()) ?? "").select("id");
  if (error || !data?.length) return { ok: false, mensagem: "O link não foi trocado, o de antes continua abrindo. Confira a internet e tente de novo." };
  revalidatePath("/delivery/entregadores");
  return { ok: true };
}

// Troca o código de entrada no app (vazou, ou o entregador saiu). Quem já
// entrou continua entrando: o app guarda o link, não o código.
export async function novoCodigoEntregador(id: string): Promise<Salvou> {
  await exigirAcesso("/delivery");
  const supabase = await createClient();
  const { data: codigo } = await supabase.rpc("gerar_codigo_entregador");
  const nao = { ok: false as const, mensagem: "Não consegui gerar o código. Confira a internet e tente de novo." };
  if (typeof codigo !== "string") return nao;
  // Vale uma vez e por 7 dias (migration 0280).
  const { data, error } = await supabase.from("entregadores").update({ codigo, codigo_ate: new Date(Date.now() + 7 * 86400000).toISOString() }).eq("id", id).select("id");
  if (error || !data?.length) return nao;
  revalidatePath("/delivery/entregadores");
  return { ok: true };
}

export async function ativarEntregador(id: string, ativo: boolean): Promise<Salvou> {
  await exigirAcesso("/delivery");
  const supabase = await createClient();
  const { data, error } = await supabase.from("entregadores").update({ ativo: !!ativo }).eq("id", id).select("id");
  if (error || !data?.length) return { ok: false, mensagem: FALHOU };
  revalidatePath("/delivery/entregadores");
  return { ok: true };
}

// Calcula a taxa de entrega do endereço (por área ou pela distância, conforme a Config).
export async function calcularEntrega(endereco: {
  logradouro?: string; numero?: string; bairro?: string; cidade?: string; cep?: string;
}) {
  await exigirAcesso("/delivery");
  const supabase = await createClient();
  return calcularTaxaEntrega(supabase, endereco);
}

// Salva a config do delivery e geocodifica o endereço do restaurante.
// "Alterar cliente" no detalhe do pedido (pedido do Rafael, 07/12/2026): nome,
// telefone e endereço certos no pedido E no cadastro, em qualquer situação.
// O pedido 7 saiu como Ivoti e era Lindolfo Collor; depois de entregue não
// havia onde corrigir, e o app trazia o endereço errado de novo no pedido
// seguinte. Aqui o dinheiro não muda: taxa, área e total ficam como foram
// cobrados. Pedido que ainda não saiu troca o endereço pelo Editar pedido
// (que refaz a taxa); por isso o endereço só é aceito aqui depois de sair.
// "Entregar no endereço do cadastro" ao trocar o cliente (pedido do Rafael,
// 12/12/2026): em pedido que ainda não saiu, o endereço do cadastro do cliente
// novo entra no pedido e a taxa é refeita aqui, como no Editar pedido (área,
// tele grátis do dia). Pedido pago ou com o Pix esperando muda o endereço e o
// ponto no mapa, mas o valor fica como foi cobrado. A mesma conta serve a
// prévia da tela e o salvar.
type PedidoParaEndereco = { comanda_id: string | null; taxa_entrega: number | null; desconto: number | null; pago: boolean | null; pix_status: string | null };
async function contaEnderecoDoCadastro(supabase: Awaited<ReturnType<typeof createClient>>, ped: PedidoParaEndereco, clienteId: string, enderecoId?: string | null) {
  const { data } = await supabase.from("clientes").select("nome, logradouro, numero, complemento, bairro, municipio, cep").eq("id", clienteId).maybeSingle();
  const c = data as { nome: string; logradouro: string | null; numero: string | null; complemento: string | null; bairro: string | null; municipio: string | null; cep: string | null } | null;
  if (!c) return { ok: false as const, mensagem: "Não achei esse cliente no cadastro. Busque de novo." };
  const limpo = (v: string | null, max: number) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max) || null;
  // Um dos endereços da lista do cliente (0356); sem escolha, o do cadastro.
  let fonte: { logradouro: string | null; numero: string | null; complemento: string | null; bairro: string | null; municipio: string | null; cep: string | null; referencia?: string | null } = c;
  if (enderecoId) {
    const { data: e } = await supabase.from("cliente_enderecos").select(COLUNAS_ENDERECO).eq("id", String(enderecoId)).eq("cliente_id", clienteId).maybeSingle();
    if (!e) return { ok: false as const, mensagem: `Não achei esse endereço no cadastro de ${c.nome}. Feche e abra o Alterar cliente de novo.` };
    fonte = e as unknown as EnderecoCliente;
  }
  const end = {
    logradouro: limpo(fonte.logradouro, 160), numero: limpo(fonte.numero, 20), complemento: limpo(fonte.complemento, 120),
    bairro: limpo(fonte.bairro, 80), cidade: limpo(fonte.municipio, 60), cep: (fonte.cep ?? "").replace(/\D/g, "").slice(0, 8) || null,
    referencia: limpo(fonte.referencia ?? null, 160),
  };
  if (!end.logradouro) return { ok: false as const, mensagem: `O cadastro de ${c.nome} não tem endereço. Troque o cliente e escreva o endereço no Editar pedido.` };
  const texto = [[end.logradouro, end.numero].filter(Boolean).join(", "), end.bairro, end.cidade].filter(Boolean).join(" · ");
  const r = await calcularTaxaEntrega(supabase, { logradouro: end.logradouro, numero: end.numero ?? "", bairro: end.bairro ?? "", cidade: end.cidade ?? "", cep: end.cep ?? "" });
  if (!r.ok) return { ok: false as const, mensagem: `${r.mensagem} Endereço do cadastro: ${texto}. Se precisar, troque o cliente sem puxar o endereço e acerte no Editar pedido.` };
  if (r.foraDeArea) return { ok: false as const, mensagem: `O endereço do cadastro (${texto}) fica fora das áreas de entrega. Troque o cliente sem puxar o endereço e combine a taxa no Editar pedido.` };
  const r2 = (n: number) => Math.round(n * 100) / 100;
  const { data: its } = ped.comanda_id
    ? await supabase.from("pdv_comanda_itens").select("qtd, preco_unit").eq("comanda_id", ped.comanda_id)
    : { data: [] };
  const subtotal = r2(((its as { qtd: number; preco_unit: number | null }[] | null) ?? []).reduce((s, i) => s + Number(i.qtd) * Number(i.preco_unit ?? 0), 0));
  const cobrada = r2(Number(ped.taxa_entrega ?? 0));
  // Total que não pode mudar: já recebido, ou o cliente vai pagar o Pix do app com o valor antigo.
  const travado = !!ped.pago || ped.pix_status === "aguardando";
  let taxa = r2(r.taxa);
  let taxaMotivo: string | null = null;
  if (!travado && taxa > 0) {
    const { promos } = await areasEPromos(supabase);
    const ap = aplicarPromoTele(taxa, promos, { areaId: r.areaId ?? null, subtotal, agora: Date.now() });
    taxa = r2(ap.taxa); taxaMotivo = ap.motivo ?? null;
  }
  return {
    ok: true as const, nome: c.nome, end, texto, subtotal, cobrada, travado,
    /** Taxa que o pedido fica cobrando (travado = a que já estava). */
    taxa: travado ? cobrada : taxa,
    /** Taxa do endereço novo pela regra de hoje (pra avisar quando o valor não pode mudar). */
    taxaDoEndereco: taxa, taxaMotivo,
    geo: { lat: r.lat, lng: r.lng, distanciaKm: r.distanciaKm, areaId: r.areaId ?? null, areaNome: r.areaNome ?? null },
  };
}

/** Prévia do "Entregar no endereço do cadastro": mostra o endereço e a taxa antes de salvar. Não grava nada. */
export async function previaEnderecoDoCadastro(pedidoId: string, clienteId: string, enderecoId?: string | null) {
  await exigirAcesso("/delivery");
  const supabase = await createClient();
  const { data } = await supabase.from("delivery_pedidos").select("status, tipo, comanda_id, taxa_entrega, desconto, pago, pix_status").eq("id", pedidoId).maybeSingle();
  const ped = data as (PedidoParaEndereco & { status: string; tipo: string }) | null;
  if (!ped) return { ok: false as const, mensagem: "Pedido não encontrado." };
  if (ped.tipo !== "entrega" || ["saiu", "entregue", "cancelado"].includes(ped.status)) return { ok: false as const, mensagem: "Este pedido não troca mais de endereço por aqui." };
  const c = await contaEnderecoDoCadastro(supabase, ped, String(clienteId), enderecoId ?? null);
  if (!c.ok) return c;
  return { ok: true as const, texto: c.texto, areaNome: c.geo.areaNome, cobrada: c.cobrada, taxa: c.taxa, taxaDoEndereco: c.taxaDoEndereco, taxaMotivo: c.taxaMotivo, travado: c.travado };
}

export async function alterarClientePedido(id: string, d: {
  nome: string;
  telefone: string;
  endereco?: { logradouro: string; numero: string; complemento: string; bairro: string; cidade: string; referencia: string } | null;
  noCadastro: boolean;
  /**
   * O pedido é de OUTRA pessoa (12/12/2026): passa pra um cliente do cadastro
   * ou pra um cliente novo. O cadastro do cliente de antes não é mexido.
   */
  trocar?: { clienteId: string } | { novo: true } | null;
  /** Pedido que ainda não saiu: a entrega passa pro endereço do cadastro (do cliente novo, ou de quem já está no pedido) e a taxa é refeita. */
  enderecoDoCadastro?: boolean;
  /** Qual endereço da lista do cliente (0356). Vazio = o do cadastro. */
  enderecoId?: string | null;
}): Promise<{ ok: true; aviso?: string; trocou?: boolean } | { ok: false; mensagem: string }> {
  await exigirAcesso("/delivery");
  const nome = String(d.nome ?? "").replace(/\s+/g, " ").trim().slice(0, 120);
  if (!nome) return { ok: false, mensagem: "Informe o nome do cliente." };
  let fone = String(d.telefone ?? "").replace(/\D/g, "");
  if ((fone.length === 12 || fone.length === 13) && fone.startsWith("55")) fone = fone.slice(2);
  if (fone.length < 10 || fone.length > 11) return { ok: false, mensagem: "Telefone com DDD, ex.: 51 99999-9999." };

  const supabase = await createClient();
  if (await ehDoIfood(supabase, id)) return { ok: false, mensagem: TRAVA_IFOOD };
  const { data: pedRaw } = await supabase.from("delivery_pedidos")
    .select("id, status, tipo, cliente_id, comanda_id, nome, telefone, logradouro, numero, complemento, bairro, cidade, referencia, taxa_entrega, area_nome, cashback_resgate, cashback_ganho, desconto, pago, pix_status, pagamentos, agendado_para")
    .eq("id", id).maybeSingle();
  const ped = pedRaw as {
    status: string; tipo: string; cliente_id: string | null; comanda_id: string | null; nome: string | null; telefone: string | null;
    logradouro: string | null; numero: string | null; complemento: string | null; bairro: string | null; cidade: string | null; referencia: string | null;
    taxa_entrega: number | null; area_nome: string | null; cashback_resgate: number | null; cashback_ganho: number | null;
    desconto: number | null; pago: boolean | null; pix_status: string | null; pagamentos: unknown; agendado_para: string | null;
  } | null;
  if (!ped) return { ok: false, mensagem: "Pedido não encontrado." };

  // ---- Trocar por outro cliente ----
  type Cad = { id: string; nome: string; telefone: string | null; logradouro: string | null; numero: string | null; bairro: string | null; municipio: string | null };
  const CAD = "id, nome, telefone, logradouro, numero, bairro, municipio";
  const dinheiro = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  let destino: Cad | null = null;
  let clienteNovo = false;
  let achadoPeloFone = false;
  if (d.trocar && "clienteId" in d.trocar) {
    const { data: c } = await supabase.from("clientes").select(CAD).eq("id", String(d.trocar.clienteId)).maybeSingle();
    if (!c) return { ok: false, mensagem: "Não achei esse cliente no cadastro. Busque de novo." };
    if ((c as Cad).id !== ped.cliente_id) destino = c as Cad;
  } else if (d.trocar && "novo" in d.trocar) {
    // Cliente novo: se o telefone já é de alguém do cadastro, é essa pessoa.
    const { data: c } = await supabase.from("clientes").select(CAD).in("telefone_digitos", foneCandidatos(fone)).limit(1).maybeSingle();
    if (c && (c as Cad).id === ped.cliente_id) {
      return { ok: false, mensagem: `Esse telefone é de ${(c as Cad).nome}, que já é o cliente deste pedido. Pra passar o pedido pra outra pessoa, escreva o telefone dela.` };
    }
    if (c) { destino = c as Cad; achadoPeloFone = true; }
    else clienteNovo = true;
  }
  const trocando = !!destino || clienteNovo;
  const cashbackUsado = Number(ped.cashback_resgate ?? 0);
  const temCashbackUsado = cashbackUsado > 0.005 && ped.status !== "cancelado";
  const cashbackPreso = temCashbackUsado && Number(ped.desconto ?? 0) >= cashbackUsado - 0.005;
  let cashbackDevolvido = false;
  if (trocando) {
    // O que já ficou na conta do cliente de antes não muda de dono sozinho.
    // Cashback usado: enquanto o desconto dele está no pedido, o pedido é de
    // quem gastou. Desconto já apagado no Editar = o usado volta mais abaixo.
    if (cashbackPreso) {
      const dono = ped.nome ?? "quem está nele";
      const usado = dinheiro(Number(ped.cashback_resgate));
      return {
        ok: false,
        mensagem: ped.pago || ["saiu", "entregue"].includes(ped.status)
          ? `Este pedido usou ${usado} do cashback de ${dono} e já ${ped.pago ? "foi pago" : "saiu"}: não dá pra passar pra outra pessoa. Cancele este pedido e lance de novo no nome certo.`
          : `Este pedido usou ${usado} do cashback de ${dono}. Pra passar pra outra pessoa: abra o Editar pedido, apague o desconto do cashback (ele volta pro saldo de ${dono}), salve e troque o cliente de novo.`,
      };
    }
    if (ped.comanda_id) {
      const { data: fiado } = await supabase.from("cliente_fiado").select("id").eq("comanda_id", ped.comanda_id).eq("tipo", "debito").limit(1);
      if (fiado && fiado.length) {
        return { ok: false, mensagem: `Este pedido foi recebido em Saldo cliente e está na conta de ${ped.nome ?? "quem está nele"}. Acerte a conta em Caixa → Saldo cliente antes de trocar o cliente.` };
      }
    }
  }

  // Entregar no endereço do cadastro do cliente novo: a conta (mapa, área e
  // taxa) é feita antes de qualquer mudança; se o mapa não achar, nada muda.
  const jaSaiu = ["saiu", "entregue", "cancelado"].includes(ped.status);
  let puxado: Extract<Awaited<ReturnType<typeof contaEnderecoDoCadastro>>, { ok: true }> | null = null;
  // Vale trocando de cliente (cadastro do novo) e também sem trocar (cadastro de quem já está no pedido).
  const donoDoEndereco = clienteNovo ? null : destino?.id ?? ped.cliente_id;
  if (d.enderecoDoCadastro && donoDoEndereco && ped.tipo === "entrega" && !jaSaiu) {
    const c = await contaEnderecoDoCadastro(supabase, ped, donoDoEndereco, d.enderecoId ?? null);
    if (!c.ok) return { ok: false, mensagem: c.mensagem };
    puxado = c;
  }

  // O desconto do cashback já tinha sido apagado e o usado ficou pra trás:
  // devolve agora pro cliente de antes, antes de o pedido mudar de dono.
  if (trocando && temCashbackUsado && !cashbackPreso) {
    if (!(await devolverCashbackDoPedido(supabase, id))) {
      return { ok: false, mensagem: `Não consegui devolver o cashback de ${ped.nome ?? "quem está no pedido"} antes de trocar. Confira a internet e tente de novo.` };
    }
    cashbackDevolvido = true;
  }

  const limpo = (v: string | null | undefined, max: number) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max) || null;
  const igual = (a: string | null | undefined, b: string | null | undefined) => (a ?? "").trim().toLowerCase() === (b ?? "").trim().toLowerCase();
  const e = ped.tipo === "entrega" && jaSaiu && d.endereco ? {
    logradouro: limpo(d.endereco.logradouro, 160), numero: limpo(d.endereco.numero, 20), complemento: limpo(d.endereco.complemento, 120),
    bairro: limpo(d.endereco.bairro, 80), cidade: limpo(d.endereco.cidade, 60), referencia: limpo(d.endereco.referencia, 160),
  } : null;
  if (e && !e.logradouro) return { ok: false, mensagem: "Informe a rua do endereço." };

  const patch: Record<string, unknown> = { nome, telefone: fone };
  const avisos: string[] = [];
  if (cashbackDevolvido) avisos.push(`O cashback de ${dinheiro(cashbackUsado)} que este pedido tinha usado voltou pro saldo de ${ped.nome ?? "quem estava nele"}.`);
  if (clienteNovo) {
    // Entra no cadastro antes de mexer no pedido: se o cadastro recusar, nada muda.
    const endNovo = ped.tipo === "entrega"
      ? { logradouro: e?.logradouro ?? ped.logradouro, numero: e?.numero ?? ped.numero, complemento: e?.complemento ?? ped.complemento, bairro: e?.bairro ?? ped.bairro, municipio: e?.cidade ?? ped.cidade }
      : {};
    const { data: criado, error: erroNovo } = await supabase.from("clientes").insert({ nome, telefone: fone, ...endNovo }).select(CAD).single();
    if (erroNovo || !criado) return { ok: false, mensagem: "Não consegui cadastrar o cliente novo. Confira a internet e tente de novo." };
    destino = criado as Cad;
  }
  if (destino) patch.cliente_id = destino.id;
  const mudouFone = foneDigitos(ped.telefone ?? "") !== fone;
  const mudouLugar = !!e && (["logradouro", "numero", "bairro", "cidade"] as const).some((k) => !igual(e[k], ped[k]));
  if (e) {
    Object.assign(patch, e);
    // Rua ou cidade nova: o CEP antigo levaria o mapa de volta pro lugar errado.
    if (!igual(e.logradouro, ped.logradouro) || !igual(e.cidade, ped.cidade)) patch.cep = null;
  }
  if (mudouLugar && e) {
    // Ponto novo no mapa (o motoboy na rua abre o endereço certo). A área e a
    // taxa do pedido ficam: foi o que se cobrou e o que conta no acerto.
    const r = await calcularTaxaEntrega(supabase, { logradouro: e.logradouro ?? "", numero: e.numero ?? "", bairro: e.bairro ?? "", cidade: e.cidade ?? "" });
    const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
    const situacao = ped.status === "saiu" ? "já saiu pra entrega" : ped.status === "entregue" ? "já foi entregue" : "foi cancelado";
    if (!r.ok) {
      Object.assign(patch, { lat: null, lng: null, distancia_km: null });
      avisos.push("Não achei o endereço novo no mapa; ficou salvo como você escreveu.");
    } else {
      Object.assign(patch, { lat: r.lat, lng: r.lng, distancia_km: r.distanciaKm });
      const cobrado = Number(ped.taxa_entrega ?? 0);
      if (r.foraDeArea) avisos.push("O endereço novo fica fora das áreas de entrega.");
      else if (!igual(r.areaNome, ped.area_nome) || Math.abs(r.taxa - cobrado) > 0.009) {
        avisos.push(`Pelo endereço novo a entrega ${r.areaNome ? `fica em "${r.areaNome}" e custa` : "custa"} ${brl(r.taxa)}. Este pedido ${situacao} cobrando ${cobrado > 0 ? brl(cobrado) : "tele grátis"}${ped.area_nome ? ` (área "${ped.area_nome}")` : ""}: o valor dele não muda.`);
      }
    }
  }

  let naCozinha = false;
  if (puxado) {
    const p = puxado;
    Object.assign(patch, {
      logradouro: p.end.logradouro, numero: p.end.numero, complemento: p.end.complemento, bairro: p.end.bairro, cidade: p.end.cidade, cep: p.end.cep,
      referencia: p.end.referencia, // a do endereço escolhido (a do endereço de antes sai)
      lat: p.geo.lat, lng: p.geo.lng, distancia_km: p.geo.distanciaKm, area_id: p.geo.areaId, area_nome: p.geo.areaNome,
    });
    const mudouTaxa = Math.abs(p.taxa - p.cobrada) > 0.009;
    if (!p.travado) {
      Object.assign(patch, { taxa_entrega: p.taxa, taxa_motivo: p.taxaMotivo });
      // Dividido combinado: a 1ª parte fica, a 2ª acompanha o total novo.
      const partes = lerPartes(ped.pagamentos);
      if (partes && mudouTaxa) patch.pagamentos = dividir(Math.round((p.subtotal - Number(ped.desconto ?? 0) + p.taxa) * 100) / 100, partes[0].forma, partes[0].valor, partes[1].forma);
    }
    const { data: cfg } = await supabase.from("delivery_config").select("config").limit(1).maybeSingle();
    naCozinha = ped.status === "em_preparo" || ped.status === "pronto"
      || (ped.status === "aceito" && (!ped.agendado_para || agendadoLiberado(ped.agendado_para, lerLibera((cfg as { config?: unknown } | null)?.config))));
    if (naCozinha) patch.alterado_em = new Date().toISOString();
    const taxaTxt = (v: number) => (v > 0 ? dinheiro(v) : "grátis");
    avisos.push(`A entrega passou pra ${p.texto}${p.geo.areaNome ? ` (área "${p.geo.areaNome}")` : ""}.`);
    if (p.travado) {
      if (Math.abs(p.taxaDoEndereco - p.cobrada) > 0.009) avisos.push(`Pelo endereço novo a entrega sairia por ${taxaTxt(p.taxaDoEndereco)}. Este pedido ${ped.pago ? "já foi pago" : "está com o Pix do app esperando"} cobrando ${taxaTxt(p.cobrada)}: o valor dele não muda.`);
    } else if (mudouTaxa) {
      avisos.push(`A taxa de entrega passou de ${taxaTxt(p.cobrada)} pra ${taxaTxt(p.taxa)}${p.taxaMotivo ? ` (${p.taxaMotivo})` : ""}. Total novo do pedido: ${dinheiro(Math.round((p.subtotal - Number(ped.desconto ?? 0) + p.taxa) * 100) / 100)}.`);
    } else avisos.push(`A taxa de entrega continua ${taxaTxt(p.taxa)}.`);
  }

  const { error } = await supabase.from("delivery_pedidos").update(patch).eq("id", id);
  if (error) return { ok: false, mensagem: "Não consegui salvar. Tente de novo." };
  // Endereço novo com o pedido já na cozinha: sai a via de entrega nova (PEDIDO ALTERADO).
  if (puxado && naCozinha) await imprimirComandaDoPedido(supabase, id, "entrega");
  if (ped.comanda_id && !igual(nome, ped.nome)) {
    await supabase.from("pdv_comandas").update({ mesa: `${nome.split(" ")[0]} · ${ped.tipo === "retirada" ? "RETIRADA" : "ENTREGA"}` }).eq("id", ped.comanda_id);
  }

  if (destino) {
    // Pedido já recebido: a compra aparece no histórico do cliente certo.
    if (ped.comanda_id) await supabase.from("pdv_comandas").update({ cliente_id: destino.id }).eq("id", ped.comanda_id).not("cliente_id", "is", null);
    // Cadastro sem telefone ganha o que foi escrito aqui; o resto do cadastro fica como está.
    if (!clienteNovo && !foneDigitos(destino.telefone ?? "")) {
      const { error: erroFone } = await supabase.from("clientes").update({ telefone: fone }).eq("id", destino.id);
      if (erroFone) avisos.push(`Não consegui guardar o telefone no cadastro de ${destino.nome}. Confira em Clientes.`);
    }
    if (achadoPeloFone) avisos.push(`Esse telefone já estava no cadastro, no nome de ${destino.nome}: o pedido ficou ligado a esse cadastro.`);
    const rua = (l: string | null, n: string | null) => [l, n].map((v) => (v ?? "").trim()).filter(Boolean).join(", ");
    const ruaCad = rua(destino.logradouro, destino.numero);
    if (!puxado && !clienteNovo && ped.tipo === "entrega" && !jaSaiu && ruaCad && (!igual(destino.logradouro, ped.logradouro) || !igual(destino.numero, ped.numero))) {
      avisos.push(`A entrega continua em ${rua(ped.logradouro, ped.numero) || "um endereço sem rua"}. No cadastro de ${destino.nome} o endereço é ${ruaCad}${destino.bairro ? ` (${destino.bairro})` : ""}. Se a entrega é lá, abra o Alterar cliente de novo e toque em "Entregar no endereço do cadastro".`);
    }
    if (Number(ped.cashback_ganho ?? 0) > 0.005) {
      avisos.push(`O cashback de ${dinheiro(Number(ped.cashback_ganho))} que este pedido gerou ficou com ${ped.nome ?? "o cliente de antes"}.`);
    }
    if (!igual(nome, ped.nome) && ["aceito", "em_preparo", "pronto"].includes(ped.status)) {
      avisos.push(puxado && naCozinha ? "A via de entrega saiu de novo com o nome e o endereço certos. O papel da cozinha continua com o nome de antes; se precisar, use Reimprimir." : "Se o papel do pedido já saiu com o nome de antes, use Reimprimir.");
    }
  } else if (d.noCadastro) {
    try {
      let cliId = ped.cliente_id;
      if (!cliId) {
        const { data: achado } = await supabase.from("clientes").select("id").in("telefone_digitos", foneCandidatos(fone)).limit(1).maybeSingle();
        cliId = (achado as { id: string } | null)?.id ?? null;
      }
      const endCad = e ? { logradouro: e.logradouro, numero: e.numero, complemento: e.complemento, bairro: e.bairro, municipio: e.cidade } : {};
      let erroCad: unknown = null;
      if (cliId) {
        const { data: atual } = await supabase.from("clientes").select("logradouro, municipio").eq("id", cliId).maybeSingle();
        const a = atual as { logradouro: string | null; municipio: string | null } | null;
        // Nome e telefone só vão pro cadastro se foram mexidos aqui (o cadastro
        // pode ter o nome completo e o pedido só o primeiro nome).
        const cad: Record<string, unknown> = { ...(igual(nome, ped.nome) ? {} : { nome }), ...(mudouFone ? { telefone: fone } : {}), ...endCad };
        if (e && !igual(e.cidade, a?.municipio)) Object.assign(cad, { cod_municipio: null, cep: null }); // código e CEP eram da cidade antiga
        else if (e && !igual(e.logradouro, a?.logradouro)) cad.cep = null;
        if (Object.keys(cad).length) erroCad = (await supabase.from("clientes").update(cad).eq("id", cliId)).error;
      } else {
        const { data: criado, error: erroNovo } = await supabase.from("clientes").insert({ nome, telefone: fone, ...endCad }).select("id").single();
        erroCad = erroNovo;
        cliId = (criado as { id: string } | null)?.id ?? null;
      }
      if (erroCad) avisos.push("O pedido foi corrigido, mas o cadastro do cliente não aceitou a mudança (pode já existir outro cliente com esse telefone). Confira em Clientes.");
      else if (cliId && !ped.cliente_id) await supabase.from("delivery_pedidos").update({ cliente_id: cliId }).eq("id", id);
    } catch {
      avisos.push("O pedido foi corrigido, mas não consegui mexer no cadastro do cliente. Confira em Clientes.");
    }
  }
  if (mudouFone) avisos.push("Telefone alterado. Use \"Enviar status no WhatsApp\" pra mandar a mensagem pro número certo.");

  revalidatePath(`/delivery/${id}`);
  revalidatePath("/delivery");
  revalidatePath("/clientes");
  return { ok: true, ...(destino ? { trocou: true } : {}), ...(avisos.length ? { aviso: avisos.join("\n\n") } : {}) };
}

// Busca do "Alterar cliente": um campo só, por nome ou por telefone.
export async function buscarClienteParaTroca(termo: string) {
  const t = String(termo ?? "").trim();
  const digitos = foneDigitos(t);
  return digitos.length >= 4 && !/[a-zà-ú]/i.test(t) ? buscarClientePorTelefone(digitos) : buscarClientePorNome(t);
}

// Botão "Fechar agora / Abrir o delivery" do topo do delivery (o mesmo
// "Delivery ligado" da Config).
export async function definirDeliveryAberto(aberto: boolean) {
  await exigirAcesso("/delivery");
  const supabase = await createClient();
  const { data, error } = await supabase.from("delivery_config").update({ aberto: !!aberto, atualizado_em: new Date().toISOString() }).eq("id", 1).select("id");
  if (error || !data?.length) return { ok: false as const, mensagem: "Não consegui mudar. Confira a internet e tente de novo." };
  revalidatePath("/delivery");
  revalidatePath("/delivery/config");
  return { ok: true as const };
}

// "Só retirada" no topo do Delivery (sem motoboy): o app deixa de oferecer
// entrega até o fim do turno (28/11/2026). ligar=false volta na hora.
export async function definirSoRetirada(ligar: boolean) {
  await exigirAcesso("/delivery");
  const supabase = await createClient();
  const { data: atual } = await supabase.from("delivery_config").select("config").eq("id", 1).maybeSingle();
  const config = { ...(((atual as { config?: Record<string, unknown> | null } | null)?.config ?? {}) as Record<string, unknown>), soRetiradaAte: ligar ? fimDoTurno() : null };
  const { data, error } = await supabase.from("delivery_config").update({ config, atualizado_em: new Date().toISOString() }).eq("id", 1).select("id");
  if (error || !data?.length) return { ok: false as const, mensagem: "Não consegui mudar. Confira a internet e tente de novo." };
  revalidatePath("/delivery");
  revalidatePath("/pedir");
  return { ok: true as const };
}

// Tempos de retirada/entrega no topo do Delivery (como no sistema antigo):
// valem pros pedidos NOVOS e pro que o app mostra ao cliente.
export async function definirTemposDelivery(entrega: number, retirada: number) {
  await exigirAcesso("/delivery");
  const e = Math.round(Number(entrega)), r = Math.round(Number(retirada));
  if (!(e > 0 && e <= 240 && r > 0 && r <= 240)) return { ok: false as const, mensagem: "Tempo inválido." };
  const supabase = await createClient();
  const { data: atual } = await supabase.from("delivery_config").select("config").eq("id", 1).maybeSingle();
  const config = { ...(((atual as { config?: Record<string, unknown> | null } | null)?.config ?? {}) as Record<string, unknown>), tempos: { entrega: e, retirada: r } };
  const { data, error } = await supabase.from("delivery_config")
    .update({ config, tempo_preparo_min: e, atualizado_em: new Date().toISOString() }).eq("id", 1).select("id");
  if (error || !data?.length) return { ok: false as const, mensagem: "Não consegui salvar. Confira a internet e tente de novo." };
  revalidatePath("/delivery");
  revalidatePath("/delivery/config");
  revalidatePath("/pedir");
  return { ok: true as const };
}

// "Aceitar pedidos sozinho" (Config, Funcionamento): vale na hora, sem mexer no resto.
export async function definirAceitarAuto(ligar: boolean): Promise<Salvou> {
  await exigirAcesso("/delivery");
  return gravarConfigDelivery(() => ({ config: { aceitarAuto: !!ligar } }));
}

// Lê a configuração de agora e grava SÓ o que a parte mudou; o resto fica como está.
async function gravarConfigDelivery(muda: (atual: Record<string, unknown>) => { config?: Record<string, unknown>; colunas?: Record<string, unknown> }): Promise<Salvou> {
  const supabase = await createClient();
  const { data: atual, error: erroLer } = await supabase.from("delivery_config").select("config").maybeSingle();
  // Sem o que já estava guardado, salvar apagaria o resto da configuração.
  if (erroLer) return { ok: false, mensagem: FALHOU };
  const configAtual = ((atual as { config?: Record<string, unknown> | null } | null)?.config ?? {}) as Record<string, unknown>;
  const { config, colunas } = muda(configAtual);
  const { error } = await supabase.from("delivery_config").upsert({
    id: 1, ...colunas, ...(config ? { config: { ...configAtual, ...config } } : {}), atualizado_em: new Date().toISOString(),
  }, { onConflict: "id" });
  if (error) return { ok: false, mensagem: FALHOU };
  revalidatePath("/delivery");
  revalidatePath("/delivery/config");
  revalidatePath("/delivery/areas");
  revalidatePath("/pedir");
  return { ok: true };
}

/** As partes da Config que têm formulário. Cada uma salva sozinha (dez/2026): antes
 *  era um "Salvar" só, no fim da página, que regravava tudo de uma vez. */
export type ParteConfig = "horarios" | "taxa" | "endereco" | "aviso" | "metas";

export async function salvarParteConfig(parte: ParteConfig, formData: FormData): Promise<Salvou> {
  await exigirAcesso("/delivery");
  const num = (k: string) => { return dinheiroOuZero(formData.get(k)); };

  if (parte === "horarios") {
    const torto = valorIlegivel(formData, [["tempo_preparo_min", "Tempo de entrega"], ["intervalo_min", "De quanto em quanto tempo"], ["max_por_horario", "Pedidos por horário"], ["antecedencia_min", "Antecedência"], ["pedido_minimo", "Pedido mínimo"]]);
    if (torto) return { ok: false, mensagem: torto };
    const hhmm = (k: string, padrao: string) => { const v = String(formData.get(k) ?? "").trim(); return /^\d{2}:\d{2}$/.test(v) ? v : padrao; };
    const turnos = [
      { id: "almoco", nome: "Almoço", padrao: ["08:30", "11:15", "13:20"] },
      { id: "noite", nome: "Noite", padrao: ["15:00", "18:30", "22:00"] },
    ].map((t) => ({
      id: t.id, nome: t.nome,
      dias: formData.getAll(`t_${t.id}_dias`).map((v) => Number(v)).filter((d) => d >= 0 && d <= 6),
      agendaAbre: hhmm(`t_${t.id}_agenda`, t.padrao[0]),
      livreAbre: hhmm(`t_${t.id}_livre_abre`, t.padrao[1]),
      livreFecha: hhmm(`t_${t.id}_livre_fecha`, t.padrao[2]),
    }));
    const tempo = Math.round(num("tempo_preparo_min")) || 40;
    return gravarConfigDelivery((atual) => ({
      colunas: { tempo_preparo_min: tempo },
      config: {
        horarios: {
          turnos,
          intervaloMin: Math.max(5, Math.round(num("intervalo_min")) || 15),
          maxPorHorario: Math.max(0, Math.round(num("max_por_horario"))),
          antecedenciaMin: Math.max(0, Math.round(num("antecedencia_min"))),
          pedidoMinimo: Math.max(0, num("pedido_minimo")),
        },
        // O tempo daqui é o de ENTREGA; a retirada segue a do topo do Delivery.
        tempos: { ...lerTempos({ tempo_preparo_min: tempo, config: atual }), entrega: tempo },
      },
    }));
  }

  if (parte === "taxa") {
    const torto = valorIlegivel(formData, [["taxa_base", "Taxa base"], ["preco_km", "Valor por km"], ["raio_max_km", "Distância máxima"]]);
    if (torto) return { ok: false, mensagem: torto };
    // Por área OU pela distância (nunca os dois). Os valores por km só vêm quando a
    // cobrança é pela distância: por área eles ficam guardados como estavam.
    const modo = String(formData.get("taxa_modo"));
    if (!["area", "distancia"].includes(modo)) return { ok: false, mensagem: "Escolha como cobrar a entrega." };
    return gravarConfigDelivery(() => ({
      config: { taxaModo: modo },
      colunas: Object.fromEntries(["taxa_base", "preco_km", "raio_max_km"].filter((k) => formData.has(k)).map((k) => [k, num(k)])),
    }));
  }

  if (parte === "endereco") {
    const origem = String(formData.get("origem_endereco") ?? "").trim();
    const c = origem ? await geocodificar(origem) : null;
    const r = await gravarConfigDelivery(() => ({
      // Cidades onde entrega (a 1ª é a principal); com mais de uma o app faz o cliente escolher.
      config: { cidades: cidadesDoTexto(String(formData.get("cidades") ?? "")) },
      colunas: { origem_endereco: origem || null, ...(c ? { origem_lat: c.lat, origem_lng: c.lng } : {}) },
    }));
    return r.ok && origem && !c ? { ok: true, aviso: "Salvo, mas não achei esse endereço no mapa. O ponto de partida das entregas continua onde estava." } : r;
  }

  if (parte === "aviso") return gravarConfigDelivery(() => ({ colunas: { aviso: String(formData.get("aviso") ?? "").trim() || null } }));

  if (parte === "metas") {
    const DIAS = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];
    const torto = valorIlegivel(formData, COLUNAS_META.flatMap(([k, rot]): [string, string][] => [[`meta_${k}`, `Meta padrão de ${rot}`], ...DIAS.map((dia, d): [string, string] => [`meta_${k}_${d}`, `Meta de ${rot}, ${dia}`])]));
    if (torto) return { ok: false, mensagem: torto };
    // Metas do dia (TV da cozinha e mural): padrão + por dia da semana (0 = domingo).
    const meta = (campo: string) => Math.max(0, Math.round(num(campo))) || null;
    return gravarConfigDelivery(() => ({ config: { metaTv: {
      ...Object.fromEntries(COLUNAS_META.map(([k]) => [k, meta(`meta_${k}`)])),
      dias: Object.fromEntries(DIAS.map((_, d) => [String(d), Object.fromEntries(COLUNAS_META.map(([k]) => [k, meta(`meta_${k}_${d}`)]))])),
    } } }));
  }
  return { ok: false, mensagem: "Atualize a tela e tente de novo." };
}

// ---------- Cupons de desconto do app ----------
// Os campos do cupom, iguais no novo e na edição (o código não muda depois de criado).
function lerCupom(formData: FormData) {
  const nao = (mensagem: string) => ({ ok: false as const, mensagem });
  const torto = valorIlegivel(formData, [["valor", "Desconto"], ["minimo", "Pedido mínimo"], ["max_usos", "Quantas vezes no total"]]);
  if (torto) return nao(torto);
  const num = (k: string) => { const v = dinheiroOuZero(formData.get(k)); return v > 0 ? v : null; };
  const tipo = formData.get("tipo") === "valor" ? "valor" : "percent", valor = num("valor");
  if (!valor) return nao("Escreva o valor do desconto.");
  if (tipo === "percent" && valor > 100) return nao("O desconto não pode passar de 100%.");
  const validade = String(formData.get("validade") ?? "").trim();
  if (validade && !/^\d{4}-\d{2}-\d{2}$/.test(validade)) return nao("Confira a data em “Vale até”.");
  const usos = num("max_usos");
  return { ok: true as const, campos: { tipo, valor, minimo: num("minimo"), validade: validade || null, max_usos: usos ? Math.round(usos) : null, uma_vez_por_cliente: ["1", "on"].includes(String(formData.get("uma_vez_por_cliente"))) } };
}
function cuponsMudaram() {
  revalidatePath("/delivery/cupons");
  revalidatePath("/pedir");
}

export async function criarCupom(formData: FormData): Promise<Criou> {
  await exigirAcesso("/delivery");
  const supabase = await createClient();
  const codigo = String(formData.get("codigo") ?? "").trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (!codigo) return { ok: false, mensagem: "Escreva o código do cupom, com letras e números." };
  const l = lerCupom(formData);
  if (!l.ok) return l;
  const { data, error } = await supabase.from("cupons").insert({ codigo, ...l.campos }).select("id").single();
  if (error) return { ok: false, mensagem: error.code === "23505" ? `Já existe um cupom ${codigo}. Escolha outro código, ou mude a data do que já existe.` : FALHOU };
  cuponsMudaram();
  return { ok: true, id: (data as { id: string }).id };
}

// Mudar as regras de um cupom que já existe. A data nova faz o cupom vencido voltar
// a valer (pedido do Rafael, 12/12/2026); vazia = sem data para acabar.
export async function salvarCupom(id: string, formData: FormData): Promise<Salvou> {
  await exigirAcesso("/delivery");
  const l = lerCupom(formData);
  if (!l.ok) return l;
  const supabase = await createClient();
  const { data, error } = await supabase.from("cupons").update(l.campos).eq("id", id).select("id");
  if (error || !data?.length) return { ok: false, mensagem: FALHOU };
  cuponsMudaram();
  return { ok: true };
}

export async function ativarCupom(id: string, ativo: boolean): Promise<Salvou> {
  await exigirAcesso("/delivery");
  const supabase = await createClient();
  const { data, error } = await supabase.from("cupons").update({ ativo: !!ativo }).eq("id", id).select("id");
  if (error || !data?.length) return { ok: false, mensagem: FALHOU };
  cuponsMudaram();
  return { ok: true };
}

export async function excluirCupom(id: string): Promise<Salvou> {
  await exigirAcesso("/delivery");
  const supabase = await createClient();
  const { data, error } = await supabase.from("cupons").delete().eq("id", id).select("id");
  if (error || !data?.length) return { ok: false, mensagem: "O cupom não foi excluído. Atualize a tela e tente de novo." };
  cuponsMudaram();
  return { ok: true };
}

// ---------- Cardápio do app (/delivery/cardapio) ----------

// Sobe a foto de um item ou sabor pro bucket público e grava a URL.
export async function salvarFotoCardapio(formData: FormData) {
  await exigirAcesso(["/delivery", "/salao"]);
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return { ok: false as const, mensagem: "Sem acesso." };

  const tipo = formData.get("tipo") as string; // 'item' | 'sabor'
  const id = formData.get("id") as string;
  const file = formData.get("foto") as File | null;
  if (!["item", "sabor"].includes(tipo) || !id || !file || file.size === 0) return { ok: false as const, mensagem: "Escolha uma foto." };
  if (file.size > 4 * 1024 * 1024) return { ok: false as const, mensagem: "Foto muito grande (máx. 4MB)." };
  if (!file.type.startsWith("image/")) return { ok: false as const, mensagem: "O arquivo precisa ser uma imagem." };

  const ext = file.type === "image/png" ? "png" : file.type === "image/webp" ? "webp" : "jpg";
  const path = `${tipo}/${id}.${ext}`;
  const admin = createAdminClient();
  const bytes = Buffer.from(await file.arrayBuffer());
  const { error } = await admin.storage.from("cardapio").upload(path, bytes, { contentType: file.type, upsert: true });
  if (error) return { ok: false as const, mensagem: `Falha no upload: ${error.message}` };

  const { data: pub } = admin.storage.from("cardapio").getPublicUrl(path);
  const url = `${pub.publicUrl}?v=${new Date().getTime()}`; // cache-bust ao trocar a foto
  const tabela = tipo === "item" ? "pdv_itens" : "pdv_pizza_sabores";
  // Miniatura pro app do cliente (DES-006). Falhou = null = a tela usa a grande.
  const { subirMiniatura } = await import("@/lib/foto-miniatura");
  const mini = await subirMiniatura(admin, tipo as "item" | "sabor", id, bytes);
  await supabase.from(tabela).update({ foto_url: url, foto_mini_url: mini }).eq("id", id);
  revalidatePath("/salao/cardapio");
  return { ok: true as const, url };
}

export async function removerFotoCardapio(formData: FormData) {
  await exigirAcesso(["/delivery", "/salao"]);
  const supabase = await createClient();
  const tipo = formData.get("tipo") as string;
  const id = formData.get("id") as string;
  if (!["item", "sabor"].includes(tipo) || !id) return;
  const tabela = tipo === "item" ? "pdv_itens" : "pdv_pizza_sabores";
  await supabase.from(tabela).update({ foto_url: null, foto_mini_url: null }).eq("id", id);
  revalidatePath("/salao/cardapio");
}

// Salva descrição (item/sabor) e a visibilidade do item no app.
export async function salvarDetalheCardapio(formData: FormData) {
  await exigirAcesso(["/delivery", "/salao"]);
  const supabase = await createClient();
  const tipo = formData.get("tipo") as string;
  const id = formData.get("id") as string;
  if (!["item", "sabor"].includes(tipo) || !id) return NAO_ACHEI;
  const descricao = String(formData.get("descricao") ?? "").trim().slice(0, 300) || null;
  if (tipo === "item") {
    const delivery = formData.get("delivery") === "on";
    const { error } = await supabase.from("pdv_itens").update({ descricao, delivery }).eq("id", id);
    if (error) return NAO_SALVOU;
  } else {
    const precos = precosPorTamanho(formData.entries());
    if (!precos.ok) return precos;
    // Sabor: além da descrição, se é salgada ou doce e se entra no rodízio
    // (o quadro da cozinha separa salgadas e doces em duas colunas).
    const tipoSabor = formData.get("tipo_sabor") === "doce" ? "doce" : "salgada";
    const rodizio = formData.get("rodizio") === "on";
    const { error } = await supabase.from("pdv_pizza_sabores").update({ descricao, tipo: tipoSabor, rodizio }).eq("id", id);
    if (error) return NAO_SALVOU;
    const r = await salvarPrecosDoSabor(supabase, id, precos);
    revalidatePath("/salao/cardapio");
    return r;
  }
  revalidatePath("/salao/cardapio");
  return { ok: true as const };
}

const NAO_ACHEI = { ok: false as const, mensagem: "Não achei esse cadastro. Atualize a tela e tente de novo." };
const NAO_SALVOU = { ok: false as const, mensagem: "Não consegui salvar. Confira a internet e tente de novo." };
const PRECO_NAO_GRAVOU = { ok: false as const, mensagem: "O cadastro foi salvo, mas o preço não. Confira os preços e salve de novo." };
type Precos = Extract<ReturnType<typeof precosPorTamanho>, { ok: true }>;

// Campos "preco_<id do tamanho>" do formulário → uma linha por tamanho.
// Sabor sem preço num tamanho NÃO é vendido naquele tamanho (o montador de
// pizza só oferece o sabor onde acha preço), então vazio/zero apaga a linha.
async function salvarPrecosDoSabor(supabase: Awaited<ReturnType<typeof createClient>>, saborId: string, p: Precos) {
  if (p.com.length > 0) {
    const { error } = await supabase.from("pdv_pizza_sabor_precos").upsert(p.com.map((x) => ({ sabor_id: saborId, ...x })), { onConflict: "sabor_id,tamanho_id" });
    if (error) return PRECO_NAO_GRAVOU;
  }
  if (p.sem.length > 0) {
    const { error } = await supabase.from("pdv_pizza_sabor_precos").delete().eq("sabor_id", saborId).in("tamanho_id", p.sem);
    if (error) return PRECO_NAO_GRAVOU;
  }
  return { ok: true as const };
}

// Sabor novo de pizza, pela tela Cardápio. Até 25/09/2026 os sabores só
// entravam por importação. Entra no fim da lista (ordem = último + 1).
export async function adicionarSabor(formData: FormData) {
  await exigirAcesso("/salao");
  const supabase = await createClient();
  const nome = String(formData.get("nome") ?? "").trim().slice(0, 80);
  if (!nome) return { ok: false as const, mensagem: "Escreva o nome do sabor." };
  const precos = precosPorTamanho(formData.entries());
  if (!precos.ok) return precos;
  const descricao = String(formData.get("descricao") ?? "").trim().slice(0, 300) || null;
  const tipo = formData.get("tipo_sabor") === "doce" ? "doce" : "salgada";
  const rodizio = formData.get("rodizio") === "on";
  const { data: ultimo } = await supabase.from("pdv_pizza_sabores").select("ordem").order("ordem", { ascending: false }).limit(1).maybeSingle();
  const ordem = (Number((ultimo as { ordem?: number } | null)?.ordem) || 0) + 1;
  const { data: novo, error } = await supabase
    .from("pdv_pizza_sabores")
    .insert({ nome, ordem, ativo: true, descricao, tipo, rodizio })
    .select("id")
    .single();
  const id = (novo as { id?: string } | null)?.id;
  if (error || !id) return NAO_SALVOU;
  const r = await salvarPrecosDoSabor(supabase, id, precos);
  revalidatePath("/salao/cardapio");
  // O sabor já existe: repetir o "Criar" faria outro igual. O preço se acerta na lista.
  return r.ok ? r : { ok: true as const, aviso: "O sabor foi criado, mas sem os preços. Ache ele na lista e salve os preços de novo." };
}

// Tira o sabor do cardápio sem apagar: as pizzas já vendidas apontam pra ele.
// "Em falta hoje": o sabor some do app do delivery até amanhã 06:00 (28/11/2026).
export async function definirSaborEmFalta(id: string, falta: boolean) {
  await exigirAcesso("/salao");
  const supabase = await createClient();
  if (!id) return { ok: false as const };
  const { error } = await supabase.from("pdv_pizza_sabores").update({ em_falta_ate: falta ? fimDaFalta() : null }).eq("id", id);
  revalidatePath("/salao/cardapio");
  revalidatePath("/pedir");
  return error ? { ok: false as const } : { ok: true as const };
}

export async function desativarSabor(id: string) {
  await exigirAcesso("/salao");
  const supabase = await createClient();
  if (!id) return;
  await supabase.from("pdv_pizza_sabores").update({ ativo: false }).eq("id", id);
  revalidatePath("/salao/cardapio");
}

// ---------- bordas (05/12/2026) ----------
// Mesmo formulário do sabor: um campo "preco_<id do tamanho>" por tamanho.
// Vazio ou zero apaga a linha: a borda não é vendida naquele tamanho.
async function salvarPrecosDaBorda(supabase: Awaited<ReturnType<typeof createClient>>, bordaId: string, p: Precos) {
  if (p.com.length > 0) {
    const { error } = await supabase.from("pdv_pizza_borda_precos").upsert(p.com.map((x) => ({ borda_id: bordaId, ...x })), { onConflict: "borda_id,tamanho_id" });
    if (error) return PRECO_NAO_GRAVOU;
  }
  if (p.sem.length > 0) {
    const { error } = await supabase.from("pdv_pizza_borda_precos").delete().eq("borda_id", bordaId).in("tamanho_id", p.sem);
    if (error) return PRECO_NAO_GRAVOU;
  }
  return { ok: true as const };
}
function revalidarBordas() {
  revalidatePath("/salao/cardapio");
  revalidatePath("/pedir");
}

export async function salvarBorda(formData: FormData) {
  await exigirAcesso("/salao");
  const supabase = await createClient();
  const id = String(formData.get("id") ?? "");
  const nome = String(formData.get("nome") ?? "").trim().slice(0, 80);
  if (!id || !nome) return { ok: false as const, mensagem: "Escreva o nome da borda." };
  const precos = precosPorTamanho(formData.entries());
  if (!precos.ok) return precos;
  const { error } = await supabase.from("pdv_pizza_bordas").update({ nome }).eq("id", id);
  if (error) return NAO_SALVOU;
  const r = await salvarPrecosDaBorda(supabase, id, precos);
  revalidarBordas();
  return r;
}

export async function adicionarBorda(formData: FormData) {
  await exigirAcesso("/salao");
  const supabase = await createClient();
  const nome = String(formData.get("nome") ?? "").trim().slice(0, 80);
  if (!nome) return { ok: false as const, mensagem: "Escreva o nome da borda." };
  const precos = precosPorTamanho(formData.entries());
  if (!precos.ok) return precos;
  const { data: ultimo } = await supabase.from("pdv_pizza_bordas").select("ordem").order("ordem", { ascending: false }).limit(1).maybeSingle();
  const ordem = (Number((ultimo as { ordem?: number } | null)?.ordem) || 0) + 1;
  const { data: novo, error } = await supabase.from("pdv_pizza_bordas").insert({ nome, ordem, ativo: true }).select("id").single();
  const id = (novo as { id?: string } | null)?.id;
  if (error || !id) return NAO_SALVOU;
  const r = await salvarPrecosDaBorda(supabase, id, precos);
  revalidarBordas();
  return r.ok ? r : { ok: true as const, aviso: "A borda foi criada, mas sem os preços. Ache ela na lista e salve os preços de novo." };
}

/** Liga/desliga a borda em todos os tamanhos (as pizzas já vendidas ficam). */
export async function definirBordaAtiva(id: string, ativo: boolean) {
  await exigirAcesso("/salao");
  const supabase = await createClient();
  if (!id) return { ok: false as const };
  const { error } = await supabase.from("pdv_pizza_bordas").update({ ativo }).eq("id", id);
  revalidarBordas();
  return error ? { ok: false as const } : { ok: true as const };
}

/** Tira a borda de UM tamanho de todas as bordas de uma vez (ex.: a Mini não tem borda). */
export async function tirarBordasDoTamanho(tamanhoId: string) {
  await exigirAcesso("/salao");
  const supabase = await createClient();
  if (!tamanhoId) return { ok: false as const };
  const { error } = await supabase.from("pdv_pizza_borda_precos").delete().eq("tamanho_id", tamanhoId);
  revalidarBordas();
  return error ? { ok: false as const } : { ok: true as const };
}

export async function salvarFatias(formData: FormData) {
  await exigirAcesso(["/delivery", "/salao"]);
  const supabase = await createClient();
  const id = formData.get("id") as string;
  const texto = String(formData.get("fatias") ?? "").trim();
  if (!id) return NAO_ACHEI;
  if (texto && !/^\d{1,2}$/.test(texto)) return { ok: false as const, mensagem: `Não entendi "${texto.slice(0, 20)}". Escreva só o número de fatias, por exemplo 8.` };
  const { error } = await supabase.from("pdv_pizza_tamanhos").update({ fatias: Number(texto) || null }).eq("id", id);
  if (error) return NAO_SALVOU;
  revalidatePath("/salao/cardapio");
  return { ok: true as const };
}

type ClienteAchado = {
  id: string; nome: string; telefone: string | null;
  logradouro: string | null; numero: string | null; complemento: string | null;
  bairro: string | null; municipio: string | null; cep: string | null;
  /** Endereços de entrega do cliente (0356), o usado por último primeiro. */
  enderecos: EnderecoCliente[];
};

// Lista de endereços de entrega de cada cliente achado (uma consulta só).
async function comEnderecos(supabase: Awaited<ReturnType<typeof createClient>>, clientes: Omit<ClienteAchado, "enderecos">[]): Promise<ClienteAchado[]> {
  if (clientes.length === 0) return [];
  const { data } = await supabase.from("cliente_enderecos").select(`cliente_id, ${COLUNAS_ENDERECO}`).in("cliente_id", clientes.map((c) => c.id)).limit(400);
  const porCliente = new Map<string, EnderecoCliente[]>();
  for (const e of (data ?? []) as unknown as (EnderecoCliente & { cliente_id: string })[]) {
    const { cliente_id, ...end } = e;
    porCliente.set(cliente_id, [...(porCliente.get(cliente_id) ?? []), end]);
  }
  return clientes.map((c) => ({ ...c, enderecos: ordenarEnderecos(porCliente.get(c.id) ?? []) }));
}

/** Endereços de entrega de um cliente (o "Alterar cliente" pergunta qual, quando tem mais de um). */
export async function enderecosDoCliente(clienteId: string): Promise<EnderecoCliente[]> {
  await exigirAcesso("/delivery");
  const supabase = await createClient();
  const { data } = await supabase.from("cliente_enderecos").select(COLUNAS_ENDERECO).eq("cliente_id", String(clienteId)).limit(50);
  return ordenarEnderecos((data ?? []) as unknown as EnderecoCliente[]);
}

// Busca cliente por telefone (autocompleta o Novo pedido).
export async function buscarClientePorTelefone(termo: string): Promise<ClienteAchado[]> {
  await exigirAcesso("/delivery");
  const supabase = await createClient();
  // DEL-05: busca nos números (telefone_digitos), não no texto formatado.
  const t = foneDigitos(termo);
  if (t.length < 4) return [];
  const { data } = await supabase
    .from("clientes")
    .select("id, nome, telefone, logradouro, numero, complemento, bairro, municipio, cep")
    .like("telefone_digitos", `%${t}%`)
    .limit(6);
  return comEnderecos(supabase, (data ?? []) as Omit<ClienteAchado, "enderecos">[]);
}

// Busca cliente pelo nome (pedido do Rafael, 04/12/2026): "joao silva" acha
// "João da Silva" (acento e palavras do meio não atrapalham).
export async function buscarClientePorNome(termo: string) {
  await exigirAcesso("/delivery");
  const t = termo.trim().toLowerCase().normalize("NFD").replace(/[^\x20-\x7e]/g, "").replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim().slice(0, 60);
  if (t.length < 3) return [];
  const VAR: Record<string, string> = { a: "[aáàâã]", e: "[eéê]", i: "[ií]", o: "[oóôõ]", u: "[uúü]", c: "[cç]" };
  const padrao = [...t].map((ch) => (ch === " " ? ".*" : VAR[ch] ?? ch)).join("");
  const supabase = await createClient();
  const { data } = await supabase
    .from("clientes")
    .select("id, nome, telefone, logradouro, numero, complemento, bairro, municipio, cep")
    .filter("nome", "imatch", padrao)
    .order("nome")
    .limit(8);
  return comEnderecos(supabase, (data ?? []) as Omit<ClienteAchado, "enderecos">[]);
}

// Botão "Testar Pix" da config: cria uma cobrança de R$ 0,01 e mostra o resultado.
export async function testarPixDelivery() {
  await exigirAcesso("/delivery");
  const { testarPix } = await import("@/lib/pix");
  return testarPix();
}

// Valores do entregador: fixo por turno, por tele (a área pode ter a dela) e
// a regra do almoço (teles grátis cobertas pelo fixo; vazio = sem regra).
export async function salvarValoresEntregador(formData: FormData): Promise<Salvou> {
  await exigirAcesso("/delivery");
  const supabase = await createClient();
  const id = String(formData.get("id") ?? "");
  const torto = valorIlegivel(formData, [["valor_fixo_dia", "Fixo do almoço"], ["valor_fixo_noite", "Fixo da noite"], ["valor_tele", "Por tele"], ["gratis_incluidas_dia", "Grátis dentro do fixo"], ["valor_gratis_extra_dia", "Cada grátis a mais"], ["troco_inicial", "Troco que leva"]]);
  if (torto) return { ok: false, mensagem: torto };
  const num = (k: string) => { const v = lerDinheiro(formData.get(k)); return v === null ? null : Math.max(0, v); };
  const incl = num("gratis_incluidas_dia");
  const { data, error } = await supabase.from("entregadores").update({
    valor_fixo_dia: num("valor_fixo_dia"), valor_fixo_noite: num("valor_fixo_noite"), valor_tele: num("valor_tele"),
    gratis_incluidas_dia: incl == null ? null : Math.round(incl), valor_gratis_extra_dia: incl == null ? null : num("valor_gratis_extra_dia"),
    ...turnosDoForm(formData),
    ...(num("troco_inicial") != null ? { troco_inicial: num("troco_inicial") } : {}),
  }).eq("id", id).select("id");
  if (error || !data?.length) return { ok: false, mensagem: FALHOU };
  revalidatePath("/delivery/entregadores");
  return { ok: true };
}

// Acerto do dia de um entregador (fixo + teles); aparece em "Meus ganhos" no app.
export async function registrarAcertoEntregador(formData: FormData): Promise<Salvou> {
  await exigirAcesso("/delivery");
  const supabase = await createClient();
  const num = (k: string) => { return Math.max(0, dinheiroOuZero(formData.get(k))); };
  const entregador_id = String(formData.get("entregador_id") ?? "");
  const data = String(formData.get("data") ?? "");
  const nao = (mensagem: string) => ({ ok: false as const, mensagem });
  if (!/^\d{4}-\d{2}-\d{2}$/.test(data) || !entregador_id) return nao("Atualize a tela e tente de novo.");
  const torto = valorIlegivel(formData, [["fixo", "Fixo"], ["acrescimo", "Acréscimo"]]);
  if (torto) return nao(torto);
  const FECHADO = "O caixa está fechado. Abra o caixa e registre o acerto de novo (ou desmarque “Pago com dinheiro do caixa”).";
  const NAO_LI = "Não consegui conferir o acerto. Nada foi salvo. Confira a internet e tente de novo.";
  const fixo = num("fixo"), teles_valor = num("teles_valor"), teles_qtd = Math.round(num("teles_qtd"));
  // Acréscimo (28/11/2026): valor a mais combinado na hora (gasolina, chuva,
  // ajuda...). Sem coluna própria: entra no total e fica = total − fixo − teles
  // (o app do entregador calcula assim); o motivo vai na obs.
  const acrescimo = Math.round(num("acrescimo") * 100) / 100;
  const total = Math.round((fixo + teles_valor + acrescimo) * 100) / 100;
  const obsForm = [String(formData.get("obs") ?? "").trim(), acrescimo > 0 ? "acréscimo " + acrescimo.toFixed(2).replace(".", ",") : ""].filter(Boolean).join(" · ");
  // Pago em dinheiro do caixa (padrão): o acerto também tira o valor do caixa
  // aberto, como a sangria "Fulano motoboy" que se fazia na mão (27/11/2026,
  // acerto da Luana não descontou). Só no acerto novo: registrar de novo o
  // mesmo dia não tira duas vezes.
  const doCaixa = formData.get("pago_caixa") === "1" && total > 0;
  const { data: jaTinha, error: erroJa } = await supabase.from("entregador_acertos").select("entregador_id, fixo, teles_qtd, teles_valor, total, recebido_dinheiro, recebido_cartao, recebido_pix, obs").eq("entregador_id", entregador_id).eq("data", data).maybeSingle();
  if (erroJa) return nao(NAO_LI);
  // "Acertar o que falta" (28/11/2026): já acertou o almoço e trabalhou a
  // noite — soma no acerto do dia e tira do caixa só a parte nova.
  if (formData.get("somar") === "1") {
    const ja = jaTinha as { fixo: number; teles_qtd: number; teles_valor: number; total: number; recebido_dinheiro: number; recebido_cartao: number; recebido_pix: number; obs: string | null } | null;
    if (!ja) return nao("O acerto desse dia não foi achado. Atualize a tela.");
    if (Math.abs(Number(ja.total) - num("ja_total")) > 0.009) return nao("O acerto desse dia mudou (registrado em outra tela?). Atualize a tela e confira antes de acertar de novo.");
    if (!(total > 0)) return nao("Não tem valor para acertar.");
    let cx2: string | null = null;
    if (doCaixa) {
      const { data: cx, error: erroCx } = await supabase.from("pdv_caixas").select("id").eq("status", "aberto").order("aberto_em", { ascending: false }).limit(1).maybeSingle();
      cx2 = (cx as { id?: string } | null)?.id ?? null;
      if (!cx2) return nao(erroCx ? NAO_LI : FECHADO);
    }
    const s = (a: number, b: number) => Math.round((Number(a) + b) * 100) / 100;
    const obsNova = obsForm;
    const { data: salvo, error: e2 } = await supabase.from("entregador_acertos").update({
      fixo: s(ja.fixo, fixo), teles_qtd: Number(ja.teles_qtd) + teles_qtd, teles_valor: s(ja.teles_valor, teles_valor), total: s(ja.total, total),
      recebido_dinheiro: s(ja.recebido_dinheiro, num("recebido_dinheiro")), recebido_cartao: s(ja.recebido_cartao, num("recebido_cartao")), recebido_pix: s(ja.recebido_pix, num("recebido_pix")),
      obs: [ja.obs, "+ " + total.toFixed(2).replace(".", ",") + " depois" + (obsNova ? " (" + obsNova + ")" : "")].filter(Boolean).join(" · "),
      // criado_em = hora do último acerto: a tela conta como "falta" só as
      // entregas depois dela (contar pela posição pulava uma tele quando uma
      // do almoço era cancelada ou passada pra outro).
      criado_em: new Date().toISOString(),
    }).eq("entregador_id", entregador_id).eq("data", data).eq("total", ja.total).select("entregador_id");
    if (e2) return nao("O acerto não foi salvo. Confira a internet e tente de novo.");
    // Outro clique já somou (o total mudou no meio): não tira do caixa de novo.
    if (!salvo || salvo.length === 0) return nao("O acerto desse dia mudou enquanto salvava. Atualize a tela e confira.");
    const aviso = cx2 ? await sangriaDoAcerto(supabase, cx2, entregador_id, total) : undefined;
    revalidatePath("/delivery/entregadores/acerto");
    revalidatePath("/salao/caixa");
    return { ok: true, aviso };
  }
  let caixaId: string | null = null;
  if (doCaixa && !jaTinha) {
    const { data: cx, error: erroCx } = await supabase.from("pdv_caixas").select("id").eq("status", "aberto").order("aberto_em", { ascending: false }).limit(1).maybeSingle();
    caixaId = (cx as { id?: string } | null)?.id ?? null;
    if (!caixaId) return nao(erroCx ? NAO_LI : FECHADO);
  }
  // Já tem acerto nesse dia (tela velha aberta em outro lugar): não regrava
  // por cima — o caminho certo é "Acertar o que falta", na tela atualizada.
  if (jaTinha) return nao("Esse entregador já tem acerto nesse dia (feito em outra tela?). Atualize a tela: o que faltar aparece em “Acertar o que falta”.");
  // insert (não upsert): dois cliques/telas juntos — o 2º bate na chave única
  // (entregador, dia) e não tira do caixa de novo (revisão 29/11/2026).
  const { error } = await supabase.from("entregador_acertos").insert({
    entregador_id, data, fixo, teles_qtd, teles_valor, total,
    recebido_dinheiro: num("recebido_dinheiro"), recebido_cartao: num("recebido_cartao"), recebido_pix: num("recebido_pix"),
    obs: obsForm || null,
  });
  if (error?.code === "23505") return nao("Esse acerto acabou de ser registrado (em outra tela?). Atualize a tela.");
  if (error) return nao("O acerto não foi salvo. Confira a internet e tente de novo.");
  const aviso = caixaId ? await sangriaDoAcerto(supabase, caixaId, entregador_id, total) : undefined;
  revalidatePath("/delivery/entregadores/acerto");
  revalidatePath("/salao/caixa");
  return { ok: true, aviso };
}

// Saída do caixa do acerto do motoboy: sangria "Fulano motoboy (acerto)" +
// despesa paga em dinheiro na categoria "Entregadores Delivery" (escolha do
// Rafael, 27/11/2026). Sem a categoria na empresa, fica só a sangria (aparece
// em Sangrias pra classificar). Devolve o recado se o acerto ficou salvo mas a
// saída do caixa não.
async function sangriaDoAcerto(supabase: Awaited<ReturnType<typeof createClient>>, caixaId: string, entregadorId: string, total: number): Promise<string | undefined> {
  const { data: boy } = await supabase.from("entregadores").select("nome").eq("id", entregadorId).maybeSingle();
  const nome = ((boy as { nome?: string } | null)?.nome ?? "Entregador").replace(/\s+boy$/i, "").trim();
  const { data: mov, error } = await supabase.from("pdv_caixa_mov").insert({
    caixa_id: caixaId, tipo: "sangria", descricao: `${nome} motoboy (acerto)`, forma_pagamento: "Dinheiro", valor: total,
  }).select("id").single();
  const { registrarErro } = await import("@/lib/saude");
  if (error || !mov) {
    await registrarErro("delivery:acerto-sangria", `Acerto de ${nome} gravado sem a saída do caixa`, { entregadorId, total });
    return `O acerto de ${nome} foi salvo, mas a saída do caixa não. Faça uma sangria de ${total.toFixed(2).replace(".", ",")} no caixa.`;
  }
  const { finDaSangria, lancarSangriaNoFinanceiro } = await import("@/lib/sangria-financeiro");
  const fin = await finDaSangria();
  if (!fin) return;
  const { data: cat } = await supabase.from("dre_categorias").select("id").eq("empresa_id", fin.empresaId).eq("ativo", true).ilike("nome", "Entregadores Delivery").limit(1).maybeSingle();
  const catId = (cat as { id?: string } | null)?.id;
  if (!catId) return;
  const r = await lancarSangriaNoFinanceiro(supabase, fin, mov.id as string, catId);
  if (!r.ok) await registrarErro("delivery:acerto-financeiro", `Sangria do acerto sem despesa no financeiro: ${r.mensagem}`, { movId: mov.id }, fin.empresaId);
}

// Botão "Testar envio" da config: manda o modelo hello_world (que toda conta
// nova já tem aprovado, em inglês) pro número digitado. Não expõe token nenhum.
export async function testarWhatsappDelivery(telefone: string) {
  await exigirAcesso("/delivery");
  if (!whatsappConfigurado()) return { ok: false as const, mensagem: "Faltam WHATSAPP_TOKEN e/ou WHATSAPP_PHONE_ID na Vercel (e um redeploy)." };
  // Texto livre primeiro: vale quando o número de teste mandou mensagem pro
  // nosso nas últimas 24 h (não precisa de modelo nem de pagamento na conta).
  const t = await enviarTexto(telefone, "Brasa: seu pedido #123 foi recebido! Acompanhe em brasarestaurante.com.br/pedir");
  if (t.ok) return { ok: true as const };
  // Usa o nosso modelo pedido_recebido (pt_BR); se ainda não foi aprovado, tenta o hello_world da Meta.
  const r = await enviarTemplate(telefone, "pedido_recebido", ["Teste", "0", "https://www.brasarestaurante.com.br/pedir"], null, "pt_BR");
  if (r.ok) return { ok: true as const };
  const r2 = await enviarTemplate(telefone, "hello_world", [], null, "en_US");
  if (r2.ok) return { ok: true as const };
  return { ok: false as const, mensagem: `${r.erro} — o modelo pedido_recebido ainda não existe/foi aprovado na Meta? Cadastre os 4 modelos e tente de novo.` };
}

// Botão "Conectar WhatsApp" (cadastro incorporado da Meta, coexistência com o
// WhatsApp Business do celular — migration 0268). Recebe o código (vale 30 s)
// e os IDs que a Meta devolveu; troca o código pelo token da empresa (precisa
// do segredo do app, WHATSAPP_APP_SECRET; sem ele usa o WHATSAPP_TOKEN do
// usuário do sistema), inscreve o app nos webhooks da conta e grava em
// whatsapp_conta. O token nunca volta pra tela.
export async function conectarWhatsappMeta(d: { code: string | null; wabaId: string; phoneId: string }) {
  await exigirAcesso("/delivery");
  const empresaId = await empresaAtualId();
  if (!empresaId) return { ok: false as const, mensagem: "Empresa não encontrada." };
  const wabaId = String(d.wabaId ?? "").replace(/\D/g, "");
  const phoneId = String(d.phoneId ?? "").replace(/\D/g, "");
  if (!wabaId || !phoneId) return { ok: false as const, mensagem: "A Meta não devolveu o número conectado. Tente de novo." };
  const appId = process.env.NEXT_PUBLIC_META_APP_ID || "2564086317384633";
  const segredo = (process.env.WHATSAPP_APP_SECRET || "").trim();
  let token: string | null = null;
  if (segredo && d.code) {
    try {
      const r = await fetch(`${GRAPH}/oauth/access_token`, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ client_id: appId, client_secret: segredo, code: d.code }),
        signal: AbortSignal.timeout(10000),
      });
      const j = (await r.json().catch(() => ({}))) as { access_token?: string };
      if (r.ok && j.access_token) token = j.access_token;
    } catch { /* cai no token do usuário do sistema */ }
  }
  const usar = token || process.env.WHATSAPP_TOKEN || "";
  if (!usar) return { ok: false as const, mensagem: "Falta o WHATSAPP_APP_SECRET (ou o WHATSAPP_TOKEN) na Vercel." };
  const auth = { Authorization: `Bearer ${usar}` };
  try {
    const pr = await fetch(`${GRAPH}/${phoneId}?fields=display_phone_number,verified_name`, { headers: auth, signal: AbortSignal.timeout(10000), cache: "no-store" });
    const pj = (await pr.json().catch(() => ({}))) as { display_phone_number?: string; verified_name?: string; error?: { message?: string } };
    if (!pr.ok) return { ok: false as const, mensagem: `A Meta não deixou ler o número: ${pj.error?.message ?? `HTTP ${pr.status}`}` };
    // Webhooks da conta (status das mensagens, respostas dos clientes e o que
    // sai do celular) chegam no /api/whatsapp/webhook.
    const sr = await fetch(`${GRAPH}/${wabaId}/subscribed_apps`, { method: "POST", headers: auth, signal: AbortSignal.timeout(10000) });
    const sj = (await sr.json().catch(() => ({}))) as { error?: { message?: string } };
    const supabase = await createClient();
    const { data: u } = await supabase.auth.getUser();
    const { error } = await createAdminClient().from("whatsapp_conta").upsert({
      empresa_id: empresaId, waba_id: wabaId, phone_id: phoneId,
      telefone: pj.display_phone_number ?? null, nome: pj.verified_name ?? null,
      token, modo: "coexistencia", conectado_em: new Date().toISOString(), conectado_por: u.user?.id ?? null,
      // Conexão nova = pedido de histórico novo (0359).
      historico_pedido_em: null, historico_pedido_id: null, historico_estado: null, historico_progresso: null, historico_aviso: null, historico_atualizado_em: null,
    }, { onConflict: "empresa_id" });
    if (error) return { ok: false as const, mensagem: `Não consegui gravar: ${error.message}` };
    esquecerCredWpp();
    // As conversas antigas do celular só podem ser pedidas nas 24 h depois de
    // conectar, e uma vez: pede já (0359). Se a Meta recusar, a tela da
    // Atendente mostra o motivo e deixa tentar de novo dentro do prazo.
    let historico: { ok: true } | { ok: false; mensagem: string };
    // Sem `forcar`: se a linha history não estiver assinada na Meta (ou não der
    // pra conferir), não gasta a única chance; a pessoa pede depois pela tela.
    try { historico = await pedirHistoricoWpp(createAdminClient(), empresaId); }
    catch (e) { historico = { ok: false, mensagem: e instanceof Error ? e.message : "falha de rede" }; }
    revalidatePath("/delivery/config");
    revalidatePath("/delivery/whatsapp/atendente");
    return { ok: true as const, telefone: pj.display_phone_number ?? null, nome: pj.verified_name ?? null, avisoWebhook: sr.ok ? null : (sj.error?.message ?? `HTTP ${sr.status}`), historico };
  } catch (e) {
    return { ok: false as const, mensagem: e instanceof Error ? e.message : "falha de rede" };
  }
}

export async function modelosWhatsappDelivery() {
  await exigirAcesso("/delivery");
  return listarModelos();
}

// Recebe o pedido na tela do delivery: lança no caixa aberto, fecha a comanda
// e marca pago. A forma pode ser diferente da que o cliente disse no app — um
// funcionário pede com "Pix" e o operador recebe como "Compra da equipe"
// (vai pra Compras internas); "Saldo cliente" usa o cliente ligado ao pedido.
// Comanda que o caixa do salão já recebeu só ganha a marca de pago.
/**
 * Só ANOTA como o cliente vai pagar, sem receber (05/12/2026, pedido do
 * Rafael): o cliente liga dizendo "metade em dinheiro, metade no cartão", o
 * atendente salva e reimprime a via da entrega — o boy cobra na porta e o
 * dinheiro só entra no caixa no acerto dele. Nada vai pro caixa aqui.
 */
export async function salvarFormasDelivery(id: string, dados: {
  forma: string; partes?: Parte[] | null; codigo?: string | null; trocoPara?: number | null;
  /** Desconto dado na tela de pagamento (0348): troca o que estava salvo. Sem o campo, não mexe. */
  descontoCaixa?: number; descontoMotivo?: string | null;
}) {
  await exigirAcesso("/delivery");
  const supabase = await createClient();
  const { data: ped } = await supabase
    .from("delivery_pedidos")
    .select("id, comanda_id, tipo, status, taxa_entrega, desconto, desconto_caixa, desconto_caixa_motivo, pago, forma_pagamento, pagamento_codigo, troco_para")
    .eq("id", id)
    .maybeSingle();
  const p = ped as { comanda_id: string | null; tipo: string; status: string; taxa_entrega: number | null; desconto: number | null; desconto_caixa: number | null; desconto_caixa_motivo: string | null; pago: boolean; forma_pagamento: string | null; pagamento_codigo: string | null; troco_para: number | null } | null;
  if (!p) return { ok: false as const, mensagem: "Pedido não encontrado." };
  if (p.pago) return { ok: false as const, mensagem: "Este pedido já está pago." };
  if (p.status === "cancelado") return { ok: false as const, mensagem: "Este pedido foi cancelado." };
  // Esperando o Pix do app: se o cliente pagar o Pix depois, cobraria duas vezes.
  if (p.forma_pagamento === FORMA_PIX_APP) return { ok: false as const, mensagem: "Este pedido está esperando o Pix do app. Se o cliente desistiu do Pix, receba o pedido na forma certa quando ele pagar." };

  const tipos = await formasParaTipo();
  const partes = lerPartes(dados.partes);
  const nomes = partes ? partes.map((x) => x.forma) : [(dados.forma || "").trim()];
  if (!nomes[0]) return { ok: false as const, mensagem: "Escolha a forma de pagamento." };
  const codigo = ((dados.codigo ?? "").trim() || (p.pagamento_codigo ?? "").trim()).slice(0, 120);
  let pede = false;
  for (const n of nomes) {
    const f = tipos.find((x) => x.nome === n);
    if (!f) return { ok: false as const, mensagem: `Forma "${n}" não encontrada.` };
    if (["saldo", "equipe"].includes(f.tipo)) return { ok: false as const, mensagem: `"${n}" não é cobrado na entrega: receba o pedido nessa forma.` };
    if (f.pedeCodigo) {
      pede = true;
      if (!codigo) return { ok: false as const, mensagem: `Preencha o ${f.pedeCodigo.toLowerCase()} do ${n}.` };
    }
  }
  const dc = descontoComCaixa(p, dados.descontoCaixa);
  if (partes || dados.descontoCaixa !== undefined) {
    const r2 = (n: number) => Math.round(n * 100) / 100;
    const { data: itensRaw } = p.comanda_id
      ? await supabase.from("pdv_comanda_itens").select("qtd, preco_unit").eq("comanda_id", p.comanda_id)
      : { data: [] as { qtd: number; preco_unit: number | null }[] };
    const subtotal = r2(((itensRaw as { qtd: number; preco_unit: number | null }[]) ?? []).reduce((s, i) => s + Number(i.qtd) * Number(i.preco_unit || 0), 0));
    const total = r2(subtotal + (p.tipo === "retirada" ? 0 : Number(p.taxa_entrega ?? 0)) - dc.total);
    if (dc.caixa > 0 && (total < 0.005 || dc.total > subtotal + 0.005)) {
      return { ok: false as const, mensagem: "O desconto ficou maior que os itens do pedido. Desconto de 100% não fecha: se é por conta da casa, receba como Cortesia." };
    }
    if (partes && Math.abs(somaPartes(partes) - total) > 0.009) {
      return { ok: false as const, mensagem: `As partes somam ${somaPartes(partes).toFixed(2).replace(".", ",")}, mas o pedido é ${total.toFixed(2).replace(".", ",")}. Confira os valores.` };
    }
  }
  // Troco só faz sentido com dinheiro no meio; sem valor novo, fica o que já estava.
  const temDinheiro = nomes.some((n) => tipoDe(n, tipos) === "dinheiro");
  const trocoNovo = Number(dados.trocoPara);
  const troco = !temDinheiro ? null : Number.isFinite(trocoNovo) && trocoNovo > 0 ? Math.round(trocoNovo * 100) / 100 : dados.trocoPara === null ? null : p.troco_para;

  const { error } = await supabase
    .from("delivery_pedidos")
    .update({
      forma_pagamento: nomes[0], pagamentos: partes ?? null, pagamento_codigo: pede ? codigo : null, troco_para: troco,
      ...(dados.descontoCaixa !== undefined
        ? { desconto: dc.total, desconto_caixa: dc.caixa, desconto_caixa_motivo: dc.caixa > 0 ? ((dados.descontoMotivo ?? "").trim().slice(0, 80) || p.desconto_caixa_motivo || "Desconto no caixa") : null }
        : {}),
    })
    .eq("id", id)
    .eq("pago", false);
  if (error) return { ok: false as const, mensagem: "Não consegui salvar. Tente de novo." };
  revalidatePath("/delivery");
  revalidatePath(`/delivery/${id}`);
  revalidatePath("/delivery/entregadores/caixa");
  return { ok: true as const };
}

export async function receberDelivery(id: string, dados: { forma: string; colaboradorId?: string | null; tef?: TefDaVenda | null; valorTef?: number; codigo?: string | null; partes?: Parte[] | null }) {
  await exigirAcesso("/delivery");
  const supabase = await createClient();
  // Cupom com código que o cliente já deixou no pedido (app, 05/12/2026): vale
  // quando a tela não mandou outro — o caixa dos motoboys nem tem onde digitar.
  const { data: comCodigo } = await supabase.from("delivery_pedidos").select("pagamento_codigo").eq("id", id).maybeSingle();
  const codigoInformado = (dados.codigo ?? "").trim() || ((comCodigo as { pagamento_codigo?: string | null } | null)?.pagamento_codigo ?? "").trim();
  // Pagamento dividido (dinheiro + cartão...): um movimento no caixa por parte.
  const partes = lerPartes(dados.partes);
  let tiposPartes: Awaited<ReturnType<typeof formasParaTipo>> = [];
  if (partes) {
    if (dados.tef) return { ok: false as const, mensagem: "Pagamento dividido não passa no pinpad: use a maquininha avulsa." };
    const tiposF = await formasParaTipo();
    tiposPartes = tiposF;
    for (const pt of partes) {
      const f = tiposF.find((x) => x.nome === pt.forma);
      if (!f) return { ok: false as const, mensagem: `Forma "${pt.forma}" não encontrada.` };
      if (["saldo", "equipe"].includes(f.tipo)) return { ok: false as const, mensagem: `"${pt.forma}" não entra em pagamento dividido. Receba inteiro nessa forma.` };
      // Forma com código (ex.: Juntos Sicredi): entra, mas o código é obrigatório.
      if (f.pedeCodigo && !codigoInformado) return { ok: false as const, mensagem: `Preencha o ${f.pedeCodigo.toLowerCase()} do ${pt.forma}.` };
    }
  }
  const forma = partes ? nomesPartes(partes) : (dados.forma || "").trim();
  if (!forma) return { ok: false as const, mensagem: "Escolha a forma de pagamento." };
  // Forma que exige código (ex.: cupom do Juntos Sicredi).
  const pedeCodigo = codigoDaForma(forma, await formasParaTipo());
  const codigo = codigoInformado.slice(0, 120);
  if (pedeCodigo && !codigo) return { ok: false as const, mensagem: `Preencha o ${pedeCodigo.toLowerCase()}.` };

  const { data: ped } = await supabase
    .from("delivery_pedidos")
    .select("id, comanda_id, cliente_id, nome, tipo, taxa_entrega, desconto, pago, numero_turno, pdv_comandas(numero)")
    .eq("id", id)
    .maybeSingle();
  if (!ped) return { ok: false as const, mensagem: "Pedido não encontrado." };
  const p = ped as { comanda_id: string | null; cliente_id: string | null; nome: string; tipo: string; taxa_entrega: number | null; desconto: number | null; pago: boolean; numero_turno: number | null; pdv_comandas: { numero: number } | { numero: number }[] | null };
  if (p.pago) return { ok: false as const, mensagem: "Este pedido já está pago." };
  const com = Array.isArray(p.pdv_comandas) ? p.pdv_comandas[0] : p.pdv_comandas;
  const numero = p.numero_turno ?? com?.numero ?? null;
  const r2 = (n: number) => Math.round(n * 100) / 100;

  const { data: itensRaw } = p.comanda_id
    ? await supabase.from("pdv_comanda_itens").select("id, qtd, preco_unit, pago").eq("comanda_id", p.comanda_id)
    : { data: [] as { id: string; qtd: number; preco_unit: number | null; pago: boolean }[] };
  const itens = (itensRaw as { id: string; qtd: number; preco_unit: number | null; pago: boolean }[]) ?? [];
  const subtotal = r2(itens.reduce((s, i) => s + Number(i.qtd) * Number(i.preco_unit || 0), 0));
  const taxa = p.tipo === "retirada" ? 0 : Number(p.taxa_entrega ?? 0);
  const total = r2(subtotal + taxa - Number(p.desconto ?? 0));

  if (partes && Math.abs(somaPartes(partes) - total) > 0.009) {
    return { ok: false as const, mensagem: `As partes somam ${somaPartes(partes).toFixed(2).replace(".", ",")}, mas o pedido é ${total.toFixed(2).replace(".", ",")}. Confira os valores.` };
  }
  // Cobrado no pinpad (Pix na maquininha / cartão): tem que ser o total exato.
  const tef = dados.tef ?? null;
  if (tef && Math.abs(r2(Number(dados.valorTef ?? 0)) - total) > 0.009) {
    return { ok: false as const, mensagem: `O total do pedido mudou (agora ${total.toFixed(2).replace(".", ",")}). Atualize a tela.` };
  }

  // O caixa do salão já recebeu esta comanda (itens pagos)? Então só a marca.
  const jaRecebida = itens.length > 0 && itens.every((i) => i.pago);
  if (jaRecebida) {
    if (tef) return { ok: false as const, mensagem: "Este pedido já foi recebido no caixa do salão." };
    await supabase.from("delivery_pedidos").update({ pago: true, forma_pagamento: forma, pagamentos: partes ?? null }).eq("id", id);
    revalidatePath("/delivery");
    revalidatePath(`/delivery/${id}`);
    return { ok: true as const };
  }

  const { data: cx } = await supabase
    .from("pdv_caixas")
    .select("id")
    .eq("status", "aberto")
    .order("aberto_em", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (!cx?.id) return { ok: false as const, mensagem: "O caixa está fechado. Abra o caixa antes de receber." };

  // Trava (revisão 29/11/2026): marca o pedido como pago ANTES de lançar no
  // caixa, só se ninguém marcou antes. Duas telas recebendo juntas (detalhe e
  // fechamento do motoboy) lançavam a venda duas vezes. Se o caixa falhar
  // depois, a marca é desfeita.
  const { data: pegou } = await supabase.from("delivery_pedidos").update({ pago: true }).eq("id", id).eq("pago", false).select("id");
  if (!pegou || pegou.length === 0) {
    return { ok: false as const, mensagem: `Este pedido acabou de ser recebido (em outra tela?). Nada foi lançado de novo: atualize a tela.${tef ? " A maquininha já cobrou: anote o NSU e estorne essa cobrança." : ""}` };
  }
  const soltar = async () => { await supabase.from("delivery_pedidos").update({ pago: false }).eq("id", id); };

  const tipo = tipoDe(forma, await formasParaTipo());
  let movId: string | null = null;
  if (partes) {
    // Dividido: um movimento por forma, todos juntos (ou nenhum).
    const { data: movs, error: erroMovs } = await supabase.from("pdv_caixa_mov").insert(partes.map((pt) => ({
      caixa_id: cx.id, tipo: "venda", descricao: `Delivery #${numero ?? "?"} · ${p.nome}`, forma_pagamento: pt.forma, valor: pt.valor, comanda_id: p.comanda_id,
      ...(codigoDaForma(pt.forma, tiposPartes) && codigo ? { observacao: `${codigoDaForma(pt.forma, tiposPartes)}: ${codigo}` } : {}),
    }))).select("id");
    if (erroMovs || !movs?.length) { await soltar(); return { ok: false as const, mensagem: "Não consegui lançar no caixa. Confira a internet e tente de novo." }; }
  } else {
  // DEL-08: o movimento do caixa vem PRIMEIRO; se não gravar, nada é marcado
  // como pago (antes os itens e a comanda fechavam como pagos sem a venda no caixa).
  // O fiado / compra da equipe vem DEPOIS dele: se o caixa falhar, tentar de
  // novo não lança a conta da pessoa duas vezes.
  const { data: mov, error: erroMov } = await supabase.from("pdv_caixa_mov").insert({
    caixa_id: cx.id,
    tipo: "venda",
    descricao: `Delivery #${numero ?? "?"} · ${p.nome}`,
    forma_pagamento: forma,
    valor: total,
    comanda_id: p.comanda_id,
    ...(pedeCodigo && codigo ? { observacao: `${pedeCodigo}: ${codigo}` } : {}),
    ...camposTefDoMov(tef),
  }).select("id").maybeSingle();
  if (erroMov || !mov) {
    await soltar();
    return { ok: false as const, mensagem: `Não consegui lançar no caixa${tef ? " (a maquininha já cobrou: anote o NSU)" : ""}. Confira a internet e tente de novo.` };
  }
  if (tipo === "equipe" || tipo === "saldo") {
    const esp = await lancarFormasEspeciais(supabase, {
      pagamentos: [{ forma, valor: total, colaboradorId: dados.colaboradorId ?? null }],
      clienteId: p.cliente_id,
      rotulo: `delivery #${numero ?? "?"} · ${p.nome}`,
      comandaId: p.comanda_id,
      caixaId: cx.id,
    });
    if (!esp.ok) {
      await supabase.from("pdv_caixa_mov").delete().eq("id", (mov as { id: string }).id);
      await soltar();
      return { ok: false as const, mensagem: esp.mensagem };
    }
  }
  movId = (mov as { id?: string } | null)?.id ?? null;
  }
  for (const i of itens) {
    if (i.pago) continue;
    await supabase.from("pdv_comanda_itens").update({ valor_pago: r2(Number(i.qtd) * Number(i.preco_unit || 0)), base_pago: r2(Number(i.qtd) * Number(i.preco_unit || 0)), pago: true }).eq("id", i.id);
  }
  const tefTransacaoId = tef
    ? await registrarTefDaVenda(supabase, { caixaId: cx.id, movId, comandaIds: p.comanda_id ? [p.comanda_id] : [], valor: total, tef })
    : null;
  if (p.comanda_id) {
    await supabase
      .from("pdv_comandas")
      .update({
        status: "fechada",
        fechada_em: new Date().toISOString(),
        forma_pagamento: forma,
        servico: 0,
        ...(p.cliente_id ? { cliente_id: p.cliente_id } : {}),
      })
      .eq("id", p.comanda_id);
  }
  // Recebido numa forma só: a divisão combinada no pedido (se tinha) não
  // aconteceu — apaga, senão o detalhe mostra partes que não estão no caixa.
  await supabase.from("delivery_pedidos").update({ pago: true, forma_pagamento: forma, pagamentos: partes ?? null }).eq("id", id);

  revalidatePath("/delivery");
  revalidatePath(`/delivery/${id}`);
  revalidatePath("/salao/caixa");
  revalidatePath("/retiradas");
  return { ok: true as const, tefTransacaoId };
}

// Um pagamento lançado na tela de pagamento (cada um pode ter ido pro pinpad).
// Nasceu em 05/12/2026 com a retirada paga em várias formas; desde 08/12 a
// tela é a mesma do caixa do salão e vale pra entrega também (receberDeliveryCaixa).
export type PagamentoVarios = {
  forma: string;
  valor: number;
  bandeira?: string | null;
  observacao?: string | null;
  tef?: (TefDaVenda & { semContaId?: string | null }) | null;
};
// O caixa do salão já recebeu este pedido pela comanda (todos os itens pagos):
// aqui é só marcar o pedido como pago. Nada entra no caixa de novo.
export async function marcarDeliveryRecebidoNoSalao(id: string) {
  await exigirAcesso("/delivery");
  const supabase = await createClient();
  const { data: ped } = await supabase.from("delivery_pedidos").select("id, comanda_id, pago, status, pdv_comandas(forma_pagamento)").eq("id", id).maybeSingle();
  const p = ped as { comanda_id: string | null; pago: boolean; status: string; pdv_comandas: { forma_pagamento: string | null } | { forma_pagamento: string | null }[] | null } | null;
  if (!p) return { ok: false as const, mensagem: "Pedido não encontrado." };
  if (p.status === "cancelado") return { ok: false as const, mensagem: "Este pedido está cancelado." };
  if (p.pago) return { ok: false as const, mensagem: "Este pedido já está pago." };
  if (!p.comanda_id) return { ok: false as const, mensagem: "Este pedido não tem comanda. Receba pelo botão Receber." };
  const { data: itensRaw } = await supabase.from("pdv_comanda_itens").select("pago").eq("comanda_id", p.comanda_id);
  const itens = (itensRaw as { pago: boolean }[] | null) ?? [];
  if (itens.length === 0 || !itens.every((i) => i.pago)) {
    return { ok: false as const, mensagem: "A comanda deste pedido ainda tem item sem receber. Atualize a tela e use o botão Receber." };
  }
  const com = Array.isArray(p.pdv_comandas) ? p.pdv_comandas[0] : p.pdv_comandas;
  const forma = (com?.forma_pagamento ?? "").trim();
  await supabase.from("delivery_pedidos").update({ pago: true, pagamentos: null, ...(forma ? { forma_pagamento: forma } : {}) }).eq("id", id).eq("pago", false);
  revalidatePath("/delivery");
  revalidatePath(`/delivery/${id}`);
  return { ok: true as const };
}

/**
 * Desconto dado no caixa (0348). delivery_pedidos.desconto é o desconto TODO do
 * pedido; desconto_caixa é a parte que a tela de pagamento deu. Trocar o do
 * caixa = tirar o antigo e pôr o novo, sem mexer no desconto do pedido.
 */
function descontoComCaixa(p: { desconto?: number | null; desconto_caixa?: number | null }, novo: number | undefined) {
  const r2 = (n: number) => Math.round(n * 100) / 100;
  const antigo = r2(Math.max(0, Number(p.desconto_caixa ?? 0)));
  const doPedido = r2(Math.max(0, Number(p.desconto ?? 0) - antigo));
  const caixa = novo === undefined ? antigo : r2(Math.max(0, Number(novo) || 0));
  return { doPedido, caixa, total: r2(doPedido + caixa) };
}

// Receber pela TELA DE PAGAMENTO, a mesma do caixa do salão e do PDV
// (08/12/2026, pedido do Rafael: "o caixa tem que ser igual para todos").
// Vale pra entrega e pra retirada: vários pagamentos (cada um pode ir pro
// pinpad), Saldo cliente, Compra da equipe, vale-presente com código, cortesia
// e o desconto dado na hora (R$, %, convênio, funcionário, 5% do dinheiro).
// Um movimento no caixa por pagamento; se qualquer passo falhar, sai tudo e o
// pedido volta a "não pago".
export type PagamentoCaixaDelivery = PagamentoVarios & { valeCodigo?: string | null; colaboradorId?: string | null };
export async function receberDeliveryCaixa(id: string, dados: { pagamentos: PagamentoCaixaDelivery[]; descontoCaixa: number; descontoMotivo?: string | null }) {
  await exigirAcesso("/delivery");
  const supabase = await createClient();
  const r2 = (n: number) => Math.round(n * 100) / 100;
  const pagamentos = (Array.isArray(dados?.pagamentos) ? dados.pagamentos : [])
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
  if (pagamentos.length > 12) return { ok: false as const, mensagem: "Pagamentos demais numa conta só (máximo 12)." };

  const formasT = await formasParaTipo();
  const tipo = (forma: string) => tipoDe(forma, formasT);
  for (const pg of pagamentos) {
    const f = formasT.find((x) => x.nome === pg.forma);
    if (!f && !FORMAS_FIXAS_VENDA.some((x) => x.nome === pg.forma)) return { ok: false as const, mensagem: `Forma "${pg.forma}" não encontrada.` };
    if (f?.pedeCodigo && !pg.observacao) return { ok: false as const, mensagem: `Preencha o ${f.pedeCodigo.toLowerCase()} do ${pg.forma}.` };
    // Cortesia e vale-presente sem código pedem o motivo (relatório de cortesias e vales).
    if (naoEntraNoCaixa(tipo(pg.forma)) && !pg.observacao && !pg.valeCodigo) {
      return { ok: false as const, mensagem: `Escreva na observação o motivo da ${pg.forma} (ex.: aniversário, nº do vale).` };
    }
  }

  const { data: ped } = await supabase
    .from("delivery_pedidos")
    .select("id, comanda_id, cliente_id, nome, tipo, taxa_entrega, desconto, desconto_caixa, desconto_caixa_motivo, pago, status, numero_turno, forma_pagamento, pdv_comandas(numero)")
    .eq("id", id)
    .maybeSingle();
  if (!ped) return { ok: false as const, mensagem: "Pedido não encontrado." };
  const p = ped as {
    comanda_id: string | null; cliente_id: string | null; nome: string; tipo: string; taxa_entrega: number | null; desconto: number | null; desconto_caixa: number | null; desconto_caixa_motivo: string | null;
    pago: boolean; status: string; numero_turno: number | null; forma_pagamento: string | null; pdv_comandas: { numero: number } | { numero: number }[] | null;
  };
  if (p.status === "cancelado") return { ok: false as const, mensagem: "Este pedido está cancelado." };
  if (p.pago) return { ok: false as const, mensagem: "Este pedido já está pago." };
  const com = Array.isArray(p.pdv_comandas) ? p.pdv_comandas[0] : p.pdv_comandas;
  const numero = p.numero_turno ?? com?.numero ?? null;

  const { data: itensRaw } = p.comanda_id
    ? await supabase.from("pdv_comanda_itens").select("id, qtd, preco_unit, pago").eq("comanda_id", p.comanda_id)
    : { data: [] as { id: string; qtd: number; preco_unit: number | null; pago: boolean }[] };
  const itens = (itensRaw as { id: string; qtd: number; preco_unit: number | null; pago: boolean }[]) ?? [];
  if (itens.length > 0 && itens.every((i) => i.pago)) {
    return { ok: false as const, mensagem: "Este pedido já foi recebido no caixa do salão (pela comanda). Atualize a tela e toque em \"Marcar como pago\"." };
  }
  if (itens.some((i) => i.pago)) return { ok: false as const, mensagem: "Este pedido já tem item recebido no caixa do salão. Confira por lá." };

  const subtotal = r2(itens.reduce((s, i) => s + Number(i.qtd) * Number(i.preco_unit || 0), 0));
  const taxa = p.tipo === "retirada" ? 0 : Number(p.taxa_entrega ?? 0);
  const dc = descontoComCaixa(p, dados.descontoCaixa);
  const total = r2(subtotal + taxa - dc.total);
  // Desconto que zera a conta (100%) não fecha: conta dada é Cortesia, que pede o motivo (CX-06).
  if (dc.caixa > 0 && (total < 0.005 || dc.total > subtotal + 0.005)) {
    return { ok: false as const, mensagem: "O desconto ficou maior que os itens do pedido. Desconto de 100% não fecha a conta: se é por conta da casa, use a forma Cortesia (ela pede o motivo)." };
  }
  if (total < -0.005) return { ok: false as const, mensagem: "O desconto ficou maior que o pedido. Atualize a tela." };
  const soma = r2(pagamentos.reduce((s, x) => s + x.valor, 0));
  if (Math.abs(soma - Math.max(0, total)) > 0.009) {
    return { ok: false as const, mensagem: `Os pagamentos somam ${soma.toFixed(2).replace(".", ",")}, mas o pedido é ${Math.max(0, total).toFixed(2).replace(".", ",")}. Atualize a tela e confira.` };
  }

  // "Recebido sem conta" usado aqui: ainda está livre? (Senão contaria o mesmo dinheiro duas vezes.)
  const semContaIds = pagamentos.map((x) => x.tef?.semContaId).filter((x): x is string => !!x);
  if (semContaIds.length > 0) {
    const { data: livres } = await supabase.from("tef_transacoes").select("id").in("id", semContaIds).is("mov_id", null);
    if (((livres as { id: string }[] | null) ?? []).length < new Set(semContaIds).size) {
      return { ok: false as const, mensagem: "Um pagamento de \"Recebido sem conta\" já foi usado em outra venda. Tire ele desta conta e confira a lista." };
    }
  }

  const { data: cx } = await supabase.from("pdv_caixas").select("id").eq("status", "aberto").order("aberto_em", { ascending: false }).limit(1).maybeSingle();
  if (!cx?.id) return { ok: false as const, mensagem: "O caixa está fechado. Abra o caixa antes de receber." };

  // Compra da equipe / Saldo cliente: confere ANTES de marcar qualquer coisa
  // (funcionário escolhido, cliente ligado ao pedido, limite de crédito).
  const conferencia = await conferirFormasEspeciais(supabase, { pagamentos, clienteId: p.cliente_id, formas: formasT });
  if (!conferencia.ok) {
    const semCliente = !p.cliente_id && pagamentos.some((x) => tipo(x.forma) === "saldo");
    return { ok: false as const, mensagem: semCliente ? "Este pedido não está ligado a um cliente cadastrado: use Alterar cliente (ou receba de outra forma)." : conferencia.mensagem };
  }

  // Mesma trava do receberDelivery: marca pago ANTES de lançar, só se ninguém marcou.
  const { data: pegou } = await supabase.from("delivery_pedidos").update({ pago: true }).eq("id", id).eq("pago", false).select("id");
  if (!pegou || pegou.length === 0) {
    return { ok: false as const, mensagem: "Este pedido acabou de ser recebido (em outra tela?). Nada foi lançado de novo: atualize a tela." };
  }
  const movIds: string[] = [];
  const baixas = new Map<number, BaixaVale>();
  const desfazer = async (motivo: string) => {
    if (movIds.length) await supabase.from("pdv_caixa_mov").delete().in("id", movIds);
    await estornarBaixas(supabase, [...baixas.values()], motivo);
    await supabase.from("delivery_pedidos").update({ pago: false }).eq("id", id);
  };

  // Baixa nos vales ANTES de lançar: sem saldo (ou vencido), nada entra.
  for (const [i, pg] of pagamentos.entries()) {
    if (!pg.valeCodigo || tipo(pg.forma) !== "vale_presente") continue;
    const b = await debitarVale(supabase, pg.valeCodigo, pg.valor, "caixa", p.comanda_id);
    if (!b.ok) {
      await desfazer("pedido não fechou");
      return { ok: false as const, mensagem: b.mensagem };
    }
    baixas.set(i, b.baixa);
  }

  // Um movimento por pagamento. O motivo do desconto vai junto na observação
  // ("Convênio MBRF 10%", "Funcionário (Pizza grande)"), como no caixa do salão.
  // Sem motivo novo e o mesmo valor que já estava guardado ("Só salvar" de antes): vale o motivo guardado.
  const motivoGuardado = Math.abs(dc.caixa - Number(p.desconto_caixa ?? 0)) < 0.005 ? (p.desconto_caixa_motivo ?? "").trim() : "";
  const motivo = dc.caixa > 0 ? ((dados.descontoMotivo ?? "").trim().slice(0, 80) || motivoGuardado || "Desconto no caixa") : "";
  for (const [i, pg] of pagamentos.entries()) {
    const baixa = baixas.get(i);
    const observacao = [(baixa ? obsDaBaixa(baixa) : "") || pg.observacao || "", motivo].filter(Boolean).join(" · ").slice(0, 200) || null;
    const { data: mov, error } = await supabase.from("pdv_caixa_mov").insert({
      caixa_id: cx.id,
      // Cortesia / vale-presente: movimento próprio, fora do caixa e do faturamento.
      tipo: tipoDoMovimento(tipo(pg.forma)),
      descricao: `Delivery #${numero ?? "?"} · ${p.nome}`,
      forma_pagamento: pg.forma,
      valor: pg.valor,
      comanda_id: p.comanda_id,
      ...(observacao ? { observacao } : {}),
      ...(pg.tef ? camposTefDoMov(pg.tef, pg.bandeira) : pg.bandeira ? { bandeira: pg.bandeira } : {}),
    }).select("id").maybeSingle();
    if (error || !mov) {
      await desfazer("pedido não fechou");
      return { ok: false as const, mensagem: "Não consegui lançar no caixa. Confira a internet e tente de novo." };
    }
    movIds.push((mov as { id: string }).id);
    if (baixa) await ligarBaixaAoMov(supabase, baixa, (mov as { id: string }).id);
  }

  // Fiado e compra da equipe DEPOIS do caixa: se o caixa falhar, tentar de novo
  // não lança a conta da pessoa duas vezes.
  const especiais = await lancarFormasEspeciais(supabase, {
    pagamentos,
    clienteId: p.cliente_id,
    rotulo: `delivery #${numero ?? "?"} · ${p.nome}`,
    comandaId: p.comanda_id,
    caixaId: cx.id,
    formas: formasT,
  });
  if (!especiais.ok) {
    await desfazer("pedido não fechou");
    return { ok: false as const, mensagem: especiais.mensagem };
  }

  const tefRegistros: { idAgente: string; transacaoId: string }[] = [];
  for (let i = 0; i < pagamentos.length; i++) {
    const t = pagamentos[i].tef;
    if (!t) continue;
    const transacaoId = await registrarTefDaVenda(supabase, { caixaId: cx.id, movId: movIds[i], comandaIds: p.comanda_id ? [p.comanda_id] : [], valor: pagamentos[i].valor, tef: t });
    if (transacaoId) tefRegistros.push({ idAgente: t.idAgente, transacaoId });
  }
  for (const i of itens) {
    const v = r2(Number(i.qtd) * Number(i.preco_unit || 0));
    await supabase.from("pdv_comanda_itens").update({ valor_pago: v, base_pago: v, pago: true }).eq("id", i.id);
  }
  // No pedido fica o resumo por forma (dois cartões de crédito = uma linha só).
  const porForma = new Map<string, number>();
  for (const pg of pagamentos) porForma.set(pg.forma, r2((porForma.get(pg.forma) ?? 0) + pg.valor));
  const partes: Parte[] = [...porForma].map(([forma, valor]) => ({ forma, valor }));
  const forma = partes.length ? nomesPartes(partes) : (p.forma_pagamento ?? "");
  if (p.comanda_id) {
    await supabase.from("pdv_comandas").update({
      status: "fechada", fechada_em: new Date().toISOString(), forma_pagamento: forma || null, servico: 0,
      ...(p.cliente_id ? { cliente_id: p.cliente_id } : {}),
    }).eq("id", p.comanda_id);
  }
  // O desconto do caixa entra no desconto do pedido (é dele que saem a nota e os totais).
  await supabase.from("delivery_pedidos").update({
    pago: true, forma_pagamento: forma || null, pagamentos: partes.length >= 2 ? partes : null,
    desconto: dc.total, desconto_caixa: dc.caixa, desconto_caixa_motivo: dc.caixa > 0 ? motivo : null,
  }).eq("id", id);

  revalidatePath("/delivery");
  revalidatePath(`/delivery/${id}`);
  revalidatePath("/salao/caixa");
  revalidatePath("/retiradas");
  return { ok: true as const, tefRegistros };
}

// Cashback (Etapa 6): configuração da empresa. Uma linha por empresa.
// SEC-09: só o dono (o banco também recusa, migration 0312).
const SO_O_DONO = { ok: false as const, mensagem: "Só o dono muda o cashback." };

export async function ligarCashback(ativo: boolean): Promise<Salvou> {
  await exigirAcesso("/delivery");
  if ((await perfilDaSessao())?.papel !== "dono") return SO_O_DONO;
  const supabase = await createClient();
  const { data: atual, error: erroLer } = await supabase.from("cashback_config").select("empresa_id").maybeSingle();
  if (erroLer) return { ok: false, mensagem: FALHOU };
  if (!atual) return { ok: false, mensagem: "Confira as regras em “Como funciona” e salve. Depois é só ligar." };
  const { data, error } = await supabase.from("cashback_config").update({ ativo: !!ativo, atualizado_em: new Date().toISOString() }).eq("empresa_id", (atual as { empresa_id: string }).empresa_id).select("empresa_id");
  if (error || !data?.length) return { ok: false, mensagem: FALHOU };
  revalidatePath("/delivery/cashback");
  return { ok: true };
}

export async function salvarCashback(formData: FormData): Promise<Salvou> {
  await exigirAcesso("/delivery");
  if ((await perfilDaSessao())?.papel !== "dono") return SO_O_DONO;
  const torto = valorIlegivel(formData, [["percentual", "O cliente ganha"], ["max_resgate", "Pode usar por pedido"], ["validade_dias", "Vale por"]]);
  if (torto) return { ok: false, mensagem: torto };
  const pct = lerDinheiro(formData.get("percentual")), max = lerDinheiro(formData.get("max_resgate")), dias = Math.round(lerDinheiro(formData.get("validade_dias")) ?? 0);
  if (pct == null || pct < 0 || pct > 100) return { ok: false, mensagem: "Escreva quanto o cliente ganha, de 0 a 100%." };
  if (!(dias > 0)) return { ok: false, mensagem: "Escreva por quantos dias o saldo vale." };
  const canais = ["app", "delivery", "pdv"].filter((c) => formData.get(`canal_${c}`) === "on");
  if (!canais.length) return { ok: false, mensagem: "Marque pelo menos um lugar onde vale. Para parar tudo, desligue o cashback no topo." };
  const supabase = await createClient();
  const row = {
    percentual: pct,
    max_resgate: max != null ? Math.max(0, max) : null,
    validade_dias: dias,
    canais,
    formas_excluidas: formData.getAll("formas_excluidas").map((f) => String(f).trim()).filter(Boolean),
    sem_combos: formData.get("sem_combos") === "on",
    sem_promos: formData.get("sem_promos") === "on",
    atualizado_em: new Date().toISOString(),
  };
  const { data: atual, error: erroLer } = await supabase.from("cashback_config").select("empresa_id").maybeSingle();
  if (erroLer) return { ok: false, mensagem: FALHOU };
  const { error } = atual
    ? await supabase.from("cashback_config").update(row).eq("empresa_id", (atual as { empresa_id: string }).empresa_id)
    : await supabase.from("cashback_config").insert(row);
  if (error) return { ok: false, mensagem: FALHOU };
  revalidatePath("/delivery/cashback");
  return { ok: true };
}

// Fecha o caixa do motoboy (migration 0262): o caixa conferiu o dinheiro que
// ele devolveu (troco + teles em dinheiro) e os comprovantes da maquininha;
// cada pedido que estava com ele entra no caixa aberto pela forma conferida
// (receberDelivery) e a conferência fica gravada com as diferenças.
export async function fecharCaixaMotoboy(dados: { entregadorId: string; troco: number; contado: number; maquina: number; obs?: string; formas: Record<string, string>; divisoes?: Record<string, { dinheiro: number; outra: string }> }) {
  await exigirAcesso("/delivery");
  const supabase = await createClient();
  const { data: cx } = await supabase.from("pdv_caixas").select("id").eq("status", "aberto").order("aberto_em", { ascending: false }).limit(1).maybeSingle();
  if (!cx?.id) return { ok: false as const, mensagem: "O caixa está fechado. Abra o caixa antes de fechar o do motoboy." };
  const pendentes = await pedidosComMotoboy(supabase, dados.entregadorId);
  const escolhidos = pendentes.filter((p) => dados.formas[p.id]);
  if (escolhidos.length === 0) return { ok: false as const, mensagem: "Nenhum pedido com esse motoboy. Atualize a tela." };
  if (escolhidos.length < pendentes.length) return { ok: false as const, mensagem: "Chegou entrega nova desse motoboy. Atualize a tela e confira de novo." };
  const formas = await formasDoMotoboy();
  const nomes = new Set(formas.map((f) => f.nome));
  const ehDinheiro = (n: string) => formas.find((f) => f.nome === n)?.tipo === "dinheiro";
  // Dividido (parte em dinheiro + o resto noutra forma): vira duas partes.
  const dinheiroNome = formas.find((f) => f.tipo === "dinheiro")?.nome ?? "Dinheiro";
  const partesDe = new Map<string, Parte[]>();
  for (const p of escolhidos) {
    if (dados.formas[p.id] !== FORMA_DIVIDIDA || p.total <= 0) continue;
    const dv = dados.divisoes?.[p.id];
    const partes = dv && nomes.has(dv.outra) && !ehDinheiro(dv.outra) ? dividir(p.total, dinheiroNome, dv.dinheiro, dv.outra) : null;
    if (!partes) return { ok: false as const, mensagem: `Pedido #${p.numero ?? "?"}: confira o valor em dinheiro do pagamento dividido (maior que zero e menor que o total).` };
    partesDe.set(p.id, partes);
  }
  if (escolhidos.some((p) => p.total > 0 && !partesDe.has(p.id) && !nomes.has(dados.formas[p.id]))) return { ok: false as const, mensagem: "Forma de pagamento inválida." };
  const num = (v: number) => (Number.isFinite(v) ? Math.max(0, Math.round(v * 100) / 100) : 0);
  const troco = num(dados.troco), contado = num(dados.contado), maquina = num(dados.maquina);
  const conta = contaDoMotoboy(troco, escolhidos.flatMap((p) => partesDe.get(p.id)?.map((pt) => ({ total: pt.valor, forma: pt.forma })) ?? [{ total: p.total, forma: dados.formas[p.id] }]), ehDinheiro, contado, maquina);

  const falhas: string[] = [];
  for (const p of escolhidos) {
    // Com cupom de código (Juntos): a parte do cupom entra junto, na frente; o
    // código é o que o cliente deixou no pedido.
    const doBoy: Parte[] = partesDe.get(p.id) ?? (p.total > 0 ? [{ forma: dados.formas[p.id], valor: p.total }] : []);
    const comVale = p.vale ? [p.vale, ...doBoy] : null;
    const r = await receberDelivery(
      p.id,
      comVale
        ? (comVale.length >= 2 ? { forma: comVale[0].forma, partes: comVale } : { forma: comVale[0].forma })
        : partesDe.has(p.id) ? { forma: dinheiroNome, partes: partesDe.get(p.id) } : { forma: dados.formas[p.id] },
    );
    if (!r.ok) falhas.push(`#${p.numero ?? "?"} ${p.nome}: ${r.mensagem}`);
  }
  const { data: authU } = await supabase.auth.getUser();
  let quem: string | null = null;
  if (authU.user?.id) {
    const { data: perf } = await supabase.from("profiles").select("nome").eq("id", authU.user.id).maybeSingle();
    quem = (perf?.nome as string) || authU.user.email || null;
  }
  await supabase.from("entregador_fechamentos").insert({
    entregador_id: dados.entregadorId, caixa_id: cx.id, troco,
    esperado_dinheiro: conta.esperadoDinheiro, contado_dinheiro: contado,
    esperado_maquina: conta.esperadoMaquina, conferido_maquina: maquina,
    pedidos: escolhidos.map((p) => p.id), obs: (dados.obs ?? "").trim().slice(0, 300) || null, fechado_por: quem,
  });
  revalidatePath("/delivery/entregadores/caixa");
  if (falhas.length) return { ok: false as const, mensagem: `Fechado, mas ${falhas.length} pedido(s) não entraram no caixa: ${falhas.join("; ")}` };
  return { ok: true as const, ...conta };
}
