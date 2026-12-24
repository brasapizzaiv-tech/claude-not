import { createClient } from "@/lib/supabase/server";
import { buscarTodas } from "@/lib/supabase/todas";
import type { Produto, Categoria } from "@/lib/types";
import { ProdutosClient } from "./client";

export default async function ProdutosPage({
  searchParams,
}: {
  searchParams: Promise<{ categoria?: string }>;
}) {
  const { categoria } = await searchParams;
  const supabase = await createClient();
  const [produtos, desativados, { data: categorias }, { data: fornecedores }] =
    await Promise.all([
      buscarTodas<Produto>((de, ate) => supabase
        .from("produtos")
        .select("*, categorias(nome)")
        .eq("ativo", true)
        .order("nome")
        .order("id")
        .range(de, ate)),
      // Os mesclados ficam de fora: viraram outro produto.
      buscarTodas<Produto>((de, ate) => supabase
        .from("produtos")
        .select("*, categorias(nome)")
        .eq("ativo", false)
        .is("mesclado_em", null)
        .order("nome")
        .order("id")
        .range(de, ate)),
      supabase.from("categorias").select("id, nome").order("nome"),
      supabase.from("fornecedores").select("id, nome").eq("ativo", true).order("nome"),
    ]);

  // fornecedor_produto pode passar de 1000 linhas (o PostgREST corta em 1000),
  // então busca paginando por faixas até trazer tudo.
  const vinculos = await buscarTodas<{ produto_id: string; fornecedor_id: string }>((de, ate) =>
    supabase.from("fornecedor_produto").select("produto_id, fornecedor_id").order("id").range(de, ate),
  );

  return (
    <ProdutosClient
      produtos={produtos}
      desativados={desativados}
      categorias={(categorias as Categoria[]) ?? []}
      categoriaInicial={categoria ?? ""}
      fornecedores={(fornecedores as { id: string; nome: string }[]) ?? []}
      vinculos={vinculos}
    />
  );
}
