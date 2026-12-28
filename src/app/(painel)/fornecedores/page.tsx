import { createClient } from "@/lib/supabase/server";
import { buscarTodasOuErro, conferir } from "@/lib/supabase/todas";
import { modulosDaEmpresa } from "@/lib/modulos-empresa";
import { podeAcessar } from "@/lib/permissoes";
import { perfilDaSessao } from "@/lib/sessao";
import { FornecedoresClient, type FornecedorLinha } from "./client";

export const metadata = { title: "Fornecedores" };

export default async function FornecedoresPage() {
  const supabase = await createClient();
  const [lista, { data: catData }, { data: catProdData }, perfil] = await Promise.all([
    // Ativos e inativos: o inativo some da cotação, mas dá pra reativar aqui.
    buscarTodasOuErro<FornecedorLinha & { fornecedor_produto: { count: number }[] }>((de, ate) =>
      supabase.from("fornecedores").select("*, fornecedor_produto(count)").order("nome").order("id").range(de, ate)),
    // Categorias de despesa (DRE) pro padrão das notas do fornecedor.
    supabase.from("dre_categorias").select("id, tipo, grupo, nome").eq("ativo", true).order("grupo").order("ordem").then(conferir),
    // Categorias de PRODUTO que o fornecedor atende (cotação).
    supabase.from("categorias").select("id, nome").order("nome").then(conferir),
    perfilDaSessao(),
  ]);
  const categorias = ((catData as { id: string; tipo: string; grupo: string; nome: string }[]) ?? []).filter(
    (c) => c.tipo !== "receita" && c.tipo !== "deducao",
  );
  const modulos = await modulosDaEmpresa(perfil?.empresa_id ?? null);
  const abre = (rota: string) => podeAcessar(rota, perfil?.papel === "dono", (perfil?.permissoes as string[] | null) ?? [], modulos);

  return (
    <FornecedoresClient
      fornecedores={lista.map(({ fornecedor_produto, ...f }) => ({ ...f, produtos: fornecedor_produto?.[0]?.count ?? 0 }))}
      categorias={categorias}
      categoriasProduto={(catProdData as { id: string; nome: string }[]) ?? []}
      abreNotas={abre("/notas")}
      abrePedidos={abre("/conferencia")}
    />
  );
}
