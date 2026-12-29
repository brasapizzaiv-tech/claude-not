"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { formaDoExtrato } from "@/lib/forma-do-extrato";
import { createClient } from "@/lib/supabase/server";
import { lerOfx } from "@/lib/ofx";
import { lancarNota } from "@/app/(painel)/notas/actions";
import { exigirAcesso } from "@/lib/permissoes-server";
import { moedaBR } from "@/lib/format";

/** Grava no lançamento de onde veio o dinheiro e como ele andou, LENDO do
 *  extrato. Só preenche o que está vazio: se alguém já escreveu a forma de
 *  pagamento na mão, o extrato confirma, não corrige por cima. */
async function carimbarOrigem(
  supabase: Awaited<ReturnType<typeof createClient>>,
  lancamentoIds: string[],
  transacao: { banco?: string | null; descricao?: string | null },
) {
  if (lancamentoIds.length === 0) return;
  const forma = formaDoExtrato(transacao.descricao);
  const banco = (transacao.banco ?? "").trim();

  if (banco) {
    await supabase
      .from("lancamentos")
      .update({ banco })
      .in("id", lancamentoIds)
      .or("banco.is.null,banco.eq.");
  }
  if (forma) {
    await supabase
      .from("lancamentos")
      .update({ forma_pagamento: forma })
      .in("id", lancamentoIds)
      .or("forma_pagamento.is.null,forma_pagamento.eq.");
  }
}

export async function importarOfx(texto: string, banco: string) {
  await exigirAcesso("/financeiro");
  const supabase = await createClient();
  if (!banco?.trim()) return { ok: false as const, erro: "Escolha o banco do extrato." };
  const trans = lerOfx(texto);
  if (trans.length === 0) return { ok: false as const, erro: "Nenhuma transação encontrada no arquivo." };

  // Repetida = mesmo código de transação (fitid) já importado deste banco OU
  // importado antigamente sem banco. Em 11/09 o extrato de agosto entrou duas
  // vezes (a 1ª sem escolher o banco) e 245 transações duplicaram na tela —
  // a regra antiga só olhava (banco, fitid) e tratava "sem banco" como outro banco.
  const bancoNome = banco.trim();
  const fitids = [...new Set(trans.map((t) => t.fitid).filter(Boolean))];
  const jaTem = new Set<string>();
  for (let i = 0; i < fitids.length; i += 200) {
    const lote = fitids.slice(i, i + 200);
    const { data: existentes } = await supabase
      .from("transacoes_banco")
      .select("fitid")
      .in("fitid", lote)
      .or(`banco.eq.${bancoNome},banco.is.null`);
    for (const e of (existentes as { fitid: string }[]) ?? []) jaTem.add(e.fitid);
  }

  let novas = 0;
  let repetidas = 0;
  for (const t of trans) {
    if (t.fitid && jaTem.has(t.fitid)) {
      repetidas++;
      // Já estava importada, mas a descrição pode estar torta (extrato antigo
      // lido na codificação errada). Reimportar o mesmo arquivo conserta o
      // texto sem duplicar nada nem desfazer conciliação — só o texto muda.
      if (t.descricao) {
        await supabase
          .from("transacoes_banco")
          .update({ descricao: t.descricao })
          .eq("fitid", t.fitid)
          .or(`banco.eq.${bancoNome},banco.is.null`)
          .neq("descricao", t.descricao);
      }
      continue;
    }
    const { error } = await supabase.from("transacoes_banco").insert({
      data: t.data,
      valor: t.valor,
      descricao: t.descricao,
      fitid: t.fitid,
      banco: bancoNome,
    });
    if (!error) { novas++; if (t.fitid) jaTem.add(t.fitid); }
    else repetidas++;
  }
  revalidatePath("/financeiro/banco");
  return { ok: true as const, total: trans.length, novas, repetidas };
}

// Cria um lançamento a partir da transação do banco e já concilia.
// Uma parte do pagamento: categoria + valor (+ descrição própria).
export type ParteLancamento = { categoriaId: string; valor: number; descricao?: string };

