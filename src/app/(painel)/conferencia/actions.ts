"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { exigirAcesso } from "@/lib/permissoes-server";
import { ligarNotaAoPedido, recalcularDivergencias, type Db as DbConf } from "@/lib/conferencia-core";
import { lancarPedidoNoFinanceiro } from "@/lib/pedido-pagamento-core";
import { empresaAtualId } from "@/lib/empresa";
import { explicarErro } from "@/lib/erro-amigavel";
import { hojeSP } from "@/lib/etiqueta-vencimentos";

type Resposta = { ok: true } | { ok: false; mensagem: string };
const falhou = (error: unknown): Resposta => ({ ok: false, mensagem: explicarErro(error as Parameters<typeof explicarErro>[0]) });

type ItemConf = {
  id: string;
  qtd_recebida: number | null;
  preco_recebido: number | null;
  obs: string | null;
};

// Apaga um pedido (e seus itens + o lançamento no financeiro, se houver).
export async function excluirPedido(id: string): Promise<Resposta> {
  await exigirAcesso("/conferencia");
  const supabase = await createClient();
  // EST-04: com nota ligada, apagar deixava a nota "conciliada" sem pedido.
  const { data: nota, error: semNota } = await supabase.from("notas_fiscais").select("numero").eq("pedido_id", id).limit(1).maybeSingle();
  if (semNota) return falhou(semNota);
  if (nota) return { ok: false, mensagem: `Este pedido está ligado à nota ${(nota as { numero?: string | null }).numero ?? "sem número"}. Desligue a nota antes de excluir.` };
  // Primeiro o pedido (os itens vão junto pelo banco); o lançamento dele só
  // depois que o pedido saiu — antes, uma falha no meio deixava pedido sem itens.
  const { data: lancs, error: semContas } = await supabase.from("lancamentos").select("id").eq("pedido_id", id);
  if (semContas) return falhou(semContas);
  const { error } = await supabase.from("pedidos").delete().eq("id", id);
  if (error) return falhou(error);
  const ids = ((lancs as { id: string }[] | null) ?? []).map((l) => l.id);
  const conta = ids.length ? await supabase.from("lancamentos").delete().in("id", ids) : null;
  revalidatePath("/conferencia");
  revalidatePath("/financeiro");
  if (conta?.error) return { ok: false, mensagem: "O pedido saiu, mas a conta dele ficou no Contas a pagar. Exclua a conta lá." };
  return { ok: true };
}

// Entrega do fornecedor (migration 0228). Remarcar = nova data prevista: o
// aviso some do mural e, nesse dia, o app da equipe pergunta de novo.
export async function remarcarEntrega(id: string, dia: string): Promise<Resposta> {
  await exigirAcesso("/conferencia");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dia)) return { ok: false, mensagem: "Escolha o dia em que vai chegar." };
  const supabase = await createClient();
  const { error } = await supabase
    .from("pedidos")
    .update({ entrega_prevista: dia, nao_veio_em: null, nao_veio_por: null, nao_veio_obs: null, adiado_ate: null, aviso_encerrado_em: null, cobrar_conf: true })
    .eq("id", id);
  if (error) return falhou(error);
  revalidatePath("/conferencia");
  revalidatePath(`/conferencia/${id}`);
  revalidatePath("/mural");
  return { ok: true };
}

// Encerrar = o escritório resolveu (não vem mais, foi cancelado, já conferiu
// por fora): sai do mural e a equipe para de ser perguntada.
export async function encerrarAvisoEntrega(id: string): Promise<Resposta> {
  await exigirAcesso("/conferencia");
  const supabase = await createClient();
  const { error } = await supabase.from("pedidos").update({ aviso_encerrado_em: new Date().toISOString(), adiado_ate: null }).eq("id", id);
  if (error) return falhou(error);
  revalidatePath("/conferencia");
  revalidatePath(`/conferencia/${id}`);
  revalidatePath("/mural");
  return { ok: true };
}

// Cria um pedido manual (compra direta, sem cotação) já pronto para conferir.
export async function criarPedidoManual(
  fornecedorId: string,
  data: string,
  itens: { produto_id: string; qtd: number; preco_unit: number | null }[],
): Promise<{ ok: true; id: string } | { ok: false; mensagem: string }> {
  await exigirAcesso("/conferencia");
  const validos = itens.filter((i) => i.produto_id && i.qtd > 0);
  if (validos.length === 0) return { ok: false, mensagem: "Ponha pelo menos um produto com a quantidade." };
  const supabase = await createClient();
  const { data: ped, error } = await supabase
    .from("pedidos")
    .insert({
      cotacao_id: null,
      fornecedor_id: fornecedorId || null,
      data: data || hojeSP(),
      status: "recebido",
      // Compra direta já chega conferida aqui: a equipe não é cobrada (0228).
      cobrar_conf: false,
    })
    .select("id")
    .single();
  if (error || !ped) return { ok: false, mensagem: error ? explicarErro(error) : "O pedido não foi criado. Tente de novo." };
  const { error: semItens } = await supabase.from("pedido_itens").insert(
    validos.map((i) => ({
      pedido_id: ped.id,
      produto_id: i.produto_id,
      qtd: i.qtd,
      preco_unit: i.preco_unit,
    })),
  );
  // Sem os itens o pedido não serve: não fica um vazio na lista.
  if (semItens) {
    await supabase.from("pedidos").delete().eq("id", ped.id);
    return { ok: false, mensagem: explicarErro(semItens) };
  }
  revalidatePath("/conferencia");
  return { ok: true, id: ped.id as string };
}

