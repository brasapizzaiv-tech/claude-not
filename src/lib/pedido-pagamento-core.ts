// Compra conferida × pagamento em dinheiro já feito (migration 0364).
//
// Conferir um pedido sem nota cria a conta a pagar "Compra conferida". Quando
// o pedido já foi pago na hora com dinheiro do cofre ou do caixa, esse
// pagamento já é uma despesa paga no financeiro ("Pago pelo cofre", "Pago no
// caixa") e a conta nova duplicava a despesa. Ligar o pedido ao pagamento
// tira a conta em aberto: o pagamento passa a ser a despesa daquele pedido,
// com o fornecedor e a categoria da compra, e o valor que saiu de verdade.
//
// Quem chama confere a permissão antes e diz o banco e a empresa. Toda consulta
// filtra pela empresa, porque o cofre do app usa a chave administrativa.
import type { createAdminClient } from "@/lib/supabase/admin";
import { explicarErro } from "@/lib/erro-amigavel";
import { ligarNotaProvavelAoPedido } from "@/lib/conferencia-core";
import {
  contaPrincipal, folgaDoValor, ordenarPagamentos, totalDasContas, valorPorConta,
  type ItemDoPedido, type PagamentoFeito, type PagamentoSugerido,
} from "@/lib/pedido-pagamento";

export type Db = ReturnType<typeof createAdminClient>;

/** Lançamentos que são dinheiro que já saiu: sangria com categoria e conta paga pelo cofre. */
const ORIGENS_DINHEIRO = ["caixa", "cofre"];

const somarDias = (dia: string, n: number) => {
  const [a, m, d] = dia.slice(0, 10).split("-").map(Number);
  return new Date(Date.UTC(a, m - 1, d + n)).toISOString().slice(0, 10);
};

type PedidoLido = {
  id: string; data: string; status: string | null; fornecedor_id: string | null; fornecedor: string | null;
  pagoLancamentoId: string | null; pagoAntes: { categoria_id?: string | null; fornecedor_id?: string | null } | null;
  porConta: Map<string | null, number>; total: number;
};

async function lerPedido(db: Db, empresaId: string, pedidoId: string): Promise<PedidoLido | null> {
  const { data: ped } = await db
    .from("pedidos")
    .select("id, data, status, fornecedor_id, pago_lancamento_id, pago_antes, fornecedores(nome), pedido_itens(qtd, preco_unit, qtd_recebida, preco_recebido, produtos(categorias(dre_categoria_id)))")
    .eq("id", pedidoId)
    .eq("empresa_id", empresaId)
    .maybeSingle();
  if (!ped) return null;
  type PI = { qtd: number; preco_unit: number | null; qtd_recebida: number | null; preco_recebido: number | null; produtos: { categorias: { dre_categoria_id: string | null } | null } | null };
  const p = ped as unknown as {
    id: string; data: string; status: string | null; fornecedor_id: string | null; pago_lancamento_id: string | null; pago_antes: PedidoLido["pagoAntes"];
    fornecedores: { nome?: string } | null; pedido_itens: PI[] | null;
  };
  // Conta padrão para item sem categoria ligada ao DRE.
  const { data: fallback } = await db.from("dre_categorias").select("id").eq("empresa_id", empresaId).eq("tipo", "cmv").eq("nome", "Compras (Pedidos)").maybeSingle();
  const itens: ItemDoPedido[] = (p.pedido_itens ?? []).map((i) => ({
    qtd: Number(i.qtd), preco_unit: i.preco_unit, qtd_recebida: i.qtd_recebida, preco_recebido: i.preco_recebido,
    contaId: i.produtos?.categorias?.dre_categoria_id ?? null,
  }));
  const porConta = valorPorConta(itens, (fallback?.id as string | undefined) ?? null);
  return {
    id: p.id, data: String(p.data).slice(0, 10), status: p.status, fornecedor_id: p.fornecedor_id, fornecedor: p.fornecedores?.nome ?? null,
    pagoLancamentoId: p.pago_lancamento_id, pagoAntes: p.pago_antes ?? null, porConta, total: totalDasContas(porConta),
  };
}