export async function gerarLancamentoDaTransacao(
  transacaoId: string,
  categoriaId: string,
  observacao?: string,
  // Fatura do cartão, compra grande no atacado: um débito só que se divide em
  // várias categorias. Quando vem preenchido, `categoriaId` é ignorado.
  partes?: ParteLancamento[],
) {
  await exigirAcesso("/financeiro");
  const supabase = await createClient();
  const { data: t } = await supabase
    .from("transacoes_banco")
    .select("data, valor, descricao, banco, lancamento_id")
    .eq("id", transacaoId)
    .maybeSingle();
  if (!t) return { ok: false, erro: "Transação não encontrada." };
  // Já conciliada (duplo clique, outra aba): gerar de novo criava outra despesa (FIN-03).
  if (t.lancamento_id) return { ok: false, erro: "Essa transação já está conciliada. Atualize a tela." };

  // Liga a transação ao lançamento só se ela ainda estiver livre; se outra
  // chamada ligou primeiro, apaga o que esta acabou de criar.
  async function ligarOuDesfazer(principalId: string, criados: string[]) {
    const { data: ligou } = await supabase
      .from("transacoes_banco")
      .update({ lancamento_id: principalId })
      .eq("id", transacaoId)
      .is("lancamento_id", null)
      .select("id");
    if (ligou?.length) return true;
    await supabase.from("lancamentos").delete().in("id", criados);
    return false;
  }

  // De onde veio e como andou — direto do extrato, sem ninguém digitar.
  const formaExtrato = formaDoExtrato(t.descricao as string | null);
  const bancoExtrato = ((t.banco as string | null) ?? "").trim() || null;

  const total = Math.round(Math.abs(Number(t.valor)) * 100) / 100;
  const base = observacao?.trim() || (t.descricao as string) || "Lançamento do extrato";
  const linhas = (partes ?? []).filter((x) => x.categoriaId && Number(x.valor) > 0);

  if (linhas.length > 0) {
    const soma = Math.round(linhas.reduce((acc, x) => acc + Number(x.valor), 0) * 100) / 100;
    if (Math.abs(soma - total) > 0.005) {
      return { ok: false, erro: `As partes somam ${moedaBR(soma)} e o pagamento é ${moedaBR(total)}.` };
    }
    const grupo = randomUUID();
    const { data: criados } = await supabase
      .from("lancamentos")
      .insert(
        linhas.map((x) => ({
          data: t.data,
          valor: Math.round(Number(x.valor) * 100) / 100,
          descricao: x.descricao?.trim() ? `${base} — ${x.descricao.trim()}` : base,
          categoria_id: x.categoriaId,
          origem: "manual",
          pago: true,
          pago_em: t.data,
          banco: bancoExtrato,
          forma_pagamento: formaExtrato,
          grupo_id: grupo,
        })),
      )
      .select("id, valor");
    const criadas = (criados as { id: string; valor: number }[]) ?? [];
    if (criadas.length === 0) return { ok: false, erro: "Não foi possível criar os lançamentos." };
    // A transação aponta pra maior parte; as outras ficam amarradas pelo grupo.
    const principal = criadas.reduce((x, y) => (Number(y.valor) > Number(x.valor) ? y : x));
    if (!(await ligarOuDesfazer(principal.id, criadas.map((c) => c.id)))) return { ok: false, erro: "Essa transação já tinha sido conciliada (outra aba?). Nada foi criado." };
    revalidatePath("/financeiro/banco");
    revalidatePath("/financeiro");
    return { ok: true, partes: criadas.length };
  }

  const { data: l } = await supabase
    .from("lancamentos")
    .insert({
      data: t.data,
      valor: total,
      descricao: base,
      categoria_id: categoriaId || null,
      origem: "manual",
      pago: true,
      pago_em: t.data,
      banco: bancoExtrato,
      forma_pagamento: formaExtrato,
    })
    .select("id")
    .single();
  if (!l) return { ok: false, erro: "Não foi possível criar o lançamento." };

  if (!(await ligarOuDesfazer(l.id as string, [l.id as string]))) return { ok: false, erro: "Essa transação já tinha sido conciliada (outra aba?). Nada foi criado." };
  revalidatePath("/financeiro/banco");
  revalidatePath("/financeiro");
  return { ok: true };
}

// "Conciliar selecionadas" com as que a tela aprendeu (Tarifa Pix → Tarifas):
// cada uma vira o seu lançamento, igual ao "Gerar e conciliar" uma a uma.
export async function gerarVariasDaCategoria(itens: { transacaoId: string; categoriaId: string }[]) {
  await exigirAcesso("/financeiro");
  let falhas = 0;
  for (const it of itens) {
    if (!it.categoriaId) continue;
    const r = await gerarLancamentoDaTransacao(it.transacaoId, it.categoriaId);
    if (!r.ok) falhas++;
  }
  return falhas ? { ok: true, erro: `${falhas} não foram lançadas (já estavam conciliadas?). Confira a lista.` } : { ok: true };
}

