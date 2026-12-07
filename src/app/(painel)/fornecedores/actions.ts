"use server";
import { exigirAcesso } from "@/lib/permissoes-server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { buscarPorLotes, buscarTodas } from "@/lib/supabase/todas";
import { ativosPorProduto, soDeOutro } from "@/lib/fornecedor-unico";

function dados(formData: FormData) {
  const get = (k: string) => {
    const v = (formData.get(k) as string | null)?.trim();
    return v ? v : null;
  };
  return {
    nome: get("nome") ?? "",
    cnpj: get("cnpj"),
    contato: get("contato"),
    telefone: get("telefone"),
    email: get("email"),
    whatsapp: get("whatsapp"),
    observacoes: get("observacoes"),
    // Padrão das notas desse fornecedor (preenche sozinho ao vincular/importar).
    dre_categoria_id: get("dre_categoria_id"),
    tipo_nota: (() => { const t = get("tipo_nota"); return t === "mercadoria" || t === "servico" ? t : null; })(),
    // "Sempre convidar" pras cotações (migration 0242).
    cotacao_padrao: formData.get("cotacao_padrao") === "on",
  };
}

// Categorias de produto do fornecedor → vínculos fornecedor_produto (é o que a
// cotação usa). Categoria marcada: liga todos os produtos ativos dela.
// Categoria desmarcada: desliga os produtos dela (os vínculos feitos produto a
// produto em outras categorias ficam como estão).
// Produto EXCLUSIVO não entra nem sai por aqui, e o que tem UM fornecedor só
// (de outro) também não ganha este: o fornecedor desses só muda no cadastro do
// produto (Rafael, 07/12/2026: "a opção de mudar é só se a gente quiser").
async function sincronizarCategoriasFornecedor(
  supabase: Awaited<ReturnType<typeof createClient>>,
  fornecedorId: string,
  novas: string[],
  antigas: string[],
) {
  const add = novas.filter((c) => !antigas.includes(c));
  const rem = antigas.filter((c) => !novas.includes(c));
  if (add.length) {
    const prods = await buscarTodas<{ id: string }>((de, ate) => supabase.from("produtos").select("id").in("categoria_id", add).eq("ativo", true).eq("exclusivo", false).order("id").range(de, ate));
    const ids = prods.map((p) => p.id);
    const vinc = await buscarPorLotes<{ produto_id: string; fornecedor_id: string }>(ids, (lote) => supabase.from("fornecedor_produto").select("produto_id, fornecedor_id").in("produto_id", lote), 40); // lote pequeno: a resposta não pode passar de 1000 vínculos
    const fornIds = [...new Set(vinc.map((v) => v.fornecedor_id))];
    const inativos = new Set((await buscarPorLotes<{ id: string }>(fornIds, (lote) => supabase.from("fornecedores").select("id").in("id", lote).eq("ativo", false))).map((f) => f.id));
    const ativos = ativosPorProduto(vinc, inativos);
    const linhas = ids.filter((pid) => !soDeOutro(ativos.get(pid), fornecedorId)).map((pid) => ({ fornecedor_id: fornecedorId, produto_id: pid }));
    for (let i = 0; i < linhas.length; i += 500) {
      await supabase.from("fornecedor_produto").upsert(linhas.slice(i, i + 500), { onConflict: "fornecedor_id,produto_id", ignoreDuplicates: true });
    }
  }
  if (rem.length) {
    const { data: prods } = await buscarTodas<Record<string, unknown>>((de, ate) => supabase.from("produtos").select("id").in("categoria_id", rem).eq("exclusivo", false).order("id").range(de, ate)).then((data) => ({ data }));
    const ids = ((prods as { id: string }[]) ?? []).map((p) => p.id);
    for (let i = 0; i < ids.length; i += 500) {
      await supabase.from("fornecedor_produto").delete().eq("fornecedor_id", fornecedorId).in("produto_id", ids.slice(i, i + 500));
    }
  }
}

export async function salvarFornecedor(formData: FormData) {
  await exigirAcesso("/fornecedores");
  const supabase = await createClient();
  const id = formData.get("id") as string | null;
  const payload = dados(formData);
  const categoriaIds = formData.getAll("categoria_ids").map(String).filter(Boolean);

  if (!payload.nome) return;

  let fornecedorId = id;
  let antigas: string[] = [];
  if (id) {
    const { data: atual } = await supabase.from("fornecedores").select("categoria_ids").eq("id", id).maybeSingle();
    antigas = ((atual?.categoria_ids as string[] | null) ?? []);
    await supabase.from("fornecedores").update({ ...payload, categoria_ids: categoriaIds }).eq("id", id);
  } else {
    const { data } = await supabase.from("fornecedores").insert({ ...payload, categoria_ids: categoriaIds }).select("id").single();
    fornecedorId = (data?.id as string | undefined) ?? null;
  }
  if (fornecedorId) await sincronizarCategoriasFornecedor(supabase, fornecedorId, categoriaIds, antigas);
  revalidatePath("/fornecedores");
  revalidatePath("/produtos");
}

export async function excluirFornecedor(formData: FormData) {
  await exigirAcesso("/fornecedores");
  const supabase = await createClient();
  const id = formData.get("id") as string;
  // Exclusão "suave": marca como inativo para preservar histórico.
  await supabase.from("fornecedores").update({ ativo: false }).eq("id", id);
  revalidatePath("/fornecedores");
}

// Inativar (some das cotações, guarda o histórico) e reativar depois.
export async function alternarAtivoFornecedor(id: string, ativo: boolean) {
  await exigirAcesso("/fornecedores");
  const supabase = await createClient();
  const { error } = await supabase.from("fornecedores").update({ ativo }).eq("id", id);
  revalidatePath("/fornecedores");
  return { ok: !error };
}

// "Sempre convidar": entra sozinho em toda cotação nova que tenha item dele.
export async function alternarPadraoFornecedor(id: string, padrao: boolean) {
  await exigirAcesso("/fornecedores");
  const supabase = await createClient();
  const { error } = await supabase.from("fornecedores").update({ cotacao_padrao: padrao }).eq("id", id);
  revalidatePath("/fornecedores");
  return { ok: !error };
}
