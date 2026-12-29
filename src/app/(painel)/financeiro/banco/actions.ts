"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { formaDoExtrato } from "@/lib/forma-do-extrato";
import { createClient } from "@/lib/supabase/server";
import { conferir } from "@/lib/supabase/todas";
import { lerOfx } from "@/lib/ofx";
import { lancarNota } from "@/app/(painel)/notas/actions";
import { exigirAcesso } from "@/lib/permissoes-server";
import { moedaBR } from "@/lib/format";

/** Grava no lançamento de onde veio o dinheiro e como ele andou, LENDO do
 *  extrato. Só preenche o que está vazio: se alguém já escreveu a forma de
 *  pagamento na mão, o extrato confirma, não corrige por cima. Devolve se gravou. */
async function carimbarOrigem(
  supabase: Awaited<ReturnType<typeof createClient>>,
  lancamentoIds: string[],
  transacao: { banco?: string | null; descricao?: string | null },
) {
  if (lancamentoIds.length === 0) return true;
  let gravou = true;
  const forma = formaDoExtrato(transacao.descricao);
  const banco = (transacao.banco ?? "").trim();

  if (banco) {
    const { error } = await supabase
      .from("lancamentos")
      .update({ banco })
      .in("id", lancamentoIds)
      .or("banco.is.null,banco.eq.");
    if (error) gravou = false;
  }
  if (forma) {
    const { error } = await supabase
      .from("lancamentos")
      .update({ forma_pagamento: forma })
      .in("id", lancamentoIds)
      .or("forma_pagamento.is.null,forma_pagamento.eq.");
    if (error) gravou = false;
  }
  return gravou;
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
    const { data: existentes, error } = await supabase
      .from("transacoes_banco")
      .select("fitid")
      .in("fitid", lote)
      .or(`banco.eq.${bancoNome},banco.is.null`);
    // Sem saber o que já entrou, importar podia duplicar o extrato: para antes de gravar.
    if (error) return { ok: false as const, erro: "Não consegui conferir o que já estava importado. Nada foi importado; confira a internet e tente de novo." };
    for (const e of (existentes as { fitid: string }[]) ?? []) jaTem.add(e.fitid);
  }

  let novas = 0;
  let repetidas = 0;
  let falhas = 0;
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
    // 23505 = o banco já tinha esta (outra aba importou junto). O resto não entrou.
    else if (error.code === "23505") repetidas++;
    else falhas++;
  }
  revalidatePath("/financeiro/banco");
  return { ok: true as const, total: trans.length, novas, repetidas, falhas };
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
  // chamada ligou primeiro, apaga o que esta acabou de criar. Devolve o que deu errado.
  async function ligarOuDesfazer(principalId: string, criados: string[]): Promise<string | null> {
    const { data: ligou, error } = await supabase
      .from("transacoes_banco")
      .update({ lancamento_id: principalId })
      .eq("id", transacaoId)
      .is("lancamento_id", null)
      .select("id");
    if (ligou?.length) return null;
    const { error: ficou } = await supabase.from("lancamentos").delete().in("id", criados);
    if (ficou) return "O lançamento foi criado, mas não ficou ligado ao extrato. Atualize a tela e concilie com ele em Já está lançado.";
    return error ? "Não consegui conciliar. Nada foi criado; confira a internet e tente de novo." : "Essa transação já tinha sido conciliada (outra aba?). Nada foi criado.";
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
    const falhou = await ligarOuDesfazer(principal.id, criadas.map((c) => c.id));
    if (falhou) return { ok: false, erro: falhou };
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

  const falhou = await ligarOuDesfazer(l.id as string, [l.id as string]);
  if (falhou) return { ok: false, erro: falhou };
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
  const { data: l } = await supabase.from("lancamentos").select("nota_id, vencimento, grupo_id").eq("id", lancamentoId).maybeSingle().then(conferir);
  if (!l || (!l.grupo_id && !l.nota_id)) return [lancamentoId];
  let q = supabase.from("lancamentos").select("id, valor");
  if (l.grupo_id) q = q.eq("grupo_id", l.grupo_id as string);
  else {
    q = q.eq("nota_id", l.nota_id as string);
    q = l.vencimento ? q.eq("vencimento", l.vencimento as string) : q.is("vencimento", null);
  }
  const { data } = conferir(await q);
  const partes = (data as { id: string; valor: number }[]) ?? [];
  const soma = partes.reduce((s, p) => s + Number(p.valor), 0);
  return partes.length > 1 && Math.abs(soma - Math.abs(Number(valorDoBanco ?? 0))) < 0.01 ? partes.map((p) => p.id) : [lancamentoId];
}

