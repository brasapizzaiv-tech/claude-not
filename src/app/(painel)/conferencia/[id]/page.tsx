import { notFound } from "next/navigation";
import { CobrarFornecedor } from "@/components/cobrar-fornecedor";
import { calcularDivergencias, notasSugeridas, type Db as DbConf } from "@/lib/conferencia-core";
import { diaPerto } from "@/lib/conferencia-tela";
import { empresaAtual, empresaAtualId } from "@/lib/empresa";
import { hojeSP } from "@/lib/etiqueta-vencimentos";
import { modulosDaEmpresa } from "@/lib/modulos-empresa";
import { diaCurto, horaCurta } from "@/lib/notas-tela";
import { situacaoDoPagamento, type Db as DbPagamento } from "@/lib/pedido-pagamento-core";
import { podeAcessar } from "@/lib/permissoes";
import { perfilDaSessao } from "@/lib/sessao";
import { createClient } from "@/lib/supabase/server";
import { buscarTodasOuErro, conferir } from "@/lib/supabase/todas";
import { ConferirClient, type Entrega, type ItemLinha, type NotaLigada, type NotaSugerida } from "./conferir-client";

export const metadata = { title: "Conferir o pedido" };

type Row = {
  id: string; data: string; status: string; observacoes: string | null; fornecedor_id: string | null;
  conf_colab_em: string | null; conf_colab_por: string | null; conferido_em: string | null; cobrar_conf: boolean; aviso_encerrado_em: string | null;
  nao_veio_em: string | null; nao_veio_por: string | null; nao_veio_obs: string | null; dia_entrega: string | null;
  fornecedores: { nome?: string; whatsapp?: string | null } | null; cotacoes: { descricao?: string } | null;
  pedido_itens: { id: string; produto_id: string | null; qtd: number; preco_unit: number | null; qtd_recebida: number | null; preco_recebido: number | null; qtd_conf_colab: number | null; obs: string | null; produtos: { nome?: string; unidade?: string } | null }[] | null;
};
type NotaRow = { id: string; numero: string | null; valor: number; data_emissao: string | null; nota_itens: { produto_id: string | null; qtd: number; valor_unit: number | null; fator: number | null }[] };

