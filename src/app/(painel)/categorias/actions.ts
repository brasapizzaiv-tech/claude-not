"use server";
import { exigirAcesso } from "@/lib/permissoes-server";

import { revalidatePath } from "next/cache";
import type { Resultado } from "@/components/form-salvar";
import { createClient } from "@/lib/supabase/server";

const DE_NOVO = "Confira a internet e tente de novo.";

export async function salvarCategoria(formData: FormData): Promise<Resultado> {
  await exigirAcesso("/categorias");
  const supabase = await createClient();
  const id = formData.get("id") as string | null;
  const nome = (formData.get("nome") as string)?.trim();
  if (!nome) return { ok: false, mensagem: "Escreva o nome da categoria." };

  const { error } = id
    ? await supabase.from("categorias").update({ nome }).eq("id", id)
    // Ignora se já existir (nome é único).
    : await supabase.from("categorias").upsert({ nome }, { onConflict: "nome" });
  if (error) return { ok: false, mensagem: error.code === "23505" ? `Já existe uma categoria “${nome}”. Escolha outro nome.` : `Não deu para salvar. ${DE_NOVO}` };
  revalidatePath("/categorias");
  revalidatePath("/produtos");
  return { ok: true };
}

// Vincula a categoria de produto a uma conta do DRE (CMV detalhado).
export async function mapearCategoriaDre(categoriaId: string, dreCategoriaId: string | null): Promise<Resultado> {
  await exigirAcesso("/categorias");
  const supabase = await createClient();
  const { error } = await supabase.from("categorias").update({ dre_categoria_id: dreCategoriaId }).eq("id", categoriaId);
  revalidatePath("/categorias");
  return error ? { ok: false, mensagem: `A linha do DRE não mudou. ${DE_NOVO}` } : { ok: true };
}

export async function excluirCategoria(id: string): Promise<Resultado> {
  await exigirAcesso("/categorias");
  const supabase = await createClient();
  // Produtos ligados a ela ficam "Sem categoria" (categoria_id vira nulo).
  const { error } = await supabase.from("categorias").delete().eq("id", id);
  revalidatePath("/categorias");
  revalidatePath("/produtos");
  return error ? { ok: false, mensagem: `A categoria não foi excluída. ${DE_NOVO}` } : { ok: true };
}
