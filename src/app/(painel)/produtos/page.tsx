import { createClient } from "@/lib/supabase/server";
import { buscarTodasOuErro } from "@/lib/supabase/todas";
import type { Produto, Categoria } from "@/lib/types";
import { TelaProdutos, type Fornecedor } from "./tela-produtos";

async function ler() {
  const supabase = await createClient();
  const produtos = (ativo: boolean) => buscarTodasOuErro<Produto>((de, ate) => {
    const q = supabase.from("produtos").select("*, categorias(nome)").eq("ativo", ativo);
    // Os mesclados ficam de fora: viraram outro produto.
    return (ativo ? q : q.is("mesclado_em", null)).order("nome").order("id").range(de, ate);
  });
  const [ativos, desativados, categorias, fornecedores, vinculos] = await Promise.all([
    produtos(true),
    produtos(false),
    buscarTodasOuErro<Categoria>((de, ate) => supabase.from("categorias").select("id, nome").order("nome").order("id").range(de, ate)),
    // Os desativados vêm junto: produto ligado só a eles não vai para ninguém na cotação.
    buscarTodasOuErro<Fornecedor>((de, ate) => supabase.from("fornecedores").select("id, nome, ativo").order("nome").order("id").range(de, ate)),
    buscarTodasOuErro<{ produto_id: string; fornecedor_id: string }>((de, ate) => supabase.from("fornecedor_produto").select("produto_id, fornecedor_id").order("id").range(de, ate)),
  ]);
  return { ativos, desativados, categorias, fornecedores, vinculos };
}

export default async function ProdutosPage({ searchParams }: { searchParams: Promise<{ categoria?: string }> }) {
  const { categoria } = await searchParams;
  // Se alguma parte não vier, avisa: com os fornecedores pela metade, todo produto
  // pareceria "sem fornecedor".
  const dados = await ler().catch((e: unknown) => { console.error("[produtos] não leu", e); return null; });
  if (!dados)
    return (
      <div className="pagina">
        <h1 className="titulo-pagina">Produtos</h1>
        <div role="alert" className="cartao mt-5 p-10 text-center text-texto-suave">
          <p>Não consegui carregar os produtos agora. Confira a internet e tente de novo.</p>
          <a href="/produtos" className="btn-mini mt-3">Tentar de novo</a>
        </div>
      </div>
    );
  return <TelaProdutos {...dados} categoriaInicial={categoria ?? ""} />;
}
