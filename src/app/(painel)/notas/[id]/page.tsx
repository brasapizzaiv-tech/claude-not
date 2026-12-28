import { notFound } from "next/navigation";
import { hojeSP, somarDias } from "@/lib/etiqueta-vencimentos";
import { modulosDaEmpresa } from "@/lib/modulos-empresa";
import { ehChaveDeAcesso } from "@/lib/nfe-espelho";
import { faltaLigar, type ItemNota, type ProdutoNota } from "@/lib/nota-itens-tela";
import type { Parcela } from "@/lib/nota-parcelas";
import { diaCurto, nomeDaNota } from "@/lib/notas-tela";
import { podeAcessar } from "@/lib/permissoes";
import { MODELO_RASCUNHO } from "@/lib/rascunho";
import { perfilDaSessao } from "@/lib/sessao";
import { createClient } from "@/lib/supabase/server";
import { buscarTodasOuErro, conferir } from "@/lib/supabase/todas";
import type { NotaFiscal, NotaItem } from "@/lib/types";
import { CabecaNota } from "./cabeca-nota";
import { notasParaOMesmoBoleto } from "./irmas";
import { ItensDaNota } from "./itens-nota";
import { LancamentoNota, type CategoriaDre } from "./lancamento";
import { PedirItens } from "./manifestar";
import { PedidoDaNotaCartao, type PedidoDaNota } from "./pedido-nota";

export const metadata = { title: "Nota de entrada" };

// Pedir os itens pode tentar buscar o XML por alguns segundos.
export const maxDuration = 60;

type Nota = NotaFiscal & { situacao: string; manifestado_em: string | null };
type Item = NotaItem & { destino: "socios" | "funcionario" | null; destino_colaborador_id: string | null };
type Ped = { id: string; data: string; pedido_itens: { qtd: number; preco_unit: number | null }[] };
const diaSP = (iso: string) => new Date(iso).toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });

