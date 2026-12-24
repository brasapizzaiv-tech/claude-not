"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { ajustarTotalBoleto, lerValorBR } from "@/lib/boleto";
import { hojeSP } from "@/lib/etiqueta-vencimentos";
import { exigirAcesso } from "@/lib/permissoes-server";
import { explicarErro } from "@/lib/erro-amigavel";

export async function criarLancamento(formData: FormData) {
  await exigirAcesso("/financeiro");
  const supabase = await createClient();

  // Competência: vem como mês (AAAA-MM) do formulário; o dia não importa pro
  // DRE, então vale o 1º. "data" ainda é aceito por compatibilidade.
  const competenciaMes = ((formData.get("competencia") as string) || "").trim();
  const data = competenciaMes
    ? `${competenciaMes}-01`
    : (formData.get("data") as string) || null;
  const emissao = ((formData.get("emissao") as string) || "").trim() || null;
  const pagoEmInformado = ((formData.get("pago_em") as string) || "").trim() || null;
  const lancadoEm = ((formData.get("lancamento_em") as string) || "").trim() || null;
  const categoria_id = (formData.get("categoria_id") as string) || null;
  const descricao = (formData.get("descricao") as string)?.trim() || null;
  const forma_pagamento =
    (formData.get("forma_pagamento") as string)?.trim() || null;
  const banco = (formData.get("banco") as string)?.trim() || null;
  const vencimento = (formData.get("vencimento") as string) || null;
  const pago = formData.get("pago") === "on";
  const valor = lerValorBR((formData.get("valor") as string) || "0");

  if (!categoria_id || valor <= 0) return;

  const dataLanc = data || hojeSP();
  const hoje = hojeSP();
  const repeticao = (formData.get("repeticao") as string) || "nenhuma";
  const vezes = Math.max(1, Math.min(60, Number(formData.get("vezes")) || 1));
  const frequencia = (formData.get("frequencia") as string) || "mensal";
  const dias = Math.max(1, Number(formData.get("dias")) || 30);

  if (repeticao === "nenhuma" || vezes <= 1) {
    const { error } = await supabase.from("lancamentos").insert({
      data: dataLanc,
      categoria_id,
      descricao,
      forma_pagamento,
      banco,
      lancamento_em: lancadoEm ?? hoje,
      emissao,
      valor,
      origem: "manual",
      vencimento: vencimento || null,
      pago,
      // Marcou "Já pago": vale a data informada; sem ela, a do boleto — nunca a
      // competência (conta de julho paga em agosto tem competência 07, baixa 08).
      pago_em: pago ? pagoEmInformado || vencimento || dataLanc : null,
    });
    // Antes a falha passava calada e parecia ter lançado.
    if (error) throw new Error(explicarErro(error));
  } else {
    // Parcelado = divide o total; Mensal/fixo = repete o mesmo valor.
    const base = vencimento || dataLanc;
    const parcela =
      repeticao === "parcelado"
        ? Math.round((valor / vezes) * 100) / 100
        : valor;
    const linhas = [];
    for (let i = 0; i < vezes; i++) {
      const v =
        repeticao === "parcelado" && i === vezes - 1
          ? Math.round((valor - parcela * (vezes - 1)) * 100) / 100
          : parcela;
      const rot = repeticao === "parcelado" ? `${i + 1}/${vezes}` : `mês ${i + 1}`;
      linhas.push({
        data: dataLanc,
        categoria_id,
        descricao: `${descricao ?? ""} (${rot})`.trim(),
        forma_pagamento,
        banco,
        lancamento_em: lancadoEm ?? hoje,
        emissao,
        valor: v,
        origem: "manual",
        vencimento: avancar(base, i, frequencia, dias),
        pago: false,
        pago_em: null,
      });
    }
    const { error } = await supabase.from("lancamentos").insert(linhas);
    if (error) throw new Error(explicarErro(error));
  }

  revalidatePath("/financeiro");
  revalidatePath("/financeiro/contas");
}

// Avança a i-ésima repetição a partir de uma data, conforme a frequência.
function avancar(dataStr: string, i: number, frequencia: string, dias: number) {
  const [a, m, d] = dataStr.split("-").map(Number);
  let dt: Date;
  if (frequencia === "mensal") {
    // FIN-06: dia 29–31 em mês mais curto fica no último dia (31/01 → 28/02, e
    // não 03/03 pulando fevereiro).
    const ultimoDia = new Date(a, m + i, 0).getDate();
    dt = new Date(a, m - 1 + i, Math.min(d, ultimoDia));
  } else {
    const passo =
      frequencia === "semanal" ? 7 : frequencia === "quinzenal" ? 15 : dias;
    dt = new Date(a, m - 1, d + i * passo);
  }
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}`;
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

// Edita um lançamento manual (data, categoria, valor, descrição, vencimento).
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
  return { ok: true as const, quantidade: upd?.length ?? 0 };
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
