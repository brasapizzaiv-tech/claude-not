"use server";
import { exigirAcesso } from "@/lib/permissoes-server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { buscarPorLotesOuErro, buscarTodasOuErro, conferir } from "@/lib/supabase/todas";
import { prazoPadraoDesde } from "@/lib/cotacao-prazo";
import { explicarErro } from "@/lib/erro-amigavel";
import { perfilDaSessao } from "@/lib/sessao";
import { planoDeSincronia, type ItemAtual } from "@/lib/pedido-sincronia";

type Falhou = { ok: false; erro: string };
/** Roda os passos no banco. Qualquer leitura ou gravação que falhar (conferir) para
 *  tudo ali e vira uma frase para a pessoa, em vez de seguir como se tivesse dado certo. */
async function tentar<T>(padrao: string, fazer: () => Promise<T>): Promise<T | Falhou> {
  try {
    return await fazer();
  } catch (e) {
    if (String((e as { digest?: unknown } | null)?.digest ?? "").startsWith("NEXT_")) throw e;
    return { ok: false, erro: explicarErro(((e as { cause?: unknown } | null)?.cause ?? e) as { code?: string; message?: string }, padrao) };
  }
}

/** Cria a cotação e devolve o id. A janela Nova cotação passa por abrirCotacao; o Ajudante usa esta. */
export async function criarCotacaoId(
  descricaoDigitada: string | null,
  contagemId: string | null,
): Promise<{ ok: true; id: string } | { ok: false; erro: string }> {
  await exigirAcesso("/cotacoes");
  const supabase = await createClient();

  const descricao =
    descricaoDigitada?.trim() ||
    `Cotação ${new Date().toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })}`;
  const contagem_id = contagemId?.trim() || null;

  const { data, error } = await supabase
    .from("cotacoes")
    .insert({ descricao, contagem_id })
    .select("id")
    .single();

  if (error || !data) return { ok: false, erro: explicarErro(error, "Não consegui criar a cotação. Tente de novo.") };
  revalidatePath("/cotacoes");
  return { ok: true, id: data.id as string };
}

/** A janela Nova cotação: cria e já deixa o prazo escolhido (null = sem prazo). */
export async function abrirCotacao(contagemId: string | null, ate: string | null): Promise<{ ok: true; id: string } | { ok: false; erro: string }> {
  if (ate && !(new Date(ate).getTime() > Date.now())) return { ok: false, erro: "Escolha um prazo que ainda não passou." };
  const r = await criarCotacaoId(null, contagemId);
  if (!r.ok || !ate) return r;
  const p = await definirPrazoCotacao(r.id, ate);
  return p.ok ? r : { ok: false, erro: `A cotação foi criada, mas sem o prazo: ${p.mensagem} Ela já está na lista.` };
}

type ItemCotacao = { produto_id: string; qtd: number };

// Gera (e mantém em sincronia) os pedidos dos itens EXCLUSIVOS da cotação —
// produtos com 1 único fornecedor, que não precisam de comparação. Assim já dá
// para enviar o pedido a esses fornecedores sem esperar as respostas dos outros.
// Gera pra TODO fornecedor que tenha item exclusivo — mesmo que ele também
// dispute outros itens na comparação: os itens disputados entram no MESMO
// pedido depois, pelo "Gerar pedidos" (que completa em vez de pular).
export async function gerarPedidosExclusivos(cotacaoId: string) {
  await exigirAcesso("/cotacoes");
  return tentar("Não deu para gerar os pedidos. Tente de novo: o que já ficou pronto não se repete.", () => fazerPedidosExclusivos(cotacaoId));
}
async function fazerPedidosExclusivos(cotacaoId: string) {
  const supabase = await createClient();
  const { data: cot } = await supabase
    .from("cotacoes")
    .select("pedidos_gerados_em")
    .eq("id", cotacaoId)
    .maybeSingle()
    .then(conferir);
  if (cot?.pedidos_gerados_em) return { ok: false as const, travada: true as const };

  const { data: itens } = await supabase
    .from("cotacao_itens")
    .select("produto_id, qtd")
    .eq("cotacao_id", cotacaoId)
    .gt("qtd", 0)
    .then(conferir);
  if (!itens || itens.length === 0) return { ok: true as const, gerados: 0, semFornecedor: [] as string[] };

  const produtoIds = itens.map((i) => i.produto_id as string);
  const qtdDe = new Map(itens.map((i) => [i.produto_id as string, Number(i.qtd)]));

  // Em páginas: uma cotação grande já passa de 1000 vínculos e o banco corta
  // em 1000 — um produto com 2 fornecedores podia parecer exclusivo.
  const vinc = await buscarTodasOuErro<{ produto_id: string; fornecedor_id: string }>((de, ate) =>
    supabase
      .from("fornecedor_produto")
      .select("produto_id, fornecedor_id")
      .in("produto_id", produtoIds)
      .order("id")
      .range(de, ate),
  );
  // Fornecedor desativado não recebe pedido (30/11/2026: salsichão e bacon
  // ligados só à Zfoods, já desativada, geraram pedido pra ela).
  const fornIds = [...new Set(vinc.map((v) => v.fornecedor_id))];
  const ativos = new Set(
    fornIds.length
      ? (
          await buscarPorLotesOuErro<{ id: string }>(fornIds, (lote) => supabase.from("fornecedores").select("id").in("id", lote).eq("ativo", true))
        ).map((f) => f.id)
      : [],
  );
  const comVinculo = new Set(vinc.map((v) => v.produto_id));
  const sups = new Map<string, string[]>();
  for (const v of vinc) {
    if (!ativos.has(v.fornecedor_id)) continue;
    const arr = sups.get(v.produto_id as string) ?? [];
    arr.push(v.fornecedor_id as string);
    sups.set(v.produto_id as string, arr);
  }

  // Itens exclusivos (1 fornecedor) agrupados por fornecedor.
  const exclDoForn = new Map<string, { produto_id: string; qtd: number }[]>();
  for (const [pid, fs] of sups) {
    if (fs.length === 1) {
      const arr = exclDoForn.get(fs[0]) ?? [];
      arr.push({ produto_id: pid, qtd: qtdDe.get(pid) ?? 0 });
      exclDoForn.set(fs[0], arr);
    }
  }

  let gerados = 0;
  for (const [forn, exItens] of exclDoForn) {
    const validos = exItens.filter((i) => i.qtd > 0);
    if (validos.length === 0) continue;

    const { data: ped } = await supabase
      .from("pedidos")
      .select("id, status, conferido_em, conf_colab_em")
      .eq("cotacao_id", cotacaoId)
      .eq("fornecedor_id", forn)
      .maybeSingle()
      .then(conferir);
    const pedidoId = (ped?.id as string | undefined) ?? (await criarPedido(supabase, cotacaoId, forn));

    // Sincroniza SÓ os itens exclusivos com as quantidades atuais (o que o
    // fornecedor ganhou na comparação, se já foi adiantado, fica como está).
    // Grava por cima, sem apagar antes: se falhar, o pedido continua inteiro.
    // Pedido que já chegou só ganha o que ainda não tinha.
    const { error } = await supabase.from("pedido_itens").upsert(
      validos.map((i) => ({ pedido_id: pedidoId, produto_id: i.produto_id, qtd: i.qtd, preco_unit: null, marca: null, avulso: false })),
      { onConflict: "pedido_id,produto_id", ignoreDuplicates: !!ped && !pedidoMexivel(ped) },
    );
    if (error) {
      if (!ped) await supabase.from("pedidos").delete().eq("id", pedidoId); // não deixa pedido vazio na lista
      conferir({ error });
    }
    gerados++;
  }

  // Produto com quantidade cuja lista só tem fornecedor desativado: avisa na tela.
  const soDesativado = produtoIds.filter((pid) => comVinculo.has(pid) && !sups.has(pid));
  let semFornecedor: string[] = [];
  if (soDesativado.length) {
    const { data: ps } = await supabase.from("produtos").select("nome").in("id", soDesativado).then(conferir);
    semFornecedor = ((ps as { nome: string }[] | null) ?? []).map((p) => p.nome).sort((a, b) => a.localeCompare(b));
  }

  revalidatePath(`/cotacoes/${cotacaoId}/pedidos`);
  revalidatePath(`/cotacoes/${cotacaoId}`);
  return { ok: true as const, gerados, semFornecedor };
}