const temNota = async (db: Db, pedidoId: string) =>
  !!(await db.from("notas_fiscais").select("id").eq("pedido_id", pedidoId).limit(1).maybeSingle()).data;

/**
 * Cria (ou refaz) a conta a pagar de um pedido conferido. Não cria quando o
 * pedido tem nota ligada (a conta é a da nota) nem quando ele já foi pago em
 * dinheiro (a despesa é o pagamento).
 */
export async function lancarPedidoNoFinanceiro(db: Db, empresaId: string, pedidoId: string) {
  const p = await lerPedido(db, empresaId, pedidoId);
  if (!p) return;
  // Nota que já chegou e ninguém ligou: liga sozinha quando bate (24/11/2026).
  // Pedido já pago em dinheiro não procura nota: a despesa dele é o pagamento.
  if (!p.pagoLancamentoId) await ligarNotaProvavelAoPedido(db, pedidoId).catch(() => null);

  const apagarContas = () => db.from("lancamentos").delete().eq("empresa_id", empresaId).eq("pedido_id", pedidoId).eq("origem", "pedido");

  // Pedido com nota do fornecedor ligada: a conta a pagar é a da NOTA. A
  // conferência não lança outra (antes duplicava: 12 contas, R$ 7.031, 11/11/2026).
  if (await temNota(db, pedidoId)) { await apagarContas(); return; }
  // Pedido já pago em dinheiro (0364): a despesa é o pagamento do cofre/caixa.
  if (p.pagoLancamentoId) { await apagarContas(); return; }

  // Refaz (evita duplicar ao reconfirmar).
  await apagarContas();
  const novos = [...p.porConta.entries()]
    .filter(([, valor]) => valor > 0)
    .map(([contaId, valor]) => ({
      empresa_id: empresaId,
      data: p.data,
      descricao: `Compra conferida — ${p.fornecedor ?? "fornecedor"}`,
      categoria_id: contaId,
      valor,
      fornecedor_id: p.fornecedor_id,
      pedido_id: pedidoId,
      origem: "pedido" as const,
      // Vira conta a pagar (ainda não paga), com vencimento na data do pedido.
      pago: false,
      vencimento: p.data,
    }));
  if (novos.length > 0) await db.from("lancamentos").insert(novos);
}

export type SituacaoPagamento =
  | { estado: "nota" }
  | { estado: "ligado"; total: number; pagamento: PagamentoFeito | null; quando: string | null; por: string | null }
  | { estado: "livre"; total: number; dia: string; sugestoes: PagamentoSugerido[] };

/**
 * Pagamentos em dinheiro que podem ser o deste pedido. Sem busca, só os de
 * valor parecido; com busca (texto ou valor), tudo o que casa na janela de
 * datas. Quem já está ligado a outro pedido não aparece.
 */
export async function pagamentosParaLigar(db: Db, empresaId: string, alvo: { total: number; dia: string }, termo = ""): Promise<PagamentoSugerido[]> {
  let q = db
    .from("lancamentos")
    .select("id, descricao, valor, data, origem")
    .eq("empresa_id", empresaId)
    .in("origem", ORIGENS_DINHEIRO)
    .eq("pago", true)
    .gt("valor", 0)
    .gte("data", somarDias(alvo.dia, -15))
    .lte("data", somarDias(alvo.dia, 60));
  const bruto = termo.trim().slice(0, 60);
  if (bruto) {
    // "168", "168,00", "1.250,50" ou "R$ 168" buscam pelo valor; o resto, pela descrição.
    const numero = bruto.replace(/^r\$\s*/i, "");
    const n = /^[\d.]+(,\d{1,2})?$/.test(numero) ? Number(numero.replace(/\./g, "").replace(",", ".")) : NaN;
    q = Number.isFinite(n) && n > 0 ? q.eq("valor", n) : q.ilike("descricao", `%${bruto.replace(/[%_,()]/g, " ").trim()}%`);
  } else {
    const folga = folgaDoValor(alvo.total);
    q = q.gte("valor", Math.max(0.01, alvo.total - folga)).lte("valor", alvo.total + folga);
  }
  const { data } = await q.order("data", { ascending: false }).limit(60);
  const achados = (data as PagamentoFeito[] | null) ?? [];
  if (achados.length === 0) return [];
  const { data: usados } = await db.from("pedidos").select("pago_lancamento_id").eq("empresa_id", empresaId).in("pago_lancamento_id", achados.map((a) => a.id));
  const ocupados = new Set(((usados as { pago_lancamento_id: string | null }[] | null) ?? []).map((u) => u.pago_lancamento_id));
  return ordenarPagamentos(achados.filter((a) => !ocupados.has(a.id)), alvo).slice(0, 12);
}

