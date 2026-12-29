"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { explicarErro } from "@/lib/erro-amigavel";
import { createClient } from "@/lib/supabase/server";
import { exigirAcesso } from "@/lib/permissoes-server";

type Resultado = { ok: true } | { ok: false; mensagem: string };

/** Contagem de todos os produtos. Quem chama abre a tela dela. */
export async function criarContagem(): Promise<{ ok: true; id: string } | { ok: false; mensagem: string }> {
  await exigirAcesso("/contagens");
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const descricao = `Contagem ${new Date().toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })}`;

  const { data, error } = await supabase
    .from("contagens")
    .insert({ descricao, responsavel_id: user?.id ?? null })
    .select("id")
    .single();

  if (error || !data) return { ok: false, mensagem: explicarErro(error, "Não deu para criar a contagem. Tente de novo.") };
  revalidatePath("/contagens");
  return { ok: true, id: data.id as string };
}

type ItemContagem = {
  produto_id: string;
  qtd_estoque: number;
  qtd_pedir: number;
  contado?: boolean; // marcado quando o item foi contado (inclusive "contei 0")
  parcelas?: unknown; // detalhe por local/etiqueta; null limpa (total mexido à mão)
  precisa_comprar?: boolean | null; // item "precisa comprar?" (migration 0231)
};

// Grava só o que MUDOU no painel (EST-01). Antes o painel mandava todos os
// produtos e apagava o que não estava preenchido NA TELA ABERTA: o que o contador
// gravou pelo link depois que o painel abriu sumia (com as parcelas por local).
//   gravar: o que foi contado/alterado aqui;
//   apagar: o que estava salvo quando a tela abriu e foi esvaziado aqui;
//   zerarSeFaltar (ao finalizar): "contei 0" só pra quem não tem linha nenhuma —
//   se o link gravou nesse meio tempo, a linha dele fica.
export async function salvarContagemItens(
  contagemId: string,
  mudancas: { gravar: ItemContagem[]; apagar?: string[]; zerarSeFaltar?: string[] },
): Promise<{ ok: boolean; gravados: number; mensagem?: string }> {
  await exigirAcesso("/contagens");
  const supabase = await createClient();
  const { data: c } = await supabase.from("contagens").select("status").eq("id", contagemId).maybeSingle();
  if (!c) return { ok: false, gravados: 0, mensagem: "Essa contagem não existe mais." };
  if (c.status === "finalizada") return { ok: false, gravados: 0, mensagem: "Essa contagem já foi finalizada. Reabra antes de mudar." };

  const paraGravar = mudancas.gravar.map(({ produto_id, qtd_estoque, qtd_pedir, parcelas, precisa_comprar }) => ({
    produto_id,
    qtd_estoque,
    qtd_pedir,
    parcelas: parcelas ?? null,
    precisa_comprar: precisa_comprar ?? null,
    contagem_id: contagemId,
  }));
  if (paraGravar.length > 0) {
    const { error } = await supabase.from("contagem_itens").upsert(paraGravar, { onConflict: "contagem_id,produto_id" });
    if (error) return { ok: false, gravados: 0, mensagem: "Não consegui salvar a contagem. Nada foi mudado; tente de novo." };
  }
  if (mudancas.apagar?.length) {
    const { error } = await supabase.from("contagem_itens").delete().eq("contagem_id", contagemId).in("produto_id", mudancas.apagar);
    if (error) return { ok: false, gravados: paraGravar.length, mensagem: "Salvei o que foi contado, mas não consegui limpar os itens esvaziados. Tente de novo." };
  }
  if (mudancas.zerarSeFaltar?.length) {
    const { error } = await supabase.from("contagem_itens").upsert(
      mudancas.zerarSeFaltar.map((produto_id) => ({ produto_id, contagem_id: contagemId, qtd_estoque: 0, qtd_pedir: 0, parcelas: null, precisa_comprar: null })),
      { onConflict: "contagem_id,produto_id", ignoreDuplicates: true },
    );
    if (error) return { ok: false, gravados: paraGravar.length, mensagem: "Não consegui marcar os itens em branco como 0. Tente de novo." };
  }

  revalidatePath(`/contagens/${contagemId}`);
  return { ok: true, gravados: paraGravar.length };
}

