import { createClient } from "@/lib/supabase/server";
import { PdvClient, type ItemMenu } from "./pdv-client";
import { pixConfigurado } from "@/lib/pix";
import { listarFormas } from "@/lib/formas-pagamento-server";
import { FORMAS_FIXAS_VENDA } from "@/lib/formas-pagamento";
import { lerNfceAuto } from "../salao/fiscal-actions";
import { buscarTodas, buscarPorLotes } from "@/lib/supabase/todas";
import type { Grupo, Opcao } from "@/components/delivery-pedido-ui";
import { conveniosDoCaixa, equipeDoCaixa } from "@/lib/caixa-dados-server";

export const metadata = { title: "PDV" };

export default async function PdvPage() {
  const supabase = await createClient();
  // Combo fica fora: é só do delivery e do app (o PDV não monta etapas e venderia a R$ 0).
  const [{ data: itensRows }, { data: catRows }] = await Promise.all([
    supabase.from("pdv_itens").select("id, nome, categoria, preco, promo_preco, por_kg").eq("ativo", true).eq("canal_pdv", true).eq("disponivel", true).eq("combo", false).order("ordem", { nullsFirst: false }).order("nome"),
    supabase.from("pdv_categorias").select("nome, ordem, disponivel, canal_pdv").order("ordem"),
  ]);

  // Categoria desligada pro canal PDV esconde os produtos dela.
  const catBloqueada = new Set(
    (((catRows as { nome: string; canal_pdv?: boolean; disponivel?: boolean }[]) ?? [])).filter((c) => c.canal_pdv === false || c.disponivel === false).map((c) => c.nome),
  );
  const itens: ItemMenu[] = ((itensRows as { id: string; nome: string; categoria: string | null; preco: number; promo_preco?: number | null; por_kg?: boolean }[]) ?? [])
    .filter((i) => !catBloqueada.has(i.categoria || "Outros"))
    .map((i) => ({
      id: i.id,
      nome: i.nome,
      categoria: i.categoria || "Outros",
      preco: Number(i.promo_preco ?? 0) > 0 ? Number(i.promo_preco) : Number(i.preco) || 0,
      porKg: !!i.por_kg,
    }));

  // Adicionais (29/11/2026): produto com grupos abre a mesma janela de escolha
  // do garçom (sabor da caipira, escolhas da marmita). Em páginas: são centenas.
  const ids = itens.map((i) => i.id);
  const grupos = ids.length
    ? await buscarPorLotes<Grupo>(ids, (lote) => supabase.from("pdv_item_grupos").select("id, item_id, nome, min, max, permite_repetir, media, ordem").in("item_id", lote).order("ordem"))
    : [];
  grupos.sort((a, b) => ((a as Grupo & { ordem?: number }).ordem ?? 0) - ((b as Grupo & { ordem?: number }).ordem ?? 0));
  const opcoes = grupos.length
    ? (await buscarPorLotes<Opcao & { ordem?: number }>(grupos.map((g) => g.id), (lote) =>
        buscarTodas((de, ate) => supabase.from("pdv_item_opcoes").select("id, grupo_id, nome, preco, ordem").in("grupo_id", lote).eq("ativo", true).order("ordem").order("id").range(de, ate)).then((data) => ({ data, error: null })),
      )).sort((a, b) => (a.ordem ?? 0) - (b.ordem ?? 0)).map((o) => ({ id: o.id, grupo_id: o.grupo_id, nome: o.nome, preco: Number(o.preco) }))
    : [];

  const comItens = new Set(itens.map((i) => i.categoria));
  const ordenadas = ((catRows as { nome: string }[]) ?? []).map((c) => c.nome).filter((c) => comItens.has(c));
  const categorias = [...ordenadas, ...[...comItens].filter((c) => !ordenadas.includes(c)).sort()];

  const nfce = await lerNfceAuto();
  // Pra tela de pagamento (a mesma do caixa do salão): funcionários com o que
  // já devem (Compra da equipe) e os convênios. Saldo cliente e Compra da equipe são fixos.
  const [colaboradores, convenios] = await Promise.all([equipeDoCaixa(supabase), conveniosDoCaixa(supabase)]);
  const formas = [...(await listarFormas("pdv")), ...FORMAS_FIXAS_VENDA];
  return <PdvClient complementos={{ grupos, opcoes }} itens={itens} categorias={categorias} pixAtivo={pixConfigurado()} nfce={nfce} formas={formas} colaboradores={colaboradores} convenios={convenios} />;
}
