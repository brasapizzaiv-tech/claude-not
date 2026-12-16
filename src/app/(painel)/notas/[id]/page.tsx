import Link from "next/link";
import { notFound } from "next/navigation";
import { MODELO_RASCUNHO } from "@/lib/rascunho";
import { createClient } from "@/lib/supabase/server";
import { dataBR } from "@/lib/format";
import { hojeSP } from "@/lib/etiqueta-vencimentos";
import type { NotaFiscal, NotaItem } from "@/lib/types";
import { BotaoConciliar } from "./conciliar";
import { ManifestarNota } from "./manifestar";
import { ItemProduto } from "./item-produto";
import { ItemFator } from "./item-fator";
import { ItemDestino } from "./item-destino";
import { ItemTamanho } from "./item-tamanho";
import { EntradaNota } from "./entrada-nota";
import { LancamentoNota } from "./lancamento";
import { notasParaOMesmoBoleto } from "./irmas";
import { ParcelasEditor } from "./parcelas-editor";
import { ArquivoNota } from "./arquivo-nota";
import { ehChaveDeAcesso } from "@/lib/nfe-espelho";
import { listaDeNotas } from "@/lib/boleto-junto";

// A "baixa completa" pode tentar buscar o XML por alguns segundos.
export const maxDuration = 60;

const moeda = (n: number) =>
  n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

