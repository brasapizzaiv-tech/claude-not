import { notFound } from "next/navigation";
import { contaDaComanda, type ItemComanda } from "@/lib/comanda-tela";
import { regraDaCozinha } from "@/lib/delivery-core";
import { empresaAtualId } from "@/lib/empresa";
import { maisPedidos } from "@/lib/mais-pedidos";
import { lerMesasPuladas, numerosDasMesas } from "@/lib/mesas";
import { createClient } from "@/lib/supabase/server";
import { buscarTodasOuErro, conferir } from "@/lib/supabase/todas";
import { servicoAgora } from "../../util";
import { TelaComanda } from "./comanda";
import type { Menu, Produto } from "./produtos";

// (fora do componente por causa da regra de pureza do React)
const relogio = () => Date.now();

type LinhaBanco = { id: string; item_id: string | null; descricao: string; qtd: number; preco_unit: number; lancamento_id: string | null; criado_em: string; pago: boolean; valor_pago: number | null; base_pago: number | null };
type ProdutoBanco = { id: string; nome: string; categoria: string | null; preco: number; promo_preco: number | null; por_kg: boolean | null };

export default async function ComandaPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();

  const { data: comanda } = await supabase
    .from("pdv_comandas")
    .select("id, numero, mesa, status, peso, valor_buffet, livre, servico, aberta_em, conta_pedida_em, conta_pedida_por, obs_mesa, atencao_mesa, buffet_pago, buffet_valor_pago, buffet_base_pago")
    .eq("id", id)
    .maybeSingle()
    .then(conferir);
  if (!comanda) notFound();
  const fechada = comanda.status !== "aberta";

  const [linhas, { data: cfgRows }, vaiPraCozinha, menu] = await Promise.all([
    buscarTodasOuErro<LinhaBanco>((de, ate) =>
      supabase
        .from("pdv_comanda_itens")
        .select("id, item_id, descricao, qtd, preco_unit, lancamento_id, criado_em, pago, valor_pago, base_pago")
        .eq("comanda_id", id)
        .order("criado_em")
        .order("id")
        .range(de, ate)),
    supabase.from("pdv_config").select("chave, valor"),
    regraDaCozinha(supabase),
    // Comanda fechada não lança nada: não carrega o cardápio.
    fechada ? null : lerMenu(supabase),
  ]);

  const itens: ItemComanda[] = linhas.map((i) => ({
    id: i.id,
    item_id: i.item_id,
    descricao: i.descricao || "Item",
    qtd: Number(i.qtd),
    preco: Number(i.preco_unit),
    lancamento_id: i.lancamento_id,
    criado_em: i.criado_em,
    pago: !!i.pago,
    valorPago: Number(i.valor_pago ?? 0),
    basePago: Number(i.base_pago ?? 0),
    cozinha: vaiPraCozinha(i.item_id),
  }));

  // Quando cada pedido foi para a impressora. O item guarda a hora em que foi
  // LANÇADO, e daqui ele pode ter sido mandado bem depois.
  const pedidos = [...new Set(itens.map((i) => i.lancamento_id).filter((x): x is string => !!x))];
  const mandadoEm: Record<string, string> = {};
  if (pedidos.length) {
    const { data: fila } = await supabase.from("impressao_fila").select("ref_id, solicitado_em").eq("tipo", "comanda").in("ref_id", pedidos.slice(-150)).order("solicitado_em");
    for (const f of (fila as { ref_id: string; solicitado_em: string }[] | null) ?? []) mandadoEm[f.ref_id] ??= f.solicitado_em;
  }

  const cfg: Record<string, string> = {};
  for (const r of cfgRows ?? []) cfg[r.chave] = r.valor;
  const buffet = {
    valor: Number(comanda.valor_buffet ?? 0),
    pago: !!comanda.buffet_pago,
    valorPago: Number(comanda.buffet_valor_pago ?? 0),
    basePago: Number(comanda.buffet_base_pago ?? 0),
  };
  const percServico = servicoAgora(cfg);
  // Conferida aqui só para o servidor e a tela partirem da mesma conta.
  const conta = contaDaComanda({ itens, buffet, percServico, servicoFechada: fechada ? Number(comanda.servico ?? 0) : null });

  return (
    <TelaComanda
      key={comanda.id}
      comanda={{
        id: comanda.id as string,
        numero: comanda.numero as number,
        mesa: (comanda.mesa as string | null) ?? null,
        fechada,
        peso: Number(comanda.peso ?? 0),
        livre: !!comanda.livre,
        abertaEm: (comanda.aberta_em as string | null) ?? null,
        contaPedida: !!comanda.conta_pedida_em,
        contaPor: (comanda.conta_pedida_por as string | null) ?? null,
        obs: (comanda.obs_mesa as string | null) ?? null,
        atencao: (comanda.atencao_mesa as string | null) ?? null,
        servicoFechada: fechada ? conta.servico : null,
      }}
      buffet={buffet}
      itens={itens}
      mandadoEm={mandadoEm}
      percServico={percServico}
      menu={menu && { ...menu, produtos: menu.produtos.map((p) => ({ ...p, cozinha: vaiPraCozinha(p.id) })), pizzaCozinha: vaiPraCozinha(null) }}
      mesas={["Balcão", ...numerosDasMesas(Number(cfg.qtd_mesas || 40), lerMesasPuladas(cfg.mesas_puladas)).map((n) => `Mesa ${n}`), "Balança"].filter((m) => m !== comanda.mesa)}
      agoraServidor={relogio()}
    />
  );
}