export async function salvarCotacaoItens(
  cotacaoId: string,
  itens: ItemCotacao[],
  /** Salvamento automático enquanto digita: só o primeiro da visita guarda o
   *  backup do "Desfazer" (senão cada tecla virava um backup). */
  semBackup = false,
) {
  await exigirAcesso("/cotacoes");
  return tentar("Não deu para salvar as quantidades. Tente de novo.", () => gravarItens(cotacaoId, itens, semBackup));
}
async function gravarItens(cotacaoId: string, itens: ItemCotacao[], semBackup: boolean) {
  const supabase = await createClient();

  // Backup do estado ATUAL antes de sobrescrever (para "Desfazer").
  const { data: atuais } = semBackup
    ? { data: null }
    : await supabase
        .from("cotacao_itens")
        .select("produto_id, qtd")
        .eq("cotacao_id", cotacaoId)
        .then(conferir);
  if (atuais && atuais.length > 0) {
    await supabase
      .from("cotacao_itens_backup")
      .insert({ cotacao_id: cotacaoId, itens: atuais })
      .then(conferir);
    // Mantém só os 15 backups mais recentes por cotação (se a limpeza falhar, fica para a próxima).
    const { data: velhos } = await supabase
      .from("cotacao_itens_backup")
      .select("id")
      .eq("cotacao_id", cotacaoId)
      .order("criado_em", { ascending: false })
      .range(15, 1000);
    if (velhos && velhos.length > 0) {
      await supabase
        .from("cotacao_itens_backup")
        .delete()
        .in("id", velhos.map((v) => v.id as string));
    }
  }

  const paraGravar = itens
    .filter((i) => i.qtd > 0)
    .map((i) => ({ ...i, cotacao_id: cotacaoId }));

  if (paraGravar.length > 0) {
    await supabase
      .from("cotacao_itens")
      .upsert(paraGravar, { onConflict: "cotacao_id,produto_id" })
      .then(conferir);
  }

  const comValor = new Set(paraGravar.map((i) => i.produto_id));
  const zerados = itens
    .filter((i) => !comValor.has(i.produto_id))
    .map((i) => i.produto_id);
  if (zerados.length > 0) {
    await supabase
      .from("cotacao_itens")
      .delete()
      .eq("cotacao_id", cotacaoId)
      .in("produto_id", zerados)
      .then(conferir);
  }

  revalidatePath(`/cotacoes/${cotacaoId}`);
  return { ok: true as const, gravados: paraGravar.length };
}

// Desfaz o último salvamento: restaura as quantidades do backup mais recente.
export async function reverterCotacao(cotacaoId: string) {
  await exigirAcesso("/cotacoes");
  return tentar("Não deu para desfazer. Tente de novo.", () => voltarItens(cotacaoId));
}
async function voltarItens(cotacaoId: string) {
  const supabase = await createClient();
  const { data: bkp } = await supabase
    .from("cotacao_itens_backup")
    .select("id, itens")
    .eq("cotacao_id", cotacaoId)
    .order("criado_em", { ascending: false })
    .limit(1)
    .maybeSingle()
    .then(conferir);
  if (!bkp) return { ok: false as const, vazio: true as const };

  const itens = ((bkp.itens as { produto_id: string; qtd: number }[]) ?? []).filter(
    (i) => Number(i.qtd) > 0,
  );
  // Primeiro grava as quantidades de antes, depois tira o que sobrou: se falhar no
  // meio, a cotação não fica vazia.
  if (itens.length > 0) {
    await supabase
      .from("cotacao_itens")
      .upsert(itens.map((i) => ({ cotacao_id: cotacaoId, produto_id: i.produto_id, qtd: i.qtd })), { onConflict: "cotacao_id,produto_id" })
      .then(conferir);
  }
  const ficam = new Set(itens.map((i) => i.produto_id));
  const { data: agora } = await supabase.from("cotacao_itens").select("produto_id").eq("cotacao_id", cotacaoId).then(conferir);
  const saem = (agora ?? []).map((i) => i.produto_id as string).filter((id) => !ficam.has(id));
  if (saem.length > 0) await supabase.from("cotacao_itens").delete().eq("cotacao_id", cotacaoId).in("produto_id", saem).then(conferir);
  // Consome o backup usado (para o próximo "desfazer" ir mais para trás).
  await supabase.from("cotacao_itens_backup").delete().eq("id", bkp.id as string).then(conferir);

  revalidatePath(`/cotacoes/${cotacaoId}`);
  return { ok: true as const, restaurados: itens.length };
}

