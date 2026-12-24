import { sessaoGarcom, destinoSemSessaoGarcom } from "@/lib/garcom-auth";
import { redirect } from "next/navigation";
import { GarcomPedido, type ItemMenu } from "./garcom-pedido";
import { buscarTodas } from "@/lib/supabase/todas";
import { lerMesasPuladas, numerosDasMesas } from "@/lib/mesas";

// (fora do componente por causa da regra de pureza do React)
const trintaDiasAtras = () => new Date(Date.now() - 30 * 86400000).toISOString();

export default async function GarcomMesaPage({
  params,
  searchParams,
}: {
  params: Promise<{ mesa: string }>;
  searchParams: Promise<{ comanda?: string }>;
}) {
  const { mesa: mesaRaw } = await params;
  const { comanda: comandaInicial } = await searchParams;
  const mesa = decodeURIComponent(mesaRaw);
  const sessao = await sessaoGarcom();
  if (!sessao) redirect(await destinoSemSessaoGarcom());
  const supabase = sessao.db;

  const [
    { data: itensRows }, { data: catRows }, { data: comRows }, { data: cfgRows },
    { data: gruposItem }, { data: tamanhos }, { data: sabores }, { data: saborPrecos },
    { data: bordas }, { data: bordaPrecos }, { data: grupos }, { data: opcoes },
  ] = await Promise.all([
    // Combo é só do delivery e do app (o garçom não monta etapas).
    supabase.from("pdv_itens").select("id, nome, categoria, preco, promo_preco, por_kg").eq("ativo", true).eq("canal_garcom", true).eq("disponivel", true).eq("combo", false).order("ordem", { nullsFirst: false }).order("nome"),
    supabase.from("pdv_categorias").select("nome, ordem, disponivel, canal_garcom").eq("disponivel", true).order("ordem"),
    supabase.from("pdv_comandas").select("id, numero, valor_buffet, obs_mesa, atencao_mesa, conta_pedida_em, conta_pedida_por").eq("mesa", mesa).eq("status", "aberta").order("numero"),
    supabase.from("pdv_config").select("chave, valor").in("chave", ["qtd_mesas", "mesas_puladas"]),
    supabase.from("pdv_item_grupos").select("item_id"),
    supabase.from("pdv_pizza_tamanhos").select("id, nome, max_sabores, ordem").order("ordem"),
    supabase.from("pdv_pizza_sabores").select("id, nome, foto_url, descricao").eq("ativo", true).order("ordem"),
    supabase.from("pdv_pizza_sabor_precos").select("sabor_id, tamanho_id, preco"),
    supabase.from("pdv_pizza_bordas").select("id, nome").eq("ativo", true).order("ordem"),
    supabase.from("pdv_pizza_borda_precos").select("borda_id, tamanho_id, preco"),
    // Em páginas: as opções dos adicionais já passam de 500 e o banco corta em 1000.
    buscarTodas((de, ate) => supabase.from("pdv_item_grupos").select("id, item_id, nome, min, max, permite_repetir, media, ordem").order("ordem").order("id").range(de, ate)).then((data) => ({ data })),
    buscarTodas((de, ate) => supabase.from("pdv_item_opcoes").select("id, grupo_id, nome, preco").eq("ativo", true).order("ordem").order("id").range(de, ate)).then((data) => ({ data })),
  ]);
  const comRaw = (comRows as { id: string; numero: number; valor_buffet: number | null; obs_mesa: string | null; atencao_mesa: string | null; conta_pedida_em: string | null; conta_pedida_por: string | null }[]) ?? [];

  // Itens lançados de cada comanda (histórico) + total (itens + buffet).
  const comandaIds = comRaw.map((c) => c.id);
  const itensPorComanda = new Map<string, { descricao: string; qtd: number; preco: number; lanc: string | null; hora: string; pago: string | null }[]>();
  if (comandaIds.length > 0) {
    const { data: itRows } = await supabase
      .from("pdv_comanda_itens")
      .select("comanda_id, descricao, qtd, preco_unit, criado_em, lancamento_id, pago, valor_pago")
      .in("comanda_id", comandaIds)
      .order("criado_em", { ascending: true });
    for (const it of (itRows as { comanda_id: string; descricao: string; qtd: number; preco_unit: number; criado_em: string; lancamento_id: string | null; pago: boolean; valor_pago: number | null }[]) ?? []) {
      const lista = itensPorComanda.get(it.comanda_id) ?? [];
      const hora = new Date(it.criado_em).toLocaleTimeString("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" });
      lista.push({ descricao: it.descricao, qtd: Number(it.qtd), preco: Number(it.preco_unit), lanc: it.lancamento_id, hora, pago: it.pago ? "pago" : Number(it.valor_pago ?? 0) > 0.005 ? "pago em parte" : null });
      itensPorComanda.set(it.comanda_id, lista);
    }
  }
  const comandas = comRaw.map((c) => {
    const itens = itensPorComanda.get(c.id) ?? [];
    const totalItens = itens.reduce((s, i) => s + i.qtd * i.preco, 0);
    return {
      id: c.id,
      numero: c.numero,
      buffet: Number(c.valor_buffet ?? 0),
      obsMesa: c.obs_mesa ?? null,
      atencaoMesa: c.atencao_mesa ?? null,
      contaPedida: c.conta_pedida_em
        ? { hora: new Date(c.conta_pedida_em).toLocaleTimeString("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" }), por: c.conta_pedida_por ?? null }
        : null,
      itens,
      total: totalItens + Number(c.valor_buffet ?? 0),
    };
  });

  // Lista de mesas para o "Trocar mesa" (todas, menos a atual).
  const cfgMesas = new Map(((cfgRows as { chave: string; valor: string }[] | null) ?? []).map((r) => [r.chave, r.valor]));
  const qtdMesas = Number(cfgMesas.get("qtd_mesas") || 40);
  const mesas = ["Balcão", ...numerosDasMesas(qtdMesas, lerMesasPuladas(cfgMesas.get("mesas_puladas"))).map((n) => `Mesa ${n}`), "Balança"].filter(
    (m) => m !== mesa,
  );

  // Categoria desligada pro canal Garçom esconde os produtos dela.
  const catBloqueada = new Set(
    (((catRows as { nome: string; canal_garcom?: boolean }[]) ?? [])).filter((c) => c.canal_garcom === false).map((c) => c.nome),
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

  // "Mais pedidos": quanto cada produto saiu nos últimos 30 dias (de 1000 em
  // 1000 — o banco corta cada consulta em 1000 linhas e são ~1.500 por mês).
  const desde = trintaDiasAtras();
  const vendidos = new Map<string, number>();
  for (let de = 0; de < 20000; de += 1000) {
    const { data: pag } = await supabase
      .from("pdv_comanda_itens")
      .select("item_id, qtd")
      .gte("criado_em", desde)
      .not("item_id", "is", null)
      .order("id")
      .range(de, de + 999);
    const linhas = (pag as { item_id: string; qtd: number }[]) ?? [];
    for (const l of linhas) vendidos.set(l.item_id, (vendidos.get(l.item_id) ?? 0) + Number(l.qtd || 0));
    if (linhas.length < 1000) break;
  }
  const maisPedidos = [...itens]
    .sort((a, b) => (vendidos.get(b.id) ?? 0) - (vendidos.get(a.id) ?? 0) || a.nome.localeCompare(b.nome, "pt-BR"))
    .map((i) => i.id);

  // Ordem das categorias: as do cardápio (com itens) + as que sobraram.
  const comItens = new Set(itens.map((i) => i.categoria));
  const ordenadas = ((catRows as { nome: string }[]) ?? []).map((c) => c.nome).filter((c) => comItens.has(c));
  const categorias = [...ordenadas, ...[...comItens].filter((c) => !ordenadas.includes(c)).sort()];

  return (
    <GarcomPedido
      mesa={mesa}
      itens={itens}
      categorias={categorias}
      maisPedidos={maisPedidos}
      comandas={comandas}
      mesas={mesas}
      comandaInicial={comandas.some((c) => c.id === comandaInicial) ? comandaInicial : undefined}
      comComplemento={[...new Set(((gruposItem as { item_id: string }[]) ?? []).map((g) => g.item_id))]}
      pizza={{
        tamanhos: ((tamanhos as { id: string; nome: string; max_sabores: number }[]) ?? []),
        sabores: ((sabores as { id: string; nome: string; foto_url: string | null; descricao: string | null }[]) ?? []),
        saborPrecos: ((saborPrecos as { sabor_id: string; tamanho_id: string; preco: number }[]) ?? []).map((p) => ({ ...p, preco: Number(p.preco) })),
        bordas: ((bordas as { id: string; nome: string }[]) ?? []),
        bordaPrecos: ((bordaPrecos as { borda_id: string; tamanho_id: string; preco: number }[]) ?? []).map((p) => ({ ...p, preco: Number(p.preco) })),
      }}
      complementos={{
        grupos: ((grupos as { id: string; item_id: string; nome: string; min: number; max: number; permite_repetir: boolean }[]) ?? []),
        opcoes: ((opcoes as { id: string; grupo_id: string; nome: string; preco: number }[]) ?? []).map((o) => ({ ...o, preco: Number(o.preco) })),
      }}
    />
  );
}