/** O que a tela mostra do pedido: com nota, já ligado (com o pagamento) ou livre (com as sugestões). */
export async function situacaoDoPagamento(db: Db, empresaId: string, pedidoId: string, termo = ""): Promise<SituacaoPagamento | null> {
  const p = await lerPedido(db, empresaId, pedidoId);
  if (!p) return null;
  if (p.pagoLancamentoId) {
    const [{ data: l }, { data: ped }] = await Promise.all([
      db.from("lancamentos").select("id, descricao, valor, data, origem").eq("id", p.pagoLancamentoId).eq("empresa_id", empresaId).maybeSingle(),
      db.from("pedidos").select("pago_ligado_em, pago_ligado_por").eq("id", pedidoId).eq("empresa_id", empresaId).maybeSingle(),
    ]);
    const x = ped as { pago_ligado_em: string | null; pago_ligado_por: string | null } | null;
    return { estado: "ligado", total: p.total, pagamento: (l as PagamentoFeito | null) ?? null, quando: x?.pago_ligado_em ?? null, por: x?.pago_ligado_por ?? null };
  }
  if (await temNota(db, pedidoId)) return { estado: "nota" };
  return { estado: "livre", total: p.total, dia: p.data, sugestoes: await pagamentosParaLigar(db, empresaId, { total: p.total, dia: p.data }, termo) };
}

type Resultado = { ok: true } | { ok: false; mensagem: string };

/** Liga o pedido ao pagamento em dinheiro já feito e tira a conta em aberto. */
export async function ligarPedidoAoPagamento(db: Db, empresaId: string, quem: string | null, pedidoId: string, lancamentoId: string): Promise<Resultado> {
  const p = await lerPedido(db, empresaId, pedidoId);
  if (!p) return { ok: false, mensagem: "Pedido não encontrado. Atualize a tela." };
  if (p.pagoLancamentoId) return { ok: false, mensagem: "Esse pedido já está ligado a um pagamento. Desfaça a ligação antes de escolher outro." };
  if (await temNota(db, pedidoId)) return { ok: false, mensagem: "Esse pedido tem nota ligada: a conta a pagar é a da nota. Dê baixa nela no Contas a Pagar." };

  const { data: contas } = await db.from("lancamentos").select("id, pago").eq("empresa_id", empresaId).eq("pedido_id", pedidoId).eq("origem", "pedido");
  if (((contas as { id: string; pago: boolean | null }[] | null) ?? []).some((c) => c.pago === true)) {
    return { ok: false, mensagem: "A conta desse pedido já está marcada como paga. Reabra a conta no Contas a Pagar antes de ligar o pagamento." };
  }

  const { data: l } = await db.from("lancamentos").select("id, origem, pago, categoria_id, fornecedor_id").eq("id", lancamentoId).eq("empresa_id", empresaId).maybeSingle();
  const pag = l as { id: string; origem: string; pago: boolean | null; categoria_id: string | null; fornecedor_id: string | null } | null;
  if (!pag || !ORIGENS_DINHEIRO.includes(pag.origem) || pag.pago !== true) return { ok: false, mensagem: "Esse pagamento não existe mais (foi desfeito no cofre ou no caixa). Atualize a tela." };

  // A vez é do banco: um pagamento paga um pedido só (índice único), e o pedido só liga se ainda estava livre.
  const { data: ligou, error } = await db
    .from("pedidos")
    .update({
      pago_lancamento_id: pag.id,
      pago_antes: { categoria_id: pag.categoria_id, fornecedor_id: pag.fornecedor_id },
      pago_ligado_em: new Date().toISOString(),
      pago_ligado_por: quem,
    })
    .eq("id", pedidoId)
    .eq("empresa_id", empresaId)
    .is("pago_lancamento_id", null)
    .select("id");
  if (error) return { ok: false, mensagem: error.code === "23505" ? "Esse pagamento já está ligado a outro pedido." : explicarErro(error, "Não consegui ligar o pagamento. Tente de novo.") };
  if (((ligou as { id: string }[] | null) ?? []).length === 0) return { ok: false, mensagem: "Esse pedido acabou de ser ligado a um pagamento. Atualize a tela." };

  // A conta em aberto sai; o pagamento ganha o fornecedor e a categoria da compra.
  const { error: erroContas } = await db.from("lancamentos").delete().eq("empresa_id", empresaId).eq("pedido_id", pedidoId).eq("origem", "pedido");
  if (erroContas) {
    await db.from("pedidos").update({ pago_lancamento_id: null, pago_antes: null, pago_ligado_em: null, pago_ligado_por: null }).eq("id", pedidoId).eq("empresa_id", empresaId);
    return { ok: false, mensagem: explicarErro(erroContas, "Não consegui tirar a conta em aberto. Nada foi mudado; tente de novo.") };
  }
  const principal = contaPrincipal(p.porConta);
  const muda: { fornecedor_id?: string; categoria_id?: string } = {};
  if (!pag.fornecedor_id && p.fornecedor_id) muda.fornecedor_id = p.fornecedor_id;
  if (principal && principal !== pag.categoria_id) muda.categoria_id = principal;
  if (Object.keys(muda).length > 0) await db.from("lancamentos").update(muda).eq("id", pag.id).eq("empresa_id", empresaId);
  return { ok: true };
}

