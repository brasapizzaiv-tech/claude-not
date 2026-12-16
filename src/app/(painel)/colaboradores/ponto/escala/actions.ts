"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { exigirAcesso } from "@/lib/permissoes-server";
import { AVISO_FECHADO, diaFechado } from "@/lib/ponto-espelho";
import { explicarErro } from "@/lib/erro-amigavel";

const DATA = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Marca (ou tira) a folga da escala num dia: exceção sem horário (migration
 * 0255). Não é folga pedida: não conta como falta e não tira o prêmio.
 */
export async function marcarFolgaEscala(colaboradorId: string, dia: string, folga: boolean) {
  await exigirAcesso("/colaboradores");
  if (!DATA.test(dia)) return { ok: false as const, erro: "Dia inválido. Atualize a tela e tente de novo." };
  const supabase = await createClient();
  const { data: pessoa } = await supabase.from("colaboradores").select("id, bate_ponto").eq("id", colaboradorId).maybeSingle();
  if (!pessoa) return { ok: false as const, erro: "Não achei essa pessoa. Atualize a tela e tente de novo." };
  if (!(pessoa as { bate_ponto: boolean }).bate_ponto) return { ok: false as const, erro: "Essa pessoa não está marcada \"Bate ponto no relógio\" em Colaboradores." };
  if (await diaFechado(supabase, colaboradorId, [dia])) return { ok: false as const, erro: AVISO_FECHADO };

  const { error } = folga
    ? await supabase.from("ponto_horario_excecoes").upsert({ colaborador_id: colaboradorId, data: dia, horario_id: null, obs: "Escala de folgas" }, { onConflict: "colaborador_id,data" })
    : await supabase.from("ponto_horario_excecoes").delete().eq("colaborador_id", colaboradorId).eq("data", dia).is("horario_id", null);
  if (error) return { ok: false as const, erro: explicarErro(error) };
  for (const r of ["/colaboradores/ponto", "/colaboradores/ponto/escala", "/colaboradores/ponto/diario", "/colaboradores/ponto/espelhos", "/colaboradores/ponto/relatorios", "/colaboradores/assiduidade"]) revalidatePath(r);
  return { ok: true as const };
}