export async function finalizarContagem(id: string): Promise<Resultado> {
  await exigirAcesso("/contagens");
  const supabase = await createClient();
  const { error } = await supabase.from("contagens").update({ status: "finalizada" }).eq("id", id);
  if (error) return { ok: false, mensagem: explicarErro(error) };
  revalidatePath(`/contagens/${id}`);
  revalidatePath("/contagens");
  return { ok: true };
}

export async function reabrirContagem(id: string): Promise<Resultado> {
  await exigirAcesso("/contagens");
  const supabase = await createClient();
  const { error } = await supabase.from("contagens").update({ status: "rascunho" }).eq("id", id);
  if (error) return { ok: false, mensagem: explicarErro(error) };
  revalidatePath(`/contagens/${id}`);
  revalidatePath("/contagens");
  return { ok: true };
}

// Remove uma contagem em rascunho. A finalizada já entrou no CMV: apagar mudava o
// CMV de semanas passadas, então é recusada (reabrir primeiro, de propósito) (EST-02).
export async function excluirContagem(id: string): Promise<{ ok: true } | { ok: false; mensagem: string }> {
  await exigirAcesso("/contagens");
  const supabase = await createClient();
  const { data: c, error: errLer } = await supabase.from("contagens").select("status").eq("id", id).maybeSingle();
  if (errLer) return { ok: false, mensagem: "Não consegui ler a contagem. Tente de novo." };
  if (!c) return { ok: false, mensagem: "Essa contagem não existe mais." };
  if (c.status === "finalizada")
    return { ok: false, mensagem: "Contagem finalizada já entrou no CMV e não pode ser removida. Se precisar mesmo, abra e reabra a contagem antes." };
  const { error } = await supabase.from("contagens").delete().eq("id", id);
  if (error) {
    if (error.code === "23503")
      return { ok: false, mensagem: "Essa contagem está ligada a uma cotação ou pedido e não pode ser removida." };
    return { ok: false, mensagem: "Não consegui remover a contagem. Nada foi apagado." };
  }
  revalidatePath("/contagens");
  return { ok: true };
}

// Atribui (ou desatribui) uma categoria a um colaborador nesta contagem.
// Cria uma contagem AVULSA: categorias escolhidas atribuídas a um colaborador,
// já com o link pronto para enviar.
export async function criarContagemAvulsa(
  categoriaIds: string[],
  colaboradorId: string,
) {
  await exigirAcesso("/contagens");
  const supabase = await createClient();
  if (!colaboradorId || categoriaIds.length === 0)
    return { ok: false as const, mensagem: "Escolha as seções e quem vai contar." };

  const {
    data: { user },
  } = await supabase.auth.getUser();

  const { data: cats } = await supabase
    .from("categorias")
    .select("nome")
    .in("id", categoriaIds);
  const nomes = (cats ?? []).map((c) => c.nome).join(", ");
  const hoje = new Date().toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });

  const { data: cont, error: errCont } = await supabase
    .from("contagens")
    .insert({
      descricao: `Avulsa: ${nomes} (${hoje})`,
      responsavel_id: user?.id ?? null,
    })
    .select("id")
    .single();
  if (!cont) return { ok: false as const, mensagem: explicarErro(errCont, "Não deu para criar a contagem. Tente de novo.") };

  const { error: errAtrib } = await supabase.from("contagem_atribuicoes").upsert(
    categoriaIds.map((cid) => ({
      contagem_id: cont.id,
      categoria_id: cid,
      colaborador_id: colaboradorId,
    })),
    { onConflict: "contagem_id,categoria_id" },
  );

  const token = randomUUID().replace(/-/g, "");
  const { error: errLink } = await supabase.from("contagem_links").insert({
    contagem_id: cont.id,
    colaborador_id: colaboradorId,
    token,
  });
  // Sem a divisão ou sem o link ela viraria uma contagem de tudo: desfaz e avisa.
  if (errAtrib || errLink) {
    await supabase.from("contagens").delete().eq("id", cont.id);
    return { ok: false as const, mensagem: explicarErro(errAtrib ?? errLink) };
  }

  revalidatePath("/contagens");
  return { ok: true as const, contagemId: cont.id, token };
}