type Transacao = { data: string | null; valor: number; descricao: string | null; banco: string | null; lancamento_id: string | null };
const TENTE = "Confira a internet e tente de novo.";

/** O movimento do extrato que vai ser conciliado, se ainda estiver livre. */
async function transacaoLivre(supabase: Awaited<ReturnType<typeof createClient>>, id: string): Promise<{ t: Transacao } | { erro: string }> {
  const { data, error } = await supabase.from("transacoes_banco").select("data, valor, descricao, banco, lancamento_id").eq("id", id).maybeSingle();
  if (error) return { erro: `Não consegui conciliar. Nada mudou. ${TENTE}` };
  if (!data) return { erro: "Não achei esse movimento no extrato. Atualize a tela." };
  if (data.lancamento_id) return { erro: "Esse movimento já estava conciliado. Atualize a tela." };
  return { t: data as Transacao };
}

/** Liga o movimento à conta e marca a conta como paga (conciliou = o dinheiro saiu ou
 *  entrou no banco). As duas coisas ou nenhuma: conta paga sem estar ligada ao extrato
 *  some das contas a pagar e o movimento continua na lista de falta conciliar. */
async function ligarEPagar(supabase: Awaited<ReturnType<typeof createClient>>, transacaoId: string, t: Transacao, principalId: string, contas: string[]): Promise<{ erro: string } | { aviso: string | null }> {
  const { data: ligou, error } = await supabase.from("transacoes_banco").update({ lancamento_id: principalId }).eq("id", transacaoId).is("lancamento_id", null).select("id");
  if (error) return { erro: `Não consegui conciliar. Nada mudou. ${TENTE}` };
  if (!ligou?.length) return { erro: "Esse movimento já estava conciliado. Atualize a tela." };
  const { data: pagas, error: naoPagou } = await supabase.from("lancamentos").update({ pago: true, pago_em: t.data }).in("id", contas).select("id");
  if (naoPagou || !pagas?.length) {
    const { error: preso } = await supabase.from("transacoes_banco").update({ lancamento_id: null }).eq("id", transacaoId).eq("lancamento_id", principalId);
    return { erro: preso ? "O movimento ficou ligado à conta, mas ela não foi marcada como paga. Marque em Contas a pagar." : `Não consegui marcar a conta como paga, então não conciliei. ${TENTE}` };
  }
  return { aviso: (await carimbarOrigem(supabase, contas, t)) ? null : "Conciliado, mas não gravei na conta de qual banco saiu." };
}

async function conciliarUma(supabase: Awaited<ReturnType<typeof createClient>>, transacaoId: string, lancamentoId: string): Promise<{ erro: string } | { aviso: string | null }> {
  const achada = await transacaoLivre(supabase, transacaoId);
  if ("erro" in achada) return achada;
  let contas: string[];
  try {
    contas = await lancamentosDoBoleto(supabase, lancamentoId, achada.t.valor);
  } catch {
    return { erro: `Não consegui ler a conta. Nada mudou. ${TENTE}` };
  }
  return ligarEPagar(supabase, transacaoId, achada.t, lancamentoId, contas);
}

export async function conciliar(transacaoId: string, lancamentoId: string) {
  await exigirAcesso("/financeiro");
  const supabase = await createClient();
  const r = await conciliarUma(supabase, transacaoId, lancamentoId);
  revalidatePath("/financeiro/banco");
  revalidatePath("/financeiro/contas");
  if ("erro" in r) return { ok: false, erro: r.erro };
  const aviso = [r.aviso, await avisoDaSoma(supabase, lancamentoId)].filter(Boolean).join(" ");
  return aviso ? { ok: true, erro: aviso } : { ok: true };
}

