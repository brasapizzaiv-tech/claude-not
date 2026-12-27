"use server";
import { exigirAcesso } from "@/lib/permissoes-server";

import { lerListaTamanhos } from "@/lib/embalagens";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { buscarTodasOuErro } from "@/lib/supabase/todas";
import { lerQuantidade, trocaDeFornecedores } from "@/lib/produtos-tela";
import { explicarErro } from "@/lib/erro-amigavel";

const SEM_LER = { ok: false as const, mensagem: "Não consegui ler os produtos agora. Nada mudou. Tente de novo." };

// Lista grande vai em pedaços: os ids viajam no endereço da consulta, que tem
// tamanho máximo. Para no primeiro erro e diz quantos já foram.
async function emPedacos(ids: string[], faz: (pedaco: string[]) => PromiseLike<{ error: unknown }>): Promise<{ feitos: string[]; erro: unknown }> {
  const feitos: string[] = [];
  for (let i = 0; i < ids.length; i += 100) {
    const pedaco = ids.slice(i, i + 100);
    const { error } = await faz(pedaco);
    if (error) return { feitos, erro: error };
    feitos.push(...pedaco);
  }
  return { feitos, erro: null };
}

const parou = (feitos: number, total: number, erro: unknown) => ({
  ok: false as const,
  mensagem: `${feitos > 0 ? `Só ${feitos} de ${total} foram gravados. ` : "Nada mudou. "}${explicarErro(erro as Parameters<typeof explicarErro>[0])}`,
});

export async function salvarProduto(formData: FormData) {
  await exigirAcesso("/produtos");
  const supabase = await createClient();
  const id = formData.get("id") as string | null;

  const nome = (formData.get("nome") as string)?.trim();
  if (!nome) return { ok: false as const, mensagem: "Digite o nome do produto." };

  const unidade = ((formData.get("unidade") as string) || "un").trim();
  const estoqueMinimoRaw = (formData.get("estoque_minimo") as string) || "0";
  const estoque_minimo = Number(estoqueMinimoRaw.replace(",", ".")) || 0;
  const ideal = lerQuantidade(formData.get("estoque_ideal") as string, unidade);
  if (!ideal.ok) return { ok: false as const, mensagem: `Estoque ideal: ${ideal.mensagem}` };
  // Vários tamanhos de embalagem (migration 0245): "1; 1,04; 1,7" em kg ou L.
  const tamanhosLidos = lerListaTamanhos((formData.get("tamanhos") as string) || "");
  const medidaRaw = (formData.get("medida") as string) || "";
  const medida = tamanhosLidos.length ? (medidaRaw === "L" ? "L" : "kg") : null;
  // O fardo é em unidades: "1.200" é mil e duzentas.
  const fardo = lerQuantidade(formData.get("fardo") as string, "un");
  if (!fardo.ok) return { ok: false as const, mensagem: `Fardo: ${fardo.mensagem}` };
  const observacoes =
    (formData.get("observacoes") as string)?.trim() || null;
  const categoria_id =
    (formData.get("categoria_id") as string)?.trim() || null;
  const dias = (campo: string) => {
    const v = (formData.get(campo) as string)?.trim();
    return v ? Number(v) || null : null;
  };

  const tem_st = formData.get("tem_st") === "on";
  const stPctRaw = (formData.get("st_pct_padrao") as string)?.replace(",", ".").trim();
  const st_pct_padrao = tem_st && stPctRaw ? Number(stPctRaw) || null : null;

  const fiscalTxt = (campo: string) => ((formData.get(campo) as string) || "").trim() || null;

  const payload = {
    nome,
    unidade,
    estoque_minimo,
    estoque_ideal: ideal.valor,
    fardo: fardo.valor,
    medida,
    tamanhos: tamanhosLidos.length ? tamanhosLidos : null,
    validade_congelado: dias("validade_congelado"),
    validade_resfriado: dias("validade_resfriado"),
    validade_ambiente: dias("validade_ambiente"),
    observacoes,
    categoria_id,
    tem_st,
    st_pct_padrao,
    ncm: fiscalTxt("ncm"),
    cest: fiscalTxt("cest"),
    cfop: fiscalTxt("cfop"),
    csosn: fiscalTxt("csosn"),
    origem: fiscalTxt("origem") ?? "0",
    contagem_sim_nao: formData.get("contagem_sim_nao") === "on",
  };

  let produtoId = id;
  // Produto novo: quem atende a categoria já fica ligado.
  let ligarCategoria = true;
  if (id) {
    // Editar não mexe em quem vende (07/12/2026): cada "Salvar" religava todos
    // os fornecedores da categoria e o produto de um fornecedor só deixava de
    // ser dele. Só religa quando a CATEGORIA mudou, e nunca no exclusivo nem
    // no que tem um fornecedor só (esses mudam no botão de fornecedores).
    const [{ data: antes }, { count: ativos }] = await Promise.all([
      supabase.from("produtos").select("categoria_id, exclusivo").eq("id", id).maybeSingle(),
      supabase.from("fornecedor_produto").select("fornecedor_id, fornecedores!inner(id)", { count: "exact", head: true }).eq("produto_id", id).eq("fornecedores.ativo", true),
    ]);
    const a = antes as { categoria_id: string | null; exclusivo: boolean | null } | null;
    ligarCategoria = !!a && a.categoria_id !== categoria_id && !a.exclusivo && (ativos ?? 0) !== 1;
    const { data: gravou, error } = await supabase.from("produtos").update(payload).eq("id", id).select("id");
    if (error) return { ok: false as const, mensagem: explicarErro(error) };
    if (!gravou?.length) return { ok: false as const, mensagem: "Não achei esse produto. Recarregue a tela e tente de novo." };
  } else {
    // A tela manda o código do cadastro: se a internet cair na resposta e a pessoa
    // salvar de novo, o banco recusa o repetido em vez de criar dois.
    const codigo = (formData.get("codigo_novo") as string) || null;
    const { data, error } = await supabase.from("produtos").insert({ ...payload, ...(codigo ? { id: codigo } : {}) }).select("id").single();
    if (error && !(codigo && error.code === "23505" && /produtos_pkey|\(id\)/.test(`${error.message} ${error.details ?? ""}`))) return { ok: false as const, mensagem: explicarErro(error) };
    produtoId = (data?.id as string | undefined) ?? codigo;
  }
  let aviso: string | undefined;
  // Fornecedores que atendem a categoria do produto já ficam vinculados
  // (cadastro do fornecedor → "o que ele vende"). Não tira vínculos existentes.
  if (ligarCategoria && produtoId && categoria_id) {
    const { data: forns } = await supabase
      .from("fornecedores")
      .select("id")
      .contains("categoria_ids", [categoria_id])
      .eq("ativo", true);
    const linhas = ((forns as { id: string }[]) ?? []).map((f) => ({ fornecedor_id: f.id, produto_id: produtoId as string }));
    if (linhas.length) {
      const { error } = await supabase.from("fornecedor_produto").upsert(linhas, { onConflict: "fornecedor_id,produto_id", ignoreDuplicates: true });
      if (error) aviso = "O produto foi salvo, mas não consegui ligar os fornecedores da categoria. Confira no botão de fornecedores dele.";
    }
  }
  revalidatePath("/produtos");
  return { ok: true as const, aviso, id: produtoId };
}

