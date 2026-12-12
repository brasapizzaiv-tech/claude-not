"use server";
import { exigirAcesso } from "@/lib/permissoes-server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";

// Gestão das impressoras (Central de Impressões) — vale para todos os tipos de
// documento (etiquetas hoje; comandas/cupons no futuro).
export async function criarImpressora(nome: string) {
  await exigirAcesso("/impressao");
  const supabase = await createClient();
  const n = nome?.trim();
  if (!n) return { ok: false as const };
  await supabase.from("impressoras").insert({ nome: n });
  revalidatePath("/impressao");
  return { ok: true as const };
}

// Cadastra rápido uma impressora detectada no PC (nome = nome do Windows).
export async function criarImpressoraDetectada(windowsName: string) {
  await exigirAcesso("/impressao");
  const supabase = await createClient();
  const n = windowsName?.trim();
  if (!n) return { ok: false as const };
  await supabase.from("impressoras").insert({ nome: n, impressora_windows: n });
  revalidatePath("/impressao");
  return { ok: true as const };
}

export async function renomearImpressora(id: string, nome: string) {
  await exigirAcesso("/impressao");
  const supabase = await createClient();
  const n = nome?.trim();
  if (!n) return { ok: false as const };
  await supabase.from("impressoras").update({ nome: n }).eq("id", id);
  revalidatePath("/impressao");
  return { ok: true as const };
}

export async function definirImpressoraWindows(id: string, nome: string) {
  await exigirAcesso("/impressao");
  const supabase = await createClient();
  await supabase.from("impressoras").update({ impressora_windows: nome?.trim() || null }).eq("id", id);
  revalidatePath("/impressao");
  return { ok: true as const };
}

export async function definirRecebeComandas(id: string, valor: boolean) {
  await exigirAcesso("/impressao");
  const supabase = await createClient();
  await supabase.from("impressoras").update({ recebe_comandas: valor }).eq("id", id);
  revalidatePath("/impressao");
  return { ok: true as const };
}

// Impressora que imprime as massas pedidas no rodízio (migration 0354).
export async function definirRecebeMassas(id: string, valor: boolean) {
  await exigirAcesso("/impressao");
  const supabase = await createClient();
  const { error } = await supabase.from("impressoras").update({ recebe_massas: valor }).eq("id", id);
  if (error) return { ok: false as const, mensagem: "Não consegui salvar. Confira a internet e tente de novo." };
  revalidatePath("/impressao");
  return { ok: true as const };
}

// Impressora que imprime as etiquetas das marmitas do convênio (Kern).
export async function definirRecebePizzas(id: string, valor: boolean) {
  await exigirAcesso("/impressao");
  const supabase = await createClient();
  await supabase.from("impressoras").update({ recebe_pizzas: valor }).eq("id", id);
  revalidatePath("/impressao");
  return { ok: true as const };
}

// Só uma impressora imprime o cupom da NFC-e.
export async function definirRecebeNfce(id: string, valor: boolean) {
  await exigirAcesso("/impressao");
  const supabase = await createClient();
  if (valor) await supabase.from("impressoras").update({ recebe_nfce: false }).neq("id", id);
  await supabase.from("impressoras").update({ recebe_nfce: valor }).eq("id", id);
  revalidatePath("/impressao");
  return { ok: true as const };
}

export async function definirRecebeMarmitas(id: string, valor: boolean) {
  await exigirAcesso("/impressao");
  const supabase = await createClient();
  // Só uma impressora recebe as marmitas.
  if (valor) await supabase.from("impressoras").update({ recebe_marmitas: false }).neq("id", id);
  await supabase.from("impressoras").update({ recebe_marmitas: valor }).eq("id", id);
  revalidatePath("/impressao");
  return { ok: true as const };
}

// Produtos que essa impressora imprime nas comandas (null = todos).
export async function definirComandaProdutos(id: string, produtos: string[] | null) {
  await exigirAcesso("/impressao");
  const supabase = await createClient();
  await supabase.from("impressoras").update({ comanda_produtos: produtos }).eq("id", id);
  revalidatePath("/impressao");
  return { ok: true as const };
}

// Formato da comanda (largura, preços, garçom, hora, agrupar/qtd por categoria, destacar obs).
// Formato da etiqueta desta impressora (tamanho do papel, margem, letra, QR).
export async function definirEtiquetaConfig(id: string, config: {
  largura: number; altura: number; margem: number; escala: number; qr: boolean;
  barraValidade?: boolean; categoria?: boolean; empresa?: string | null;
  deslocX?: number; deslocY?: number;
}) {
  await exigirAcesso("/impressao");
  const supabase = await createClient();
  await supabase.from("impressoras").update({ etiqueta_config: config }).eq("id", id);
  revalidatePath("/impressao");
  return { ok: true as const };
}

// Etiqueta de teste com moldura na borda (pra calibrar o deslocamento).
export async function imprimirTesteEtiqueta(impressoraId: string) {
  await exigirAcesso("/impressao");
  const supabase = await createClient();
  await supabase.from("impressao_fila").insert({ tipo: "teste_etiqueta", ref_id: impressoraId, impressora_id: impressoraId });
  revalidatePath("/impressao");
  return { ok: true as const };
}

export async function definirComandaConfig(id: string, config: {
  largura: number; precos: boolean; garcom: boolean; hora: boolean;
  agrupar: boolean; qtdCat: boolean; destObs: boolean;
}) {
  await exigirAcesso("/impressao");
  const supabase = await createClient();
  await supabase.from("impressoras").update({ comanda_config: config }).eq("id", id);
  revalidatePath("/impressao");
  return { ok: true as const };
}

// Enfileira uma página de teste para a impressora (o agente imprime).
export async function imprimirTeste(impressoraId: string) {
  await exigirAcesso("/impressao");
  const supabase = await createClient();
  await supabase.from("impressao_fila").insert({ tipo: "teste", ref_id: impressoraId, impressora_id: impressoraId });
  revalidatePath("/impressao");
  return { ok: true as const };
}

export async function definirImpressoraAtiva(id: string, ativo: boolean) {
  await exigirAcesso("/impressao");
  const supabase = await createClient();
  await supabase.from("impressoras").update({ ativo }).eq("id", id);
  revalidatePath("/impressao");
  return { ok: true as const };
}
