"use server";

// Compra conferida que já foi paga em dinheiro (migration 0364): buscar o
// pagamento já feito (cofre ou caixa), ligar ao pedido e desfazer. Usado no
// Contas a Pagar e na tela de Conferência. As regras moram em
// src/lib/pedido-pagamento-core.ts.
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { exigirAcesso } from "@/lib/permissoes-server";
import { empresaAtualId } from "@/lib/empresa";
import { perfilDaSessao } from "@/lib/sessao";
import {
  desligarPedidoDoPagamento, ligarPedidoAoPagamento, situacaoDoPagamento, type Db, type SituacaoPagamento,
} from "@/lib/pedido-pagamento-core";

const QUEM_PODE = ["/financeiro/contas", "/conferencia"];

async function contexto() {
  await exigirAcesso(QUEM_PODE);
  const empresaId = await empresaAtualId();
  if (!empresaId) return null;
  return { db: (await createClient()) as unknown as Db, empresaId };
}

function atualizarTelas(pedidoId: string) {
  revalidatePath("/financeiro/contas");
  revalidatePath("/financeiro");
  revalidatePath("/conferencia");
  revalidatePath(`/conferencia/${pedidoId}`);
}

/** Como está o pedido (com nota, já ligado ou livre com as sugestões). `termo` busca por descrição ou valor. */
export async function verPagamentoDoPedido(pedidoId: string, termo = ""): Promise<SituacaoPagamento | null> {
  const c = await contexto();
  if (!c || !pedidoId) return null;
  return situacaoDoPagamento(c.db, c.empresaId, pedidoId, String(termo ?? ""));
}

export async function ligarPagamentoAoPedido(pedidoId: string, lancamentoId: string) {
  const c = await contexto();
  if (!c) return { ok: false as const, mensagem: "Não consegui saber a empresa. Entre de novo." };
  const prof = await perfilDaSessao();
  const quem = ((prof as { nome?: string | null } | null)?.nome ?? "").trim().split(/\s+/)[0] || null;
  const r = await ligarPedidoAoPagamento(c.db, c.empresaId, quem, pedidoId, lancamentoId);
  if (r.ok) atualizarTelas(pedidoId);
  return r;
}

export async function desligarPagamentoDoPedido(pedidoId: string) {
  const c = await contexto();
  if (!c) return { ok: false as const, mensagem: "Não consegui saber a empresa. Entre de novo." };
  const r = await desligarPedidoDoPagamento(c.db, c.empresaId, pedidoId);
  if (r.ok) atualizarTelas(pedidoId);
  return r;
}
