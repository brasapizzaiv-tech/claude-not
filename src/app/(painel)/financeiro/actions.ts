"use server";

import { createHash } from "node:crypto";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { ajustarTotalBoleto, lerValorBR } from "@/lib/boleto";
import { hojeSP } from "@/lib/etiqueta-vencimentos";
import { exigirAcesso } from "@/lib/permissoes-server";
import { perfilDaSessao } from "@/lib/sessao";
import { adminDaEmpresa } from "@/lib/supabase/admin-empresa";
import { explicarErro } from "@/lib/erro-amigavel";
import { repeticoes, type Repeticao } from "@/lib/lancamento";

/** O código das parcelas sai do código do lançamento: mandar de novo dá os mesmos. */
function codigosDasContas(id: string, quantas: number): string[] {
  return Array.from({ length: quantas }, (_, i) => {
    if (i === 0) return id;
    const h = createHash("sha256").update(`${id}:${i}`).digest("hex");
    return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
  });
}

/** Lança uma receita ou despesa à mão (Movimentações, Contas a pagar e o ajudante).
 *  Com `lancamento_id` (criado na tela), tocar de novo depois de a internet cair não
 *  grava duas vezes. */
export async function criarLancamento(formData: FormData): Promise<{ ok: true } | { ok: false; mensagem: string }> {
  await exigirAcesso("/financeiro");
  const supabase = await createClient();

  // Competência: vem como mês (AAAA-MM) do formulário; o dia não importa pro
  // DRE, então vale o 1º. "data" ainda é aceito por compatibilidade.
  const texto = (campo: string) => ((formData.get(campo) as string) || "").trim() || null;
  const competenciaMes = texto("competencia");
  const hoje = hojeSP();
  const dataLanc = (competenciaMes ? `${competenciaMes}-01` : texto("data")) || hoje;
  const categoria_id = texto("categoria_id");
  const descricao = texto("descricao");
  const vencimento = texto("vencimento");
  const pago = formData.get("pago") === "on";
  const valor = lerValorBR((formData.get("valor") as string) || "0");
  // Antes faltar um dos dois não gravava nem avisava.
  if (!(valor > 0)) return { ok: false, mensagem: "Digite o valor, por exemplo 380,00." };
  if (!categoria_id) return { ok: false, mensagem: "Escolha a categoria." };

  const repeticao = (texto("repeticao") ?? "nenhuma") as Repeticao;
  const vezes = Math.max(1, Math.min(60, Number(formData.get("vezes")) || 1));
  const comum = {
    data: dataLanc,
    categoria_id,
    forma_pagamento: texto("forma_pagamento"),
    banco: texto("banco"),
    lancamento_em: texto("lancamento_em") ?? hoje,
    emissao: texto("emissao"),
    origem: "manual",
  };
  const contas = repeticao === "nenhuma" || vezes <= 1
    // Marcou "Já pago": vale a data informada; sem ela, a do boleto — nunca a
    // competência (conta de julho paga em agosto tem competência 07, baixa 08).
    ? [{ ...comum, descricao, valor, vencimento, pago, pago_em: pago ? texto("pago_em") || vencimento || dataLanc : null }]
    : repeticoes({
        valor, descricao, base: vencimento || dataLanc, repeticao, vezes,
        frequencia: texto("frequencia") ?? "mensal", dias: Math.max(1, Number(formData.get("dias")) || 30),
      }).map((p) => ({ ...comum, ...p, pago: false, pago_em: null }));

  const id = texto("lancamento_id");
  const ids = id && /^[0-9a-f-]{36}$/i.test(id) ? codigosDasContas(id, contas.length) : null;
  const { error } = await supabase.from("lancamentos").insert(ids ? contas.map((c, i) => ({ id: ids[i], ...c })) : contas);
  if (error && ids && error.code === "23505") {
    // Já tinha gravado na primeira vez e a resposta se perdeu. Se a pessoa mudou
    // alguma coisa antes de tocar de novo, não dá para dizer que gravou a mudança.
    const { data: gravadas } = await supabase.from("lancamentos").select("id, valor, categoria_id, descricao, data, pago, pago_em, vencimento").in("id", codigosDasContas(ids[0], 60));
    const ja = gravadas?.find((g) => g.id === ids[0]);
    const c = contas[0];
    const igual = !!ja && gravadas!.length === contas.length && Number(ja.valor) === c.valor && ja.categoria_id === c.categoria_id && (ja.descricao ?? null) === (c.descricao ?? null)
      && ja.data === c.data && ja.pago === c.pago && (ja.pago_em ?? null) === (c.pago_em ?? null) && (ja.vencimento ?? null) === (c.vencimento ?? null);
    revalidatePath("/financeiro");
    revalidatePath("/financeiro/contas");
    if (!igual) return { ok: false, mensagem: "Este lançamento já tinha sido gravado na primeira vez, sem a sua última mudança. Feche o painel e use Editar na lista." };
    return { ok: true };
  }
  if (error) return { ok: false, mensagem: explicarErro(error) };

  revalidatePath("/financeiro");
  revalidatePath("/financeiro/contas");
  return { ok: true };
}