// Atribui TODAS as categorias a um colaborador (contagem inteira p/ 1 pessoa).
export async function atribuirTudo(contagemId: string, colaboradorId: string): Promise<Resultado> {
  await exigirAcesso("/contagens");
  const supabase = await createClient();
  if (!colaboradorId) return { ok: false, mensagem: "Escolha a pessoa." };

  const { data: cats, error: errCats } = await supabase.from("categorias").select("id");
  if (errCats) return { ok: false, mensagem: explicarErro(errCats) };
  if (cats?.length) {
    const { error } = await supabase.from("contagem_atribuicoes").upsert(
      cats.map((c) => ({
        contagem_id: contagemId,
        categoria_id: c.id,
        colaborador_id: colaboradorId,
      })),
      { onConflict: "contagem_id,categoria_id" },
    );
    if (error) return { ok: false, mensagem: explicarErro(error) };
  }

  const { data: existente } = await supabase
    .from("contagem_links")
    .select("id")
    .eq("contagem_id", contagemId)
    .eq("colaborador_id", colaboradorId)
    .maybeSingle();
  if (!existente) {
    const { error } = await supabase.from("contagem_links").insert({
      contagem_id: contagemId,
      colaborador_id: colaboradorId,
      token: randomUUID().replace(/-/g, ""),
    });
    if (error) return { ok: false, mensagem: explicarErro(error) };
  }

  // Remove links de quem ficou sem categoria.
  const { data: links } = await supabase
    .from("contagem_links")
    .select("id, colaborador_id")
    .eq("contagem_id", contagemId);
  const remover = (links ?? [])
    .filter((l) => l.colaborador_id !== colaboradorId)
    .map((l) => l.id);
  if (remover.length > 0) {
    await supabase.from("contagem_links").delete().in("id", remover);
  }

  revalidatePath(`/contagens/${contagemId}/atribuir`);
  return { ok: true };
}

export async function salvarAtribuicao(
  contagemId: string,
  categoriaId: string,
  colaboradorId: string | null,
): Promise<Resultado> {
  await exigirAcesso("/contagens");
  const supabase = await createClient();

  if (!colaboradorId) {
    const { error } = await supabase
      .from("contagem_atribuicoes")
      .delete()
      .eq("contagem_id", contagemId)
      .eq("categoria_id", categoriaId);
    if (error) return { ok: false, mensagem: explicarErro(error) };
  } else {
    const { error } = await supabase.from("contagem_atribuicoes").upsert(
      {
        contagem_id: contagemId,
        categoria_id: categoriaId,
        colaborador_id: colaboradorId,
      },
      { onConflict: "contagem_id,categoria_id" },
    );
    if (error) return { ok: false, mensagem: explicarErro(error) };

    // Garante um link (token) para este colaborador nesta contagem.
    const { data: existente } = await supabase
      .from("contagem_links")
      .select("id")
      .eq("contagem_id", contagemId)
      .eq("colaborador_id", colaboradorId)
      .maybeSingle();
    if (!existente) {
      const { error: errLink } = await supabase.from("contagem_links").insert({
        contagem_id: contagemId,
        colaborador_id: colaboradorId,
        token: randomUUID().replace(/-/g, ""),
      });
      if (errLink) return { ok: false, mensagem: explicarErro(errLink) };
    }
  }

  // Remove links de colaboradores que não têm mais nenhuma categoria aqui.
  // Se esta leitura falhar, nenhum link é tirado (senão sairiam todos).
  const { data: comAtrib } = await supabase
    .from("contagem_atribuicoes")
    .select("colaborador_id")
    .eq("contagem_id", contagemId);
  if (!comAtrib) return { ok: true };
  const ativos = new Set(
    (comAtrib ?? []).map((a) => a.colaborador_id).filter(Boolean),
  );
  const { data: links } = await supabase
    .from("contagem_links")
    .select("id, colaborador_id")
    .eq("contagem_id", contagemId);
  const remover = (links ?? [])
    .filter((l) => !ativos.has(l.colaborador_id))
    .map((l) => l.id);
  if (remover.length > 0) {
    await supabase.from("contagem_links").delete().in("id", remover);
  }

  revalidatePath(`/contagens/${contagemId}/atribuir`);
  return { ok: true };
}
