"use server";

import { revalidatePath } from "next/cache";
import { exigirAcesso } from "@/lib/permissoes-server";
import { perfilDaSessao, usuarioDaSessao } from "@/lib/sessao";
import { createAdminClient } from "@/lib/supabase/admin";

// Conector do Claude (migration 0367): desligar uma conexão. O Claude que
// estava ligado perde o acesso na próxima pergunta (o acesso é conferido a
// cada consulta). Só o dono.

export async function desligarConexao(id: string): Promise<{ erro?: string }> {
  try {
    await exigirAcesso("/conector");
  } catch (e) {
    return { erro: e instanceof Error ? e.message : "Sem permissão." };
  }
  if (!/^[0-9a-f-]{36}$/i.test(id)) return { erro: "Conexão não encontrada." };
  const [{ user }, perfil] = await Promise.all([usuarioDaSessao(), perfilDaSessao()]);
  if (!perfil?.empresa_id) return { erro: "Seu login não está ligado a uma empresa." };
  const { data, error } = await createAdminClient()
    .from("conector_acessos")
    .update({ desligado_em: new Date().toISOString(), desligado_por: user?.id ?? null })
    .eq("id", id)
    .eq("empresa_id", perfil.empresa_id)
    .is("desligado_em", null)
    .select("id")
    .maybeSingle();
  if (error) return { erro: "Não consegui desligar. Confira a internet e tente de novo." };
  if (!data) return { erro: "Esta conexão já estava desligada." };
  revalidatePath("/conector");
  return {};
}