export async function excluirLancamento(formData: FormData) {
  await exigirAcesso("/financeiro");
  const supabase = await createClient();
  const id = formData.get("id") as string;
  const { error } = await supabase.from("lancamentos").delete().eq("id", id).eq("origem", "manual");
  if (error) return { ok: false as const, mensagem: "Não consegui remover o lançamento. Nada foi apagado; tente de novo." };
  revalidatePath("/financeiro");
  revalidatePath("/financeiro/contas");
  return { ok: true as const };
}

// Edita um lançamento manual. Banco, tipo de pagamento e emissão só mudam quando vêm.
export async function editarLancamento(
  id: string,
  dados: {
    data: string;
    categoria_id: string;
    valor: number;
    descricao: string | null;
    vencimento: string | null;
    pago: boolean;
    /** Data do pagamento que está na tela. Só vale com `pago`. */
    pago_em: string | null;
    banco?: string | null;
    forma_pagamento?: string | null;
    emissao?: string | null;
  },
) {
  await exigirAcesso("/financeiro");
  const supabase = await createClient();
  if (!dados.categoria_id || !(dados.valor > 0))
    return { ok: false as const, erro: "Categoria e valor são obrigatórios." };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dados.data)) return { ok: false as const, erro: "Escolha a data do lançamento." };
  if (dados.pago && !/^\d{4}-\d{2}-\d{2}$/.test(dados.pago_em ?? ""))
    return { ok: false as const, erro: "Escolha a data do pagamento." };
  const { data: mudou, error } = await supabase
    .from("lancamentos")
    .update({
      data: dados.data,
      categoria_id: dados.categoria_id,
      valor: dados.valor,
      descricao: dados.descricao?.trim() || null,
      vencimento: dados.vencimento || null,
      pago: dados.pago,
      // A data do pagamento é a que está na tela. Antes era refeita aqui com o
      // vencimento ou a competência: corrigir a descrição de uma conta paga
      // trocava o dia em que ela foi paga.
      pago_em: dados.pago ? dados.pago_em : null,
      ...(dados.banco !== undefined && { banco: dados.banco || null }),
      ...(dados.forma_pagamento !== undefined && { forma_pagamento: dados.forma_pagamento || null }),
      ...(dados.emissao !== undefined && { emissao: dados.emissao || null }),
    })
    .eq("id", id)
    .eq("origem", "manual")
    .select("id");
  if (error) return { ok: false as const, erro: explicarErro(error) };
  if (!mudou?.length) return { ok: false as const, erro: "Não achei esse lançamento. Nada mudou." };
  revalidatePath("/financeiro");
  revalidatePath("/financeiro/contas");
  return { ok: true as const };
}