// Desativar tira o produto das listas; ele fica no filtro "Desativados" e volta
// com "Ativar de novo".
export async function ativarProduto(id: string, ativo: boolean) {
  await exigirAcesso("/produtos");
  const supabase = await createClient();
  // Produto mesclado em outro não volta: tudo dele já passou pro que ficou.
  const { data, error } = await supabase.from("produtos").update({ ativo }).eq("id", id).is("mesclado_em", null).select("id");
  if (error) return { ok: false as const, mensagem: explicarErro(error) };
  if (!data?.length) return { ok: false as const, mensagem: "Não achei esse produto. Recarregue a tela e tente de novo." };
  revalidatePath("/produtos");
  return { ok: true as const };
}

// Define quais fornecedores fornecem um produto (substitui a lista atual).
export async function definirFornecedoresDoProduto(
  produtoId: string,
  fornecedorIds: string[],
  exclusivo = false,
) {
  await exigirAcesso("/produtos");
  const supabase = await createClient();
  // Produto exclusivo: garante no máximo 1 fornecedor.
  const ids = exclusivo ? fornecedorIds.slice(0, 1) : [...new Set(fornecedorIds)];
  // Primeiro entram os novos, depois saem os antigos (27/12/2026). Antes apagava
  // tudo e gravava de novo, sem olhar o erro: se caísse no meio, o produto ficava
  // sem nenhum fornecedor e a tela dizia que tinha salvado.
  const { data: ligados, error: erroLer } = await supabase.from("fornecedor_produto").select("fornecedor_id").eq("produto_id", produtoId);
  if (erroLer) return { ok: false as const, mensagem: `Os fornecedores não mudaram. ${explicarErro(erroLer)}` };
  const { entram, saem } = trocaDeFornecedores(((ligados as { fornecedor_id: string }[]) ?? []).map((l) => l.fornecedor_id), ids);
  if (entram.length) {
    const { error } = await supabase.from("fornecedor_produto").upsert(
      entram.map((fornecedor_id) => ({ produto_id: produtoId, fornecedor_id })),
      { onConflict: "fornecedor_id,produto_id", ignoreDuplicates: true },
    );
    if (error) return { ok: false as const, mensagem: `Os fornecedores não mudaram. ${explicarErro(error)}` };
  }
  const pelaMetade = (erro: Parameters<typeof explicarErro>[0]) => {
    revalidatePath("/produtos");
    return { ok: false as const, mensagem: `Salvou só uma parte: confira os fornecedores deste produto e salve de novo. ${explicarErro(erro)}` };
  };
  if (saem.length) {
    const { error } = await supabase.from("fornecedor_produto").delete().eq("produto_id", produtoId).in("fornecedor_id", saem);
    if (error) return pelaMetade(error);
  }
  const { data: gravou, error } = await supabase.from("produtos").update({ exclusivo }).eq("id", produtoId).select("id");
  if (error) return pelaMetade(error);
  if (!gravou?.length) return { ok: false as const, mensagem: "Não achei esse produto. Recarregue a tela e tente de novo." };
  revalidatePath("/produtos");
  return { ok: true as const, total: ids.length };
}