// O extrato aponta para um lançamento só, mas o boleto pode ser vários: a
// mercadoria e as custas, categorias diferentes ou mais de uma nota (0366).
// Quando o boleto inteiro fecha com o que saiu do banco, ele todo foi pago;
// antes só o principal era marcado e o resto ficava em aberto.
async function lancamentosDoBoleto(
  supabase: Awaited<ReturnType<typeof createClient>>,
  lancamentoId: string,
  valorDoBanco: number | null | undefined,
): Promise<string[]> {
  const { data: l } = await supabase.from("lancamentos").select("nota_id, vencimento, grupo_id").eq("id", lancamentoId).maybeSingle();
  if (!l || (!l.grupo_id && !l.nota_id)) return [lancamentoId];
  let q = supabase.from("lancamentos").select("id, valor");
  if (l.grupo_id) q = q.eq("grupo_id", l.grupo_id as string);
  else {
    q = q.eq("nota_id", l.nota_id as string);
    q = l.vencimento ? q.eq("vencimento", l.vencimento as string) : q.is("vencimento", null);
  }
  const { data } = await q;
  const partes = (data as { id: string; valor: number }[]) ?? [];
  const soma = partes.reduce((s, p) => s + Number(p.valor), 0);
  return partes.length > 1 && Math.abs(soma - Math.abs(Number(valorDoBanco ?? 0))) < 0.01 ? partes.map((p) => p.id) : [lancamentoId];
}

export async function conciliar(transacaoId: string, lancamentoId: string) {
  await exigirAcesso("/financeiro");
  const supabase = await createClient();
  const { data: t } = await supabase
    .from("transacoes_banco")
    .select("data, valor, descricao, banco")
    .eq("id", transacaoId)
    .maybeSingle();
  await supabase
    .from("transacoes_banco")
    .update({ lancamento_id: lancamentoId })
    .eq("id", transacaoId);
  // Conciliou = o dinheiro saiu/entrou no banco → marca a conta como paga.
  const doBoleto = await lancamentosDoBoleto(supabase, lancamentoId, t?.valor as number | undefined);
  await supabase
    .from("lancamentos")
    .update({ pago: true, pago_em: (t?.data as string) ?? null })
    .in("id", doBoleto);
  await carimbarOrigem(supabase, doBoleto, t ?? {});
  revalidatePath("/financeiro/banco");
  revalidatePath("/financeiro/contas");
  const aviso = await avisoDaSoma(supabase, lancamentoId);
  return aviso ? { ok: true, erro: aviso } : { ok: true };
}

// FIN-08: vários movimentos do banco na MESMA conta (pagamento em partes) —
// se a soma não bate com o valor da conta, avisa (não desfaz: pode ser certo).
async function avisoDaSoma(supabase: Awaited<ReturnType<typeof createClient>>, lancamentoId: string): Promise<string | null> {
  const [{ data: movs }, { data: lanc }] = await Promise.all([
    supabase.from("transacoes_banco").select("valor").eq("lancamento_id", lancamentoId),
    supabase.from("lancamentos").select("valor").eq("id", lancamentoId).maybeSingle(),
  ]);
  const lista = (movs as { valor: number }[] | null) ?? [];
  if (lista.length < 2 || !lanc) return null;
  const soma = Math.round(lista.reduce((s, m) => s + Math.abs(Number(m.valor)), 0) * 100) / 100;
  const conta = Math.round(Math.abs(Number((lanc as { valor: number }).valor)) * 100) / 100;
  if (Math.abs(soma - conta) < 0.01) return null;
  return `Conciliado, mas confira: os ${lista.length} movimentos do banco ligados a esta conta somam ${moedaBR(soma)} e a conta é de ${moedaBR(conta)}.`;
}

// Lança uma nota pendente e já concilia com a transação do banco (marcando paga).
export async function lancarNotaEConciliar(transacaoId: string, notaId: string) {
  await exigirAcesso("/financeiro");
  const supabase = await createClient();
  const { data: t } = await supabase
    .from("transacoes_banco")
    .select("data, descricao, banco")
    .eq("id", transacaoId)
    .maybeSingle();
  await lancarNota(notaId, {});
  const { data: lancs } = await supabase
    .from("lancamentos")
    .select("id")
    .eq("nota_id", notaId);
  const ids = ((lancs as { id: string }[]) ?? []).map((l) => l.id);
  if (ids.length > 0) {
    await supabase
      .from("lancamentos")
      .update({ pago: true, pago_em: (t?.data as string) ?? null })
      .in("id", ids);
    await supabase
      .from("transacoes_banco")
      .update({ lancamento_id: ids[0] })
      .eq("id", transacaoId);
    // A nota vira vários lançamentos (um por categoria): todos carimbados.
    await carimbarOrigem(supabase, ids, t ?? {});
  }
  revalidatePath("/financeiro/banco");
  revalidatePath("/notas");
  revalidatePath("/financeiro/contas");
  return { ok: ids.length > 0 };
}