// FIN-08: vários movimentos do banco na MESMA conta (pagamento em partes) —
// se a soma não bate com o valor da conta, avisa (não desfaz: pode ser certo).
async function avisoDaSoma(supabase: Awaited<ReturnType<typeof createClient>>, lancamentoId: string): Promise<string | null> {
  const [{ data: movs, error: e1 }, { data: lanc, error: e2 }] = await Promise.all([
    supabase.from("transacoes_banco").select("valor").eq("lancamento_id", lancamentoId),
    supabase.from("lancamentos").select("valor").eq("id", lancamentoId).maybeSingle(),
  ]);
  if (e1 || e2) return "Conciliado, mas não consegui conferir se o valor da conta bate com o do banco.";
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
  const achada = await transacaoLivre(supabase, transacaoId);
  if ("erro" in achada) return { ok: false, erro: achada.erro };
  const nota = await lancarNota(notaId, {});
  const atualizar = () => { revalidatePath("/financeiro/banco"); revalidatePath("/notas"); revalidatePath("/financeiro/contas"); };
  if (!nota.ok) { atualizar(); return { ok: false, erro: nota.mensagem ?? "Não consegui lançar a nota. Abra em Notas e confira." }; }
  const { data: lancs, error } = await supabase
    .from("lancamentos")
    .select("id")
    .eq("nota_id", notaId);
  const ids = ((lancs as { id: string }[]) ?? []).map((l) => l.id);
  // A nota vira vários lançamentos (um por categoria): todos pagos e carimbados.
  const r = error || !ids.length ? { erro: "Não achei a conta dela." } : await ligarEPagar(supabase, transacaoId, achada.t, ids[0], ids);
  atualizar();
  if ("erro" in r) return { ok: false, erro: `A nota foi lançada, mas não conciliei com o extrato. ${r.erro} Atualize a tela e use Conciliar.` };
  return r.aviso ? { ok: true, erro: r.aviso } : { ok: true };
}

// Concilia várias transações de uma vez (cada uma com seu lançamento sugerido).
export async function conciliarVarias(
  pares: { transacaoId: string; lancamentoId: string }[],
) {
  await exigirAcesso("/financeiro");
  const supabase = await createClient();
  const feitos = new Set<string>(), erros: string[] = [], recados = new Set<string>();
  for (const p of pares) {
    if (!p.lancamentoId) continue;
    const r = await conciliarUma(supabase, p.transacaoId, p.lancamentoId);
    if ("erro" in r) erros.push(r.erro);
    else { feitos.add(p.lancamentoId); if (r.aviso) recados.add(r.aviso); }
  }
  revalidatePath("/financeiro/banco");
  revalidatePath("/financeiro/contas");
  const somas = (await Promise.all([...feitos].map((id) => avisoDaSoma(supabase, id)))).filter(Boolean) as string[];
  const avisos = [erros.length ? `${erros.length === 1 ? "1 movimento não foi conciliado" : `${erros.length} movimentos não foram conciliados`} e ${erros.length === 1 ? "continua" : "continuam"} na lista. ${erros[0]}` : "", ...recados, ...new Set(somas)].filter(Boolean);
  return avisos.length ? { ok: true, erro: avisos.join(" ") } : { ok: true };
}

// O lançamento ligado foi criado A PARTIR deste extrato ("Gerar lançamento")?
// Aí, ao desfazer, ele vira órfão e gerar de novo duplica (FIN-03): a tela
// pergunta se apaga junto. Critério: manual, pago no dia do extrato, mesmo valor
// (ou o grupo das partes somando o valor).
export async function lancamentoGeradoDoExtrato(transacaoId: string) {
  await exigirAcesso("/financeiro");
  const supabase = await createClient();
  const { data: t } = await supabase.from("transacoes_banco").select("data, valor, lancamento_id").eq("id", transacaoId).maybeSingle().then(conferir);
  if (!t?.lancamento_id) return { gerado: false as const };
  const { data: l } = await supabase.from("lancamentos").select("id, origem, pago_em, valor, grupo_id, descricao").eq("id", t.lancamento_id as string).maybeSingle().then(conferir);
  if (!l || l.origem !== "manual" || l.pago_em !== t.data) return { gerado: false as const };
  const total = Math.round(Math.abs(Number(t.valor)) * 100) / 100;
  let ids = [l.id as string];
  let soma = Number(l.valor);
  if (l.grupo_id) {
    const { data: g } = await supabase.from("lancamentos").select("id, valor").eq("grupo_id", l.grupo_id as string).then(conferir);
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
