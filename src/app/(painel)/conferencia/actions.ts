"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { exigirAcesso } from "@/lib/permissoes-server";
import { ligarNotaAoPedido, recalcularDivergencias, type Db as DbConf } from "@/lib/conferencia-core";
import { lancarPedidoNoFinanceiro } from "@/lib/pedido-pagamento-core";
import { empresaAtualId } from "@/lib/empresa";
import { hojeSP } from "@/lib/etiqueta-vencimentos";

type ItemConf = {
  id: string;
  qtd_recebida: number | null;
  preco_recebido: number | null;
  obs: string | null;
};

// Apaga um pedido (e seus itens + o lançamento no financeiro, se houver).
export async function excluirPedido(formData: FormData) {
  await exigirAcesso("/conferencia");
  const supabase = await createClient();
  const id = formData.get("id") as string;
  if (!id) return;
  // EST-04: com nota ligada, apagar deixava a nota "conciliada" sem pedido.
  const { data: nota } = await supabase.from("notas_fiscais").select("numero").eq("pedido_id", id).limit(1).maybeSingle();
  if (nota) throw new Error(`Este pedido está ligado à nota ${(nota as { numero?: string | null }).numero ?? ""}. Tire a nota do pedido antes de excluir.`);
  // Primeiro o pedido (os itens vão junto pelo banco); o lançamento dele só
  // depois que o pedido saiu — antes, uma falha no meio deixava pedido sem itens.
  const { data: lancs } = await supabase.from("lancamentos").select("id").eq("pedido_id", id);
  const { error } = await supabase.from("pedidos").delete().eq("id", id);
  if (error) throw new Error("Não consegui excluir o pedido agora. Tente de novo.");
  const ids = ((lancs as { id: string }[] | null) ?? []).map((l) => l.id);
  if (ids.length) await supabase.from("lancamentos").delete().in("id", ids);
  revalidatePath("/conferencia");
  revalidatePath("/financeiro");
}

// Entrega do fornecedor (migration 0228). Remarcar = nova data prevista: o
// aviso some do mural e, nesse dia, o app da equipe pergunta de novo.
export async function remarcarEntrega(formData: FormData) {
  await exigirAcesso("/conferencia");
  const id = String(formData.get("id") ?? "");
  const dia = String(formData.get("dia") ?? "");
  if (!id || !/^\d{4}-\d{2}-\d{2}$/.test(dia)) return;
  const supabase = await createClient();
  await supabase
    .from("pedidos")
    .update({ entrega_prevista: dia, nao_veio_em: null, nao_veio_por: null, nao_veio_obs: null, adiado_ate: null, aviso_encerrado_em: null, cobrar_conf: true })
    .eq("id", id);
  revalidatePath(`/conferencia/${id}`);
  revalidatePath("/mural");
}

// Encerrar = o escritório resolveu (não vem mais, foi cancelado, já conferiu
// por fora): sai do mural e a equipe para de ser perguntada.
export async function encerrarAvisoEntrega(formData: FormData) {
  await exigirAcesso("/conferencia");
  const id = String(formData.get("id") ?? "");
  if (!id) return;
  const supabase = await createClient();
  await supabase.from("pedidos").update({ aviso_encerrado_em: new Date().toISOString(), adiado_ate: null }).eq("id", id);
  revalidatePath(`/conferencia/${id}`);
  revalidatePath("/mural");
}

// Cria um pedido manual (compra direta, sem cotação) já pronto para conferir.
export async function criarPedidoManual(
  fornecedorId: string,
  data: string,
  itens: { produto_id: string; qtd: number; preco_unit: number | null }[],
) {
  await exigirAcesso("/conferencia");
  const supabase = await createClient();
  const { data: ped } = await supabase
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
  if (!ped) return;
  const validos = itens.filter((i) => i.produto_id && i.qtd > 0);
  if (validos.length > 0) {
    await supabase.from("pedido_itens").insert(
      validos.map((i) => ({
        pedido_id: ped.id,
        produto_id: i.produto_id,
        qtd: i.qtd,
        preco_unit: i.preco_unit,
      })),
    );
  }
  revalidatePath("/conferencia");
  redirect(`/conferencia/${ped.id}`);
}

// Salva a conferência de um pedido. finalizar=true marca como conferido.
// Adiciona um item que veio a mais (não estava no pedido). qtd pedida = 0.
export async function adicionarItemConferencia(
  pedidoId: string,
  produtoId: string,
  qtd: number,
) {
  await exigirAcesso("/conferencia");
  const supabase = await createClient();
  if (!produtoId) return { ok: false };
  await supabase.from("pedido_itens").insert({
    pedido_id: pedidoId,
    produto_id: produtoId,
    qtd: 0,
    qtd_recebida: qtd,
  });
  revalidatePath(`/conferencia/${pedidoId}`);
  return { ok: true };
}

// Remove um item da conferência (ex.: produto que não veio).
export async function removerItemConferencia(itemId: string, pedidoId: string) {
  await exigirAcesso("/conferencia");
  const supabase = await createClient();
  await supabase.from("pedido_itens").delete().eq("id", itemId);
  revalidatePath(`/conferencia/${pedidoId}`);
  return { ok: true };
}

export async function salvarConferencia(
  pedidoId: string,
  itens: ItemConf[],
  observacoes: string,
  finalizar: boolean,
) {
  await exigirAcesso("/conferencia");
  const supabase = await createClient();

  for (const i of itens) {
    await supabase
      .from("pedido_itens")
      .update({
        qtd_recebida: i.qtd_recebida,
        preco_recebido: i.preco_recebido,
        obs: i.obs,
      })
      .eq("id", i.id);
  }

  await supabase
    .from("pedidos")
    .update({
      observacoes: observacoes || null,
      status: finalizar ? "conferido" : "recebido",
      conferido_em: finalizar ? new Date().toISOString() : null,
    })
    .eq("id", pedidoId);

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
    const { data: nota } = await supabase.from("notas_fiscais").select("id").eq("pedido_id", pedidoId).maybeSingle();
    if (nota?.id) await ligarNotaAoPedido(db, nota.id as string, null);
  } else {
    const r = await ligarNotaAoPedido(db, notaId, pedidoId);
    if (!r.ok) return r;
  }
  revalidatePath(`/conferencia/${pedidoId}`);
  revalidatePath("/conferencia");
  revalidatePath("/notas");
  return { ok: true as const };
}