// Convida um fornecedor para a cotação (cria o link/token se ainda não existe).
export async function convidarFornecedor(
  cotacaoId: string,
  fornecedorId: string,
) {
  await exigirAcesso("/cotacoes");
  const supabase = await createClient();

  const { error } = await supabase.from("cotacao_fornecedores").insert({
    cotacao_id: cotacaoId,
    fornecedor_id: fornecedorId,
    token: randomUUID().replace(/-/g, ""),
  });
  // 23505 = já estava convidado (outro aparelho convidou antes): fica o link que já existe.
  if (error && error.code !== "23505") return { ok: false as const, erro: explicarErro(error, "Não deu para convidar. Tente de novo.") };
  revalidatePath(`/cotacoes/${cotacaoId}/fornecedores`);
  return { ok: true as const };
}

// Convida vários fornecedores de uma vez (cria o link de quem ainda não tem).
export async function convidarVarios(cotacaoId: string, fornecedorIds: string[]) {
  await exigirAcesso("/cotacoes");
  const supabase = await createClient();
  if (fornecedorIds.length === 0) return { ok: true as const };

  // Quem já estava convidado fica com o link que tem (ignoreDuplicates).
  const { error } = await supabase.from("cotacao_fornecedores").upsert(
    fornecedorIds.map((fornecedor_id) => ({ cotacao_id: cotacaoId, fornecedor_id, token: randomUUID().replace(/-/g, "") })),
    { onConflict: "cotacao_id,fornecedor_id", ignoreDuplicates: true },
  );
  if (error) return { ok: false as const, erro: explicarErro(error, "Não deu para convidar. Tente de novo.") };
  revalidatePath(`/cotacoes/${cotacaoId}/fornecedores`);
  return { ok: true as const };
}

export type RespostaFornecedor = {
  itens: { nome: string; unidade: string; qtd: number; preco: number | null; temNao: boolean; detalhe: string; outras: { marca: string; preco: number | null }[] }[];
  entrega: string | null; minimo: number | null; condicao: string | null; observacao: string | null; oferta: string | null;
};
/** "Ver a resposta": o que este fornecedor preencheu no link, só para ler. */
export async function respostaDoFornecedor(cotacaoId: string, fornecedorId: string): Promise<{ ok: true; resposta: RespostaFornecedor } | { ok: false; erro: string }> {
  await exigirAcesso("/cotacoes");
  const supabase = await createClient();
  const [f, precos, outras, itens] = await Promise.all([
    supabase.from("cotacao_fornecedores").select("prazo_entrega, pedido_minimo, condicao_pagamento, observacao, promocao_texto").eq("cotacao_id", cotacaoId).eq("fornecedor_id", fornecedorId).maybeSingle(),
    supabase.from("cotacao_precos").select("produto_id, preco_unit, disponivel, embalagem, tamanho_embalagem, observacao, produtos(nome, unidade)").eq("cotacao_id", cotacaoId).eq("fornecedor_id", fornecedorId),
    supabase.from("cotacao_ofertas_extra").select("produto_id, marca, preco_unit").eq("cotacao_id", cotacaoId).eq("fornecedor_id", fornecedorId),
    supabase.from("cotacao_itens").select("produto_id, qtd").eq("cotacao_id", cotacaoId),
  ]);
  const erro = f.error ?? precos.error ?? outras.error ?? itens.error;
  if (erro || !f.data) return { ok: false, erro: explicarErro(erro, "Não deu para abrir a resposta. Tente de novo.") };
  const qtd = new Map((itens.data ?? []).map((i) => [i.produto_id as string, Number(i.qtd)]));
  type Preco = { produto_id: string; preco_unit: number | null; disponivel: boolean; embalagem: string | null; tamanho_embalagem: string | null; observacao: string | null; produtos: { nome: string; unidade: string } | null };
  return {
    ok: true,
    resposta: {
      itens: ((precos.data ?? []) as unknown as Preco[]).map((p) => ({
        nome: p.produtos?.nome ?? "Produto", unidade: p.produtos?.unidade ?? "", qtd: qtd.get(p.produto_id) ?? 0, preco: p.preco_unit == null ? null : Number(p.preco_unit), temNao: p.disponivel === false,
        detalhe: [p.embalagem, p.tamanho_embalagem, p.observacao].filter(Boolean).join(", "),
        outras: (outras.data ?? []).filter((o) => o.produto_id === p.produto_id).map((o) => ({ marca: (o.marca as string) || "Outra marca", preco: o.preco_unit == null ? null : Number(o.preco_unit) })),
      })).sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR")),
      entrega: f.data.prazo_entrega ?? null, minimo: f.data.pedido_minimo == null ? null : Number(f.data.pedido_minimo), condicao: f.data.condicao_pagamento ?? null, observacao: f.data.observacao ?? null, oferta: f.data.promocao_texto ?? null,
    },
  };
}

export async function removerFornecedor(
  cotacaoId: string,
  fornecedorId: string,
) {
  await exigirAcesso("/cotacoes");
  const supabase = await createClient();
  return tentar("Não deu para tirar da cotação. Tente de novo.", async () => {
    await supabase
      .from("cotacao_precos")
      .delete()
      .eq("cotacao_id", cotacaoId)
      .eq("fornecedor_id", fornecedorId)
      .then(conferir);
    await supabase
      .from("cotacao_fornecedores")
      .delete()
      .eq("cotacao_id", cotacaoId)
      .eq("fornecedor_id", fornecedorId)
      .then(conferir);
    revalidatePath(`/cotacoes/${cotacaoId}/fornecedores`);
    return { ok: true as const };
  });
}

type Escolha = {
  fornecedor_id: string;
  produto_id: string;
  qtd: number;
  preco_unit: number | null;
  marca?: string | null;
};

type Supa = Awaited<ReturnType<typeof createClient>>;

// Pedido ainda não chegou nem foi conferido: dá pra mexer nos itens.
const pedidoMexivel = (p: { status?: string | null; conferido_em?: string | null; conf_colab_em?: string | null }) =>
  (p.status ?? "rascunho") === "rascunho" && !p.conferido_em && !p.conf_colab_em;