export default async function NotaDetalhePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const { data } = await supabase.from("notas_fiscais").select("*").eq("id", id).maybeSingle().then(conferir);
  if (!data) notFound();
  const nota = data as Nota;
  const servico = nota.tipo === "servico", campos = "id, data, pedido_itens(qtd, preco_unit)";

  const [{ data: lancs, count: contas }, irmas, { count: qtdXml }, itensData, fornsData, { data: catData }, { data: parcData }, { data: pedsData }, { data: ligado }, perfil] = await Promise.all([
    // A conta mais antiga diz o dia em que a nota foi lançada (as parcelas repetem a
    // data). Marcada como lançada e sem conta nenhuma: a conta foi apagada depois.
    supabase.from("lancamentos").select("lancamento_em", { count: "exact" }).eq("nota_id", id).order("lancamento_em", { ascending: true, nullsFirst: false }).limit(1).then(conferir),
    notasParaOMesmoBoleto(supabase, nota),
    // O arquivo XML está guardado? (0365) Só a existência.
    supabase.from("nota_xml").select("nota_id", { count: "exact", head: true }).eq("nota_id", id),
    buscarTodasOuErro<Item>((de, ate) => supabase.from("nota_itens").select("*").eq("nota_id", id).order("id").range(de, ate)),
    // Inativos também: comprar de quem saiu das cotações ainda tem nota para lançar.
    buscarTodasOuErro<{ id: string; nome: string; ativo: boolean }>((de, ate) => supabase.from("fornecedores").select("id, nome, ativo").order("nome").order("id").range(de, ate)),
    supabase.from("dre_categorias").select("id, tipo, grupo, nome").eq("ativo", true).order("grupo").order("ordem").then(conferir),
    supabase.from("nota_parcelas").select("numero, vencimento, valor").eq("nota_id", id).order("vencimento").then(conferir),
    nota.fornecedor_id && !servico ? supabase.from("pedidos").select(campos).eq("fornecedor_id", nota.fornecedor_id).order("data", { ascending: false }).limit(20).then(conferir) : { data: [] },
    // O pedido ligado pode estar fora dos 20 mais recentes.
    nota.pedido_id ? supabase.from("pedidos").select(campos).eq("id", nota.pedido_id).maybeSingle().then(conferir) : { data: null },
    perfilDaSessao(),
  ]);

  // Só com itens: os produtos para ligar, a maior contagem de cada um (para avisar
  // quando a quantidade fica fora de proporção) e quem pode receber o item.
  const temItens = !servico && itensData.length > 0;
  const usados = [...new Set(itensData.map((i) => i.produto_id).filter((x): x is string => !!x))];
  type Prod = { id: string; nome: string; unidade: string; tamanhos: number[] | null; medida: string | null };
  const [prodData, { data: foraDaLista }, { data: maioresData }, { data: colsData }, modulos] = await Promise.all([
    temItens ? buscarTodasOuErro<Prod>((de, ate) => supabase.from("produtos").select("id, nome, unidade, tamanhos, medida").eq("ativo", true).order("nome").order("id").range(de, ate)) : [],
    // Produto ligado que foi desativado depois: continua com nome na tela.
    temItens && usados.length > 0 ? supabase.from("produtos").select("id, nome, unidade, tamanhos, medida").eq("ativo", false).in("id", usados).then(conferir) : { data: [] },
    temItens && usados.length > 0 ? supabase.rpc("maior_contagem", { p_produtos: usados }) : { data: [] },
    temItens ? supabase.from("colaboradores").select("id, nome").eq("ativo", true).order("nome").then(conferir) : { data: [] },
    modulosDaEmpresa(perfil?.empresa_id ?? null),
  ]);
  const produtos: ProdutoNota[] = [...prodData, ...((foraDaLista as Prod[] | null) ?? []).map((p) => ({ ...p, nome: `${p.nome} (inativo)` }))]
    .map((p) => ({ id: p.id, nome: p.nome, unidade: p.unidade, tamanhos: (p.tamanhos ?? []).map(Number), medida: p.medida ?? null }));
  const itens: ItemNota[] = itensData.map((i) => ({
    id: i.id, descricao: i.descricao ?? "", unidade: i.unidade ?? "", qtd: Number(i.qtd), fator: Number(i.fator) > 0 ? Number(i.fator) : 1,
    valorTotal: i.valor_total === null ? null : Number(i.valor_total), produtoId: i.produto_id, destino: i.destino ?? null, colaboradorId: i.destino_colaborador_id ?? null,
  }));
  const maiores = Object.fromEntries(((maioresData as { produto_id: string; maior: number }[] | null) ?? []).map((m) => [m.produto_id, Number(m.maior)]));

  const recentes = (pedsData as unknown as Ped[] | null) ?? [];
  const pedidos: PedidoDaNota[] = (ligado && !recentes.some((p) => p.id === nota.pedido_id) ? [ligado as unknown as Ped, ...recentes] : recentes)
    .map((p) => ({ id: p.id, data: p.data, total: (p.pedido_itens ?? []).reduce((s, i) => s + (i.preco_unit ?? 0) * i.qtd, 0) }));
  const fornecedores = [...fornsData].sort((a, b) => Number(b.ativo) - Number(a.ativo)).map((f) => ({ id: f.id, nome: f.ativo ? f.nome : `${f.nome} (inativo)` }));
  const categorias = ((catData as (CategoriaDre & { tipo: string })[] | null) ?? []).filter((c) => c.tipo !== "receita" && c.tipo !== "deducao").map(({ id, grupo, nome }) => ({ id, grupo, nome }));

  const hoje = hojeSP(), rascunho = nota.modelo === MODELO_RASCUNHO, chave = !rascunho && ehChaveDeAcesso(nota.chave) ? nota.chave : null;
  const entrada = nota.entrada_em ? diaSP(nota.entrada_em) : null;
  const texto = [
    rascunho && nota.data_emissao ? `Rascunho à mão, sem nota fiscal. Semana de ${diaCurto(nota.data_emissao, hoje)} a ${diaCurto(somarDias(nota.data_emissao, 6), hoje)}.` : `${nomeDaNota({ numero: nota.numero, modelo: nota.modelo, emissao: nota.data_emissao }, hoje)}.`,
    entrada ? `Entrou em ${diaCurto(entrada, hoje)}.` : "",
  ].filter(Boolean).join(" ");

  return (
    <div className="pagina">
      <CabecaNota id={nota.id} titulo={nota.emit_nome ?? "Nota sem fornecedor"} texto={texto} situacao={nota.situacao} entrada={entrada}
        entradaTexto={entrada ? `Entrou em ${diaCurto(entrada, hoje)}` : "O Lançar marca o dia de hoje"} chave={chave} temXml={(qtdXml ?? 0) > 0} cupom={nota.modelo === "65"} />
      <div className={`grid items-start gap-4 ${servico ? "max-w-[560px]" : "min-[1200px]:grid-cols-[minmax(0,1fr)_392px]"}`}>
        {!servico && (temItens ? <ItensDaNota itens={itens} produtos={produtos} maiores={maiores} colaboradores={(colsData as { id: string; nome: string }[] | null) ?? []} />
          : <PedirItens notaId={nota.id} pedidos={!!nota.manifestado_em} />)}
        <div className="grid min-w-0 gap-4">
          <LancamentoNota key={nota.fornecedor_id ?? "sem"} notaId={nota.id} numero={nota.numero} situacao={nota.situacao} semConta={nota.situacao === "lancada" && (contas ?? 0) === 0}
            lancadaEm={(lancs as { lancamento_em: string | null }[] | null)?.[0]?.lancamento_em ?? null}
            fornecedor={fornecedores.find((f) => f.id === nota.fornecedor_id) ?? null} emitNome={nota.emit_nome} emitCnpj={nota.emit_cnpj} vencimento={nota.vencimento?.slice(0, 10) ?? null}
            mes={(nota.data_emissao ?? hoje).slice(0, 7)} fornecedores={fornecedores} tipo={nota.tipo ?? "mercadoria"} dreCategoriaId={nota.dre_categoria_id ?? null} categorias={categorias}
            parcelas={((parcData as Parcela[] | null) ?? []).map((p) => ({ ...p, valor: Number(p.valor) }))} valorNota={Number(nota.valor)} valorBoleto={nota.valor_boleto === null ? null : Number(nota.valor_boleto)}
            irmas={irmas} semProduto={itens.filter(faltaLigar).length} />
          {!servico && <PedidoDaNotaCartao notaId={nota.id} valorNota={Number(nota.valor)} pedidos={pedidos} ligadoId={nota.pedido_id} temFornecedor={!!nota.fornecedor_id}
            abreConferencia={podeAcessar("/conferencia", perfil?.papel === "dono", (perfil?.permissoes as string[] | null) ?? [], modulos)} />}
        </div>
      </div>
    </div>
  );
}
