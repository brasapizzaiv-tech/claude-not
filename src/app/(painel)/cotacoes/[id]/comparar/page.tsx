import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { buscarPorLotesOuErro, buscarTodasOuErro, conferir } from "@/lib/supabase/todas";
import { ativosPorProduto, fornecedorUnico } from "@/lib/fornecedor-unico";
import type { Cotacao } from "@/lib/types";
import type { EstadoComparacao } from "../../actions";
import { custoComSt } from "@/lib/st";
import { Cabecalho } from "../cabecalho";
import { lerEtapas } from "../ler-etapas";
import { CompararClient } from "./comparar-client";
import type { Cel, ExclusivoLinha, FornecedorCol, PedidoAtual, ProdutoLinha } from "./usar-comparacao";

export const metadata = { title: "Comparar preços" };

export default async function CompararPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const supabase = await createClient();

  const { data: cotData } = await supabase
    .from("cotacoes")
    .select("*")
    .eq("id", id)
    .maybeSingle()
    .then(conferir);
  if (!cotData) notFound();
  const cotacao = cotData as Cotacao;
  const travada = !!(cotData as { pedidos_gerados_em?: string | null }).pedidos_gerados_em;
  // O que já foi escolhido nesta tela (em qualquer PC), salvo no sistema.
  const { data: cmp } = await supabase.from("cotacao_comparacao").select("estado").eq("cotacao_id", id).maybeSingle().then(conferir);
  const estadoSalvo = ((cmp as { estado?: EstadoComparacao } | null)?.estado ?? null) as EstadoComparacao | null;

  // Fornecedores que já tiveram pedido adiantado nesta cotação, com o que está
  // no pedido agora (pra tela mostrar "Atualizar pedido" quando a escolha mudou).
  const { data: pedidosExist } = await supabase
    .from("pedidos")
    .select("fornecedor_id, status, conferido_em, conf_colab_em, pedido_itens(produto_id, qtd, preco_unit, marca, produtos(nome))")
    .eq("cotacao_id", id)
    .then(conferir);
  const fornecedoresComPedido = [
    ...new Set((pedidosExist ?? []).map((p) => p.fornecedor_id as string)),
  ];
  const pedidoAtual: Record<string, PedidoAtual> = {};
  for (const p of (pedidosExist ?? []) as unknown as {
    fornecedor_id: string;
    status: string | null;
    conferido_em: string | null;
    conf_colab_em: string | null;
    pedido_itens: { produto_id: string; qtd: number; preco_unit: number | null; marca: string | null; produtos: { nome?: string } | null }[] | null;
  }[]) {
    pedidoAtual[p.fornecedor_id] = {
      mexivel: (p.status ?? "rascunho") === "rascunho" && !p.conferido_em && !p.conf_colab_em,
      itens: Object.fromEntries(
        (p.pedido_itens ?? []).map((i) => [
          i.produto_id,
          { qtd: Number(i.qtd), preco: i.preco_unit != null ? Number(i.preco_unit) : null, marca: i.marca ?? null, nome: i.produtos?.nome ?? "—" },
        ]),
      ),
    };
  }

  const [{ data: itens }, { data: fornsData }, { data: precos }] =
    await Promise.all([
      supabase
        .from("cotacao_itens")
        .select("produto_id, qtd, produtos(nome, unidade, tem_st, tamanhos, categorias(nome))")
        .eq("cotacao_id", id)
        .gt("qtd", 0)
        .then(conferir),
      supabase
        .from("cotacao_fornecedores")
        .select(
          "fornecedor_id, status, respondido_em, prazo_entrega, pedido_minimo, condicao_pagamento, observacao, promocao_texto, promocao_foto, fornecedores(nome, whatsapp)",
        )
        .eq("cotacao_id", id)
        .then(conferir),
      supabase
        .from("cotacao_precos")
        .select("fornecedor_id, produto_id, preco_unit, disponivel, foto_url, embalagem, tamanho_embalagem, observacao, st_inclusa, st_pct")
        .eq("cotacao_id", id)
        .then(conferir),
    ]);

  // Quais produtos têm ST (para calcular o custo real com a ST).
  const temStMap = new Map<string, boolean>();
  for (const i of (itens ?? []) as Record<string, unknown>[]) {
    const prod = i.produtos as { tem_st?: boolean } | null;
    temStMap.set(i.produto_id as string, !!prod?.tem_st);
  }

  const fornecedores: FornecedorCol[] = (fornsData ?? []).map(
    (f: Record<string, unknown>) => ({
      id: f.fornecedor_id as string,
      nome:
        ((f.fornecedores as { nome?: string } | null)?.nome as string) ?? "—",
      whatsapp:
        (f.fornecedores as { whatsapp?: string | null } | null)?.whatsapp ??
        null,
      status: f.status as string,
      respondido_em: (f.respondido_em as string) ?? null,
      prazo_entrega: (f.prazo_entrega as string) ?? null,
      pedido_minimo: f.pedido_minimo != null ? Number(f.pedido_minimo) : null,
      condicao_pagamento: (f.condicao_pagamento as string) ?? null,
      observacao: (f.observacao as string) ?? null,
      promocaoTexto: (f.promocao_texto as string) ?? null,
      promocaoFoto: (f.promocao_foto as string) ?? null,
    }),
  );

  // Ordena por resposta: quem respondeu primeiro vem antes; quem não
  // respondeu fica por último (e entre eles, por nome).
  fornecedores.sort((a, b) => {
    if (a.respondido_em && b.respondido_em)
      return a.respondido_em.localeCompare(b.respondido_em);
    if (a.respondido_em) return -1;
    if (b.respondido_em) return 1;
    return a.nome.localeCompare(b.nome);
  });

  // Ofertas extras (outra marca) por fornecedor+produto, com custo real (ST).
  const { data: extrasData } = await supabase
    .from("cotacao_ofertas_extra")
    .select("id, fornecedor_id, produto_id, marca, preco_unit, tamanho_embalagem, observacao, st_inclusa, st_pct")
    .eq("cotacao_id", id)
    .then(conferir);
  const extrasMap = new Map<string, Cel["extras"]>();
  for (const e of (extrasData ?? []) as Record<string, unknown>[]) {
    const key = `${e.fornecedor_id}_${e.produto_id}`;
    const raw = e.preco_unit != null ? Number(e.preco_unit) : null;
    const temSt = temStMap.get(e.produto_id as string) ?? false;
    const eff =
      raw != null
        ? custoComSt(raw, temSt, (e.st_inclusa as boolean | null) ?? null, e.st_pct != null ? Number(e.st_pct) : null)
        : null;
    const arr = extrasMap.get(key) ?? [];
    arr.push({
      id: e.id as string,
      marca: (e.marca as string) ?? null,
      preco: eff,
      precoBruto: raw,
      temSt,
      tam: (e.tamanho_embalagem as string) ?? null,
      obs: (e.observacao as string) ?? null,
    });
    extrasMap.set(key, arr);
  }

  // Mapa de preços: fornecedorId -> produtoId -> célula. O `preco` já é o CUSTO
  // REAL (com ST quando o produto tem e o fornecedor não incluiu no preço).
  const precoMap = new Map<string, Cel>();
  for (const p of precos ?? []) {
    const raw = p.preco_unit != null ? Number(p.preco_unit) : null;
    const temSt = temStMap.get(p.produto_id as string) ?? false;
    const eff =
      raw != null
        ? custoComSt(
            raw,
            temSt,
            (p.st_inclusa as boolean | null) ?? null,
            p.st_pct != null ? Number(p.st_pct) : null,
          )
        : null;
    const key = `${p.fornecedor_id}_${p.produto_id}`;
    precoMap.set(key, {
      preco: eff,
      precoBruto: raw,
      temSt,
      disp: p.disponivel,
      foto: p.foto_url ?? null,
      emb: (p.embalagem as string) ?? null,
      tam: (p.tamanho_embalagem as string) ?? null,
      obs: (p.observacao as string) ?? null,
      extras: extrasMap.get(key) ?? [],
    });
  }

  const produtos: ProdutoLinha[] = (itens ?? []).map(
    (i: Record<string, unknown>) => {
      const prod = i.produtos as {
        nome?: string;
        unidade?: string;
        tamanhos?: number[] | null;
        categorias?: { nome?: string } | null;
      } | null;
      const produtoId = i.produto_id as string;
      const precosDoProduto: Record<string, Cel> = {};
      let melhorForn: string | null = null;
      let melhorPreco = Infinity;
      for (const f of fornecedores) {
        const cel = precoMap.get(`${f.id}_${produtoId}`);
        if (cel) {
          precosDoProduto[f.id] = cel;
          if (cel.disp) {
            // Melhor preço do fornecedor = menor entre a marca principal e as extras.
            const precosForn = [cel.preco, ...cel.extras.map((e) => e.preco)].filter(
              (v): v is number => v != null,
            );
            const best = precosForn.length ? Math.min(...precosForn) : null;
            if (best != null && best < melhorPreco) {
              melhorPreco = best;
              melhorForn = f.id;
            }
          }
        }
      }
      return {
        produto_id: produtoId,
        nome: prod?.nome ?? "—",
        unidade: prod?.unidade ?? "",
        categoria: prod?.categorias?.nome ?? "Sem categoria",
        qtd: Number(i.qtd) || 0,
        // Vem em vários tamanhos (cadastro, migration 0245): compara por kg.
        porTamanho: (prod?.tamanhos?.length ?? 0) > 0,
        precos: precosDoProduto,
        melhorForn,
      };
    },
  );

  produtos.sort(
    (a, b) =>
      a.categoria.localeCompare(b.categoria) || a.nome.localeCompare(b.nome),
  );

  // Descobre quantos fornecedores cada produto tem (exclusividade).
  const produtoIds = produtos.map((p) => p.produto_id);
  let supsPorProduto = new Map<string, string[]>();
  const nomeForn = new Map<string, string>(fornecedores.map((f) => [f.id, f.nome]));
  if (produtoIds.length) {
    // Em páginas: cotação grande passa de 1000 vínculos (o banco corta em 1000).
    const vinc = await buscarTodasOuErro<{ fornecedor_id: string; produto_id: string }>((de, ate) =>
      supabase
        .from("fornecedor_produto")
        .select("fornecedor_id, produto_id")
        .in("produto_id", produtoIds)
        .order("id")
        .range(de, ate),
    );
    const idsForaLista = new Set<string>();
    for (const v of vinc) {
      const arr = supsPorProduto.get(v.produto_id) ?? [];
      arr.push(v.fornecedor_id);
      supsPorProduto.set(v.produto_id, arr);
      if (!nomeForn.has(v.fornecedor_id)) idsForaLista.add(v.fornecedor_id);
    }
    if (idsForaLista.size) {
      const { data: nomes } = await supabase
        .from("fornecedores")
        .select("id, nome")
        .in("id", [...idsForaLista]);
      for (const n of nomes ?? []) nomeForn.set(n.id, n.nome);
    }
    // Fornecedor desativado não conta (mesma regra do "Gerar pedidos
    // exclusivos" e do link do fornecedor, 07/12/2026): produto ligado a um
    // ativo e a um desativado é de um fornecedor só.
    const todosForn = [...new Set(vinc.map((v) => v.fornecedor_id))];
    const inativos = new Set(
      todosForn.length
        ? (await buscarPorLotesOuErro<{ id: string }>(todosForn, (lote) => supabase.from("fornecedores").select("id").in("id", lote).eq("ativo", false))).map((f) => f.id)
        : [],
    );
    supsPorProduto = ativosPorProduto(vinc, inativos);
  }

  // Última compra de cada produto (pedidos anteriores), para comparar.
  const ultimaCompra: Record<
    string,
    { forn: string; preco: number | null; data: string }
  > = {};
  if (produtoIds.length) {
    // Em páginas: o banco devolve no máximo 1000 linhas por consulta, e o
    // histórico dos itens de uma cotação grande passa disso com o tempo.
    const hist: unknown[] = [];
    for (let de = 0; ; de += 1000) {
      const { data: pag } = await supabase
        .from("pedido_itens")
        .select(
          "id, produto_id, preco_unit, preco_recebido, pedidos!inner(fornecedor_id, criado_em, cotacao_id, fornecedores(nome))",
        )
        .in("produto_id", produtoIds)
        .order("id")
        .range(de, de + 999);
      hist.push(...(pag ?? []));
      if (!pag || pag.length < 1000) break;
    }
    const maisRecente: Record<string, string> = {};
    for (const row of (hist as {
      produto_id: string;
      preco_unit: number | null;
      preco_recebido: number | null;
      pedidos: {
        criado_em: string | null;
        cotacao_id: string;
        fornecedores: { nome: string } | null;
      } | null;
    }[])) {
      const ped = row.pedidos;
      if (!ped || ped.cotacao_id === id) continue;
      const quando = ped.criado_em || "";
      const pid = row.produto_id;
      if (!maisRecente[pid] || quando > maisRecente[pid]) {
        maisRecente[pid] = quando;
        ultimaCompra[pid] = {
          forn: ped.fornecedores?.nome ?? "—",
          preco:
            row.preco_recebido != null
              ? Number(row.preco_recebido)
              : row.preco_unit != null
                ? Number(row.preco_unit)
                : null,
          data: quando ? new Date(quando).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" }) : "",
        };
      }
    }
  }

  // Separa: exclusivos (1 fornecedor) vão para pedido direto (sem cotação);
  // o resto fica na comparação de preços.
  const exclusivos: ExclusivoLinha[] = [];
  const comparados: ProdutoLinha[] = [];
  for (const p of produtos) {
    const unico = fornecedorUnico(supsPorProduto.get(p.produto_id));
    if (unico) {
      exclusivos.push({
        produto_id: p.produto_id,
        nome: p.nome,
        unidade: p.unidade,
        categoria: p.categoria,
        qtd: p.qtd,
        fornecedorId: unico,
        fornecedorNome: nomeForn.get(unico) ?? "—",
      });
    } else {
      comparados.push(p);
    }
  }

  const etapas = await lerEtapas(supabase, id, travada);
  const topo = { id: cotacao.id, nome: cotacao.descricao ?? "Cotação", fechada: cotacao.status === "fechada", ate: cotacao.respostas_ate ?? null };

  if (comparados.length === 0 && exclusivos.length === 0)
    return (
      <div className="pagina">
        <Cabecalho cotacao={topo} etapas={etapas} passo={2}><Link href={`/cotacoes/${cotacao.id}`} className="btn-principal max-sm:w-full">Escolher os itens</Link></Cabecalho>
        <p className="cartao p-10 text-center text-texto-suave">Nenhum item para comparar ainda. Primeiro diga as quantidades no passo Itens.</p>
      </div>
    );
  return (
    <CompararClient
      cotacao={topo}
      etapas={etapas}
      cotacaoId={cotacao.id}
      produtos={comparados}
      fornecedores={fornecedores}
      exclusivos={exclusivos}
      ultimaCompra={ultimaCompra}
      travada={travada}
      fornecedoresComPedido={fornecedoresComPedido}
      pedidoAtual={pedidoAtual}
      estadoSalvo={estadoSalvo}
    />
  );
}