async function criarPedido(supabase: Supa, cotacaoId: string, fornecedorId: string): Promise<string> {
  const { data } = await supabase.from("pedidos").insert({ cotacao_id: cotacaoId, fornecedor_id: fornecedorId }).select("id").single().then(conferir);
  return (data as { id: string }).id;
}

// Deixa o pedido igual ao que está escolhido pra esse fornecedor na comparação:
// entra o que falta, sai o que foi pra outro (ou desmarcado), e quantidade,
// preço e marca seguem a escolha. Ex.: a Costela Janela foi pro pedido do MC
// como exclusiva; quando a SOS também passou a vender, ela tem que sair dele.
// Item colocado à mão no pedido (avulso, 0363) não está na comparação e fica.
async function sincronizarPedido(supabase: Supa, pedidoId: string, itens: Escolha[]) {
  const { data: atuais } = await supabase
    .from("pedido_itens")
    .select("id, produto_id, qtd, preco_unit, marca, avulso")
    .eq("pedido_id", pedidoId)
    .then(conferir);
  const linhas: ItemAtual[] = ((atuais as { id: string; produto_id: string; qtd: number; preco_unit: number | null; marca: string | null; avulso: boolean | null }[] | null) ?? [])
    .map((a) => ({ id: a.id, produto_id: a.produto_id, qtd: Number(a.qtd), preco_unit: a.preco_unit != null ? Number(a.preco_unit) : null, marca: a.marca ?? null, avulso: a.avulso === true }));
  const plano = planoDeSincronia(linhas, itens);
  for (const m of plano.mudar) {
    await supabase.from("pedido_itens").update({ qtd: m.qtd, preco_unit: m.preco_unit, marca: m.marca }).eq("id", m.id).then(conferir);
  }
  if (plano.novos.length > 0) {
    await supabase.from("pedido_itens").insert(
      plano.novos.map((i) => ({ pedido_id: pedidoId, produto_id: i.produto_id, qtd: i.qtd, preco_unit: i.preco_unit, marca: i.marca ?? null })),
    ).then(conferir);
  }
  if (plano.sair.length > 0) await supabase.from("pedido_itens").delete().in("id", plano.sair).then(conferir);
  return { entraram: plano.novos.length, sairam: plano.sair.length, mudaram: plano.mudar.length, restam: plano.restam, aMao: plano.aMao };
}

// Gera os pedidos de compra a partir das escolhas (agrupadas por fornecedor).
export async function gerarPedidos(cotacaoId: string, escolhas: Escolha[]) {
  await exigirAcesso("/cotacoes");
  return tentar("Não deu para gerar todos os pedidos. Toque em Gerar pedidos de novo: o que já ficou pronto não se repete.", () => fazerPedidos(cotacaoId, escolhas));
}
async function fazerPedidos(cotacaoId: string, escolhas: Escolha[]) {
  const supabase = await createClient();

  // TRAVA: se esta cotação já gerou pedidos, NÃO regenera (senão apagaria os
  // pedidos e conferências antigos). Para pedir o que faltou, abra nova cotação.
  const { data: cot } = await supabase
    .from("cotacoes")
    .select("pedidos_gerados_em")
    .eq("id", cotacaoId)
    .maybeSingle()
    .then(conferir);
  if (cot?.pedidos_gerados_em) {
    return { ok: false as const, travada: true as const };
  }

  const porForn = new Map<string, Escolha[]>();
  for (const e of escolhas) {
    if (!e.fornecedor_id) continue;
    const arr = porForn.get(e.fornecedor_id) ?? [];
    arr.push(e);
    porForn.set(e.fornecedor_id, arr);
  }

  // Fornecedores que já têm pedido nesta cotação (exclusivos gerados antes ou
  // pedido adiantado): o pedido fica igual à escolha final (entra o que falta,
  // sai o que foi pra outro fornecedor). Pedido que já chegou só ganha o novo.
  const { data: jaTem } = await supabase
    .from("pedidos")
    .select("id, fornecedor_id, status, conferido_em, conf_colab_em, pedido_itens(produto_id)")
    .eq("cotacao_id", cotacaoId)
    .then(conferir);
  const pedidoDe = new Map<string, { id: string; produtos: Set<string> }>();
  type PedExist = { id: string; fornecedor_id: string; status: string | null; conferido_em: string | null; conf_colab_em: string | null; pedido_itens: { produto_id: string }[] | null };
  for (const p of (jaTem as unknown as PedExist[]) ?? []) {
    if (pedidoMexivel(p)) {
      const r = await sincronizarPedido(supabase, p.id, porForn.get(p.fornecedor_id) ?? []);
      porForn.delete(p.fornecedor_id);
      if (r.restam === 0) await supabase.from("pedidos").delete().eq("id", p.id).then(conferir);
      continue;
    }
    pedidoDe.set(p.fornecedor_id, { id: p.id, produtos: new Set((p.pedido_itens ?? []).map((x) => x.produto_id)) });
  }

  for (const [fornId, itens] of porForn) {
    const existente = pedidoDe.get(fornId);
    const novos = itens.filter((i) => !existente?.produtos.has(i.produto_id));
    if (novos.length === 0) continue;
    const pedidoId = existente?.id ?? (await criarPedido(supabase, cotacaoId, fornId));
    await supabase.from("pedido_itens").insert(
      novos.map((i) => ({
        pedido_id: pedidoId,
        produto_id: i.produto_id,
        qtd: i.qtd,
        preco_unit: i.preco_unit,
        marca: i.marca ?? null,
      })),
    ).then(conferir);
  }

  // Trava a cotação: pedidos gerados, não pode regenerar por cima.
  await supabase
    .from("cotacoes")
    .update({ pedidos_gerados_em: new Date().toISOString(), status: "fechada" })
    .eq("id", cotacaoId)
    .then(conferir);

  revalidatePath(`/cotacoes/${cotacaoId}/pedidos`);
  revalidatePath(`/cotacoes/${cotacaoId}/comparar`);
  return { ok: true as const };
}

