"use server";

// Adicionais de um produto (Rafael, 29/11/2026): antes só dava pra ligar/desligar
// e mudar o preço do que veio da importação; agora se criam grupos e opções.
// Mesmas tabelas das etapas do combo (pdv_item_grupos / pdv_item_opcoes). Os
// grupos das marmitas que puxam do cardápio do dia (cardapio_fonte) têm as
// opções escritas sozinhas todo dia: aqui só se muda o nome e o quanto escolhe.

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { exigirAcesso } from "@/lib/permissoes-server";

export type OpcaoAdic = { id?: string; nome: string; preco: number; ativo: boolean };
export type GrupoAdic = { id?: string; nome: string; min: number; max: number; permite_repetir: boolean; opcoes: OpcaoAdic[] };

const r2 = (n: number) => Math.round(n * 100) / 100;

export async function salvarAdicionais(itemId: string, grupos: GrupoAdic[]) {
  await exigirAcesso("/salao");
  const supabase = await createClient();
  const { data: item } = await supabase.from("pdv_itens").select("id, combo").eq("id", itemId).maybeSingle();
  if (!item) return { ok: false as const, mensagem: "Produto não encontrado. Atualize a tela." };
  if ((item as { combo: boolean }).combo) return { ok: false as const, mensagem: "Combo se monta em “Etapas do combo”." };

  const { data: atuais } = await supabase.from("pdv_item_grupos").select("id, cardapio_fonte").eq("item_id", itemId);
  const doCardapio = new Set(((atuais as { id: string; cardapio_fonte: string | null }[]) ?? []).filter((g) => g.cardapio_fonte).map((g) => g.id));
  const idsAtuais = new Set(((atuais as { id: string }[]) ?? []).map((g) => g.id));

  for (const [i, g] of grupos.entries()) {
    if (!g.nome.trim()) return { ok: false as const, mensagem: `Dê um nome pro grupo ${i + 1} (ex.: “Escolha o sabor”).` };
    const sincronizado = !!g.id && doCardapio.has(g.id);
    if (!sincronizado && g.opcoes.length === 0) return { ok: false as const, mensagem: `O grupo “${g.nome}” está sem opções.` };
    if (!sincronizado && g.opcoes.some((o) => !o.nome.trim())) return { ok: false as const, mensagem: `Tem opção sem nome no grupo “${g.nome}”.` };
    if (g.min < 0 || g.max < 1 || g.min > g.max) return { ok: false as const, mensagem: `Confira o “de … até …” do grupo “${g.nome}”.` };
  }
  // Grupo que puxa do cardápio do dia não sai daqui (é configurado nas marmitas).
  for (const id of doCardapio) if (!grupos.some((g) => g.id === id)) return { ok: false as const, mensagem: "Os grupos que vêm do cardápio do dia não podem ser excluídos aqui." };

  const mantidos = new Set<string>();
  for (const [ordem, g] of grupos.entries()) {
    const max = Math.min(50, Math.round(g.max));
    const min = Math.min(max, Math.max(0, Math.round(g.min)));
    const dados = { nome: g.nome.trim().slice(0, 100), min, max, permite_repetir: max > 1 && !!g.permite_repetir, ordem };
    let grupoId = g.id && idsAtuais.has(g.id) ? g.id : null;
    if (grupoId) {
      const { error } = await supabase.from("pdv_item_grupos").update(dados).eq("id", grupoId);
      if (error) return { ok: false as const, mensagem: "Não deu pra salvar. Confira a internet e tente de novo." };
    } else {
      const { data: novo, error } = await supabase.from("pdv_item_grupos").insert({ ...dados, item_id: itemId }).select("id").single();
      if (error || !novo) return { ok: false as const, mensagem: "Não deu pra salvar. Confira a internet e tente de novo." };
      grupoId = (novo as { id: string }).id;
    }
    mantidos.add(grupoId);
    if (doCardapio.has(grupoId)) continue; // opções escritas pelo cardápio do dia

    const { data: opsAtuais } = await supabase.from("pdv_item_opcoes").select("id").eq("grupo_id", grupoId);
    const idsOps = new Set(((opsAtuais as { id: string }[]) ?? []).map((o) => o.id));
    const ficam = new Set<string>();
    const novas: Record<string, unknown>[] = [];
    for (const [oi, o] of g.opcoes.entries()) {
      const linha = { grupo_id: grupoId, nome: o.nome.trim().slice(0, 100), preco: r2(Math.max(0, Number(o.preco) || 0)), ativo: o.ativo !== false, ordem: oi };
      if (o.id && idsOps.has(o.id)) {
        ficam.add(o.id);
        await supabase.from("pdv_item_opcoes").update(linha).eq("id", o.id);
      } else novas.push(linha);
    }
    if (novas.length) {
      const { error } = await supabase.from("pdv_item_opcoes").insert(novas);
      if (error) return { ok: false as const, mensagem: "Não deu pra salvar as opções. Confira a internet e tente de novo." };
    }
    const sair = [...idsOps].filter((id) => !ficam.has(id));
    if (sair.length) await supabase.from("pdv_item_opcoes").delete().in("id", sair);
  }
  const apagar = [...idsAtuais].filter((id) => !mantidos.has(id));
  if (apagar.length) await supabase.from("pdv_item_grupos").delete().in("id", apagar);

  revalidatePath(`/salao/cardapio/adicionais/${itemId}`);
  revalidatePath("/salao/cardapio");
  revalidatePath("/pedir");
  return { ok: true as const };
}

/** Grupos e opções de outro produto, pra copiar (ex.: o “Qual sabor?” das caipiras).
 *  Os que puxam do cardápio do dia não vêm (são das marmitas). */
export async function gruposParaCopiar(origemId: string): Promise<GrupoAdic[]> {
  await exigirAcesso("/salao");
  const supabase = await createClient();
  const { data: gs } = await supabase
    .from("pdv_item_grupos")
    .select("id, nome, min, max, permite_repetir, cardapio_fonte")
    .eq("item_id", origemId)
    .is("cardapio_fonte", null)
    .order("ordem");
  const grupos = (gs as { id: string; nome: string; min: number; max: number; permite_repetir: boolean }[]) ?? [];
  if (!grupos.length) return [];
  const { data: os } = await supabase
    .from("pdv_item_opcoes")
    .select("grupo_id, nome, preco, ativo")
    .in("grupo_id", grupos.map((g) => g.id))
    .order("ordem");
  const opcoes = (os as { grupo_id: string; nome: string; preco: number; ativo: boolean }[]) ?? [];
  return grupos.map((g) => ({
    nome: g.nome,
    min: g.min,
    max: g.max,
    permite_repetir: g.permite_repetir,
    opcoes: opcoes.filter((o) => o.grupo_id === g.id).map((o) => ({ nome: o.nome, preco: Number(o.preco), ativo: o.ativo })),
  }));
}