// Marca/desmarca um produto como exclusivo direto na lista. Se ligar exclusivo
// com mais de 1 fornecedor, recusa (precisaEscolher) para a tela forçar a
// escolha de qual fornecedor fica.
export async function marcarExclusivo(produtoId: string, valor: boolean) {
  await exigirAcesso("/produtos");
  const supabase = await createClient();
  if (valor) {
    const { count, error } = await supabase
      .from("fornecedor_produto")
      .select("*", { count: "exact", head: true })
      .eq("produto_id", produtoId);
    if (error) return { ok: false as const, mensagem: SEM_LER.mensagem };
    if ((count ?? 0) > 1) return { ok: false as const, precisaEscolher: true as const };
  }
  const { data, error } = await supabase.from("produtos").update({ exclusivo: valor }).eq("id", produtoId).select("id");
  if (error) return { ok: false as const, mensagem: explicarErro(error) };
  if (!data?.length) return { ok: false as const, mensagem: "Não achei esse produto. Recarregue a tela e tente de novo." };
  revalidatePath("/produtos");
  return { ok: true as const };
}

// Marca vários produtos como exclusivos de uma vez. Só marca os que têm no
// máximo 1 fornecedor; os que têm 2+ ficam de fora (precisam escolher qual).
export async function marcarExclusivosEmLote(produtoIds: string[]) {
  await exigirAcesso("/produtos");
  const supabase = await createClient();
  if (produtoIds.length === 0) return { ok: true as const, marcados: [] as string[], pulados: 0 };
  const cont = new Map<string, number>();
  // Conta fornecedores por produto. Sem conseguir ler, não marca nada: produto com
  // três fornecedores pareceria ter um só.
  let vinc: { produto_id: string }[];
  try {
    vinc = await buscarTodasOuErro<{ produto_id: string }>((de, ate) => supabase.from("fornecedor_produto").select("produto_id").order("id").range(de, ate));
  } catch {
    return SEM_LER;
  }
  for (const r of vinc) cont.set(r.produto_id, (cont.get(r.produto_id) ?? 0) + 1);
  const marcados = produtoIds.filter((id) => (cont.get(id) ?? 0) <= 1);
  const { feitos, erro } = await emPedacos(marcados, (p) => supabase.from("produtos").update({ exclusivo: true }).in("id", p));
  revalidatePath("/produtos");
  if (erro) return parou(feitos.length, marcados.length, erro);
  return { ok: true as const, marcados, pulados: produtoIds.length - marcados.length };
}

// Vincula VÁRIOS produtos a um fornecedor de uma vez (aditivo — mantém os
// fornecedores que os produtos já tiverem).
export async function vincularProdutosAoFornecedor(
  produtoIds: string[],
  fornecedorId: string,
) {
  await exigirAcesso("/produtos");
  const supabase = await createClient();
  if (!fornecedorId || produtoIds.length === 0) return { ok: false as const, mensagem: "Escolha os produtos e o fornecedor." };
  // Não vincula em lote produtos exclusivos (eles têm 1 fornecedor fixo).
  let exclusivos: Set<string>;
  try {
    const exc = await buscarTodasOuErro<{ id: string }>((de, ate) => supabase.from("produtos").select("id").eq("exclusivo", true).order("id").range(de, ate));
    exclusivos = new Set(exc.map((e) => e.id));
  } catch {
    return SEM_LER;
  }
  const alvos = produtoIds.filter((id) => !exclusivos.has(id));
  const { feitos, erro } = await emPedacos(alvos, (p) => supabase.from("fornecedor_produto").upsert(
    p.map((produto_id) => ({ produto_id, fornecedor_id: fornecedorId })),
    { onConflict: "fornecedor_id,produto_id", ignoreDuplicates: true },
  ));
  revalidatePath("/produtos");
  if (erro) return parou(feitos.length, alvos.length, erro);
  return { ok: true as const, total: alvos.length, pulados: produtoIds.length - alvos.length };
}