// Concilia várias transações de uma vez (cada uma com seu lançamento sugerido).
export async function conciliarVarias(
  pares: { transacaoId: string; lancamentoId: string }[],
) {
  await exigirAcesso("/financeiro");
  const supabase = await createClient();
  for (const p of pares) {
    if (!p.lancamentoId) continue;
    const { data: t } = await supabase
      .from("transacoes_banco")
      .select("data, valor, descricao, banco")
      .eq("id", p.transacaoId)
      .maybeSingle();
    await supabase
      .from("transacoes_banco")
      .update({ lancamento_id: p.lancamentoId })
      .eq("id", p.transacaoId);
    const doBoleto = await lancamentosDoBoleto(supabase, p.lancamentoId, t?.valor as number | undefined);
    await supabase
      .from("lancamentos")
      .update({ pago: true, pago_em: (t?.data as string) ?? null })
      .in("id", doBoleto);
    await carimbarOrigem(supabase, doBoleto, t ?? {});
  }
  revalidatePath("/financeiro/banco");
  revalidatePath("/financeiro/contas");
  const avisos = (await Promise.all([...new Set(pares.map((p) => p.lancamentoId).filter(Boolean))].map((id) => avisoDaSoma(supabase, id)))).filter(Boolean);
  return avisos.length ? { ok: true, erro: avisos.join(" ") } : { ok: true };
}

// O lançamento ligado foi criado A PARTIR deste extrato ("Gerar lançamento")?
// Aí, ao desfazer, ele vira órfão e gerar de novo duplica (FIN-03): a tela
// pergunta se apaga junto. Critério: manual, pago no dia do extrato, mesmo valor
// (ou o grupo das partes somando o valor).
export async function lancamentoGeradoDoExtrato(transacaoId: string) {
  await exigirAcesso("/financeiro");
  const supabase = await createClient();
  const { data: t } = await supabase.from("transacoes_banco").select("data, valor, lancamento_id").eq("id", transacaoId).maybeSingle();
  if (!t?.lancamento_id) return { gerado: false as const };
  const { data: l } = await supabase.from("lancamentos").select("id, origem, pago_em, valor, grupo_id, descricao").eq("id", t.lancamento_id as string).maybeSingle();
  if (!l || l.origem !== "manual" || l.pago_em !== t.data) return { gerado: false as const };
  const total = Math.round(Math.abs(Number(t.valor)) * 100) / 100;
  let ids = [l.id as string];
  let soma = Number(l.valor);
  if (l.grupo_id) {
    const { data: g } = await supabase.from("lancamentos").select("id, valor").eq("grupo_id", l.grupo_id as string);
    ids = ((g as { id: string; valor: number }[]) ?? []).map((x) => x.id);
    soma = ((g as { id: string; valor: number }[]) ?? []).reduce((a, x) => a + Number(x.valor), 0);
  }
  if (Math.abs(Math.round(soma * 100) / 100 - total) > 0.005) return { gerado: false as const };
  return { gerado: true as const, ids, descricao: (l.descricao as string | null) ?? "" };
}

export async function desconciliar(transacaoId: string, apagarLancamento = false) {
  await exigirAcesso("/financeiro");
  const supabase = await createClient();
  const gerado = apagarLancamento ? await lancamentoGeradoDoExtrato(transacaoId) : { gerado: false as const };
  const { error } = await supabase
    .from("transacoes_banco")
    .update({ lancamento_id: null })
    .eq("id", transacaoId);
  if (error) return { ok: false, erro: "Não consegui desfazer a conciliação. Tente de novo." };
  if (gerado.gerado) {
    const { error: errApagar } = await supabase.from("lancamentos").delete().in("id", gerado.ids).eq("origem", "manual");
    if (errApagar) return { ok: false, erro: "Desfiz a conciliação, mas não consegui apagar o lançamento. Apague em Contas a pagar." };
  }
  revalidatePath("/financeiro/banco");
  revalidatePath("/financeiro");
  revalidatePath("/financeiro/contas");
  return { ok: true };
}

// Tira o movimento do extrato de vez. O lançamento ligado a ele, se tiver, fica.
export async function excluirTransacao(id: string) {
  await exigirAcesso("/financeiro");
  const supabase = await createClient();
  const { error } = await supabase.from("transacoes_banco").delete().eq("id", id);
  if (error) return { ok: false as const, erro: "Não consegui excluir do extrato. Tente de novo." };
  revalidatePath("/financeiro/banco");
  return { ok: true as const };
}
