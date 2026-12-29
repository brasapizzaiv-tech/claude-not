import { notFound } from "next/navigation";
import { diaPerto } from "@/lib/conferencia-tela";
import { hojeSP } from "@/lib/etiqueta-vencimentos";
import { createClient } from "@/lib/supabase/server";
import { conferir } from "@/lib/supabase/todas";
import type { Cotacao } from "@/lib/types";
import { lerEtapas } from "../ler-etapas";
import { PedidosClient, type PedidoTela } from "./client";

export const metadata = { title: "Pedidos da cotação" };

type Ped = {
  id: string; status: string | null; conferido_em: string | null; conf_colab_em: string | null; enviado_em: string | null; enviado_por: string | null; dia_entrega: string | null;
  fornecedores: { nome?: string; whatsapp?: string | null } | null;
  pedido_itens: { id: string; qtd: number; preco_unit: number | null; marca: string | null; avulso: boolean | null; produtos: { nome?: string; unidade?: string } | null }[] | null;
};

export default async function PedidosPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const { data: cotData } = await supabase.from("cotacoes").select("*").eq("id", id).maybeSingle();
  if (!cotData) notFound();
  const cotacao = cotData as Cotacao;
  const [etapas, { data }] = await Promise.all([
    lerEtapas(supabase, id, !!(cotData as { pedidos_gerados_em?: string | null }).pedidos_gerados_em),
    supabase.from("pedidos").select("id, status, conferido_em, conf_colab_em, enviado_em, enviado_por, dia_entrega:pedido_dia_entrega, fornecedores(nome, whatsapp), pedido_itens(id, qtd, preco_unit, marca, avulso, produtos(nome, unidade))").eq("cotacao_id", id).then(conferir),
  ]);
  const hoje = hojeSP();
  const pedidos: PedidoTela[] = ((data ?? []) as unknown as Ped[]).map((p) => ({
    id: p.id, fornecedor: p.fornecedores?.nome ?? "Fornecedor", whatsapp: p.fornecedores?.whatsapp ?? null,
    entrega: p.dia_entrega ? diaPerto(p.dia_entrega, hoje) : null, enviadoEm: p.enviado_em, enviadoPor: p.enviado_por,
    chegou: !!p.conferido_em || !!p.conf_colab_em || (p.status ?? "rascunho") !== "rascunho",
    itens: (p.pedido_itens ?? []).map((i) => ({ id: i.id, nome: i.produtos?.nome ?? "", unidade: i.produtos?.unidade ?? "", marca: i.marca || null, qtd: Number(i.qtd), preco: i.preco_unit == null ? null : Number(i.preco_unit), avulso: i.avulso === true })).sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR")),
  })).sort((a, b) => Number(!!a.enviadoEm) - Number(!!b.enviadoEm) || a.fornecedor.localeCompare(b.fornecedor, "pt-BR"));

  return <PedidosClient cotacao={{ id: cotacao.id, nome: cotacao.descricao ?? "Cotação", fechada: cotacao.status === "fechada", ate: cotacao.respostas_ate ?? null }} etapas={etapas} pedidos={pedidos} />;
}
