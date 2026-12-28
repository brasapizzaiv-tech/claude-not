import type { ResumoDivergencias } from "@/lib/conferencia-core";
import type { PedidoComDiferenca } from "@/lib/conferencia-tela";
import { empresaAtual } from "@/lib/empresa";
import { hojeSP } from "@/lib/etiqueta-vencimentos";
import { createClient } from "@/lib/supabase/server";
import { buscarPorLotesOuErro, buscarTodasOuErro } from "@/lib/supabase/todas";
import { DivergenciasClient } from "./client";

// O que veio diferente do pedido, por período e por fornecedor. Os dados vêm
// gravados em cada pedido (pedidos.divergencias), calculados na hora em que a
// equipe confere, o painel salva ou a nota é ligada.
export const metadata = { title: "Divergências da conferência" };
export const dynamic = "force-dynamic";

const DIA = /^\d{4}-\d{2}-\d{2}$/;
type Ped = { id: string; data: string; conf_colab_por: string | null; divergencias: Partial<ResumoDivergencias> | null; divergencias_n: number | null; fornecedor_id: string | null; fornecedores: { nome?: string; whatsapp?: string | null } | null };

export default async function DivergenciasPage({ searchParams }: { searchParams: Promise<{ de?: string; ate?: string; forn?: string }> }) {
  const sp = await searchParams, hoje = hojeSP();
  const de = DIA.test(sp.de ?? "") ? sp.de! : `${hoje.slice(0, 7)}-01`, ate = DIA.test(sp.ate ?? "") ? sp.ate! : hoje;
  const supabase = await createClient();
  const [todos, empresa] = await Promise.all([
    buscarTodasOuErro<Ped>((a, b) => supabase.from("pedidos").select("id, data, conf_colab_por, divergencias, divergencias_n, fornecedor_id, fornecedores(nome, whatsapp)")
      .gte("data", de).lte("data", ate).order("data", { ascending: false }).order("id").range(a, b)),
    empresaAtual(),
  ]);
  const com = todos.filter((p) => (p.divergencias_n ?? 0) > 0);
  const produtos = [...new Set(com.flatMap((p) => (p.divergencias?.itens ?? []).map((d) => d.produto_id)).filter((x): x is string => !!x))];
  const [notas, unidades] = await Promise.all([
    com.length ? buscarPorLotesOuErro<{ pedido_id: string; numero: string | null }>(com.map((p) => p.id), (ids) => supabase.from("notas_fiscais").select("pedido_id, numero").in("pedido_id", ids)) : [],
    produtos.length ? buscarPorLotesOuErro<{ id: string; unidade: string | null }>(produtos, (ids) => supabase.from("produtos").select("id, unidade").in("id", ids)) : [],
  ]);
  const pedidos: PedidoComDiferenca[] = com.map((p) => ({
    id: p.id, data: p.data, fornecedorId: p.fornecedor_id, fornecedor: p.fornecedores?.nome ?? "Sem fornecedor", por: p.conf_colab_por,
    temNota: !!p.divergencias?.tem_nota, aMais: Number(p.divergencias?.valor_a_mais ?? 0), itens: p.divergencias?.itens ?? [],
  }));
  return (
    <DivergenciasClient
      key={`${de}${ate}`} hoje={hoje} de={de} ate={ate} escolhido={sp.forn ?? null} pedidos={pedidos} totalPedidos={todos.length} empresa={empresa?.nome ?? "Restaurante"}
      whatsapp={Object.fromEntries(com.filter((p) => p.fornecedor_id).map((p) => [p.fornecedor_id as string, p.fornecedores?.whatsapp ?? null]))}
      notas={Object.fromEntries(notas.map((n) => [n.pedido_id, n.numero]))} unidades={Object.fromEntries(unidades.map((u) => [u.id, u.unidade ?? ""]))}
    />
  );
}
