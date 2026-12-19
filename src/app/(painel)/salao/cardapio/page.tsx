import { createClient } from "@/lib/supabase/server";
import { buscarTodas } from "@/lib/supabase/todas";
import Link from "next/link";
import { Icone } from "@/components/icone";
import { semPerfilFiscal } from "@/lib/fiscal/sem-perfil";
import { perfilDaSessao } from "@/lib/sessao";
import { CardapioClient } from "./client";
import type { Horarios } from "@/lib/disponibilidade";

export const metadata = { title: "Cardápio" };

type ItemRow = {
  id: string; nome: string; categoria: string | null; preco: number; promo_preco: number | null; ativo: boolean;
  delivery: boolean; canal_app: boolean; canal_garcom: boolean; canal_pdv: boolean; disponivel: boolean;
  horarios: Horarios; foto_url: string | null; descricao: string | null; por_kg?: boolean; combo?: boolean; perfil_fiscal_id: string | null;
};

export default async function CardapioPage({ searchParams }: { searchParams: Promise<{ cat?: string }> }) {
  const sp = await searchParams;
  const supabase = await createClient();
  const [{ data: cfg }, itens, { data: cats }, gruposRows, { data: tamanhos }, sabores, precos, { data: bordas }, { data: bordaPrecos }, { count: perfis }, sessao] = await Promise.all([
    supabase.from("pdv_config").select("chave, valor"),
    // Em páginas: a busca da tela procura em todos os produtos (o banco corta em 1000).
    buscarTodas<ItemRow>((de, ate) =>
      supabase
        .from("pdv_itens")
        .select("id, nome, categoria, preco, promo_preco, ativo, delivery, canal_app, canal_garcom, canal_pdv, disponivel, horarios, foto_url, descricao, por_kg, combo, perfil_fiscal_id")
        .order("ordem", { nullsFirst: false })
        .order("nome")
        .order("id")
        .range(de, ate),
    ),
    supabase.from("pdv_categorias").select("id, nome, ordem, disponivel, horarios, canal_app, canal_garcom, canal_pdv, perfil_fiscal_id").order("ordem"),
    buscarTodas<{ item_id: string }>((de, ate) => supabase.from("pdv_item_grupos").select("item_id").order("id").range(de, ate)),
    supabase.from("pdv_pizza_tamanhos").select("id, nome, max_sabores, fatias, ordem").order("ordem"),
    buscarTodas<{ id: string; nome: string; foto_url: string | null; descricao: string | null }>((de, ate) =>
      supabase
        .from("pdv_pizza_sabores")
        .select("id, nome, ativo, foto_url, descricao, tipo, rodizio, em_falta_ate")
        .eq("ativo", true)
        .order("ordem")
        .order("id")
        .range(de, ate),
    ),
    buscarTodas<{ sabor_id: string; tamanho_id: string; preco: number }>((de, ate) =>
      supabase.from("pdv_pizza_sabor_precos").select("sabor_id, tamanho_id, preco").order("sabor_id").order("tamanho_id").range(de, ate),
    ),
    // Bordas: as desligadas vêm junto, pra religar pela chave.
    supabase.from("pdv_pizza_bordas").select("id, nome, ativo").order("ordem").order("nome"),
    supabase.from("pdv_pizza_borda_precos").select("borda_id, tamanho_id, preco"),
    supabase.from("perfis_fiscais").select("id", { count: "exact", head: true }).eq("ativo", true),
    perfilDaSessao(),
  ]);
  // Só avisa em casa que usa perfil fiscal; o resto emite tudo pelo padrão.
  const semPerfil = perfis ? semPerfilFiscal(itens.filter((i) => i.ativo), cats ?? []) : [];
  const dono = sessao?.papel === "dono";
  const config: Record<string, string> = {};
  for (const r of cfg ?? []) config[r.chave] = r.valor;
  const comAdicionais = [...new Set(gruposRows.map((g) => g.item_id))];

  return (
    <div className="pagina">
      <h1 className="titulo-pagina">Cardápio</h1>
      <p className="mb-5 mt-1 text-texto-suave">
        Um cardápio só pro salão, o garçom, o PDV e o app do cliente. Escolha a categoria à esquerda; em cada produto, as chaves
        dizem onde ele aparece e se está vendendo agora.
      </p>
      {semPerfil.length > 0 && (
        <div className="mb-5 flex flex-wrap items-center gap-3 rounded-cartao bg-destaque p-4 text-texto">
          <Icone nome="alerta" tamanho={20} />
          <div className="min-w-0 flex-1 basis-64">
            <p className="font-bold">{semPerfil.length === 1 ? "1 produto sem perfil fiscal" : `${semPerfil.length} produtos sem perfil fiscal`}</p>
            <p className="text-sm text-texto-suave">Na nota, eles saem com a classificação padrão da Config fiscal.{!dono && " Quem escolhe o perfil é o dono."}</p>
          </div>
          {dono && <Link href="/fiscal/perfis?ver=sem-perfil#itens" className="btn-mini">Ver e resolver</Link>}
        </div>
      )}
      <CardapioClient
        config={config}
        itens={itens}
        categorias={
          (cats as { id: string; nome: string; ordem: number; disponivel: boolean; horarios: Horarios; canal_app: boolean; canal_garcom: boolean; canal_pdv: boolean }[]) ?? []
        }
        comAdicionais={comAdicionais}
        tamanhos={(tamanhos as { id: string; nome: string; max_sabores: number; fatias: number | null }[]) ?? []}
        sabores={sabores}
        precos={precos}
        bordas={(bordas as { id: string; nome: string; ativo: boolean }[] | null) ?? []}
        bordaPrecos={((bordaPrecos as { borda_id: string; tamanho_id: string; preco: number }[] | null) ?? []).map((p) => ({ ...p, preco: Number(p.preco) }))}
        catInicial={sp.cat}
      />
    </div>
  );
}
