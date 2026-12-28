import { buscarTodasOuErro, conferir } from "@/lib/supabase/todas";
import { createClient } from "@/lib/supabase/server";
import type { DreCategoria } from "@/lib/types";
import { hojeSP, somarDias } from "@/lib/etiqueta-vencimentos";
import { usaTarifaCalculada } from "@/lib/dre-calculo";
import { faturamentoPorDia } from "@/lib/faturamento";
import { avancarData, diaNaLista, jaNoFaturamento, linhasDeFaturamento, rotuloMes, somaDoMes } from "@/lib/lancamento";
import { Movimentacoes, type LinhaMov } from "./movimentacoes";

export const metadata = { title: "Movimentações" };

const deslocaMes = (mes: string, n: number) => avancarData(`${mes}-01`, n, "mensal", 0).slice(0, 7);

type Lanc = {
  id: string; data: string; descricao: string | null; valor: number; forma_pagamento: string | null; banco: string | null; origem: string;
  categoria_id: string | null; vencimento: string | null; emissao: string | null; lancamento_em: string | null; pago: boolean; pago_em: string | null;
  dre_categorias: { nome?: string; tipo?: string; grupo?: string } | null; fornecedores: { nome?: string } | null;
};

export default async function FinanceiroPage({ searchParams }: { searchParams: Promise<{ mes?: string }> }) {
  const sp = await searchParams;
  const hoje = hojeSP();
  const mes = sp.mes && /^\d{4}-(0[1-9]|1[0-2])$/.test(sp.mes) ? sp.mes : hoje.slice(0, 7);
  const ini = `${mes}-01`;
  const fim = `${deslocaMes(mes, 1)}-01`;

  const supabase = await createClient();
  const [{ data: catData }, lancs, dias] = await Promise.all([
    supabase.from("dre_categorias").select("*").eq("ativo", true).order("ordem").then(conferir),
    // Em páginas: o banco corta em 1000 e o mês cheio sairia com a soma errada.
    buscarTodasOuErro<Lanc>((de, ate) => supabase
      .from("lancamentos")
      .select("id, data, descricao, valor, forma_pagamento, banco, origem, categoria_id, vencimento, emissao, lancamento_em, pago, pago_em, dre_categorias(nome, tipo, grupo), fornecedores(nome)")
      .gte("data", ini)
      .lt("data", fim)
      .order("data", { ascending: false })
      .order("id")
      .range(de, ate) as never),
    // A receita mora no caixa (e na planilha antiga), não nos lançamentos: é a
    // mesma fonte do DRE. Sem ela, a tela mostrava receita zero.
    faturamentoPorDia(supabase, ini, somarDias(fim, -1)),
  ]);

  const faturamento = linhasDeFaturamento(dias);
  const diasComFaturamento = new Set(faturamento.map((f) => f.dia));
  const contas = lancs.map((l) => ({ ...l, valor: Number(l.valor), tipo: l.dre_categorias?.tipo ?? null }));

  const linhas: LinhaMov[] = [
    ...faturamento.map((f) => ({
      id: f.id, dia: f.dia, nome: f.nome, detalhe: `Receita · ${f.fonte === "planilha" ? "planilha" : "caixa"}`, valor: f.valor, entrada: true, aberta: false, editavel: null,
    })),
    ...contas.map((l): LinhaMov => {
      const nome = l.descricao ?? l.fornecedores?.nome ?? l.dre_categorias?.nome ?? "Sem descrição";
      const repetida = jaNoFaturamento(l, diasComFaturamento);
      return {
        id: l.id,
        dia: diaNaLista(l),
        nome,
        detalhe: [
          l.dre_categorias?.nome ?? "Sem categoria",
          ORIGENS[l.origem],
          repetida ? "já está no faturamento, não soma" : l.tipo === "nao_operacional" ? "fora do resultado" : null,
        ].filter(Boolean).join(" · "),
        busca: l.fornecedores?.nome,
        valor: l.valor,
        entrada: l.tipo === "receita",
        aberta: !l.pago,
        vencimento: l.vencimento,
        editavel: l.origem === "manual"
          ? { id: l.id, data: l.data, descricao: l.descricao, valor: l.valor, categoria_id: l.categoria_id, categoria_nome: l.dre_categorias?.nome ?? null, tipo: l.tipo, vencimento: l.vencimento, pago: l.pago, pago_em: l.pago_em, banco: l.banco, forma_pagamento: l.forma_pagamento, emissao: l.emissao }
          : null,
      };
    }),
    // Mais novas em cima; no mesmo dia, o faturamento fica depois dos lançamentos.
  ].sort((a, b) => b.dia.localeCompare(a.dia) || Number(a.id.startsWith("fat|")) - Number(b.id.startsWith("fat|")));

  return (
    <Movimentacoes
      key={mes}
      mes={mes}
      nomeDoMes={rotuloMes(mes)}
      anterior={deslocaMes(mes, -1)}
      proximo={deslocaMes(mes, 1)}
      hoje={hoje}
      soma={somaDoMes(contas, faturamento)}
      semTaxaDosCartoes={faturamento.length > 0 && usaTarifaCalculada(mes, lancs.map((l) => l.dre_categorias))}
      linhas={linhas}
      categorias={((catData as DreCategoria[]) ?? []).map((c) => ({ id: c.id, nome: c.nome, grupo: c.grupo, tipo: c.tipo }))}
    />
  );
}

// De onde veio o lançamento automático: é lá que ele se corrige.
const ORIGENS: Record<string, string | undefined> = { nota: "nota", pedido: "conferência", caixa: "caixa", cofre: "cofre", planilha: "planilha antiga", manual: undefined };