export default async function NotaDetalhePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const supabase = await createClient();

  const { data: notaData } = await supabase
    .from("notas_fiscais")
    .select("*")
    .eq("id", id)
    .maybeSingle();
  if (!notaData) notFound();

  // Nota marcada como "lançada" mas SEM conta a pagar ligada: acontece quando os
  // lançamentos foram apagados numa limpeza depois (o lancarNota marca a nota no
  // fim e a marca fica). A tela mostrava "✓ Lançada no financeiro" e a conta não
  // existia em lugar nenhum — foi assim que a NF 666 da Ovos da Estância ficou
  // sem conta e o pagamento de 21/08 não tinha com o que conciliar.
  // A mesma consulta traz o dia em que a nota foi lançada (lancamento_em da
  // conta mais antiga; parcelas repetem a data).
  const { data: lancs, count: qtdLanc } = await supabase
    .from("lancamentos")
    .select("lancamento_em", { count: "exact" })
    .eq("nota_id", id)
    .order("lancamento_em", { ascending: true, nullsFirst: false })
    .limit(1);
  const lancadaEm = (lancs as { lancamento_em: string | null }[] | null)?.[0]?.lancamento_em ?? null;
  const semConta = ((notaData as { situacao?: string }).situacao === "lancada") && (qtdLanc ?? 0) === 0;
  const nota = notaData as NotaFiscal;

  // Outras notas do fornecedor que podem estar no mesmo boleto (0366).
  const irmas = await notasParaOMesmoBoleto(supabase, nota);
  const juntas = irmas.filter((n) => n.junta);
  const boletoInteiro = juntas.reduce((s, n) => s + (n.valorBoleto ?? n.valor), Number(nota.valor_boleto ?? nota.valor));

  // O arquivo XML da nota está guardado? (0365) Só a existência: o arquivo em
  // si só é lido em "Baixar XML" e em "Ver e imprimir a nota".
  const { count: qtdXml } = await supabase
    .from("nota_xml")
    .select("nota_id", { count: "exact", head: true })
    .eq("nota_id", id);

  const { data: itensData } = await supabase
    .from("nota_itens")
    .select("*")
    .eq("nota_id", id);
  const itens = (itensData as NotaItem[]) ?? [];

  // Produtos para vincular os itens (CMV detalhado).
  const { data: prodData } =
    itens.length > 0
      ? await supabase
          .from("produtos")
          .select("id, nome, unidade, tamanhos, medida")
          .eq("ativo", true)
          .order("nome")
      : { data: [] };
  const produtos = (prodData as { id: string; nome: string; unidade: string; tamanhos?: number[] | null; medida?: string | null }[]) ?? [];
  const tamanhosDe = new Map(produtos.filter((p) => (p.tamanhos?.length ?? 0) > 0).map((p) => [p.id, { tamanhos: (p.tamanhos ?? []).map(Number), medida: p.medida ?? null }] as const));
  const unidadeDe = new Map(produtos.map((p) => [p.id, p.unidade] as const));
  // Pra avisar quando o fator deixa a entrada muito acima do que já foi contado.
  const prodDaNota = [...new Set(itens.map((i) => i.produto_id).filter((x): x is string => !!x))];
  const { data: maioresData } = prodDaNota.length > 0
    ? await supabase.rpc("maior_contagem", { p_produtos: prodDaNota })
    : { data: [] };
  const maiorDe = new Map(((maioresData as { produto_id: string; maior: number }[] | null) ?? []).map((m) => [m.produto_id, Number(m.maior)] as const));
  // Pra quem é o item (sócios / funcionário) — lista de quem pode receber.
  const { data: colsData } = itens.length > 0
    ? await supabase.from("colaboradores").select("id, nome").eq("ativo", true).order("nome")
    : { data: [] };
  const colaboradores = (colsData as { id: string; nome: string }[]) ?? [];

  // Fornecedores para vincular/corrigir na revisão do lançamento.
  // Inativos também: comprar de quem saiu das cotações ainda tem nota pra
  // lançar (e a nota ligada a um inativo perdia o nome). Ativos primeiro.
  const { data: fornsData } = await supabase
    .from("fornecedores")
    .select("id, nome, ativo")
    .order("nome");
  const fornecedores = ((fornsData as { id: string; nome: string; ativo: boolean }[]) ?? [])
    .sort((a, b) => Number(b.ativo) - Number(a.ativo))
    .map((f) => ({ id: f.id, nome: f.ativo ? f.nome : `${f.nome} (inativo)` }));
  const fornecedorNome =
    fornecedores.find((f) => f.id === nota.fornecedor_id)?.nome ?? null;

  // Categorias de despesa (DRE) para nota de serviço — tudo menos receita/dedução.
  const { data: catData } = await supabase
    .from("dre_categorias")
    .select("id, tipo, grupo, nome")
    .eq("ativo", true)
    .order("grupo")
    .order("ordem");
  const categorias = (
    (catData as { id: string; tipo: string; grupo: string; nome: string }[]) ??
    []
  ).filter((c) => c.tipo !== "receita" && c.tipo !== "deducao");
  const competenciaInicial = (nota.data_emissao ?? hojeSP()).slice(
    0,
    7,
  );

  // Parcelas (duplicatas) lidas do XML — para lançar parcelado.
  const { data: parcData } = await supabase
    .from("nota_parcelas")
    .select("numero, vencimento, valor")
    .eq("nota_id", id)
    .order("vencimento");
  const parcelas =
    (parcData as { numero: string | null; vencimento: string | null; valor: number }[]) ?? [];

  // Pedidos candidatos (mesmo fornecedor).
  type Ped = {
    id: string;
    data: string;
    status: string;
    pedido_itens: { qtd: number; preco_unit: number | null }[];
  };
  let pedidos: (Ped & { total: number })[] = [];
  if (nota.fornecedor_id) {
    const { data: peds } = await supabase
      .from("pedidos")
      .select("id, data, status, pedido_itens(qtd, preco_unit)")
      .eq("fornecedor_id", nota.fornecedor_id)
      .order("data", { ascending: false })
      .limit(20);
    let lista = (peds as unknown as Ped[]) ?? [];
    // Pedido já ligado mas fora dos 20 mais recentes: busca ele também.
    if (nota.pedido_id && !lista.some((p) => p.id === nota.pedido_id)) {
      const { data: lig } = await supabase.from("pedidos").select("id, data, status, pedido_itens(qtd, preco_unit)").eq("id", nota.pedido_id).maybeSingle();
      if (lig) lista = [lig as unknown as Ped, ...lista];
    }
    pedidos = lista.map((p) => ({
      ...p,
      total: (p.pedido_itens ?? []).reduce(
        (s, i) => s + (i.preco_unit ?? 0) * i.qtd,
        0,
      ),
    }));
  }

  return (
    <div className="pagina">
      <Link href="/notas" className="btn-mini">← Voltar para notas
      </Link>

      <h1 className="mt-2 titulo-pagina">
        {nota.emit_nome}
      </h1>
      <p className="mt-1 text-sm text-texto-suave">
        {nota.modelo === MODELO_RASCUNHO ? "Rascunho à mão (sem nota fiscal)" : `NF ${nota.numero} · série ${nota.serie}`} ·{" "}
        {nota.modelo === MODELO_RASCUNHO && nota.data_emissao
          ? `semana de ${dataBR(nota.data_emissao)} a ${dataBR(new Date(new Date(`${nota.data_emissao}T12:00:00Z`).getTime() + 6 * 864e5).toISOString().slice(0, 10))}`
          : nota.data_emissao ? dataBR(nota.data_emissao) : "—"} ·{" "}
        {moeda(Number(nota.valor))}
        {juntas.length > 0
          ? ` · boleto ${moeda(boletoInteiro)} junto com ${listaDeNotas(juntas.map((n) => n.numero))}`
          : nota.valor_boleto != null
          ? ` · boleto ${moeda(Number(nota.valor_boleto))}`
          : ""}
        {nota.vencimento ? ` · vence ${dataBR(nota.vencimento)}` : ""}
        {lancadaEm ? ` · lançada ${dataBR(lancadaEm)}` : ""}
      </p>
      {nota.modelo !== MODELO_RASCUNHO && ehChaveDeAcesso(nota.chave) && (
        <ArquivoNota notaId={nota.id} chave={nota.chave} temXml={(qtdXml ?? 0) > 0} cupom={nota.modelo === "65"} />
      )}
      {(nota as { situacao?: string }).situacao !== "cancelada" && (
        <EntradaNota
          notaId={nota.id}
          dia={nota.entrada_em ? new Date(nota.entrada_em).toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" }) : null}
        />
      )}
      {!nota.fornecedor_id && (
        <p className="mt-2 rounded-controle bg-amber-50 px-3 py-2 text-sm text-aviso-texto dark:bg-amber-950 dark:text-amber-300">
          Fornecedor (CNPJ {nota.emit_cnpj}) não está no seu cadastro — cadastre-o
          com esse CNPJ para o sistema reconhecer as próximas notas.
        </p>
      )}

      {/* Revisão + lançamento (fornecedor, vencimento, competência) */}
      <LancamentoNota
        notaId={nota.id}
        situacao={(nota as { situacao?: string }).situacao ?? "pendente"}
        fornecedorId={nota.fornecedor_id ?? null}
        fornecedorNome={fornecedorNome}
        emitCnpj={nota.emit_cnpj ?? null}
        emitNome={nota.emit_nome ?? null}
        vencimento={nota.vencimento ?? null}
        competenciaInicial={competenciaInicial}
        fornecedores={fornecedores}
        tipo={nota.tipo ?? "mercadoria"}
        dreCategoriaId={nota.dre_categoria_id ?? null}
        categorias={categorias}
        parcelas={parcelas}
        valorNota={Number(nota.valor)}
        valorBoleto={nota.valor_boleto != null ? Number(nota.valor_boleto) : null}
        semConta={semConta}
        numero={nota.numero ?? null}
        irmas={irmas}
      />

      <ParcelasEditor
        notaId={nota.id}
        valorNota={Number(nota.valor)}
        vencimentoBase={nota.vencimento ?? null}
        parcelas={parcelas}
        lancada={(nota as { situacao?: string }).situacao === "lancada"}
      />

      {/* Nota em resumo (sem itens) → oferecer manifestação */}
      {nota.tipo !== "servico" && itens.length === 0 && (
        <ManifestarNota notaId={nota.id} />
      )}

      {/* Itens */}
      {nota.tipo !== "servico" && itens.length > 0 && (
        <>
          <h2 className="mt-6 mb-2 text-sm font-semibold text-texto-suave">
            Itens da nota
          </h2>
          <p className="mb-2 text-xs text-texto-suave">
            Vincule cada item ao seu produto para o CMV cair na categoria certa
            no DRE. Em âmbar = ainda sem vínculo.
          </p>
          <div className="overflow-x-auto rounded-cartao bg-painel-cartao" tabIndex={0} role="region" aria-label="Tabela (role para os lados se precisar)">
            <table className="min-w-[560px] w-full text-sm">
              <thead className="rotulo text-left">
                <tr>
                  <th className="px-4 py-2">Item da nota</th>
                  <th className="px-4 py-2">Produto no sistema</th>
                  <th className="px-4 py-2 text-right">Qtd</th>
                  <th className="px-4 py-2 text-right" title="Nota em caixa/fardo? Quantas unidades por caixa">Por un.</th>
                  <th className="px-4 py-2 text-right">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-borda">
                {itens.map((i) => (
                  <tr key={i.id} className="">
                    <td className="px-4 py-2 text-texto">
                      {i.descricao}
                    </td>
                    <td className="px-4 py-2" style={{ minWidth: 220 }}>
                      <ItemProduto
                        itemId={i.id}
                        produtoId={i.produto_id}
                        produtos={produtos}
                        descricao={i.descricao ?? ""}
                        unidade={i.unidade ?? ""}
                      />
                      {i.produto_id && tamanhosDe.has(i.produto_id) && (
                        <ItemTamanho
                          produtoId={i.produto_id}
                          descricao={i.descricao ?? ""}
                          unidades={Number(i.qtd) * (Number(i.fator) > 0 ? Number(i.fator) : 1)}
                          tamanhos={tamanhosDe.get(i.produto_id)!.tamanhos}
                          medida={tamanhosDe.get(i.produto_id)!.medida}
                        />
                      )}
                      <ItemDestino
                        itemId={i.id}
                        destino={(i as { destino?: string | null }).destino ?? null}
                        colaboradorId={(i as { destino_colaborador_id?: string | null }).destino_colaborador_id ?? null}
                        colaboradores={colaboradores}
                      />
                    </td>
                    <td className="px-4 py-2 text-right text-texto-suave">
                      {i.qtd} {i.unidade}
                    </td>
                    <td className="px-4 py-2 text-right">
                      <ItemFator
                        itemId={i.id}
                        fator={Number(i.fator ?? 1)}
                        qtd={Number(i.qtd)}
                        unidade={i.unidade}
                        valorTotal={i.valor_total != null ? Number(i.valor_total) : null}
                        temProduto={!!i.produto_id}
                        produtoId={i.produto_id}
                        unidadeProduto={i.produto_id ? unidadeDe.get(i.produto_id) ?? "un" : "un"}
                        maiorContagem={i.produto_id ? maiorDe.get(i.produto_id) ?? null : null}
                      />
                    </td>
                    <td className="px-4 py-2 text-right text-texto">
                      {i.valor_total != null ? moeda(Number(i.valor_total)) : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {/* Cruzamento com pedido (não se aplica a serviço) */}
      {nota.tipo !== "servico" && (
      <>
      <h2 className="mt-8 mb-2 text-sm font-semibold text-texto-suave">
        {nota.pedido_id ? "Pedido ligado a esta nota" : "Cruzar com pedido"}
      </h2>
      {/* Nota já ligada (pedido da Luana, 30/11/2026): mostra só o pedido
          ligado, com "Desligar"; a lista pra cruzar só volta depois de desligar. */}
      {!nota.fornecedor_id && !nota.pedido_id ? (
        <p className="text-sm text-texto-suave">
          Reconheça o fornecedor primeiro para cruzar com os pedidos dele.
        </p>
      ) : pedidos.length === 0 ? (
        <p className="text-sm text-texto-suave">
          Nenhum pedido deste fornecedor para cruzar.
        </p>
      ) : (
        <div className="overflow-hidden rounded-cartao bg-painel-cartao">
          <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Tabela (role para os lados se precisar)">
            <table className="w-full text-sm">
              <tbody className="divide-y divide-borda">
                {pedidos.filter((p) => !nota.pedido_id || p.id === nota.pedido_id).map((p) => {
                  const vinculado = nota.pedido_id === p.id;
                  const dif = Number(nota.valor) - p.total;
                  return (
                    <tr
                      key={p.id}
                      className={vinculado ? "bg-destaque" : "bg-painel-cartao"}
                    >
                      <td className="px-4 py-2">
                        <div className="text-texto">
                          Pedido de {dataBR(p.data)}
                        </div>
                        <div className="text-xs text-texto-fraco">
                          pedido {moeda(p.total)} · nota {moeda(Number(nota.valor))}
                          {Math.abs(dif) > 0.01 && (
                            <span className="ml-1 text-aviso-texto">
                              (dif {moeda(dif)})
                            </span>
                          )}
                          {Math.abs(dif) <= 0.01 && (
                            <span className="ml-1 text-ok-texto">(bate ✓)</span>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-2 text-right">
                        <BotaoConciliar
                          notaId={nota.id}
                          pedidoId={p.id}
                          vincular={!vinculado}
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
      {nota.pedido_id && (
        <p className="mt-2 text-xs text-texto-fraco">
          Conciliada: a conta provisória do pedido foi substituída por esta nota.
        </p>
      )}
      </>
      )}
    </div>
  );
}