// Adianta o pedido de UM fornecedor (sem travar a cotação nem esperar os outros).
export async function adiantarPedidoFornecedor(
  cotacaoId: string,
  fornecedorId: string,
  escolhas: Escolha[],
) {
  await exigirAcesso("/cotacoes");
  return tentar("Não deu para fazer o pedido. Tente de novo.", () => fazerPedidoDe(cotacaoId, fornecedorId, escolhas));
}
async function fazerPedidoDe(cotacaoId: string, fornecedorId: string, escolhas: Escolha[]) {
  const supabase = await createClient();
  const { data: cot } = await supabase
    .from("cotacoes")
    .select("pedidos_gerados_em")
    .eq("id", cotacaoId)
    .maybeSingle()
    .then(conferir);
  if (cot?.pedidos_gerados_em) return { ok: false as const, travada: true as const };

  const itens = escolhas.filter((e) => e.fornecedor_id === fornecedorId && e.qtd > 0);

  // Já existe pedido desse fornecedor (exclusivos gerados antes ou adiantado)?
  // Fica igual ao que está escolhido agora: completa, tira e atualiza.
  const { data: existe } = await supabase
    .from("pedidos")
    .select("id, status, conferido_em, conf_colab_em")
    .eq("cotacao_id", cotacaoId)
    .eq("fornecedor_id", fornecedorId)
    .maybeSingle()
    .then(conferir);
  const fim = () => {
    revalidatePath(`/cotacoes/${cotacaoId}/pedidos`);
    revalidatePath(`/cotacoes/${cotacaoId}/comparar`);
  };
  if (existe) {
    if (!pedidoMexivel(existe)) return { ok: false as const, chegou: true as const };
    const r = await sincronizarPedido(supabase, existe.id as string, itens);
    if (r.restam === 0) {
      await supabase.from("pedidos").delete().eq("id", existe.id as string).then(conferir);
      fim();
      return { ok: true as const, apagado: true as const, ...r };
    }
    if (r.entraram + r.sairam + r.mudaram === 0) return { ok: false as const, jaGerado: true as const };
    fim();
    return { ok: true as const, apagado: false as const, ...r };
  }

  if (itens.length === 0) return { ok: false as const, semItens: true as const };
  const pedidoId = await criarPedido(supabase, cotacaoId, fornecedorId);
  try {
    await sincronizarPedido(supabase, pedidoId, itens);
  } catch (e) {
    await supabase.from("pedidos").delete().eq("id", pedidoId); // não deixa pedido vazio na lista
    throw e;
  }

  fim();
  return { ok: true as const, apagado: false as const, entraram: itens.length, sairam: 0, mudaram: 0, restam: itens.length };
}

// Cria uma NOVA cotação só com os itens que ainda não foram pedidos na atual.
export async function novaCotacaoDosFaltantes(cotacaoId: string) {
  await exigirAcesso("/cotacoes");
  const r = await tentar("Não deu para abrir a cotação nova. Tente de novo.", () => copiarFaltantes(cotacaoId));
  if (r.ok) redirect(`/cotacoes/${r.id}`);
  return r;
}
async function copiarFaltantes(cotacaoId: string) {
  const supabase = await createClient();

  const [{ data: itens }, { data: peds }] = await Promise.all([
    supabase.from("cotacao_itens").select("produto_id, qtd").eq("cotacao_id", cotacaoId).then(conferir),
    supabase.from("pedidos").select("id").eq("cotacao_id", cotacaoId).then(conferir),
  ]);
  const pedIds = (peds ?? []).map((p) => p.id);
  const jaPedido = new Set<string>();
  if (pedIds.length) {
    const { data: pit } = await supabase
      .from("pedido_itens")
      .select("produto_id")
      .in("pedido_id", pedIds)
      .then(conferir);
    for (const x of pit ?? []) jaPedido.add(x.produto_id);
  }
  const faltantes = (itens ?? []).filter((i) => !jaPedido.has(i.produto_id));
  if (faltantes.length === 0) return { ok: false as const, erro: "Todos os itens desta cotação já foram pedidos." };

  const { data: orig } = await supabase
    .from("cotacoes")
    .select("descricao, contagem_id")
    .eq("id", cotacaoId)
    .maybeSingle()
    .then(conferir);
  const { data: nova } = await supabase
    .from("cotacoes")
    .insert({
      descricao: `${orig?.descricao ?? "Cotação"} — faltantes`,
      contagem_id: orig?.contagem_id ?? null,
    })
    .select("id")
    .single()
    .then(conferir);
  const id = (nova as { id: string }).id;
  const { error } = await supabase
    .from("cotacao_itens")
    .insert(faltantes.map((f) => ({ cotacao_id: id, produto_id: f.produto_id, qtd: f.qtd })));
  if (error) {
    await supabase.from("cotacoes").delete().eq("id", id); // não deixa uma cotação vazia na lista
    conferir({ error });
  }
  return { ok: true as const, id };
}

export async function fecharCotacao(formData: FormData) {
  await exigirAcesso("/cotacoes");
  const supabase = await createClient();
  const id = formData.get("id") as string;
  const { error } = await supabase.from("cotacoes").update({ status: "fechada" }).eq("id", id);
  if (error) return { ok: false as const, erro: explicarErro(error, "Não deu para fechar a cotação. Tente de novo.") };
  revalidatePath(`/cotacoes/${id}`);
  revalidatePath("/cotacoes");
  return { ok: true as const };
}

async function reabrirCotacao(supabase: Supa, id: string) {
  // Reabrir também solta a trava de "já gerei os pedidos".
  //
  // O carimbo `pedidos_gerados_em` existe pra ninguém gerar duas vezes e
  // duplicar pedido. Mas ele ficava pra sempre: quem reabria a cotação pra
  // refazer (porque ninguém respondeu, por exemplo) esbarrava numa mensagem
  // dizendo que a cotação "já pode estar fechada" — e ela estava aberta.
  //
  // Só solto a trava se NÃO houver pedido nenhum. Com pedido, soltar deixaria
  // gerar por cima e duplicar, que é exatamente o que o carimbo evita.
  const { count } = await supabase
    .from("pedidos")
    .select("id", { count: "exact", head: true })
    .eq("cotacao_id", id)
    .then(conferir);

  await supabase
    .from("cotacoes")
    .update({ status: "aberta", ...(count === 0 ? { pedidos_gerados_em: null } : {}) })
    .eq("id", id)
    .then(conferir);
  // Prazo vencido fecharia de novo na hora: reabrir sem dizer até quando = sem prazo.
  await supabase.from("cotacoes").update({ respostas_ate: null }).eq("id", id).lte("respostas_ate", new Date().toISOString()).then(conferir);
}

