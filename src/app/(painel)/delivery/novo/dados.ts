import { createClient } from "@/lib/supabase/server";
import { listarFormas } from "@/lib/formas-pagamento-server";
import { buscarTodas } from "@/lib/supabase/todas";
import { garantirMarmitasDeHoje } from "@/lib/marmitas-do-cardapio";
import { createAdminClient } from "@/lib/supabase/admin";
import { empresaAtualId } from "@/lib/empresa";
import { aPartirDosCombos, type EtapaPreco } from "@/lib/combo-preco";
import { lerModoTaxa, type PromoTele } from "@/lib/delivery-areas";
import { lerCidades } from "@/lib/delivery-cidades";

// Cardápio e configurações da tela de pedido do delivery. "Novo pedido" e
// "Editar pedido" usam os mesmos (27/11/2026).
export async function dadosDoPedido() {
  const supabase = await createClient();
  // 1º acesso do dia: as marmitas passam a oferecer os pratos do cardápio de hoje.
  const empresaId = await empresaAtualId();
  if (empresaId) await garantirMarmitasDeHoje(createAdminClient(), empresaId);

  const [
    { data: itensRows }, { data: catRows }, { data: gruposItem },
    { data: tamanhos }, { data: sabores }, { data: saborPrecos }, { data: bordas }, { data: bordaPrecos },
    { data: grupos }, { data: opcoes }, { data: cfg },
    { data: promosTele }, { count: areasAtivas },
  ] = await Promise.all([
    supabase.from("pdv_itens").select("id, nome, categoria, preco, promo_preco, combo").eq("ativo", true).eq("delivery", true).eq("disponivel", true).order("ordem", { nullsFirst: false }).order("nome"),
    supabase.from("pdv_categorias").select("nome, ordem, canal_app, disponivel").order("ordem"),
    supabase.from("pdv_item_grupos").select("item_id"),
    supabase.from("pdv_pizza_tamanhos").select("id, nome, max_sabores, ordem").order("ordem"),
    supabase.from("pdv_pizza_sabores").select("id, nome").eq("ativo", true).order("ordem"),
    supabase.from("pdv_pizza_sabor_precos").select("sabor_id, tamanho_id, preco"),
    supabase.from("pdv_pizza_bordas").select("id, nome").eq("ativo", true).order("ordem"),
    supabase.from("pdv_pizza_borda_precos").select("borda_id, tamanho_id, preco"),
    supabase.from("pdv_item_grupos").select("id, item_id, nome, min, max, permite_repetir, media, ordem").order("ordem"),
    buscarTodas((de, ate) => supabase.from("pdv_item_opcoes").select("id, grupo_id, nome, preco").eq("ativo", true).order("ordem").order("id").range(de, ate)).then((data) => ({ data })),
    supabase.from("delivery_config").select("taxa_base, preco_km, tempo_preparo_min, config").maybeSingle(),
    // Promoções da tele (grátis / desconto): a tela mostra o que o servidor vai
    // aplicar ao salvar (07/12/2026: a taxa só sumia depois do "Criar pedido").
    supabase.from("delivery_promocoes_tele").select("id, nome, tipo, valor, area_ids, pedido_minimo, dias, hora_ini, hora_fim, validade, ativo").eq("ativo", true),
    supabase.from("delivery_areas").select("id", { count: "exact", head: true }).eq("ativo", true),
  ]);

  // Categoria desligada pro canal App também some aqui (mesmo cardápio do app).
  const catBloqueada = new Set(
    (((catRows as { nome: string; canal_app?: boolean; disponivel?: boolean }[]) ?? [])).filter((c) => c.canal_app === false || c.disponivel === false).map((c) => c.nome),
  );
  const itens = ((itensRows as { id: string; nome: string; categoria: string | null; preco: number; promo_preco?: number | null; combo?: boolean }[]) ?? [])
    .filter((i) => !catBloqueada.has(i.categoria || "Outros"))
    .map((i) => ({
      id: i.id, nome: i.nome, categoria: i.categoria || "Outros", preco: Number(i.promo_preco ?? 0) > 0 ? Number(i.promo_preco) : Number(i.preco) || 0, combo: !!i.combo,
    }));
  const aPartir = aPartirDosCombos(itens, (grupos as (EtapaPreco & { item_id: string })[]) ?? [], (opcoes as { grupo_id: string; preco: number }[]) ?? []);
  for (const i of itens as (typeof itens[number] & { a_partir?: number | null })[]) if (aPartir.has(i.id)) i.a_partir = aPartir.get(i.id);
  const comItens = new Set(itens.map((i) => i.categoria));
  const ordenadas = ((catRows as { nome: string }[]) ?? []).map((c) => c.nome).filter((c) => comItens.has(c));
  const categorias = [...ordenadas, ...[...comItens].filter((c) => !ordenadas.includes(c)).sort()];
  const comComplemento = new Set(((gruposItem as { item_id: string }[]) ?? []).map((g) => g.item_id));

  return {
    itens,
    categorias,
    comComplemento: [...comComplemento],
    pizza: {
      tamanhos: ((tamanhos as { id: string; nome: string; max_sabores: number }[]) ?? []),
      sabores: ((sabores as { id: string; nome: string }[]) ?? []),
      saborPrecos: ((saborPrecos as { sabor_id: string; tamanho_id: string; preco: number }[]) ?? []).map((p) => ({ ...p, preco: Number(p.preco) })),
      bordas: ((bordas as { id: string; nome: string }[]) ?? []),
      bordaPrecos: ((bordaPrecos as { borda_id: string; tamanho_id: string; preco: number }[]) ?? []).map((p) => ({ ...p, preco: Number(p.preco) })),
    },
    complementos: {
      grupos: ((grupos as { id: string; item_id: string; nome: string; min: number; max: number; permite_repetir: boolean }[]) ?? []),
      opcoes: ((opcoes as { id: string; grupo_id: string; nome: string; preco: number }[]) ?? []).map((o) => ({ ...o, preco: Number(o.preco) })),
    },
    formas: await listarFormas("delivery"),
    cfg: {
      taxaBase: Number((cfg as { taxa_base?: number } | null)?.taxa_base ?? 0),
      precoKm: Number((cfg as { preco_km?: number } | null)?.preco_km ?? 0),
      tempoPreparo: Number((cfg as { tempo_preparo_min?: number } | null)?.tempo_preparo_min ?? 40),
      // Cobrança por área (Config → Como cobrar a entrega): a taxa vem da área
      // do endereço, não há "taxa padrão" pra nascer no campo.
      porArea: lerModoTaxa((cfg as { config?: unknown } | null)?.config, (areasAtivas ?? 0) > 0) === "area",
      // Cidades onde entrega (Config): a 1ª já vem escolhida no campo Cidade.
      cidades: lerCidades((cfg as { config?: unknown } | null)?.config),
    },
    promosTele: ((promosTele as unknown as PromoTele[]) ?? []).map((p) => ({ ...p, valor: Number(p.valor), pedido_minimo: p.pedido_minimo != null ? Number(p.pedido_minimo) : null })),
  };
}
