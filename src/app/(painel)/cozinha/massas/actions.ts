"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { exigirAcesso } from "@/lib/permissoes-server";
import { explicarErro } from "@/lib/erro-amigavel";

// Massas e molhos do rodízio: a lista da folha da mesa e do app do garçom.
export type GrupoMassa = "massa" | "molho";
export type LinhaMassa = { id: string; grupo: GrupoMassa; nome: string; ativo: boolean; ordem: number };

const SEM_PERMISSAO = "Não consegui salvar. Atualize a tela; se continuar, peça ao dono a permissão do Tablet da cozinha.";
const limpar = (nome: string) => String(nome ?? "").replace(/\s+/g, " ").trim().slice(0, 40);
const palavra = (g: GrupoMassa) => (g === "molho" ? "molho" : "massa");

export async function listarMassas(): Promise<LinhaMassa[]> {
  await exigirAcesso("/cozinha");
  const supabase = await createClient();
  const { data } = await supabase
    .from("rodizio_massas")
    .select("id, grupo, nome, ativo, ordem")
    .order("ordem")
    .order("nome")
    .limit(400);
  return (data as LinhaMassa[]) ?? [];
}

export async function criarMassa(grupo: GrupoMassa, nomeBruto: string) {
  await exigirAcesso("/cozinha");
  if (grupo !== "massa" && grupo !== "molho") return { ok: false as const, mensagem: "Escolha massa ou molho." };
  const nome = limpar(nomeBruto);
  if (nome.length < 2) return { ok: false as const, mensagem: `Escreva o nome ${grupo === "molho" ? "do molho" : "da massa"}.` };
  const supabase = await createClient();
  // Entra no fim da lista do grupo.
  const { data: ultimo } = await supabase
    .from("rodizio_massas").select("ordem").eq("grupo", grupo).order("ordem", { ascending: false }).limit(1).maybeSingle();
  const { error } = await supabase.from("rodizio_massas").insert({ grupo, nome, ordem: Number(ultimo?.ordem ?? 0) + 1 });
  if (error) {
    if (error.code === "23505") return { ok: false as const, mensagem: `Já tem “${nome}” na lista de ${palavra(grupo)}s.` };
    return { ok: false as const, mensagem: explicarErro(error) };
  }
  revalidatePath("/cozinha/massas");
  return { ok: true as const };
}

export async function renomearMassa(id: string, nomeBruto: string) {
  await exigirAcesso("/cozinha");
  const nome = limpar(nomeBruto);
  if (nome.length < 2) return { ok: false as const, mensagem: "Escreva o nome." };
  const supabase = await createClient();
  const { data, error } = await supabase.from("rodizio_massas").update({ nome }).eq("id", id).select("id");
  if (error) {
    if (error.code === "23505") return { ok: false as const, mensagem: `Já tem “${nome}” na lista.` };
    return { ok: false as const, mensagem: explicarErro(error) };
  }
  if (!data || data.length === 0) return { ok: false as const, mensagem: SEM_PERMISSAO };
  revalidatePath("/cozinha/massas");
  return { ok: true as const };
}

// Desligada sai da folha e do app do garçom, mas fica guardada pra voltar.
export async function alternarMassa(id: string, ativo: boolean) {
  await exigirAcesso("/cozinha");
  const supabase = await createClient();
  const { data, error } = await supabase.from("rodizio_massas").update({ ativo: !!ativo }).eq("id", id).select("id");
  if (error) return { ok: false as const, mensagem: explicarErro(error) };
  if (!data || data.length === 0) return { ok: false as const, mensagem: SEM_PERMISSAO };
  revalidatePath("/cozinha/massas");
  return { ok: true as const };
}

// Sobe ou desce uma posição dentro do grupo (a ordem da folha).
export async function moverMassa(id: string, para: "cima" | "baixo") {
  await exigirAcesso("/cozinha");
  const supabase = await createClient();
  const { data: eu } = await supabase.from("rodizio_massas").select("id, grupo").eq("id", id).maybeSingle();
  if (!eu) return { ok: false as const, mensagem: "Não encontrei esse item. Atualize a tela." };
  const { data: lista } = await supabase
    .from("rodizio_massas").select("id").eq("grupo", eu.grupo).order("ordem").order("nome").limit(400);
  const ids = ((lista as { id: string }[]) ?? []).map((l) => l.id);
  const i = ids.indexOf(id);
  const j = para === "cima" ? i - 1 : i + 1;
  if (i < 0 || j < 0 || j >= ids.length) return { ok: true as const };
  [ids[i], ids[j]] = [ids[j], ids[i]];
  // Renumera o grupo inteiro: são poucas linhas e a ordem nunca fica empatada.
  for (let k = 0; k < ids.length; k++) {
    const { data, error } = await supabase.from("rodizio_massas").update({ ordem: k + 1 }).eq("id", ids[k]).select("id");
    if (error) return { ok: false as const, mensagem: explicarErro(error) };
    if (!data || data.length === 0) return { ok: false as const, mensagem: SEM_PERMISSAO };
  }
  revalidatePath("/cozinha/massas");
  return { ok: true as const };
}

// Some de vez. Os pedidos já lançados guardam o nome por escrito e não mudam.
export async function excluirMassa(id: string) {
  await exigirAcesso("/cozinha");
  const supabase = await createClient();
  const { data, error } = await supabase.from("rodizio_massas").delete().eq("id", id).select("id");
  if (error) return { ok: false as const, mensagem: explicarErro(error) };
  if (!data || data.length === 0) return { ok: false as const, mensagem: SEM_PERMISSAO };
  revalidatePath("/cozinha/massas");
  return { ok: true as const };
}