// Prazo pra responder (migration 0247). `ate` null = sem prazo. Prazo no
// futuro numa cotação fechada = reabrir por mais tempo.
export async function definirPrazoCotacao(id: string, ate: string | null) {
  await exigirAcesso("/cotacoes");
  const supabase = await createClient();
  const quando = ate ? new Date(ate) : null;
  if (quando && !(quando.getTime() > Date.now())) return { ok: false as const, mensagem: "Escolha um horário que ainda não passou." };
  const { data: c, error: naoLeu } = await supabase.from("cotacoes").select("status").eq("id", id).maybeSingle();
  if (naoLeu) return { ok: false as const, mensagem: explicarErro(naoLeu) };
  if (!c) return { ok: false as const, mensagem: "Cotação não encontrada." };
  const { error } = await supabase.from("cotacoes").update({ respostas_ate: quando ? quando.toISOString() : null }).eq("id", id);
  if (error) return { ok: false as const, mensagem: explicarErro(error) };
  if (c.status === "fechada") {
    const r = await tentar("Tente de novo.", async () => { await reabrirCotacao(supabase, id); return { ok: true as const }; });
    if (!r.ok) return { ok: false as const, mensagem: `O prazo novo ficou gravado, mas a cotação continua fechada. ${r.erro}` };
  }
  revalidatePath(`/cotacoes/${id}`);
  revalidatePath(`/cotacoes/${id}/fornecedores`);
  revalidatePath("/cotacoes");
  return { ok: true as const };
}

// Prazo padrão (horas a partir do primeiro envio do link); null = sem prazo.
export async function salvarPrazoPadraoCotacao(horas: number | null) {
  await exigirAcesso("/cotacoes");
  const supabase = await createClient();
  const h = horas && horas > 0 ? Math.min(720, Math.round(horas)) : null;
  const { error } = await supabase.from("wpp_config").update({ cotacao_prazo_horas: h }).not("empresa_id", "is", null);
  return error ? { ok: false as const } : { ok: true as const };
}

export async function excluirCotacao(formData: FormData) {
  await exigirAcesso("/cotacoes");
  const supabase = await createClient();
  const id = formData.get("id") as string;
  const { error } = await supabase.from("cotacoes").delete().eq("id", id);
  if (error) return { ok: false as const, erro: explicarErro(error, "Não deu para excluir a cotação. Tente de novo.") };
  revalidatePath("/cotacoes");
  return { ok: true as const };
}

// Tela Comparar: o que foi escolhido (fornecedor por item, oferta, quantidade,
// divisão, conferidos) fica no sistema, pra continuar em outro PC (migration
// 0241). Antes ficava só no navegador. A tela chama isto sozinha ao mexer.
export type EstadoComparacao = {
  conf?: string[];
  sel?: Record<string, string>;
  of?: Record<string, string>;
  qtd?: Record<string, number>;
  div?: Record<string, Record<string, number>>;
  dividindo?: string[];
};
export async function salvarComparacao(cotacaoId: string, estado: EstadoComparacao) {
  await exigirAcesso("/cotacoes");
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { ok: false as const };
  const { error } = await supabase
    .from("cotacao_comparacao")
    .upsert({ cotacao_id: cotacaoId, estado, atualizado_em: new Date().toISOString(), atualizado_por: user.id }, { onConflict: "cotacao_id" });
  return error ? { ok: false as const } : { ok: true as const };
}

// "Enviado" do WhatsApp na tela de fornecedores da cotação (migration 0242):
// fica no sistema, não mais só no navegador.
export async function marcarEnviadoCotacao(cotacaoId: string, fornecedorIds: string[]) {
  await exigirAcesso("/cotacoes");
  if (fornecedorIds.length === 0) return { ok: true as const };
  const supabase = await createClient();
  const { error } = await supabase
    .from("cotacao_fornecedores")
    .update({ enviado_em: new Date().toISOString() })
    .eq("cotacao_id", cotacaoId)
    .in("fornecedor_id", fornecedorIds)
    .is("enviado_em", null);
  if (!error) {
    const [{ data: c }, { data: cfg }] = await Promise.all([
      supabase.from("cotacoes").select("status, respostas_ate").eq("id", cotacaoId).maybeSingle(),
      supabase.from("wpp_config").select("cotacao_prazo_horas").maybeSingle(),
    ]);
    const horas = Number((cfg as { cotacao_prazo_horas?: number | null } | null)?.cotacao_prazo_horas ?? 0);
    if (c && c.status === "aberta" && !c.respostas_ate && horas > 0) {
      await supabase.from("cotacoes").update({ respostas_ate: prazoPadraoDesde(horas) }).eq("id", cotacaoId).is("respostas_ate", null);
    }
  }
  return error ? { ok: false as const } : { ok: true as const };
}
// Pedido enviado ao fornecedor pelo WhatsApp (migration 0334): grava quando
// e quem. Apertar de novo atualiza a hora (reenviou).
export async function marcarPedidoEnviado(pedidoId: string) {
  await exigirAcesso("/cotacoes");
  const supabase = await createClient();
  const perfil = await perfilDaSessao();
  const { data, error } = await supabase
    .from("pedidos")
    .update({ enviado_em: new Date().toISOString(), enviado_por: perfil?.nome ?? null })
    .eq("id", pedidoId)
    .select("cotacao_id")
    .maybeSingle();
  if (error) return { ok: false as const, erro: explicarErro(error, "Não consegui marcar como enviado. Tente de novo.") };
  const cot = (data as { cotacao_id: string | null } | null)?.cotacao_id;
  if (cot) revalidatePath(`/cotacoes/${cot}/pedidos`);
  return { ok: true as const };
}

export async function desmarcarPedidoEnviado(pedidoId: string) {
  await exigirAcesso("/cotacoes");
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("pedidos")
    .update({ enviado_em: null, enviado_por: null })
    .eq("id", pedidoId)
    .select("cotacao_id")
    .maybeSingle();
  if (error) return { ok: false as const, erro: explicarErro(error, "Não consegui desmarcar. Tente de novo.") };
  const cot = (data as { cotacao_id: string | null } | null)?.cotacao_id;
  if (cot) revalidatePath(`/cotacoes/${cot}/pedidos`);
  return { ok: true as const };
}

