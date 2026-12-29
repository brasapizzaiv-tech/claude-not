"use server";

// Vale-presente com código (migration 0235): venda no caixa, consulta pelo
// código (caixa/PDV), impressão na térmica, cancelar, prorrogar e devolver uma
// baixa. Tudo com a permissão do caixa (/salao).
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { exigirAcesso } from "@/lib/permissoes-server";
import { naoEntraNoCaixa, tipoDe } from "@/lib/formas-pagamento";
import { formasParaTipo } from "@/lib/formas-pagamento-server";
import { camposTefDoMov, registrarTefDaVenda, type TefDaVenda } from "@/lib/tef-venda-server";
import { dataBR, formatarCodigo, gerarCodigoVale, ITEM_MAX, LOTE_MAX, normalizarCodigo, validadePadrao, type ValeCartao } from "@/lib/vale-presente";
import { explicarErro } from "@/lib/erro-amigavel";
import { conferirFormasEspeciais, lancarFormasEspeciais } from "@/lib/pagamento-especial";

const r2 = (n: number) => Math.round(n * 100) / 100;
const hojeSP = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });

async function caixaAberto(supabase: Awaited<ReturnType<typeof createClient>>) {
  const { data } = await supabase.from("pdv_caixas").select("id").eq("status", "aberto").order("aberto_em", { ascending: false }).limit(1).maybeSingle();
  return (data as { id?: string } | null)?.id ?? null;
}

export type DadosVenda = {
  valor: number;
  para: string;
  de: string;
  mensagem: string;
  telefone: string;
  validade: string;
  forma: string;
  /** Saldo cliente: de quem é a conta. */
  clienteId?: string | null;
  tef?: TefDaVenda | null;
  /** Vale dado pela casa: ninguém pagou. Pede o motivo e não entra no caixa. */
  cortesia?: boolean;
  motivo?: string;
  /**
   * Vale de item (11/12/2026): o que a pessoa ganhou. No vale sai o item, sem
   * valor, e ele vale uma vez só. `valor` é só o que o cliente pagou na compra;
   * na cortesia de item não precisa de valor.
   */
  item?: string;
  /**
   * Vários vales iguais na mesma venda (11/12/2026): cada um com o seu código,
   * um pagamento só pelo total. `valor` é o de CADA vale.
   */
  quantidade?: number;
  /** O cartão sai com um espaço em branco pra escrever o nome à mão. */
  nomeEmBranco?: boolean;
};

/**
 * Vende o vale: grava com código novo e entra no caixa do dia como venda.
 * Cortesia (pedido do Rafael, 10/12/2026): a casa dá o vale. Não entra dinheiro
 * nem faturamento; fica um movimento "cortesia" com o motivo, que aparece em
 * Cortesias e vales e no fechamento, como a conta fechada em Cortesia.
 * Vale de item (pedido do Rafael, 11/12/2026): quem dá o presente não quer o
 * valor escrito, e sim o que a pessoa ganhou. O item vai no lugar do valor; na
 * venda o valor continua sendo o que o cliente paga (entra no caixa), e na
 * cortesia de item o valor fica zero.
 * Lote (mesmo dia): `quantidade` vales iguais, um movimento só no caixa pelo
 * total (ou um lançamento só no Saldo cliente). Se algo falhar no meio, não
 * fica vale nem movimento.
 */
