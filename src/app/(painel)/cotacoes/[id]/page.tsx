import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { buscarTodas, conferir } from "@/lib/supabase/todas";
import { hojeSP } from "@/lib/etiqueta-vencimentos";
import type { Cotacao, Produto } from "@/lib/types";
import { CotacaoClient, type LinhaProduto } from "./cotacao-client";
import { lerEtapas } from "./ler-etapas";
import { sugestaoCompra } from "@/lib/cotacao-sugestao";

export const metadata = { title: "Itens da cotação" };

export default async function CotacaoDetalhePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const supabase = await createClient();

  // Prazo vencido (migration 0247): fecha antes de mostrar.
  await supabase.rpc("cotacoes_fechar_vencidas");
  const { data: cotData } = await supabase
    .from("cotacoes")
    .select("*")
    .eq("id", id)
    .maybeSingle()
    .then(conferir);
  if (!cotData) notFound();
  const cotacao = cotData as Cotacao;

  // Consumo médio por semana (últimas 8 semanas): mesma conta da tela
  // /contagens/consumo e da contagem (consumo_periodos, migrations 0244/0270).
  const desde8 = new Date(new Date(`${hojeSP()}T12:00:00Z`).getTime() - 56 * 86400000).toISOString().slice(0, 10);
  const [{ data: prodData }, { data: itensData }, periodos, etapas, { data: cfg }] = await Promise.all([
    supabase
      .from("produtos")
      .select("id, nome, unidade, estoque_ideal, fardo, categoria_id, categorias(nome)")
      .eq("ativo", true)
      .order("nome")
      .then(conferir),
    // Falhou aqui não pode virar "ainda sem itens": a tela preencheria a sugestão e gravaria por cima.
    supabase.from("cotacao_itens").select("produto_id, qtd").eq("cotacao_id", id).then(conferir),
    buscarTodas<{ produto_id: string; fim: string; consumo: number; dias: number; fator_suspeito: number | null }>((de, ate) =>
      supabase.rpc("consumo_periodos", { p_desde: desde8 }).order("produto_id").order("fim").range(de, ate),
    ).catch(() => []),
    lerEtapas(supabase, id, !!(cotData as { pedidos_gerados_em?: string | null }).pedidos_gerados_em),
    supabase.from("wpp_config").select("cotacao_prazo_horas").maybeSingle(),
  ]);
  const consumoDe = new Map<string, number>();
  {
    const soma = new Map<string, { c: number; d: number }>();
    for (const p of periodos) {
      // Contagem errada (consumo negativo) e entrada fora de proporção ficam fora.
      if (Number(p.consumo) < 0 || p.fator_suspeito != null || p.fim.slice(0, 10) < desde8) continue;
      const a = soma.get(p.produto_id) ?? { c: 0, d: 0 };
      a.c += Number(p.consumo);
      a.d += Number(p.dias);
      soma.set(p.produto_id, a);
    }
    for (const [pid, a] of soma) if (a.d >= 3) consumoDe.set(pid, (a.c / a.d) * 7);
  }

  // Estoque contado na contagem base (se houver). A presença aqui = produto
  // que fez parte daquela contagem (o que foi "solicitado").
  const contado = new Map<string, number>();
  // Itens "precisa comprar?" da contagem (migration 0231): sem quantidade.
  const simNao = new Map<string, boolean>();
  // Produtos que faziam parte da LISTA da contagem (pelas categorias atribuídas):
  // item deixado em branco na contagem vale 0 e entra na cotação do mesmo jeito.
  const daLista = new Set<string>();
  if (cotacao.contagem_id) {
    const [{ data: cont }, { data: atrib }] = await Promise.all([
      supabase.from("contagem_itens").select("produto_id, qtd_estoque, precisa_comprar").eq("contagem_id", cotacao.contagem_id).then(conferir),
      supabase.from("contagem_atribuicoes").select("categoria_id").eq("contagem_id", cotacao.contagem_id).then(conferir),
    ]);
    for (const c of cont ?? []) {
      contado.set(c.produto_id, Number(c.qtd_estoque) || 0);
      if (typeof c.precisa_comprar === "boolean") simNao.set(c.produto_id, c.precisa_comprar);
    }
    const catIds = new Set((atrib ?? []).map((a) => a.categoria_id as string | null).filter(Boolean) as string[]);
    if (catIds.size) {
      for (const p of (prodData as unknown as { id: string; categoria_id?: string | null }[]) ?? []) {
        if (p.categoria_id && catIds.has(p.categoria_id)) daLista.add(p.id);
      }
    }
  }

  const jaCotado = new Map<string, number>();
  for (const i of itensData ?? []) jaCotado.set(i.produto_id, Number(i.qtd) || 0);

  // A sugestão só pré-preenche na PRIMEIRA vez (cotação ainda sem itens
  // salvos). Depois de salvar, o que o comprador zerou/deixou de fora tem que
  // voltar vazio — senão a sugestão "ressuscita" itens tirados de propósito.
  const primeiraVez = jaCotado.size === 0;

  let produtos = (prodData as unknown as Produto[]) ?? [];

  // Cotação baseada em contagem: cota SÓ os produtos que entraram naquela
  // contagem, mais qualquer produto já salvo manualmente nesta cotação.
  if (cotacao.contagem_id) {
    const permitidos = new Set<string>([...contado.keys(), ...daLista, ...jaCotado.keys()]);
    produtos = produtos.filter((p) => permitidos.has(p.id));
  }

  const linhas: LinhaProduto[] = produtos.map((p) => {
    const cont = contado.get(p.id) ?? 0;
    const ideal = Number(p.estoque_ideal) || 0;
    const fardo = Number(p.fardo) || 0;
    // Sugestão = o que falta pro ideal, fechando fardo (a mesma conta que a
    // tela refaz quando o ideal é mudado ali; ver cotacao-sugestao.ts).
    const sn = simNao.get(p.id);
    const sugestao = sugestaoCompra({ ideal, contado: cont, fardo, precisaComprar: sn });
    const existente = jaCotado.get(p.id);
    return {
      id: p.id,
      nome: p.nome,
      unidade: p.unidade,
      categoria: p.categorias?.nome ?? "Sem categoria",
      contado: cont,
      precisaComprar: sn,
      ideal,
      sugestao,
      fardo,
      consumoSemana: consumoDe.get(p.id) ?? null,
      // Se já foi salvo, usa o salvo. Sugestão só na primeira abertura.
      qtd: existente != null ? existente : primeiraVez ? sugestao : 0,
    };
  });

  return (
    <CotacaoClient
      // Um "Desfazer" ou uma cotação nova recomeça a tela do que está gravado.
      key={cotacao.id}
      cotacao={{ id: cotacao.id, nome: cotacao.descricao ?? "Cotação", fechada: cotacao.status === "fechada", ate: cotacao.respostas_ate ?? null }}
      etapas={etapas}
      temContagem={!!cotacao.contagem_id}
      primeiraVez={primeiraVez}
      padraoHoras={Number((cfg as { cotacao_prazo_horas?: number | null } | null)?.cotacao_prazo_horas ?? 0) || null}
      linhas={linhas}
    />
  );
}