export async function limparEnviadosCotacao(cotacaoId: string) {
  await exigirAcesso("/cotacoes");
  const supabase = await createClient();
  const { error } = await supabase.from("cotacao_fornecedores").update({ enviado_em: null }).eq("cotacao_id", cotacaoId);
  return error ? { ok: false as const, erro: explicarErro(error, "Não deu para marcar como não mandados. Tente de novo.") } : { ok: true as const };
}

// Texto da mensagem do WhatsApp da cotação (vale pra todas, em qualquer PC).
export async function salvarMsgCotacao(texto: string) {
  await exigirAcesso("/cotacoes");
  const supabase = await createClient();
  const { error } = await supabase
    .from("wpp_config")
    .update({ msg_cotacao: (texto || "").slice(0, 2000) })
    .not("empresa_id", "is", null);
  return error ? { ok: false as const } : { ok: true as const };
}

// ── Mexer no pedido já gerado (pedido do Rafael, 23/11/2026) ─────────────────
// Na tela "Pedidos" da cotação dá pra corrigir a quantidade, tirar um item ou
// excluir o pedido inteiro, enquanto ele não chegou nem foi conferido.
// Quantidade e item tirado também mudam a COTAÇÃO: senão "Gerar pedidos
// exclusivos" / "Gerar pedidos" leriam a cotação de novo e desfariam a correção.

async function pedidoDoItem(supabase: Supa, itemId: string) {
  const { data } = await supabase
    .from("pedido_itens")
    .select("id, produto_id, avulso, pedidos!inner(id, cotacao_id, status, conferido_em, conf_colab_em)")
    .eq("id", itemId)
    .maybeSingle();
  type P = { id: string; cotacao_id: string | null; status: string | null; conferido_em: string | null; conf_colab_em: string | null };
  const r = data as unknown as { id: string; produto_id: string; avulso: boolean | null; pedidos: P | P[] } | null;
  if (!r) return null;
  const p = Array.isArray(r.pedidos) ? r.pedidos[0] : r.pedidos;
  return p ? { itemId: r.id, produtoId: r.produto_id, avulso: r.avulso === true, pedido: p } : null;
}

const JA_CHEGOU = "Esse pedido já chegou ou foi conferido: corrija na Conferência.";

export async function alterarQtdItemPedido(itemId: string, qtd: number) {
  await exigirAcesso("/cotacoes");
  if (!Number.isFinite(qtd) || qtd <= 0) return { ok: false as const, erro: "A quantidade tem que ser maior que zero. Pra tirar o item, use o ✕." };
  const supabase = await createClient();
  const x = await pedidoDoItem(supabase, itemId);
  if (!x) return { ok: false as const, erro: "Item não encontrado. Atualize a tela." };
  if (!pedidoMexivel(x.pedido)) return { ok: false as const, erro: JA_CHEGOU };
  const q = Math.round(qtd * 1000) / 1000;
  // A cotação muda antes do pedido: se uma das duas falhar, a tela avisa e tentar de
  // novo acerta as duas. Item colocado à mão não veio da cotação, mora só no pedido.
  if (x.pedido.cotacao_id && !x.avulso) {
    const { error } = await supabase.from("cotacao_itens").update({ qtd: q }).eq("cotacao_id", x.pedido.cotacao_id).eq("produto_id", x.produtoId);
    if (error) return { ok: false as const, erro: explicarErro(error) };
  }
  const { error } = await supabase.from("pedido_itens").update({ qtd: q }).eq("id", itemId);
  if (error) return { ok: false as const, erro: explicarErro(error) };
  if (x.pedido.cotacao_id) {
    revalidatePath(`/cotacoes/${x.pedido.cotacao_id}`);
    revalidatePath(`/cotacoes/${x.pedido.cotacao_id}/pedidos`);
  }
  return { ok: true as const };
}

export async function tirarItemPedido(itemId: string) {
  await exigirAcesso("/cotacoes");
  const supabase = await createClient();
  const x = await pedidoDoItem(supabase, itemId);
  if (!x) return { ok: false as const, erro: "Item não encontrado. Atualize a tela." };
  if (!pedidoMexivel(x.pedido)) return { ok: false as const, erro: JA_CHEGOU };
  // Item colocado à mão sai só do pedido (o mesmo produto pode estar na cotação com outro fornecedor).
  if (x.pedido.cotacao_id && !x.avulso) {
    const { error } = await supabase.from("cotacao_itens").delete().eq("cotacao_id", x.pedido.cotacao_id).eq("produto_id", x.produtoId);
    if (error) return { ok: false as const, erro: explicarErro(error) };
  }
  const { error } = await supabase.from("pedido_itens").delete().eq("id", itemId);
  if (error) return { ok: false as const, erro: explicarErro(error) };
  // Pedido que ficou sem nenhum item some. Só com a certeza do zero: contagem que
  // falhou não é zero, e apagar aqui levaria o pedido inteiro.
  const { count, error: naoContou } = await supabase.from("pedido_itens").select("id", { count: "exact", head: true }).eq("pedido_id", x.pedido.id);
  const vazio = !naoContou && count === 0;
  if (vazio) {
    const { error: naoSumiu } = await supabase.from("pedidos").delete().eq("id", x.pedido.id);
    if (naoSumiu) return { ok: false as const, erro: "O item saiu, mas o pedido ficou vazio na lista. Use Excluir o pedido." };
  }
  if (x.pedido.cotacao_id) {
    revalidatePath(`/cotacoes/${x.pedido.cotacao_id}`);
    revalidatePath(`/cotacoes/${x.pedido.cotacao_id}/pedidos`);
  }
  return { ok: true as const, pedidoSumiu: vazio };
}

// ── Colocar mais um produto no pedido (pedido do Rafael, 14/12/2026) ────────
// Lembrou de mais uma coisa pra comprar daquele fornecedor: entra direto no
// pedido, sem preço (compra direta), marcado como avulso para "Gerar pedidos"
// não tirar. A busca é sempre no banco.

async function pedidoPorId(supabase: Supa, pedidoId: string) {
  const { data } = await supabase.from("pedidos").select("id, cotacao_id, status, conferido_em, conf_colab_em").eq("id", pedidoId).maybeSingle();
  return data as { id: string; cotacao_id: string | null; status: string | null; conferido_em: string | null; conf_colab_em: string | null } | null;
}

export type ProdutoParaPedido = { id: string; nome: string; unidade: string; noPedido: boolean; naCotacao: boolean };