export async function venderValePresente(d: DadosVenda) {
  await exigirAcesso("/salao");
  const supabase = await createClient();
  const cortesia = d.cortesia === true;
  const item = (d.item || "").replace(/\s+/g, " ").trim().slice(0, ITEM_MAX) || null;
  if (d.item !== undefined && !item) return { ok: false as const, mensagem: "Escreva o que a pessoa ganha (ex.: 1 rodízio de pizza)." };
  if (item && item.length < 3) return { ok: false as const, mensagem: "Escreva o que a pessoa ganha (pelo menos 3 letras)." };
  // Cortesia de item não tem valor: ninguém pagou e o vale não mostra valor.
  const semValor = cortesia && !!item;
  const valor = semValor ? 0 : r2(Number(d.valor));
  if (!semValor && (!(valor > 0) || valor > 10000)) {
    return { ok: false as const, mensagem: item ? "Informe quanto o cliente paga pelo vale." : "Informe o valor do vale." };
  }
  const qtd = Math.round(Number(d.quantidade ?? 1));
  if (!(qtd >= 1) || qtd > LOTE_MAX) return { ok: false as const, mensagem: `Dá pra gerar de 1 a ${LOTE_MAX} vales por vez.` };
  // O que entra no caixa (ou na conta do cliente): todos os vales juntos.
  const total = r2(valor * qtd);
  const motivo = (d.motivo || "").trim().slice(0, 200);
  if (cortesia && motivo.length < 3) return { ok: false as const, mensagem: "Escreva o motivo da cortesia (pelo menos 3 letras)." };
  if (!cortesia && !d.forma) return { ok: false as const, mensagem: "Escolha como o cliente pagou." };
  const formasT = await formasParaTipo();
  // Na cortesia a forma é a do cadastro (a de tipo Cortesia), não a que veio da tela.
  const forma = cortesia ? formasT.find((f) => f.tipo === "cortesia")?.nome ?? "Cortesia" : d.forma;
  const tipo = cortesia ? "cortesia" as const : tipoDe(forma, formasT);
  if (!cortesia && (naoEntraNoCaixa(tipo) || tipo === "equipe")) {
    return { ok: false as const, mensagem: `O vale não pode ser pago com ${forma}.` };
  }
  const validade = /^\d{4}-\d{2}-\d{2}$/.test(d.validade) ? d.validade : validadePadrao();
  if (validade < hojeSP()) return { ok: false as const, mensagem: "A validade já passou." };
  const caixaId = await caixaAberto(supabase);
  if (!caixaId) return { ok: false as const, mensagem: cortesia ? "O caixa está fechado. Abra o caixa antes de dar o vale: a cortesia fica registrada no caixa do dia." : "O caixa está fechado. Abra o caixa antes de vender o vale." };
  // Saldo cliente (pedido do Rafael, 04/12/2026): confere cliente e limite antes de criar o vale.
  const fiado = tipo === "saldo";
  if (fiado) {
    const conf = await conferirFormasEspeciais(supabase, { pagamentos: [{ forma, valor: total }], clienteId: d.clienteId ?? null, formas: formasT });
    if (!conf.ok) return { ok: false as const, mensagem: conf.mensagem };
  }

  const limpo = (s: string, n: number) => (s || "").trim().slice(0, n) || null;
  const para = limpo(d.para, 80);
  const lote = qtd > 1 ? crypto.randomUUID() : null;
  const vales: { id: string; codigo: string }[] = [];
  const desfazerVales = async () => { if (vales.length) await supabase.from("vales_presente").delete().in("id", vales.map((v) => v.id)); };
  for (let n = 0; n < qtd; n++) {
    let vale: { id: string; codigo: string } | null = null;
    for (let i = 0; i < 5 && !vale; i++) {
      const { data, error } = await supabase.from("vales_presente").insert({
        codigo: gerarCodigoVale(),
        valor,
        saldo: valor,
        item,
        para_nome: para,
        // Sem nome e com o espaço pedido: o cartão sai com "Para" e o lugar de escrever.
        nome_em_branco: !para && d.nomeEmBranco === true,
        lote,
        de_nome: limpo(d.de, 80),
        mensagem: limpo(d.mensagem, 200),
        telefone: limpo((d.telefone || "").replace(/\D/g, ""), 15),
        validade,
        forma_pagamento: forma,
        caixa_id: caixaId,
      }).select("id, codigo").single();
      if (data) vale = data as { id: string; codigo: string };
      else if (error && !/duplicate|unique/i.test(error.message)) { await desfazerVales(); return { ok: false as const, mensagem: explicarErro(error) }; }
    }
    if (!vale) { await desfazerVales(); return { ok: false as const, mensagem: "Não consegui gerar o código. Tente de novo." }; }
    vales.push(vale);
  }

  const primeiro = formatarCodigo(vales[0].codigo);
  const rotulo = qtd > 1 ? `${qtd} vales-presente (${primeiro} e mais ${qtd - 1})` : `Vale-presente ${primeiro}`;
  const complemento = `${item ? ` · ${item}` : ""}${para ? ` · ${para.slice(0, 60)}` : ""}${qtd > 1 && d.de?.trim() ? ` · de ${d.de.trim().slice(0, 40)}` : ""}`;
  const tef = cortesia ? null : d.tef ?? null;
  const { data: mov, error: eMov } = await supabase.from("pdv_caixa_mov").insert({
    caixa_id: caixaId,
    // Cortesia: movimento próprio, fora do caixa e do faturamento (como a conta dada).
    tipo: cortesia ? "cortesia" : "venda",
    descricao: `${rotulo}${complemento}`.slice(0, 200),
    forma_pagamento: forma,
    valor: total,
    comanda_id: null,
    ...(cortesia ? { observacao: motivo } : {}),
    ...camposTefDoMov(tef),
  }).select("id").maybeSingle();
  if (eMov) {
    await desfazerVales();
    return { ok: false as const, mensagem: explicarErro(eMov) };
  }
  const movId = (mov as { id?: string } | null)?.id ?? null;
  if (fiado) {
    const esp = await lancarFormasEspeciais(supabase, { pagamentos: [{ forma, valor: total }], clienteId: d.clienteId ?? null, rotulo: rotulo.toLowerCase(), caixaId, formas: formasT });
    if (!esp.ok) {
      if (movId) await supabase.from("pdv_caixa_mov").delete().eq("id", movId);
      await desfazerVales();
      return { ok: false as const, mensagem: esp.mensagem };
    }
  }
  await supabase.from("vales_presente").update({ caixa_mov_id: movId }).in("id", vales.map((v) => v.id));
  const tefTransacaoId = tef ? await registrarTefDaVenda(supabase, { caixaId, movId, comandaIds: [], valor: total, tef }) : null;

  revalidatePath("/salao/caixa");
  revalidatePath("/salao/caixa/vales");
  return { ok: true as const, id: vales[0].id, codigo: vales[0].codigo, vales, lote, tefTransacaoId };
}