// Cria um fornecedor "Hortifrúti / Feira" (se não existir) e vincula a ele
// todos os produtos que hoje estão sem nenhum fornecedor.
export async function vincularSemFornecedorNaFeira() {
  await exigirAcesso("/produtos");
  const supabase = await createClient();

  // Produtos ativos sem nenhum vínculo. Lê tudo em páginas e para se alguma falhar:
  // com a leitura pela metade, produto que TEM fornecedor parecia sem e ia pra feira.
  let semForn: string[];
  try {
    const [prods, vinc] = await Promise.all([
      buscarTodasOuErro<{ id: string }>((de, ate) => supabase.from("produtos").select("id").eq("ativo", true).order("id").range(de, ate)),
      buscarTodasOuErro<{ produto_id: string }>((de, ate) => supabase.from("fornecedor_produto").select("produto_id").order("id").range(de, ate)),
    ]);
    const comForn = new Set(vinc.map((v) => v.produto_id));
    semForn = prods.map((p) => p.id).filter((id) => !comForn.has(id));
  } catch {
    return SEM_LER;
  }
  if (!semForn.length) return { ok: true as const, total: 0 };

  const { data: achados, error: erroForn } = await supabase.from("fornecedores").select("id, ativo").eq("nome", "Hortifrúti / Feira").order("ativo", { ascending: false }).limit(1);
  if (erroForn) return { ok: false as const, mensagem: explicarErro(erroForn) };
  const achado = (achados as { id: string; ativo: boolean }[] | null)?.[0];
  if (achado && !achado.ativo) return { ok: false as const, mensagem: "O fornecedor Hortifrúti / Feira está desativado. Ative de novo em Fornecedores." };
  let feira = achado?.id;
  if (!feira) {
    const { data, error } = await supabase.from("fornecedores").insert({ nome: "Hortifrúti / Feira" }).select("id").single();
    if (error) return { ok: false as const, mensagem: explicarErro(error) };
    feira = data.id as string;
  }
  const { feitos, erro } = await emPedacos(semForn, (p) => supabase.from("fornecedor_produto").insert(p.map((produto_id) => ({ produto_id, fornecedor_id: feira }))));
  revalidatePath("/produtos");
  if (erro) return parou(feitos.length, semForn.length, erro);
  return { ok: true as const, total: semForn.length };
}

// Estoque ideal e fardo editados direto na lista (sem abrir o produto).
export async function salvarIdealFardo(produtoId: string, campo: "estoque_ideal" | "fardo", valor: number) {
  await exigirAcesso("/produtos");
  const supabase = await createClient();
  if (!["estoque_ideal", "fardo"].includes(campo)) return { ok: false as const, mensagem: "Campo inválido." };
  const v = Number.isFinite(valor) ? Math.max(0, valor) : 0;
  const { data, error } = await supabase.from("produtos").update({ [campo]: v }).eq("id", produtoId).select("id");
  if (error) return { ok: false as const, mensagem: explicarErro(error) };
  if (!data?.length) return { ok: false as const, mensagem: "Não achei esse produto. Recarregue a tela e tente de novo." };
  revalidatePath("/produtos");
  return { ok: true as const };
}

// Contagem "precisa comprar?" (sim/não) em vários produtos de uma vez.
export async function marcarContagemSimNao(ids: string[], valor: boolean) {
  await exigirAcesso("/produtos");
  const supabase = await createClient();
  if (!ids.length) return { ok: true as const, total: 0 };
  const { feitos, erro } = await emPedacos(ids, (p) => supabase.from("produtos").update({ contagem_sim_nao: valor }).in("id", p));
  revalidatePath("/produtos");
  if (erro) return parou(feitos.length, ids.length, erro);
  return { ok: true as const, total: ids.length };
}

// Mescla dois cadastros do mesmo produto (vieram de fornecedores diferentes
// com nomes diferentes): tudo do `de` passa pro `para` e o `de` é desativado.
// A regra mora no banco (mesclar_produtos, migration 0231).
export async function mesclarProdutos(de: string, para: string) {
  await exigirAcesso("/produtos");
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("mesclar_produtos", { p_de: de, p_para: para });
  if (error) return { ok: false as const, mensagem: explicarErro(error) };
  const r = data as { ok: boolean; erro?: string; de?: string; para?: string };
  if (!r?.ok) return { ok: false as const, mensagem: r?.erro ?? "Não consegui mesclar." };
  revalidatePath("/produtos");
  revalidatePath("/contagens");
  revalidatePath("/cotacoes");
  return { ok: true as const, de: r.de ?? "", para: r.para ?? "" };
}