// Corrige só o que foi pedido numa conta lançada à mão (conector do Claude). Não
// encosta em "pago" nem na data do pagamento, ao contrário do editarLancamento.
export async function corrigirLancamento(
  id: string,
  muda: { descricao?: string; valor?: number; vencimento?: string; data?: string; categoria_id?: string },
) {
  await exigirAcesso("/financeiro");
  const supabase = await createClient();
  const campos: Record<string, string | number> = {};
  if (muda.descricao) campos.descricao = muda.descricao;
  if (muda.valor != null) {
    if (!(muda.valor > 0)) return { ok: false as const, erro: "O valor precisa ser maior que zero." };
    campos.valor = muda.valor;
  }
  if (muda.vencimento) campos.vencimento = muda.vencimento;
  if (muda.data) campos.data = muda.data;
  if (muda.categoria_id) campos.categoria_id = muda.categoria_id;
  if (Object.keys(campos).length === 0) return { ok: false as const, erro: "Nada para corrigir." };
  const { data, error } = await supabase.from("lancamentos").update(campos).eq("id", id).eq("origem", "manual").select("id");
  if (error) return { ok: false as const, erro: explicarErro(error) };
  if (!data?.length) return { ok: false as const, erro: "Não achei essa conta. Nada mudou." };
  revalidatePath("/financeiro");
  revalidatePath("/financeiro/contas");
  return { ok: true as const };
}

// Salva o orçamento (metas) de um mês.
export async function salvarOrcamento(
  anoMes: string,
  itens: { categoria_id: string; valor: number }[],
) {
  await exigirAcesso("/financeiro");
  const supabase = await createClient();
  const comValor = itens.filter((i) => i.valor > 0);
  if (comValor.length > 0) {
    const { error } = await supabase.from("orcamentos").upsert(
      comValor.map((i) => ({ ...i, ano_mes: anoMes })),
      { onConflict: "categoria_id,ano_mes" },
    );
    if (error) return { ok: false as const, mensagem: explicarErro(error) };
  }
  // Remove metas zeradas.
  const zeradas = itens.filter((i) => i.valor <= 0).map((i) => i.categoria_id);
  if (zeradas.length > 0) {
    const { error } = await supabase
      .from("orcamentos")
      .delete()
      .eq("ano_mes", anoMes)
      .in("categoria_id", zeradas);
    if (error) return { ok: false as const, mensagem: "As metas foram salvas, mas não consegui tirar as que ficaram em branco. Salve de novo." };
  }
  revalidatePath("/financeiro/orcamento");
  return { ok: true as const };
}

/** Conta ligada ao extrato, ao caixa ou ao cofre não volta para em aberto por aqui:
 *  o dinheiro que saiu ficaria sem conta. Devolve o recado, ou null se está solta. */
async function motivoDeNaoReabrir(ids: string[]): Promise<string | null> {
  // Quem só dá baixa não enxerga o extrato nem o cofre: sem a chave da empresa, a
  // resposta viria vazia, como se a conta estivesse solta.
  const db = adminDaEmpresa((await perfilDaSessao())?.empresa_id ?? "");
  const ligadas = await Promise.all((["transacoes_banco", "pdv_caixa_mov", "cofre_movimentos"] as const).map((t) => db.from(t).select("id").in("lancamento_id", ids).limit(1)));
  if (ligadas.some((r) => r.error)) return "Não consegui conferir essa baixa agora. Nada mudou; tente de novo.";
  if (ligadas.some((r) => r.data?.length)) return "Essa conta já foi ligada ao extrato do banco, ao caixa ou ao cofre. Desfaça por lá.";
  return null;
}

// Marca uma conta como paga (ou volta para não paga). A data do pagamento pode
// vir do formulário (campo editável); se não vier, usa a data de hoje no fuso
// de Brasília (UTC−3, sem horário de verão) — evita "pular" para o dia seguinte
// quando o clique acontece à noite.
export async function alternarPago(formData: FormData) {
  await exigirAcesso("/financeiro/contas"); // quem só dá baixa em boletos também pode
  const supabase = await createClient();
  // Aceita 1 id (id) ou vários (ids, separados por vírgula) — uma nota no
  // Contas a pagar agrupa vários lançamentos (por categoria) num boleto só.
  const idsRaw = (formData.get("ids") as string) || (formData.get("id") as string) || "";
  const ids = idsRaw.split(",").map((s) => s.trim()).filter(Boolean);
  const pago = formData.get("pago") === "true";
  const dataInformada = (formData.get("data_pago") as string) || "";
  const hojeBR = new Date(Date.now() - 3 * 3600 * 1000).toISOString().slice(0, 10);
  if (ids.length === 0) return { ok: false as const, mensagem: "Não achei essa conta. Recarregue a tela e tente de novo." };
  if (!pago) { const presa = await motivoDeNaoReabrir(ids); if (presa) return { ok: false as const, mensagem: presa }; }
  const { data: mudou, error } = await supabase
    .from("lancamentos")
    .update({
      pago,
      pago_em: pago ? (dataInformada || hojeBR) : null,
    })
    .in("id", ids)
    .select("id");
  if (error) return { ok: false as const, mensagem: explicarErro(error) };
  revalidatePath("/financeiro/contas");
  revalidatePath("/financeiro");
  if (!mudou?.length) return { ok: false as const, mensagem: "Não achei essa conta. Nada mudou." };
  return { ok: true as const };
}