export type ValeConsulta = ValeCartao & { id: string; status: string; vencido: boolean; item: string | null; usado: boolean };

/** Caixa/PDV: confere o código antes de usar. */
export async function consultarVale(codigo: string): Promise<{ ok: true; vale: ValeConsulta } | { ok: false; mensagem: string }> {
  await exigirAcesso(["/salao", "/pdv", "/delivery"]);
  const cod = normalizarCodigo(codigo);
  if (cod.length < 4) return { ok: false, mensagem: "Digite o código do vale." };
  const supabase = await createClient();
  const { data } = await supabase.from("vales_presente").select("id, codigo, valor, saldo, para_nome, de_nome, mensagem, validade, status, item, usado_em").eq("codigo", cod).maybeSingle();
  if (!data) return { ok: false, mensagem: `Não achei o vale ${formatarCodigo(cod)}. Confira as letras.` };
  const v = data as { id: string; codigo: string; valor: number; saldo: number; para_nome: string | null; de_nome: string | null; mensagem: string | null; validade: string; status: string; item: string | null; usado_em: string | null };
  const vale: ValeConsulta = {
    id: v.id, codigo: v.codigo, valor: Number(v.valor), saldo: Number(v.saldo), para: v.para_nome, de: v.de_nome, mensagem: v.mensagem,
    validade: v.validade, status: v.status, vencido: v.validade < hojeSP(), item: v.item, usado: !!v.usado_em,
  };
  if (vale.status !== "ativo") return { ok: false, mensagem: `O vale ${formatarCodigo(cod)} foi cancelado.` };
  if (vale.vencido) return { ok: false, mensagem: `O vale ${formatarCodigo(cod)} venceu em ${dataBR(vale.validade)}. Para aceitar, mude a validade em Caixa → Vales-presente.` };
  // Vale de item vale uma vez (não tem saldo); o de valor acaba quando o saldo zera.
  if (vale.item) {
    if (vale.usado) return { ok: false, mensagem: `O vale ${formatarCodigo(cod)} (${vale.item}) já foi usado em ${dataBR(new Date(v.usado_em!).toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" }))}.` };
  } else if (vale.saldo <= 0) return { ok: false, mensagem: `O vale ${formatarCodigo(cod)} já foi todo usado.` };
  return { ok: true, vale };
}

