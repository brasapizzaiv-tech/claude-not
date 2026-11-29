import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { buscarTodas, buscarPorLotes } from "@/lib/supabase/todas";
import { EditorAdicionais } from "./client";

export const metadata = { title: "Adicionais" };

export default async function AdicionaisPage({ params }: { params: Promise<{ itemId: string }> }) {
  const { itemId } = await params;
  const supabase = await createClient();

  const { data: item } = await supabase.from("pdv_itens").select("id, nome, preco, categoria, combo").eq("id", itemId).maybeSingle();
  if (!item) notFound();
  if ((item as { combo: boolean }).combo) redirect(`/salao/cardapio/combos/${itemId}`);
  const it = item as { id: string; nome: string; preco: number; categoria: string | null };

  const [{ data: gruposRows }, todosGrupos, { data: cat }] = await Promise.all([
    supabase
      .from("pdv_item_grupos")
      .select("id, nome, min, max, permite_repetir, cardapio_fonte, ordem")
      .eq("item_id", itemId)
      .order("ordem"),
    // Produtos que já têm adicionais próprios (pra "Copiar de outro produto").
    buscarTodas<{ item_id: string }>((de, ate) =>
      supabase.from("pdv_item_grupos").select("item_id").is("cardapio_fonte", null).neq("item_id", itemId).order("id").range(de, ate),
    ),
    supabase.from("pdv_categorias").select("id").eq("nome", it.categoria ?? "").maybeSingle(),
  ]);
  // Volta pra categoria do produto na tela do Cardápio.
  const voltar = cat ? `/salao/cardapio?cat=c:${(cat as { id: string }).id}` : "/salao/cardapio";
  const grupos = (gruposRows as { id: string; nome: string; min: number; max: number; permite_repetir: boolean; cardapio_fonte: string | null }[]) ?? [];

  const opcoes = grupos.length
    ? await buscarTodas<{ id: string; grupo_id: string; nome: string; preco: number; ativo: boolean }>((de, ate) =>
        supabase
          .from("pdv_item_opcoes")
          .select("id, grupo_id, nome, preco, ativo")
          .in("grupo_id", grupos.map((g) => g.id))
          .order("ordem")
          .order("id")
          .range(de, ate),
      )
    : [];

  const idsOrigem = [...new Set(todosGrupos.map((g) => g.item_id))];
  const origens = idsOrigem.length
    ? (
        await buscarPorLotes<{ id: string; nome: string; combo: boolean }>(idsOrigem, (lote) =>
          supabase.from("pdv_itens").select("id, nome, combo").in("id", lote),
        )
      )
        .filter((p) => !p.combo)
        .map((p) => ({ id: p.id, nome: p.nome }))
        .sort((a, b) => a.nome.localeCompare(b.nome))
    : [];

  return (
    <div className="pagina">
      <Link href={voltar} className="text-sm font-semibold text-texto-marca hover:underline">
        ← {it.categoria ?? "Cardápio"}
      </Link>
      <h1 className="mt-2 titulo-pagina">Adicionais · {it.nome}</h1>
      <p className="mb-5 mt-1 max-w-3xl text-sm text-texto-suave">
        O que o cliente escolhe junto com o produto, em grupos (ex.: “Qual sabor?”, “Adicionais”). Cada grupo diz quantas opções
        pode escolher; o preço da opção é somado ao do produto (R$ 0,00 = sem custo). Vale no garçom, na comanda, no delivery e no app.
      </p>
      <EditorAdicionais
        itemId={itemId}
        inicial={grupos.map((g) => ({
          id: g.id,
          nome: g.nome,
          min: g.min,
          max: g.max,
          permite_repetir: g.permite_repetir,
          doCardapio: !!g.cardapio_fonte,
          opcoes: opcoes.filter((o) => o.grupo_id === g.id).map((o) => ({ id: o.id, nome: o.nome, preco: Number(o.preco), ativo: o.ativo })),
        }))}
        origens={origens}
      />
    </div>
  );
}