export default async function ConferirPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient(), db = supabase as unknown as DbConf;
  const { data } = await supabase.from("pedidos").select(
    "id, data, status, observacoes, fornecedor_id, conf_colab_em, conf_colab_por, conferido_em, cobrar_conf, aviso_encerrado_em, nao_veio_em, nao_veio_por, nao_veio_obs, dia_entrega:pedido_dia_entrega, fornecedores(nome, whatsapp), cotacoes(descricao), pedido_itens(id, produto_id, qtd, preco_unit, qtd_recebida, preco_recebido, qtd_conf_colab, obs, produtos(nome, unidade))",
  ).eq("id", id).maybeSingle().then(conferir);
  if (!data) notFound();
  const ped = data as unknown as Row, hoje = hojeSP(), fornecedor = ped.fornecedores?.nome ?? "Sem fornecedor";

  const [produtos, { data: notaRow }, sugeridas, divergencias, empresa, empresaId, perfil] = await Promise.all([
    buscarTodasOuErro<{ id: string; nome: string }>((de, ate) => supabase.from("produtos").select("id, nome").eq("ativo", true).order("nome").order("id").range(de, ate)),
    supabase.from("notas_fiscais").select("id, numero, valor, data_emissao, nota_itens(produto_id, qtd, valor_unit, fator)").eq("pedido_id", id).limit(1).maybeSingle().then(conferir),
    notasSugeridas(db, ped.fornecedor_id, ped.data),
    calcularDivergencias(db, id),
    empresaAtual(),
    empresaAtualId(),
    perfilDaSessao(),
  ]);
  // Pedido conferido sem nota: já foi pago com dinheiro do cofre ou do caixa? (0364)
  const [pagamento, modulos] = await Promise.all([
    empresaId && (ped.status === "conferido" || ped.status === "recebido") ? situacaoDoPagamento(supabase as unknown as DbPagamento, empresaId, id).catch(() => null) : null,
    modulosDaEmpresa(perfil?.empresa_id ?? null),
  ]);
  const mostrarPagamento = !!pagamento && (pagamento.estado === "ligado" || (pagamento.estado === "livre" && ped.status === "conferido"));

  // Nota ligada: agrupa por produto (fator aplicado) pra mostrar ao lado do item.
  const nota = notaRow as unknown as NotaRow | null;
  const naNota = new Map<string, { qtd: number; valor: number }>();
  for (const ni of nota?.nota_itens ?? []) {
    if (!ni.produto_id) continue;
    const a = naNota.get(ni.produto_id) ?? { qtd: 0, valor: 0 };
    a.qtd += Number(ni.qtd) * (Number(ni.fator ?? 1) || 1);
    a.valor += Number(ni.qtd) * Number(ni.valor_unit ?? 0);
    naNota.set(ni.produto_id, a);
  }
  const notaLigada: NotaLigada | null = nota ? { id: nota.id, numero: nota.numero, valor: Number(nota.valor), emissao: nota.data_emissao, semProduto: nota.nota_itens.filter((i) => !i.produto_id).length } : null;

  const itens: ItemLinha[] = (ped.pedido_itens ?? []).map((i) => {
    const n = i.produto_id ? naNota.get(i.produto_id) : undefined;
    return {
      id: i.id, nome: i.produtos?.nome ?? "Produto sem nome", unidade: i.produtos?.unidade ?? "", qtd: Number(i.qtd), cotado: i.preco_unit === null ? null : Number(i.preco_unit),
      recebida: i.qtd_recebida === null ? null : Number(i.qtd_recebida), pago: i.preco_recebido === null ? null : Number(i.preco_recebido), equipe: i.qtd_conf_colab === null ? null : Number(i.qtd_conf_colab), obs: i.obs,
      notaQtd: n && n.qtd > 0 ? Math.round(n.qtd * 1000) / 1000 : null, notaPreco: n && n.qtd > 0 ? Math.round((n.valor / n.qtd) * 100) / 100 : null,
    };
  }).sort((a, b) => a.nome.localeCompare(b.nome));

  // Entrega do fornecedor (0228): o que a equipe respondeu e o que o escritório pode fazer.
  const dia = ped.dia_entrega ? String(ped.dia_entrega).slice(0, 10) : null;
  const espera = ped.cobrar_conf && !ped.conf_colab_em && (ped.status === "rascunho" || ped.status === "enviado");
  const quando = (iso: string) => `${diaCurto(new Date(iso).toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" }), hoje)} às ${horaCurta(iso)}`;
  const naoVeio = !!ped.nao_veio_em && !ped.aviso_encerrado_em;
  const entrega: Entrega | null = !espera ? null : {
    dia, urgente: naoVeio || (!ped.aviso_encerrado_em && !!dia && dia < hoje), encerrado: !!ped.aviso_encerrado_em,
    selo: ped.aviso_encerrado_em ? "Encerrado" : naoVeio ? "Não veio" : dia && dia < hoje ? "Atrasada" : "Esperada",
    texto: `${dia ? `Prevista para ${diaPerto(dia, hoje)}.` : "Sem dia previsto."} ${ped.aviso_encerrado_em ? "O aviso foi encerrado: a equipe não é mais perguntada." : naoVeio ? "" : dia && dia < hoje ? "Passou do dia e ninguém conferiu." : "A equipe vai ser perguntada no dia."}`.trim(),
    aviso: ped.nao_veio_em ? `${ped.nao_veio_por ?? "A equipe"} avisou em ${quando(ped.nao_veio_em)} que não veio${ped.nao_veio_obs ? `: “${ped.nao_veio_obs}”` : "."}` : null,
  };
  const cotacao = ped.cotacoes?.descricao?.trim();
  const texto = [
    `Pedido de ${diaCurto(ped.data, hoje)}${cotacao ? `, da cotação ${cotacao}` : ped.cotacoes ? "" : ", compra direta"}.`,
    ped.conf_colab_em ? `${ped.conf_colab_por ?? "A equipe"} contou em ${quando(ped.conf_colab_em)}.` : "",
    ped.status === "conferido" ? `Conferido no escritório${ped.conferido_em ? ` em ${quando(ped.conferido_em)}` : ""}.` : ped.status === "recebido" ? "Falta confirmar." : "",
  ].filter(Boolean).join(" ");

  return (
    <ConferirClient
      pedidoId={ped.id} fornecedor={fornecedor} texto={texto} conferido={ped.status === "conferido"} observacoes={ped.observacoes ?? ""} hoje={hoje}
      itens={itens} produtos={produtos} nota={notaLigada} sugeridas={sugeridas as NotaSugerida[]} divergencias={divergencias} entrega={entrega}
      pagamento={mostrarPagamento ? pagamento : null}
      abreNota={podeAcessar("/notas", perfil?.papel === "dono", (perfil?.permissoes as string[] | null) ?? [], modulos)}
      cobrar={
        <CobrarFornecedor
          empresa={empresa?.nome ?? "Restaurante"} fornecedor={fornecedor} whatsapp={ped.fornecedores?.whatsapp ?? null} rotulo="Cobrar no WhatsApp" classe="btn-grafite mt-4 w-full"
          pedidos={[{ id: ped.id, data: ped.data, temNota: divergencias.tem_nota, notaNumero: nota?.numero ?? null, itens: divergencias.itens }]}
          unidades={Object.fromEntries((ped.pedido_itens ?? []).filter((i) => i.produto_id).map((i) => [i.produto_id as string, i.produtos?.unidade ?? ""]))}
        />
      }
    />
  );
}