// Dá baixa em várias contas de uma vez (seleção na tela de Contas a pagar).
export async function pagarVarias(ids: string[], dataPago: string) {
  await exigirAcesso("/financeiro/contas"); // quem só dá baixa em boletos também pode
  const supabase = await createClient();
  const lista = (ids ?? []).map((s) => String(s).trim()).filter(Boolean);
  if (lista.length === 0) return { ok: false as const, mensagem: "Nada selecionado." };
  const hojeBR = new Date(Date.now() - 3 * 3600 * 1000).toISOString().slice(0, 10);
  const data = /^\d{4}-\d{2}-\d{2}$/.test(dataPago) ? dataPago : hojeBR;
  const { data: upd, error } = await supabase
    .from("lancamentos")
    .update({ pago: true, pago_em: data })
    .in("id", lista)
    .eq("pago", false)
    .select("id");
  if (error) return { ok: false as const, mensagem: explicarErro(error) };
  revalidatePath("/financeiro/contas");
  revalidatePath("/financeiro");
  return { ok: true as const, quantidade: upd?.length ?? 0, ids: (upd ?? []).map((x) => x.id as string) };
}

/** "Desfazer" logo depois da baixa: só o que aquele toque pagou (os ids que ele
 *  devolveu) e que ninguém mexeu depois. Já ligado ao extrato, ao caixa ou ao cofre
 *  se desfaz por lá. */
export async function desfazerBaixa(ids: string[], dataPago: string) {
  await exigirAcesso("/financeiro/contas");
  const supabase = await createClient();
  const lista = (ids ?? []).map((s) => String(s).trim()).filter(Boolean);
  if (lista.length === 0 || !/^\d{4}-\d{2}-\d{2}$/.test(dataPago)) return { ok: false as const, mensagem: "Não achei essa baixa. Recarregue a tela e confira." };
  const presa = await motivoDeNaoReabrir(lista);
  if (presa) return { ok: false as const, mensagem: presa };
  const { data: mudou, error } = await supabase.from("lancamentos").update({ pago: false, pago_em: null })
    .in("id", lista).eq("pago", true).eq("pago_em", dataPago).select("id");
  if (error) return { ok: false as const, mensagem: explicarErro(error) };
  revalidatePath("/financeiro/contas");
  revalidatePath("/financeiro");
  if (!mudou?.length) return { ok: false as const, mensagem: "Essa conta já mudou depois da baixa. Nada foi desfeito." };
  return { ok: true as const, quantidade: mudou.length };
}

// Ajusta o valor cobrado numa conta (o boleto veio com custas, juros ou
// desconto). Conta vinda de nota: a diferença entra como lançamento à parte em
// "Despesas Bancárias", sem mexer no valor da mercadoria (CMV). Conta manual:
// muda o próprio valor.
export async function ajustarValorConta(formData: FormData) {
  await exigirAcesso("/financeiro");
  const supabase = await createClient();
  const idsRaw =
    (formData.get("ids") as string) || (formData.get("id") as string) || "";
  const ids = idsRaw
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  const valor = lerValorBR(formData.get("valor") as string);
  if (!(valor > 0)) return { ok: false as const, mensagem: "Digite o valor cobrado, por exemplo 150,00." };

  const r = await ajustarTotalBoleto(supabase, ids, valor);
  if (!r.ok) return { ok: false as const, mensagem: r.erro ?? "Não consegui ajustar o valor. Tente de novo." };

  revalidatePath("/financeiro/contas");
  revalidatePath("/financeiro");
  revalidatePath("/notas");
  return { ok: true as const };
}