/** Manda o cupom do vale pra térmica do caixa (a mesma da NFC-e). */
export async function imprimirValeCaixa(id: string | string[]) {
  await exigirAcesso("/salao");
  const vales = (Array.isArray(id) ? id : [id]).slice(0, LOTE_MAX);
  if (vales.length === 0) return { ok: false as const, mensagem: "Nenhum vale pra imprimir." };
  const supabase = await createClient();
  const { data: imps } = await supabase.from("impressoras").select("id").eq("ativo", true).eq("recebe_nfce", true);
  const ids = ((imps as { id: string }[]) ?? []).map((i) => i.id);
  if (ids.length === 0) return { ok: false as const, mensagem: "Nenhuma impressora do caixa (a que recebe NFC-e) marcada na Central de Impressões." };
  const { error } = await supabase.from("impressao_fila").insert(vales.flatMap((ref_id) => ids.map((impressora_id) => ({ tipo: "vale", ref_id, impressora_id }))));
  if (error) return { ok: false as const, mensagem: explicarErro(error) };
  return { ok: true as const };
}

export async function cancelarVale(id: string, motivo: string) {
  await exigirAcesso("/salao");
  const m = (motivo || "").trim();
  if (m.length < 3) return { ok: false as const, mensagem: "Escreva o motivo (pelo menos 3 letras)." };
  const supabase = await createClient();
  const { error } = await supabase.from("vales_presente").update({ status: "cancelado", cancelado_em: new Date().toISOString(), cancelado_motivo: m.slice(0, 200) }).eq("id", id);
  if (error) return { ok: false as const, mensagem: explicarErro(error) };
  revalidatePath("/salao/caixa/vales");
  return { ok: true as const };
}

export async function prorrogarVale(id: string, validade: string) {
  await exigirAcesso("/salao");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(validade) || validade < hojeSP()) return { ok: false as const, mensagem: "Escolha uma data a partir de hoje." };
  const supabase = await createClient();
  const { error } = await supabase.from("vales_presente").update({ validade }).eq("id", id);
  if (error) return { ok: false as const, mensagem: explicarErro(error) };
  revalidatePath("/salao/caixa/vales");
  return { ok: true as const };
}

/** Devolve ao vale uma baixa feita por engano. */
export async function estornarUsoVale(usoId: string, motivo: string) {
  await exigirAcesso("/salao");
  const m = (motivo || "").trim();
  if (m.length < 3) return { ok: false as const, mensagem: "Escreva o motivo (pelo menos 3 letras)." };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("vale_presente_estornar", { p_uso: usoId, p_obs: m.slice(0, 150) });
  if (error) return { ok: false as const, mensagem: explicarErro(error) };
  const r = data as { ok: boolean; erro?: string };
  if (!r?.ok) return { ok: false as const, mensagem: r?.erro ?? "Não consegui devolver." };
  revalidatePath("/salao/caixa/vales");
  return { ok: true as const };
}
