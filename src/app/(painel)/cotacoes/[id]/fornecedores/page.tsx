import Link from "next/link";
import { randomUUID } from "crypto";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { buscarTodasOuErro, conferir } from "@/lib/supabase/todas";
import type { Cotacao } from "@/lib/types";
import type { FiltroConvite } from "@/lib/cotacoes-tela";
import { Cabecalho } from "../cabecalho";
import { lerEtapas } from "../ler-etapas";
import {
  FornecedoresClient,
  type FornecedorLinha,
} from "./fornecedores-client";

export const metadata = { title: "Fornecedores da cotação" };

// ?ver=mandar ou ?ver=semresposta: já abre no filtro (vem do cartão da lista de cotações).
export default async function CotacaoFornecedoresPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ ver?: string }>;
}) {
  const [{ id }, { ver }] = await Promise.all([params, searchParams]);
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

  // Itens da cotação (produtos com quantidade > 0).
  const { data: itens } = await supabase
    .from("cotacao_itens")
    .select("produto_id, qtd")
    .eq("cotacao_id", id)
    .gt("qtd", 0)
    .then(conferir);
  const produtoIds = (itens ?? []).map((i) => i.produto_id);

  let linhas: FornecedorLinha[] = [];
  // Quem entrou sozinho agora pela marca "Sempre convidar" (pra avisar na tela).
  const autoConvidados: string[] = [];
  // Texto da mensagem do WhatsApp, salvo no sistema (vale em qualquer PC).
  const { data: wcfg } = await supabase.from("wpp_config").select("msg_cotacao, cotacao_prazo_horas").maybeSingle();
  const msgSalva = ((wcfg as { msg_cotacao?: string | null } | null)?.msg_cotacao ?? null) || null;
  const prazoPadraoHoras = Number((wcfg as { cotacao_prazo_horas?: number | null } | null)?.cotacao_prazo_horas ?? 0) || null;

  if (produtoIds.length > 0) {
    // Quais fornecedores fornecem esses produtos (e quantos deles).
    // Em páginas: cotação grande passa de 1000 vínculos (o banco corta em 1000).
    const vinculos = await buscarTodasOuErro<{ fornecedor_id: string; produto_id: string }>((de, ate) =>
      supabase
        .from("fornecedor_produto")
        .select("fornecedor_id, produto_id")
        .in("produto_id", produtoIds)
        .order("id")
        .range(de, ate),
    );

    const cobertura = new Map<string, number>();
    for (const v of vinculos)
      cobertura.set(v.fornecedor_id, (cobertura.get(v.fornecedor_id) ?? 0) + 1);

    const fornIds = [...cobertura.keys()];

    const [{ data: forns }, { data: convidados }] = await Promise.all([
      fornIds.length
        ? supabase
            .from("fornecedores")
            .select("id, nome, whatsapp, contato, cotacao_padrao")
            .in("id", fornIds)
            .eq("ativo", true)
            .then(conferir)
        : Promise.resolve({
            data: [] as { id: string; nome: string; whatsapp: string | null; contato: string | null; cotacao_padrao: boolean }[],
          }),
      supabase
        .from("cotacao_fornecedores")
        .select("fornecedor_id, status, token, enviado_em, respondido_em")
        .eq("cotacao_id", id)
        .then(conferir),
    ]);

    // "Sempre convidar" (migration 0242): na primeira vez que a cotação tem
    // itens e abre aqui, os marcados que vendem algo dela entram convidados.
    // Uma vez só (padrao_convidados_em) — quem foi tirado à mão não volta.
    const extra = cotData as { padrao_convidados_em?: string | null; pedidos_gerados_em?: string | null; status?: string };
    const jaConv = new Set((convidados ?? []).map((c) => c.fornecedor_id as string));
    const sempre = ((forns ?? []) as { id: string; nome: string; cotacao_padrao?: boolean }[]).filter((f) => f.cotacao_padrao && !jaConv.has(f.id));
    if (!extra.padrao_convidados_em && !extra.pedidos_gerados_em && extra.status !== "fechada" && sempre.length > 0) {
      const { data: novos } = await supabase
        .from("cotacao_fornecedores")
        .insert(sempre.map((f) => ({ cotacao_id: id, fornecedor_id: f.id, token: randomUUID().replace(/-/g, "") })))
        .select("fornecedor_id, status, token, enviado_em, respondido_em");
      if (novos) {
        (convidados ?? []).push(...novos);
        autoConvidados.push(...sempre.map((f) => f.nome));
        await supabase.from("cotacoes").update({ padrao_convidados_em: new Date().toISOString() }).eq("id", id);
      }
    }

    const convidadoPor = new Map(
      (convidados ?? []).map((c) => [c.fornecedor_id, c]),
    );

    linhas = (forns ?? [])
      .map((f) => {
        const conv = convidadoPor.get(f.id);
        return {
          id: f.id,
          nome: f.nome,
          whatsapp: f.whatsapp,
          contato: f.contato ?? null,
          cobertura: cobertura.get(f.id) ?? 0,
          convidado: !!conv,
          token: conv?.token ?? null,
          respondido: conv?.status === "respondido",
          enviadoEm: conv?.enviado_em ?? null,
          respondidoEm: conv?.respondido_em ?? null,
          sempre: !!(f as { cotacao_padrao?: boolean }).cotacao_padrao,
        };
      })
      .sort((a, b) => Number(b.convidado) - Number(a.convidado) || b.cobertura - a.cobertura || a.nome.localeCompare(b.nome));
  }

  const etapas = await lerEtapas(supabase, id, !!(cotData as { pedidos_gerados_em?: string | null }).pedidos_gerados_em);
  const topo = { id: cotacao.id, nome: cotacao.descricao ?? "Cotação", fechada: cotacao.status === "fechada", ate: cotacao.respostas_ate ?? null };

  if (produtoIds.length === 0)
    return (
      <div className="pagina">
        <Cabecalho cotacao={topo} etapas={etapas} passo={1}><Link href={`/cotacoes/${id}`} className="btn-principal max-sm:w-full">Escolher os itens</Link></Cabecalho>
        <p className="cartao p-10 text-center text-texto-suave">Nenhum item para cotar ainda. Primeiro diga as quantidades no passo Itens.</p>
      </div>
    );
  return (
    <FornecedoresClient
      cotacao={topo}
      etapas={etapas}
      linhas={linhas}
      msgSalva={msgSalva}
      autoConvidados={autoConvidados}
      padraoHoras={prazoPadraoHoras}
      verInicial={(["mandar", "semresposta"] as FiltroConvite[]).find((f) => f === ver) ?? "todos"}
    />
  );
}