const LIMPO = { pago_lancamento_id: null, pago_antes: null, pago_ligado_em: null, pago_ligado_por: null };

/** Desfaz a ligação: o pagamento volta a ser como era e a conta do pedido volta a ficar em aberto. */
export async function desligarPedidoDoPagamento(db: Db, empresaId: string, pedidoId: string): Promise<Resultado> {
  const p = await lerPedido(db, empresaId, pedidoId);
  if (!p) return { ok: false, mensagem: "Pedido não encontrado. Atualize a tela." };
  if (!p.pagoLancamentoId) return { ok: true };
  const antes = p.pagoAntes;
  if (antes && typeof antes === "object") {
    const volta: { categoria_id?: string | null; fornecedor_id?: string | null } = {};
    if ("categoria_id" in antes && antes.categoria_id) volta.categoria_id = antes.categoria_id;
    if ("fornecedor_id" in antes) volta.fornecedor_id = antes.fornecedor_id ?? null;
    if (Object.keys(volta).length > 0) await db.from("lancamentos").update(volta).eq("id", p.pagoLancamentoId).eq("empresa_id", empresaId).in("origem", ORIGENS_DINHEIRO);
  }
  const { error } = await db.from("pedidos").update(LIMPO).eq("id", pedidoId).eq("empresa_id", empresaId);
  if (error) return { ok: false, mensagem: explicarErro(error, "Não consegui desfazer a ligação. Tente de novo.") };
  if (p.status === "conferido") await lancarPedidoNoFinanceiro(db, empresaId, pedidoId);
  return { ok: true };
}

/**
 * O pagamento vai ser apagado (desfeito no cofre ou no caixa): o pedido que
 * estava ligado a ele volta a ter a conta em aberto. Chamar ANTES de apagar.
 */
export async function devolverContaDoPedido(db: Db, empresaId: string, lancamentoId: string) {
  const { data } = await db.from("pedidos").select("id, status").eq("empresa_id", empresaId).eq("pago_lancamento_id", lancamentoId);
  for (const ped of (data as { id: string; status: string | null }[] | null) ?? []) {
    await db.from("pedidos").update(LIMPO).eq("id", ped.id).eq("empresa_id", empresaId);
    if (ped.status === "conferido") await lancarPedidoNoFinanceiro(db, empresaId, ped.id);
  }
}
