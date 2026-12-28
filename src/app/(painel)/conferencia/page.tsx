import type { ResumoDivergencias } from "@/lib/conferencia-core";
import { DIAS_NA_CONFERENCIA, type PedidoLinha } from "@/lib/conferencia-tela";
import { hojeSP, somarDias } from "@/lib/etiqueta-vencimentos";
import { createClient } from "@/lib/supabase/server";
import { buscarTodasOuErro, conferir } from "@/lib/supabase/todas";
import { ConferenciaClient } from "./client";

export const metadata = { title: "Conferência" };

const UUID = /^[0-9a-f-]{36}$/i;
type Ped = {
  id: string; data: string; status: string; conf_colab_em: string | null; conf_colab_por: string | null; conferido_em: string | null;
  nao_veio_em: string | null; aviso_encerrado_em: string | null; divergencias: Partial<ResumoDivergencias> | null; divergencias_n: number | null;
  fornecedores: { nome?: string } | null; pedido_itens: { qtd: number; preco_unit: number | null }[] | null; notas_fiscais: { id: string; numero: string | null }[] | null;
};

// Abre com os últimos 60 dias. Os antigos vêm com ?antigas=1; os de um
// fornecedor só, com ?forn= (vem de Fornecedores).
export default async function ConferenciaPage({ searchParams }: { searchParams: Promise<{ antigas?: string; forn?: string; q?: string }> }) {
  const sp = await searchParams;
  const forn = UUID.test(sp.forn ?? "") ? sp.forn! : null, antigas = sp.antigas === "1";
  const hoje = hojeSP(), desde = somarDias(hoje, -DIAS_NA_CONFERENCIA);
  const supabase = await createClient();
  const [pedidos, esperados, { data: fornecedor }] = await Promise.all([
    buscarTodasOuErro<Ped>((de, ate) => {
      const q = supabase.from("pedidos").select("id, data, status, conf_colab_em, conf_colab_por, conferido_em, nao_veio_em, aviso_encerrado_em, divergencias, divergencias_n, fornecedores(nome), pedido_itens(qtd, preco_unit), notas_fiscais(id, numero)");
      const parte = forn ? q.eq("fornecedor_id", forn) : antigas ? q : q.gte("data", desde);
      return parte.order("data", { ascending: false }).order("criado_em", { ascending: false }).order("id").range(de, ate);
    }),
    // O dia da entrega é uma conta do banco, pedido a pedido: só para quem ainda é esperado.
    buscarTodasOuErro<{ id: string; dia_entrega: string | null }>((de, ate) => supabase.from("pedidos").select("id, dia_entrega:pedido_dia_entrega")
      .is("conf_colab_em", null).is("aviso_encerrado_em", null).in("status", ["rascunho", "enviado"]).gte("data", desde).order("id").range(de, ate)),
    forn ? supabase.from("fornecedores").select("id, nome").eq("id", forn).maybeSingle().then(conferir) : { data: null },
  ]);
  const entregaDe = new Map(esperados.map((e) => [e.id, e.dia_entrega?.slice(0, 10) ?? null]));

  const linhas: PedidoLinha[] = pedidos.map((p) => ({
    id: p.id, fornecedor: p.fornecedores?.nome ?? "Sem fornecedor", data: p.data, status: p.status,
    total: (p.pedido_itens ?? []).reduce((s, i) => s + (i.preco_unit ?? 0) * i.qtd, 0),
    equipeEm: p.conf_colab_em, equipePor: p.conf_colab_por, conferidoEm: p.conferido_em, naoVeio: !!p.nao_veio_em, encerrado: !!p.aviso_encerrado_em,
    entrega: entregaDe.get(p.id) ?? null, temNota: (p.notas_fiscais?.length ?? 0) > 0, nota: p.notas_fiscais?.[0]?.numero ?? null,
    difs: { n: p.divergencias_n ?? 0, valor_a_mais: Number(p.divergencias?.valor_a_mais ?? 0), faltou: (p.divergencias?.itens ?? []).some((d) => d.tipo === "faltou") },
  }));
  return <ConferenciaClient pedidos={linhas} hoje={hoje} antigas={antigas} buscaInicial={(sp.q ?? "").slice(0, 60)} fornecedor={fornecedor as { id: string; nome: string } | null} />;
}
