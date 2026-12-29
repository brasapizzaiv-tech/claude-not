import { hojeSP } from "@/lib/etiqueta-vencimentos";
import type { CotacaoLinha } from "@/lib/cotacoes-tela";
import { createClient } from "@/lib/supabase/server";
import { buscarTodasOuErro, conferir } from "@/lib/supabase/todas";
import type { Contagem, Cotacao } from "@/lib/types";
import { CotacoesClient, type ContagemOpcao } from "./client";

export const metadata = { title: "Cotações" };

type Cot = Cotacao & { pedidos_gerados_em: string | null; cotacao_itens: { count: number }[]; cotacao_fornecedores: { status: string; enviado_em: string | null }[] };
type Ped = { cotacao_id: string; pedido_itens: { qtd: number; preco_unit: number | null }[] | null };

// ?nova=<contagem> (ou ?nova=1) já abre a janela Nova cotação: vem de "Fazer cotação", na lista de Contagens.
export default async function CotacoesPage({ searchParams }: { searchParams: Promise<{ nova?: string }> }) {
  const { nova } = await searchParams;
  const supabase = await createClient();
  // Prazo vencido (migration 0247): fecha antes de listar.
  await supabase.rpc("cotacoes_fechar_vencidas");
  const [cotacoes, pedidos, { data: contagens }, { data: cfg }] = await Promise.all([
    buscarTodasOuErro<Cot>((de, ate) => supabase.from("cotacoes").select("*, cotacao_itens(count), cotacao_fornecedores(status, enviado_em)").order("criado_em", { ascending: false }).order("id").range(de, ate)),
    buscarTodasOuErro<Ped>((de, ate) => supabase.from("pedidos").select("cotacao_id, pedido_itens(qtd, preco_unit)").not("cotacao_id", "is", null).order("id").range(de, ate)),
    supabase.from("contagens").select("*, contagem_itens(count)").eq("status", "finalizada").order("criado_em", { ascending: false }).then(conferir),
    supabase.from("wpp_config").select("cotacao_prazo_horas").maybeSingle(),
  ]);
  const conts = (contagens ?? []) as unknown as (Contagem & { contagem_itens: { count: number }[] })[];
  const nomeContagem = new Map(conts.map((c) => [c.id, c.descricao ?? "Contagem"]));
  const feitos = new Map<string, { n: number; itens: number; total: number }>();
  for (const p of pedidos) {
    const a = feitos.get(p.cotacao_id) ?? { n: 0, itens: 0, total: 0 };
    a.n++;
    for (const i of p.pedido_itens ?? []) { a.itens++; a.total += Number(i.preco_unit ?? 0) * Number(i.qtd); }
    feitos.set(p.cotacao_id, a);
  }

  const linhas: CotacaoLinha[] = cotacoes.map((c) => {
    const f = c.cotacao_fornecedores ?? [], p = feitos.get(c.id);
    return {
      id: c.id, nome: c.descricao ?? "Cotação", data: c.data, contagem: c.contagem_id ? nomeContagem.get(c.contagem_id) ?? "contagem" : null,
      itens: c.cotacao_itens?.[0]?.count ?? 0, fechada: c.status === "fechada", gerada: !!c.pedidos_gerados_em, ate: c.respostas_ate ?? null,
      convidados: f.length, responderam: f.filter((x) => x.status === "respondido").length, mandados: f.filter((x) => x.enviado_em || x.status === "respondido").length,
      pedidos: p?.n ?? 0, itensPedidos: p?.itens ?? 0, total: p?.total ?? 0,
    };
  });
  const opcoes: ContagemOpcao[] = conts.map((c) => ({ id: c.id, nome: c.descricao ?? "Contagem", data: c.data, produtos: c.contagem_itens?.[0]?.count ?? 0 }));
  const horas = Number((cfg as { cotacao_prazo_horas?: number | null } | null)?.cotacao_prazo_horas ?? 0) || null;
  return <CotacoesClient cotacoes={linhas} contagens={opcoes} padraoHoras={horas} hoje={hojeSP()} nova={nova ?? null} />;
}