export async function buscarProdutosParaPedido(pedidoId: string, q: string): Promise<ProdutoParaPedido[]> {
  await exigirAcesso("/cotacoes");
  const t = String(q ?? "").trim().replace(/[%_,()]/g, " ").slice(0, 60);
  if (t.length < 2) return [];
  const supabase = await createClient();
  const ped = await pedidoPorId(supabase, pedidoId);
  if (!ped) return [];
  const { data } = await supabase.from("produtos").select("id, nome, unidade").eq("ativo", true).is("mesclado_em", null).ilike("nome", `%${t}%`).order("nome").limit(20).then(conferir);
  const achados = (data as { id: string; nome: string; unidade: string | null }[] | null) ?? [];
  if (achados.length === 0) return [];
  const ids = achados.map((p) => p.id);
  const [{ data: noPed }, { data: naCot }] = await Promise.all([
    supabase.from("pedido_itens").select("produto_id").eq("pedido_id", pedidoId).in("produto_id", ids).then(conferir),
    ped.cotacao_id
      ? supabase.from("cotacao_itens").select("produto_id").eq("cotacao_id", ped.cotacao_id).gt("qtd", 0).in("produto_id", ids).then(conferir)
      : Promise.resolve({ data: [] as { produto_id: string }[] }),
  ]);
  const noPedido = new Set(((noPed as { produto_id: string }[] | null) ?? []).map((x) => x.produto_id));
  const naCotacao = new Set(((naCot as { produto_id: string }[] | null) ?? []).map((x) => x.produto_id));
  return achados.map((p) => ({ id: p.id, nome: p.nome, unidade: p.unidade ?? "un", noPedido: noPedido.has(p.id), naCotacao: naCotacao.has(p.id) && !noPedido.has(p.id) }));
}

export async function adicionarItemPedido(pedidoId: string, produtoId: string, qtd: number) {
  await exigirAcesso("/cotacoes");
  if (!Number.isFinite(qtd) || qtd <= 0) return { ok: false as const, erro: "Digite a quantidade (maior que zero)." };
  const supabase = await createClient();
  const ped = await pedidoPorId(supabase, pedidoId);
  if (!ped) return { ok: false as const, erro: "Pedido não encontrado. Atualize a tela." };
  if (!pedidoMexivel(ped)) return { ok: false as const, erro: JA_CHEGOU };
  const { data: prod } = await supabase.from("produtos").select("id, ativo, mesclado_em").eq("id", produtoId).maybeSingle();
  const p = prod as { id: string; ativo: boolean | null; mesclado_em: string | null } | null;
  if (!p || p.ativo === false || p.mesclado_em) return { ok: false as const, erro: "Esse produto não está mais ativo. Busque de novo." };
  const JA_TEM = "Esse produto já está no pedido. Mude a quantidade na linha dele.";
  const { data: ja } = await supabase.from("pedido_itens").select("id").eq("pedido_id", pedidoId).eq("produto_id", produtoId).limit(1).maybeSingle();
  if (ja) return { ok: false as const, erro: JA_TEM };
  const { error } = await supabase.from("pedido_itens").insert({ pedido_id: pedidoId, produto_id: produtoId, qtd: Math.round(qtd * 1000) / 1000, preco_unit: null, avulso: true });
  if (error) return { ok: false as const, erro: error.code === "23505" ? JA_TEM : explicarErro(error, "Não consegui colocar o produto no pedido. Tente de novo.") };
  if (ped.cotacao_id) revalidatePath(`/cotacoes/${ped.cotacao_id}/pedidos`);
  return { ok: true as const };
}

/** Exclui o pedido inteiro. Os itens continuam na cotação. */
export async function excluirPedidoDaCotacao(pedidoId: string) {
  await exigirAcesso("/cotacoes");
  const supabase = await createClient();
  const { data } = await supabase
    .from("pedidos")
    .select("id, cotacao_id, status, conferido_em, conf_colab_em")
    .eq("id", pedidoId)
    .maybeSingle();
  const p = data as { id: string; cotacao_id: string | null; status: string | null; conferido_em: string | null; conf_colab_em: string | null } | null;
  if (!p) return { ok: false as const, erro: "Pedido não encontrado. Atualize a tela." };
  if (!pedidoMexivel(p)) return { ok: false as const, erro: JA_CHEGOU };
  const { data: nota, error: naoLeu } = await supabase.from("notas_fiscais").select("id").eq("pedido_id", pedidoId).limit(1).maybeSingle();
  if (naoLeu) return { ok: false as const, erro: explicarErro(naoLeu, "Não consegui conferir se o pedido tem nota. Tente de novo.") };
  if (nota) return { ok: false as const, erro: "Esse pedido está ligado a uma nota. Tire a nota do pedido antes de excluir." };
  const { error } = await supabase.from("pedidos").delete().eq("id", pedidoId);
  if (error) return { ok: false as const, erro: explicarErro(error, "Não consegui excluir o pedido. Tente de novo.") };
  if (p.cotacao_id) {
    revalidatePath(`/cotacoes/${p.cotacao_id}`);
    revalidatePath(`/cotacoes/${p.cotacao_id}/pedidos`);
    revalidatePath(`/cotacoes/${p.cotacao_id}/comparar`);
  }
  return { ok: true as const };
}

// Estoque ideal mudado direto na tela da cotação (pedido do Rafael,
// 14/12/2026): vale pro produto, não só pra esta cotação. Recebe um ou vários
// (o "Aumentar os ideais baixos" manda todos de uma vez).
export async function salvarIdeaisNaCotacao(lista: { produtoId: string; ideal: number }[]) {
  await exigirAcesso("/cotacoes");
  const validos = (lista ?? []).filter((x) => x && typeof x.produtoId === "string" && Number.isFinite(Number(x.ideal)) && Number(x.ideal) >= 0);
  if (validos.length === 0) return { ok: false as const, mensagem: "Digite um número (0 ou mais)." };
  if (validos.length > 500) return { ok: false as const, mensagem: "Muitos produtos de uma vez." };
  const supabase = await createClient();
  for (const x of validos) {
    const { error } = await supabase.from("produtos").update({ estoque_ideal: Math.round(Number(x.ideal) * 1000) / 1000 }).eq("id", x.produtoId);
    if (error) return { ok: false as const, mensagem: explicarErro(error) };
  }
  revalidatePath("/produtos");
  return { ok: true as const, total: validos.length };
}
