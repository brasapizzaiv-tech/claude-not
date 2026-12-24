"use server";
import { exigirAcesso } from "@/lib/permissoes-server";

import { lerListaTamanhos } from "@/lib/embalagens";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { buscarTodas } from "@/lib/supabase/todas";
import { explicarErro } from "@/lib/erro-amigavel";

export async function salvarProduto(formData: FormData) {
  await exigirAcesso("/produtos");
  const supabase = await createClient();
  const id = formData.get("id") as string | null;

  const nome = (formData.get("nome") as string)?.trim();
  if (!nome) return { ok: false as const, mensagem: "Digite o nome do produto." };

  const unidade = ((formData.get("unidade") as string) || "un").trim();
  const estoqueMinimoRaw = (formData.get("estoque_minimo") as string) || "0";
  const estoque_minimo = Number(estoqueMinimoRaw.replace(",", ".")) || 0;
  const estoqueIdealRaw = (formData.get("estoque_ideal") as string) || "0";
  const estoque_ideal = Number(estoqueIdealRaw.replace(",", ".")) || 0;
  // Vários tamanhos de embalagem (migration 0245): "1; 1,04; 1,7" em kg ou L.
  const tamanhosLidos = lerListaTamanhos((formData.get("tamanhos") as string) || "");
  const medidaRaw = (formData.get("medida") as string) || "";
  const medida = tamanhosLidos.length ? (medidaRaw === "L" ? "L" : "kg") : null;
  const fardoRaw = (formData.get("fardo") as string) || "0";
  const fardo = Number(fardoRaw.replace(",", ".")) || 0;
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
    estoque_ideal,
    fardo,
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
    const { data, error } = await supabase.from("produtos").insert(payload).select("id").single();
    if (error) return { ok: false as const, mensagem: explicarErro(error) };
    produtoId = (data?.id as string | undefined) ?? null;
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
  return { ok: true as const, aviso };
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
  const ids = exclusivo ? fornecedorIds.slice(0, 1) : fornecedorIds;
  await supabase.from("fornecedor_produto").delete().eq("produto_id", produtoId);
  if (ids.length > 0) {
    await supabase.from("fornecedor_produto").insert(
      ids.map((fornecedor_id) => ({ produto_id: produtoId, fornecedor_id })),
    );
  }
  await supabase.from("produtos").update({ exclusivo }).eq("id", produtoId);
  revalidatePath("/produtos");
  return { ok: true, total: ids.length };
}

// Marca/desmarca um produto como exclusivo direto na lista. Se ligar exclusivo
// com mais de 1 fornecedor, recusa (precisaEscolher) para a tela forçar a
// escolha de qual fornecedor fica.
export async function marcarExclusivo(produtoId: string, valor: boolean) {
  await exigirAcesso("/produtos");
  const supabase = await createClient();
  if (valor) {
    const { count } = await supabase
      .from("fornecedor_produto")
      .select("*", { count: "exact", head: true })
      .eq("produto_id", produtoId);
    if ((count ?? 0) > 1) return { ok: false as const, precisaEscolher: true as const };
  }
  await supabase.from("produtos").update({ exclusivo: valor }).eq("id", produtoId);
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
  // Conta fornecedores por produto (paginando por segurança).
  const vinc = await buscarTodas<{ produto_id: string }>((de, ate) =>
    supabase.from("fornecedor_produto").select("produto_id").in("produto_id", produtoIds).order("id").range(de, ate),
  );
  for (const r of vinc) cont.set(r.produto_id, (cont.get(r.produto_id) ?? 0) + 1);
  const marcados = produtoIds.filter((id) => (cont.get(id) ?? 0) <= 1);
  if (marcados.length > 0) {
    await supabase.from("produtos").update({ exclusivo: true }).in("id", marcados);
  }
  revalidatePath("/produtos");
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
  if (!fornecedorId || produtoIds.length === 0) return { ok: false, total: 0 };
  // Não vincula em lote produtos exclusivos (eles têm 1 fornecedor fixo).
  const { data: exc } = await supabase
    .from("produtos")
    .select("id")
    .in("id", produtoIds)
    .eq("exclusivo", true);
  const bloqueados = new Set((exc ?? []).map((e) => e.id));
  const alvos = produtoIds.filter((id) => !bloqueados.has(id));
  if (alvos.length > 0) {
    await supabase.from("fornecedor_produto").upsert(
      alvos.map((produto_id) => ({ produto_id, fornecedor_id: fornecedorId })),
      { onConflict: "fornecedor_id,produto_id", ignoreDuplicates: true },
    );
  }
  revalidatePath("/produtos");
  return { ok: true, total: alvos.length, pulados: bloqueados.size };
}

// Cria um fornecedor "Hortifrúti / Feira" (se não existir) e vincula a ele
// todos os produtos que hoje estão sem nenhum fornecedor.
export async function vincularSemFornecedorNaFeira() {
  await exigirAcesso("/produtos");
  const supabase = await createClient();

  let { data: forn } = await supabase
    .from("fornecedores")
    .select("id")
    .eq("nome", "Hortifrúti / Feira")
    .maybeSingle();
  if (!forn) {
    const { data } = await supabase
      .from("fornecedores")
      .insert({ nome: "Hortifrúti / Feira" })
      .select("id")
      .single();
    forn = data;
  }
  if (!forn) return { ok: false, total: 0 };

  // produtos ativos sem nenhum vínculo
  const { data: prods } = await supabase.from("produtos").select("id").eq("ativo", true);
  // Todos os vínculos (2,3 mil em out/2026) em páginas: com o corte de 1000
  // do banco, produto que TEM fornecedor parecia sem e ia pra feira também.
  const vinc = await buscarTodas<{ produto_id: string }>((de, ate) =>
    supabase.from("fornecedor_produto").select("produto_id").order("id").range(de, ate),
  );
  const comForn = new Set(vinc.map((v) => v.produto_id));
  const semForn = (prods ?? []).map((p) => p.id).filter((id) => !comForn.has(id));

  if (semForn.length > 0) {
    await supabase
      .from("fornecedor_produto")
      .insert(semForn.map((produto_id) => ({ produto_id, fornecedor_id: forn!.id })));
  }
  revalidatePath("/produtos");
  return { ok: true, total: semForn.length };
}

// Estoque ideal e fardo editados direto na lista (sem abrir o produto).
export async function salvarIdealFardo(produtoId: string, campo: "estoque_ideal" | "fardo", valor: number) {
  await exigirAcesso("/produtos");
  const supabase = await createClient();
  if (!["estoque_ideal", "fardo"].includes(campo)) return { ok: false as const, mensagem: "Campo inválido." };
  const v = Number.isFinite(valor) ? Math.max(0, valor) : 0;
  const { error } = await supabase.from("produtos").update({ [campo]: v }).eq("id", produtoId);
  if (error) return { ok: false as const, mensagem: explicarErro(error) };
  revalidatePath("/produtos");
  return { ok: true as const };
}

// Contagem "precisa comprar?" (sim/não) em vários produtos de uma vez.
export async function marcarContagemSimNao(ids: string[], valor: boolean) {
  await exigirAcesso("/produtos");
  const supabase = await createClient();
  if (!ids.length) return { ok: true as const, total: 0 };
  const { error } = await supabase.from("produtos").update({ contagem_sim_nao: valor }).in("id", ids);
  if (error) return { ok: false as const, mensagem: explicarErro(error) };
  revalidatePath("/produtos");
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