/** Tudo que dá pra lançar: produtos, etapas das marmitas e o montador de pizza. */
async function lerMenu(supabase: Awaited<ReturnType<typeof createClient>>): Promise<Omit<Menu, "pizzaCozinha">> {
  const [{ data: itens }, { data: cats }, tamanhos, sabores, saborPrecos, bordas, bordaPrecos, grupos, opcoes, maisSaem] = await Promise.all([
    // Combo é só do delivery e do app.
    supabase.from("pdv_itens").select("id, nome, categoria, preco, promo_preco, por_kg").eq("ativo", true).eq("disponivel", true).eq("combo", false).order("ordem", { nullsFirst: false }).order("nome"),
    supabase.from("pdv_categorias").select("nome").eq("disponivel", true).order("ordem"),
    supabase.from("pdv_pizza_tamanhos").select("id, nome, max_sabores").order("ordem"),
    supabase.from("pdv_pizza_sabores").select("id, nome, descricao").eq("ativo", true).order("nome"),
    // Em páginas: são muitas linhas e o banco corta em 1000 sem avisar.
    buscarTodasOuErro<{ sabor_id: string; tamanho_id: string; preco: number }>((de, ate) => supabase.from("pdv_pizza_sabor_precos").select("sabor_id, tamanho_id, preco").order("sabor_id").order("tamanho_id").range(de, ate)),
    supabase.from("pdv_pizza_bordas").select("id, nome").eq("ativo", true).order("nome"),
    supabase.from("pdv_pizza_borda_precos").select("borda_id, tamanho_id, preco"),
    buscarTodasOuErro<Menu["grupos"][number]>((de, ate) => supabase.from("pdv_item_grupos").select("id, item_id, nome, min, max, permite_repetir, media").order("ordem").order("id").range(de, ate)),
    buscarTodasOuErro<Menu["opcoes"][number]>((de, ate) => supabase.from("pdv_item_opcoes").select("id, grupo_id, nome, preco").eq("ativo", true).order("ordem").order("id").range(de, ate)),
    empresaAtualId().then((e) => maisPedidos(supabase, e)),
  ]);

  const nomesCat = ((cats as { nome: string }[] | null) ?? []).map((c) => c.nome);
  // Categoria desligada esconde os produtos dela; produto sem categoria aparece em "Outros".
  const ligada = new Set(nomesCat);
  const produtos: Omit<Produto, "cozinha">[] = ((itens as ProdutoBanco[] | null) ?? [])
    .filter((i) => !i.categoria || ligada.has(i.categoria))
    .map((i) => ({ id: i.id, nome: i.nome, categoria: i.categoria || "Outros", preco: Number(i.promo_preco ?? 0) > 0 ? Number(i.promo_preco) : Number(i.preco) || 0, porKg: !!i.por_kg }));
  const usadas = new Set(produtos.map((p) => p.categoria));
  // Só as etapas dos produtos que estão na tela.
  const ids = new Set(produtos.map((p) => p.id));
  const meusGrupos = grupos.filter((g) => ids.has(g.item_id));
  const idsGrupos = new Set(meusGrupos.map((g) => g.id));

  return {
    produtos: produtos as Produto[],
    categorias: [...nomesCat.filter((c) => usadas.has(c)), ...(usadas.has("Outros") && !ligada.has("Outros") ? ["Outros"] : [])],
    maisPedidos: maisSaem.filter((x) => ids.has(x)),
    grupos: meusGrupos,
    opcoes: opcoes.filter((o) => idsGrupos.has(o.grupo_id)).map((o) => ({ ...o, preco: Number(o.preco) })),
    pizza: {
      tamanhos: (tamanhos.data as Menu["pizza"]["tamanhos"] | null) ?? [],
      sabores: (sabores.data as Menu["pizza"]["sabores"] | null) ?? [],
      saborPrecos: saborPrecos.map((p) => ({ ...p, preco: Number(p.preco) })),
      bordas: (bordas.data as Menu["pizza"]["bordas"] | null) ?? [],
      bordaPrecos: ((bordaPrecos.data as Menu["pizza"]["bordaPrecos"] | null) ?? []).map((p) => ({ ...p, preco: Number(p.preco) })),
    },
  };
}
