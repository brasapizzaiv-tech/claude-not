import { createClient } from "@/lib/supabase/server";
import { exigirAcesso } from "@/lib/permissoes-server";
import { buscarPorLotesOuErro, buscarTodasOuErro } from "@/lib/supabase/todas";
import { categoriasDeSangria, finDaSangria } from "@/lib/sangria-financeiro";
import { diaCurto, diaSP, diaValido } from "@/lib/caixa-historico";
import { SangriasClient, type LinhaSangria } from "./sangrias-client";

export const metadata = { title: "Sangrias · Caixa" };
export const dynamic = "force-dynamic";

const meioDia = (d: string) => Date.parse(`${d}T12:00:00-03:00`);

// Sangrias do caixa e o que virou despesa no financeiro (migration 0252).
export default async function SangriasPage({ searchParams }: { searchParams: Promise<{ de?: string }> }) {
  await exigirAcesso(["/salao", "/financeiro"]);
  const { de: pedido } = await searchParams;
  const de = diaValido(pedido) ? pedido : "2026-09-01";
  const db = await createClient();
  // O financeiro vem pelo servidor: quem só tem o Salão não lê as contas (SEC-04).
  const fin = await finDaSangria();
  type Conta = { id: string; descricao: string | null; valor: number; data: string };
  const [movs, categorias, parecidos] = await Promise.all([
    buscarTodasOuErro<{ id: string; descricao: string | null; valor: number; criado_em: string; lancamento_id: string | null }>((a, b) =>
      db.from("pdv_caixa_mov").select("id, descricao, valor, criado_em, lancamento_id").eq("tipo", "sangria")
        .gte("criado_em", `${de}T03:00:00Z`).order("criado_em", { ascending: false }).order("id").range(a, b)),
    categoriasDeSangria(db, undefined, fin),
    // Contas lançadas à mão no período: mesmo valor perto da data = possível duplicidade.
    fin
      ? buscarTodasOuErro<Conta>((a, b) => fin.admin.from("lancamentos").select("id, descricao, valor, data").eq("empresa_id", fin.empresaId).gte("data", de).neq("origem", "caixa").order("id").range(a, b))
      : Promise.resolve([] as Conta[]),
  ]);
  const lids = movs.flatMap((m) => m.lancamento_id ?? []);
  const lancs = fin
    ? await buscarPorLotesOuErro<{ id: string; categoria_id: string | null }>(lids, (lote) => fin.admin.from("lancamentos").select("id, categoria_id").eq("empresa_id", fin.empresaId).in("id", lote))
    : [];
  const catDoLanc = new Map(lancs.map((l) => [l.id, l.categoria_id]));
  const nomeCat = new Map(categorias.map((c) => [c.id, c.nome]));

  const linhas: LinhaSangria[] = movs.map((m) => {
    const dia = diaSP(m.criado_em);
    const p = m.lancamento_id ? null : parecidos.find((l) => Math.abs(Number(l.valor) - Number(m.valor)) < 0.01 && Math.abs(meioDia(l.data.slice(0, 10)) - meioDia(dia)) <= 3 * 864e5);
    return {
      id: m.id, descricao: m.descricao?.trim() || "Sangria", valor: Number(m.valor), dia,
      categoria: m.lancamento_id ? nomeCat.get(catDoLanc.get(m.lancamento_id) ?? "") ?? "Lançada" : null,
      parecido: p ? `${p.descricao ?? "conta"}, ${diaCurto(p.data)}` : null,
    };
  });
  return <SangriasClient key={de} linhas={linhas} categorias={categorias} de={de} />;
}
