import { notFound } from "next/navigation";
import type { Referencia } from "@/lib/contagem-referencia";
import { modulosDaEmpresa } from "@/lib/modulos-empresa";
import { podeAcessar } from "@/lib/permissoes";
import { perfilDaSessao } from "@/lib/sessao";
import { createClient } from "@/lib/supabase/server";
import { buscarTodas, buscarTodasOuErro, conferir } from "@/lib/supabase/todas";
import type { Contagem } from "@/lib/types";
import { ContarClient, type ItemSalvo, type ProdutoContado } from "./contar";

export const metadata = { title: "Contagem" };

type Prod = { id: string; nome: string; unidade: string; contagem_sim_nao: boolean | null; categorias: { nome: string } | null };

export default async function ContagemPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ finalizar?: string }> }) {
  const [{ id }, { finalizar }] = await Promise.all([params, searchParams]);
  const supabase = await createClient();
  // Se a contagem tem categorias atribuídas (divisão/avulsa/agendada), mostra
  // SÓ essas seções. Sem atribuição = contagem geral (todos os produtos).
  const [{ data: contagem }, { data: atrib }, perfil] = await Promise.all([
    supabase.from("contagens").select("*").eq("id", id).maybeSingle(),
    supabase.from("contagem_atribuicoes").select("categoria_id").eq("contagem_id", id).then(conferir),
    perfilDaSessao(),
  ]);
  if (!contagem) notFound();
  const catIds = [...new Set((atrib ?? []).map((a) => a.categoria_id as string).filter(Boolean))];

  const [produtos, itens, ref, modulos] = await Promise.all([
    buscarTodasOuErro<Prod>((de, ate) => {
      const q = supabase.from("produtos").select("id, nome, unidade, contagem_sim_nao, categorias(nome)").eq("ativo", true).order("nome").order("id");
      return (catIds.length ? q.in("categoria_id", catIds) : q).range(de, ate) as never;
    }),
    buscarTodasOuErro<ItemSalvo>((de, ate) => supabase.from("contagem_itens").select("produto_id, qtd_estoque, parcelas, precisa_comprar").eq("contagem_id", id).order("produto_id").range(de, ate)),
    // Só ajuda a conferir: se falhar, a contagem abre do mesmo jeito.
    buscarTodas<Referencia>((de, ate) => supabase.rpc("contagem_referencia", { p_contagem_id: id }).order("produto_id").range(de, ate)),
    modulosDaEmpresa(perfil?.empresa_id ?? null),
  ]);
  const c = contagem as Contagem;
  return (
    <ContarClient contagem={{ id: c.id, nome: c.descricao ?? "Contagem", finalizada: c.status === "finalizada" }} pedirFinalizar={finalizar === "1" && c.status !== "finalizada"}
      abreCotacoes={podeAcessar("/cotacoes", perfil?.papel === "dono", (perfil?.permissoes as string[] | null) ?? [], modulos)}
      produtos={produtos.map((p): ProdutoContado => ({ id: p.id, nome: p.nome, unidade: p.unidade, categoria: p.categorias?.nome ?? "Sem categoria", simNao: p.contagem_sim_nao === true }))} itens={itens} referencia={ref} />
  );
}