// Adiciona um item que veio a mais (não estava no pedido). qtd pedida = 0.
export async function adicionarItemConferencia(
  pedidoId: string,
  produtoId: string,
  qtd: number,
): Promise<Resposta> {
  await exigirAcesso("/conferencia");
  if (!produtoId || !(qtd > 0)) return { ok: false, mensagem: "Escolha o produto e a quantidade que chegou." };
  const supabase = await createClient();
  const { error } = await supabase.from("pedido_itens").insert({
    pedido_id: pedidoId,
    produto_id: produtoId,
    qtd: 0,
    qtd_recebida: qtd,
  });
  if (error) return falhou(error);
  revalidatePath(`/conferencia/${pedidoId}`);
  return { ok: true };
}

// Remove um item da conferência (ex.: produto que não veio).
export async function removerItemConferencia(itemId: string, pedidoId: string): Promise<Resposta> {
  await exigirAcesso("/conferencia");
  const supabase = await createClient();
  const { error } = await supabase.from("pedido_itens").delete().eq("id", itemId).eq("pedido_id", pedidoId);
  if (error) return falhou(error);
  revalidatePath(`/conferencia/${pedidoId}`);
  return { ok: true };
}

// Salva a conferência de um pedido. finalizar=true marca como conferido.
export async function salvarConferencia(
  pedidoId: string,
  itens: ItemConf[],
  observacoes: string,
  finalizar: boolean,
): Promise<Resposta> {
  await exigirAcesso("/conferencia");
  const supabase = await createClient();

  // Item que não gravou não pode virar "conferido" com o número velho: para aqui.
  const gravados = await Promise.all(itens.map((i) =>
    supabase.from("pedido_itens").update({ qtd_recebida: i.qtd_recebida, preco_recebido: i.preco_recebido, obs: i.obs }).eq("id", i.id),
  ));
  const ruim = gravados.find((r) => r.error)?.error;
  if (ruim) return falhou(ruim);

  const { error } = await supabase
    .from("pedidos")
    .update({
      observacoes: observacoes || null,
      status: finalizar ? "conferido" : "recebido",
      conferido_em: finalizar ? new Date().toISOString() : null,
    })
    .eq("id", pedidoId);
  if (error) return falhou(error);

  // Ao confirmar a conferência, o pedido vira uma despesa de CMV no financeiro,
  // e o preço recebido atualiza a referência do produto (para próximas cotações).
  if (finalizar) {
    // A conta a pagar "Compra conferida" (não nasce com nota ligada nem com o pedido já pago em dinheiro).
    const empresaId = await empresaAtualId();
    if (empresaId) await lancarPedidoNoFinanceiro(supabase as unknown as DbConf, empresaId, pedidoId);
    const { data: pis } = await supabase
      .from("pedido_itens")
      .select("produto_id, preco_recebido, preco_unit")
      .eq("pedido_id", pedidoId);
    for (const pi of pis ?? []) {
      const preco = pi.preco_recebido ?? pi.preco_unit;
      if (preco != null && pi.produto_id) {
        await supabase
          .from("produtos")
          .update({ preco_referencia: preco })
          .eq("id", pi.produto_id);
      }
    }
    revalidatePath("/produtos");
  }

  await recalcularDivergencias(supabase as unknown as DbConf, pedidoId);
  revalidatePath(`/conferencia/${pedidoId}`);
  revalidatePath("/conferencia");
  revalidatePath("/financeiro");
  return { ok: true };
}

// Liga a nota do fornecedor ao pedido direto da tela de conferência (mesma
// regra da tela da nota). notaId = null desliga.
export async function ligarNotaConferencia(pedidoId: string, notaId: string | null) {
  await exigirAcesso("/conferencia");
  const supabase = await createClient();
  const db = supabase as unknown as DbConf;
  if (!notaId) {
    const { data: nota, error } = await supabase.from("notas_fiscais").select("id").eq("pedido_id", pedidoId).limit(1).maybeSingle();
    if (error) return { ok: false as const, mensagem: explicarErro(error) };
    if (nota?.id) {
      const r = await ligarNotaAoPedido(db, nota.id as string, null);
      if (!r.ok) return r;
    }
  } else {
    const r = await ligarNotaAoPedido(db, notaId, pedidoId);
    if (!r.ok) return r;
  }
  revalidatePath(`/conferencia/${pedidoId}`);
  revalidatePath("/conferencia");
  revalidatePath("/notas");
  return { ok: true as const };
}

