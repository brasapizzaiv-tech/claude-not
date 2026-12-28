"use server";
import { exigirAcesso } from "@/lib/permissoes-server";

import { revalidatePath } from "next/cache";
import { empresaAtualId } from "@/lib/empresa";
import { hojeSP, somarDias } from "@/lib/etiqueta-vencimentos";
import { createClient } from "@/lib/supabase/server";
import { buscarPorLotesOuErro, buscarTodasOuErro, conferir } from "@/lib/supabase/todas";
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
    const prods = await buscarTodasOuErro<{ id: string }>((de, ate) => supabase.from("produtos").select("id").in("categoria_id", add).eq("ativo", true).eq("exclusivo", false).order("id").range(de, ate));
    const ids = prods.map((p) => p.id);
    const vinc = await buscarPorLotesOuErro<{ produto_id: string; fornecedor_id: string }>(ids, (lote) => supabase.from("fornecedor_produto").select("produto_id, fornecedor_id").in("produto_id", lote), 40); // lote pequeno: a resposta não pode passar de 1000 vínculos
    const fornIds = [...new Set(vinc.map((v) => v.fornecedor_id))];
    const inativos = new Set((await buscarPorLotesOuErro<{ id: string }>(fornIds, (lote) => supabase.from("fornecedores").select("id").in("id", lote).eq("ativo", false))).map((f) => f.id));
    const ativos = ativosPorProduto(vinc, inativos);
    const linhas = ids.filter((pid) => !soDeOutro(ativos.get(pid), fornecedorId)).map((pid) => ({ fornecedor_id: fornecedorId, produto_id: pid }));
    for (let i = 0; i < linhas.length; i += 500) {
      conferir(await supabase.from("fornecedor_produto").upsert(linhas.slice(i, i + 500), { onConflict: "fornecedor_id,produto_id", ignoreDuplicates: true }));
    }
  }
  if (rem.length) {
    const ids = (await buscarTodasOuErro<{ id: string }>((de, ate) => supabase.from("produtos").select("id").in("categoria_id", rem).eq("exclusivo", false).order("id").range(de, ate))).map((p) => p.id);
    for (let i = 0; i < ids.length; i += 150) {
      conferir(await supabase.from("fornecedor_produto").delete().eq("fornecedor_id", fornecedorId).in("produto_id", ids.slice(i, i + 150)));
    }
  }
}

export async function salvarFornecedor(formData: FormData): Promise<{ ok: true; id: string; aviso?: string } | { ok: false; mensagem: string }> {
  await exigirAcesso("/fornecedores");
  const supabase = await createClient();
  const id = formData.get("id") as string | null;
  const payload = dados(formData);
  const categoriaIds = formData.getAll("categoria_ids").map(String).filter(Boolean);

  if (!payload.nome) return { ok: false, mensagem: "Escreva o nome do fornecedor." };

  // Só os dados primeiro. As categorias marcadas entram no cadastro depois de os
  // produtos ligarem: se parar no meio, salvar de novo refaz a ligação inteira.
  const { data, error } = id
    ? await supabase.from("fornecedores").update(payload).eq("id", id).select("id, categoria_ids").maybeSingle()
    : await supabase.from("fornecedores").insert(payload).select("id, categoria_ids").single();
  if (error || !data) return { ok: false, mensagem: "Não deu para salvar. Confira a internet e tente de novo." };
  const fornecedorId = data.id as string;
  let aviso: string | undefined;
  try {
    await sincronizarCategoriasFornecedor(supabase, fornecedorId, categoriaIds, (data.categoria_ids as string[] | null) ?? []);
    conferir(await supabase.from("fornecedores").update({ categoria_ids: categoriaIds }).eq("id", fornecedorId));
  } catch {
    aviso = "O cadastro foi salvo, mas o que ele vende não. Abra em Editar, confira as categorias e salve de novo.";
  }
  revalidatePath("/fornecedores");
  revalidatePath("/produtos");
  return { ok: true, id: fornecedorId, aviso };
}

/** Os últimos 90 dias com o fornecedor. Vem null o que a pessoa não pode ver. */
export async function resumoDoFornecedor(id: string): Promise<{ notas: number | null; pedidos: number | null; aMais: number | null }> {
  await exigirAcesso("/fornecedores");
  const supabase = await createClient();
  const empresa = await empresaAtualId();
  const desde = somarDias(hojeSP(), -90);
  const pode = (rota: string) => exigirAcesso(rota).then(() => true, () => false);
  const [veNotas, vePedidos] = await Promise.all([pode("/notas"), pode("/conferencia")]);
  const [notas, pedidos] = await Promise.all([
    veNotas ? buscarTodasOuErro<{ valor: number }>((de, ate) => supabase.from("notas_fiscais").select("valor").eq("empresa_id", empresa).eq("fornecedor_id", id).neq("situacao", "cancelada").gte("data_emissao", desde).order("id").range(de, ate)) : null,
    vePedidos ? buscarTodasOuErro<{ divergencias: { valor_a_mais?: number } | null }>((de, ate) => supabase.from("pedidos").select("divergencias").eq("empresa_id", empresa).eq("fornecedor_id", id).gte("data", desde).order("id").range(de, ate)) : null,
  ]);
  return {
    notas: notas && notas.reduce((s, n) => s + Number(n.valor), 0),
    pedidos: pedidos && pedidos.length,
    aMais: pedidos && pedidos.reduce((s, p) => s + Number(p.divergencias?.valor_a_mais ?? 0), 0),
  };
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
