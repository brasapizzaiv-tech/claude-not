import { Botao } from "@/components/pecas";
import { createClient } from "@/lib/supabase/server";
import { buscarPorLotesOuErro, buscarTodasOuErro, conferir } from "@/lib/supabase/todas";
import { dataBR } from "@/lib/format";
import { hojeSP } from "@/lib/etiqueta-vencimentos";
import { segundaDe, somarDias } from "@/lib/equipe";
import { faturamentoPorDia } from "@/lib/faturamento";
import { fracaoDaMeta } from "@/lib/financeiro-tela";
import { CmvTela, type CmvRow } from "./cmv-tela";

export const metadata = { title: "CMV" };

type Contagem = { id: string; data: string; descricao: string | null };
type Prod = {
  id: string;
  nome: string;
  unidade: string;
  preco_referencia: number | null;
  entra_cmv: boolean;
  categoria_id: string | null;
  estoque_minimo: number | null;
  estoque_ideal: number | null;
  categorias: { nome?: string } | null;
};

export default async function CmvPage({
  searchParams,
}: {
  searchParams: Promise<{ di?: string; df?: string; meta?: string }>;
}) {
  const sp = await searchParams;
  const supabase = await createClient();

  const { data: contData } = await supabase
    .from("contagens")
    .select("id, data, descricao")
    .eq("status", "finalizada")
    .order("data", { ascending: false })
    .limit(60)
    .then(conferir);
  const contagens = (contData as Contagem[]) ?? [];

  if (contagens.length < 2)
    return (
      <div className="pagina">
        <h1 className="titulo-pagina mb-4">CMV</h1>
        <div className="cartao p-10 text-center text-texto-suave">
          <p>Para saber o consumo da semana são precisas <b className="text-texto">duas contagens finalizadas</b>: uma é o estoque inicial, a outra o final.</p>
          <Botao tipo="principal" href="/contagens" className="mt-4">Ir para as contagens</Botao>
        </div>
      </div>
    );

  // As contagens feitas em dias próximos (até 2 dias) contam como uma virada só:
  // Estoque, Bebidas e Limpeza da mesma semana.
  const TOL = 2;
  const diffDias = (a: string, b: string) =>
    Math.round(Math.abs(new Date(a).getTime() - new Date(b).getTime()) / 864e5);

  // Semana = data de início e data de fim. Default: a SEMANA EM ANDAMENTO
  // (da última virada até hoje) — a contagem de segunda é o estoque inicial da
  // semana que começa. Quando a próxima contagem for finalizada, ela fecha.
  // SEMANA = SEGUNDA A DOMINGO (regra da casa). A contagem de segunda de manhã é o
  // estoque inicial; a contagem da segunda seguinte (ou do sábado, no caso das
  // bebidas) é o estoque final. Qualquer data informada é levada pra segunda.
  const validaData = (s?: string) => (s && /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : "");
  const hoje = hojeSP();
  const meta = fracaoDaMeta(sp.meta) ?? 0.29;
  const di = segundaDe(validaData(sp.di) || validaData(sp.df) || hoje);
  const df = somarDias(di, 6);
  const dEI = di;
  const dEF = df;
  // Todas as contagens de cada virada (janela ±TOL dias).
  const eiContagens = contagens.filter((c) => diffDias(c.data, di) <= TOL);
  const efContagens = contagens.filter((c) => diffDias(c.data, df) <= TOL);
  // Sem contagem no fim (ou semana ainda não acabou) = EM ANDAMENTO: mostra
  // compras/faturamento até agora; o CMV fecha com a contagem da segunda seguinte.
  const emAndamento = efContagens.length === 0 || df >= hoje;
  const eiRepId = eiContagens[0]?.id ?? ""; // p/ editar (contagens vêm desc)
  const efRepId = efContagens[0]?.id ?? "";
  const idsContagem = [
    ...new Set([...eiContagens, ...efContagens].map((c) => c.id)),
  ];

  const [ciData, { data: prodData }, fatDias] = await Promise.all([
    // Em páginas: as contagens do início + fim da semana já somam ~870 linhas
    // (o banco corta em 1000; passando disso o estoque sairia incompleto).
    buscarTodasOuErro<{ contagem_id: string; produto_id: string; qtd_estoque: number; precisa_comprar: boolean | null }>((ini, fim) =>
      supabase
        .from("contagem_itens")
        .select("contagem_id, produto_id, qtd_estoque, precisa_comprar")
        .in("contagem_id", idsContagem.length ? idsContagem : ["00000000-0000-0000-0000-000000000000"])
        .order("id")
        .range(ini, fim),
    ),
    supabase
      .from("produtos")
      .select("id, nome, unidade, preco_referencia, entra_cmv, categoria_id, estoque_minimo, estoque_ideal, categorias(nome)")
      .eq("ativo", true)
      .order("nome")
      .then(conferir),
    // Faturamento da semana: planilha nos dias importados, caixa do sistema
    // nos outros (src/lib/faturamento.ts). Antes lia fechamentos_caixa, que
    // só tinha um dia (18/08) — o CMV ficava sem faturamento.
    faturamentoPorDia(supabase, dEI, dEF),
  ]);

  // Combina as contagens de cada virada por produto (a contagem mais recente
  // da virada vence — assim uma correção manual salva no representante ganha).
  const dataDe = new Map(contagens.map((c) => [c.id, c.data]));
  const eiIds = new Set(eiContagens.map((c) => c.id));
  const efIds = new Set(efContagens.map((c) => c.id));
  const qtdEI = new Map<string, number>();
  const qtdEF = new Map<string, number>();
  const qDataEI = new Map<string, string>();
  const qDataEF = new Map<string, string>();
  for (const r of ciData) {
    // Item "precisa comprar?" não tem quantidade contada: não entra no estoque.
    if (typeof r.precisa_comprar === "boolean") continue;
    const d = dataDe.get(r.contagem_id) ?? "";
    if (eiIds.has(r.contagem_id) && (r.contagem_id === eiRepId || !qDataEI.has(r.produto_id) || d > qDataEI.get(r.produto_id)!)) {
      qtdEI.set(r.produto_id, Number(r.qtd_estoque));
      qDataEI.set(r.produto_id, d);
    }
    if (efIds.has(r.contagem_id) && (r.contagem_id === efRepId || !qDataEF.has(r.produto_id) || d > qDataEF.get(r.produto_id)!)) {
      qtdEF.set(r.produto_id, Number(r.qtd_estoque));
      qDataEF.set(r.produto_id, d);
    }
  }

  // Compras de um período: valor e quantidade por produto (nota quando existe;
  // senão, pedido conferido). Usado no CMV e na variação de preço.
  async function comprasNoPeriodo(dIni: string, dFim: string) {
    const map = new Map<string, { valor: number; qtd: number }>();
    const add = (id: string, v: number, q: number) => {
      const o = map.get(id) ?? { valor: 0, qtd: 0 };
      o.valor += v;
      o.qtd += q;
      map.set(id, o);
    };
    // Compra entra no CMV pela data de EMISSÃO da nota (decisão do Rafael, 09/11/2026,
    // auditoria FIN-04). A data de entrada (entrada_em) é só da contagem/consumo.
    const { data: nn } = await supabase
      .from("notas_fiscais")
      .select("id, pedido_id")
      .gte("data_emissao", dIni)
      .lte("data_emissao", dFim)
      .neq("situacao", "cancelada")
      .then(conferir);
    const ns = (nn as { id: string; pedido_id: string | null }[]) ?? [];
    const comNota = new Set(ns.map((n) => n.pedido_id).filter(Boolean) as string[]);
    if (ns.length > 0) {
      const ni = await buscarPorLotesOuErro<{ produto_id: string | null; qtd: number; valor_total: number | null; fator: number | null; destino: string | null }>(ns.map((n) => n.id), (lote) =>
        supabase.from("nota_itens").select("produto_id, qtd, valor_total, fator, destino").in("nota_id", lote), 25);
      // fator = unidades por caixa (nota em CX, produto em UN) → quantidade real.
      // Item pra sócios/funcionário (destino) não é compra do restaurante.
      for (const i of ni)
        if (i.produto_id && !i.destino) add(i.produto_id, Number(i.valor_total ?? 0), Number(i.qtd ?? 0) * (Number(i.fator) > 0 ? Number(i.fator) : 1));
    }
    const { data: pp } = await supabase
      .from("pedidos")
      .select("id")
      .eq("status", "conferido")
      .gte("data", dIni)
      .lte("data", dFim)
      .then(conferir);
    const pids = ((pp as { id: string }[]) ?? [])
      .map((p) => p.id)
      .filter((id) => !comNota.has(id));
    if (pids.length > 0) {
      const pi = await buscarPorLotesOuErro<{ produto_id: string; qtd: number; preco_unit: number | null }>(pids, (lote) =>
        supabase.from("pedido_itens").select("produto_id, qtd, preco_unit").in("pedido_id", lote), 25);
      for (const i of pi)
        add(i.produto_id, Number(i.qtd ?? 0) * Number(i.preco_unit ?? 0), Number(i.qtd ?? 0));
    }
    return { map, notas: ns.length, pedidos: pids.length };
  }

  // Junto: as compras da semana, as da anterior (para a variação de preço), as corrigidas
  // à mão (chaveadas pela contagem final) e o faturamento digitado por turno.
  const [atual, anterior, { data: manData }, { data: fatData }] = await Promise.all([
    comprasNoPeriodo(dEI, dEF),
    comprasNoPeriodo(somarDias(dEI, -7), somarDias(dEI, -1)),
    efRepId ? supabase.from("cmv_compras_manual").select("produto_id, valor").eq("contagem_id", efRepId).then(conferir) : Promise.resolve({ data: [] }),
    supabase.from("faturamento_dia").select("data, turno, valor").gte("data", dEI).lte("data", dEF).then(conferir),
  ]);
  const comprasManualMap = new Map(((manData as { produto_id: string; valor: number }[]) ?? []).map((m) => [m.produto_id, Number(m.valor)]));

  // Automático por dia e turno ("dia" = almoço); o digitado à mão vence na tela.
  const fatAuto: Record<string, number> = {};
  for (const f of fatDias) {
    if (f.almoco) fatAuto[`${f.dia}|dia`] = f.almoco;
    if (f.noite) fatAuto[`${f.dia}|noite`] = f.noite;
  }

  const produtos = (prodData as unknown as Prod[]) ?? [];
  const rows: CmvRow[] = produtos.map((p) => {
    const ca = atual.map.get(p.id);
    const cp = anterior.map.get(p.id);
    const precoAtual = ca && ca.qtd > 0 ? ca.valor / ca.qtd : 0;
    const precoAnt = cp && cp.qtd > 0 ? cp.valor / cp.qtd : 0;
    const variacao = precoAtual > 0 && precoAnt > 0 ? precoAtual / precoAnt - 1 : null;
    const auto = ca?.valor ?? 0;
    const man = comprasManualMap.get(p.id);
    return {
      produtoId: p.id,
      nome: p.nome,
      unidade: p.unidade,
      grupo: p.categorias?.nome ?? "Sem categoria",
      categoriaId: p.categoria_id,
      entra: p.entra_cmv,
      custo: Number(p.preco_referencia ?? 0),
      nivel: Number(p.estoque_ideal ?? 0) || Number(p.estoque_minimo ?? 0),
      eiQtd: qtdEI.get(p.id) ?? 0,
      efQtd: qtdEF.get(p.id) ?? 0,
      compras: man != null ? man : auto,
      comprasAuto: auto,
      precoCompra: precoAtual,
      precoAnterior: precoAnt,
      variacao,
    };
  });

  const fatManual: Record<string, number> = {};
  for (const f of (fatData as { data: string; turno: string; valor: number }[]) ?? []) {
    fatManual[`${f.data}|${f.turno}`] = Number(f.valor);
  }
  const deQuando = (l: Contagem[]) => l.map((c) => c.descricao || `Contagem de ${dataBR(c.data).slice(0, 5)}`).join(" e ");
  const compras = [atual.notas && `${atual.notas} ${atual.notas === 1 ? "nota" : "notas"}`, atual.pedidos && `${atual.pedidos} ${atual.pedidos === 1 ? "pedido conferido" : "pedidos conferidos"} sem nota`].filter(Boolean).join(" e ");

  return (
    <CmvTela
      key={`${dEI}|${efRepId}`}
      rows={rows}
      semana={{ de: dEI, ate: dEF, atual: segundaDe(hoje) }}
      eiId={eiRepId}
      efId={efRepId}
      origem={{ inicial: deQuando(eiContagens), final: emAndamento ? "" : deQuando(efContagens), compras }}
      emAndamento={emAndamento}
      fatAuto={fatAuto}
      fatManual={fatManual}
      dias={Array.from({ length: 7 }, (_, i) => somarDias(dEI, i))}
      meta={meta}
    />
  );
}
