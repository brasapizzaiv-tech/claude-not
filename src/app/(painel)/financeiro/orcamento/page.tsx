import { conferir } from "@/lib/supabase/todas";
import { createClient } from "@/lib/supabase/server";
import type { DreCategoria } from "@/lib/types";
import { calcularDre } from "@/lib/dre-calculo";
import { hojeSP } from "@/lib/etiqueta-vencimentos";
import { linhasDoOrcamento, mesValido } from "@/lib/financeiro-tela";
import { OrcamentoClient } from "./orcamento-client";

export const metadata = { title: "Orçamento" };

// O realizado é o do DRE (src/lib/dre-calculo.ts), categoria por categoria: vem com o
// faturamento do caixa e com a taxa calculada dos cartões, que não são lançamentos.
export default async function OrcamentoPage({ searchParams }: { searchParams: Promise<{ mes?: string }> }) {
  const sp = await searchParams;
  const mes = mesValido(sp.mes) ? sp.mes : hojeSP().slice(0, 7);
  const supabase = await createClient();
  const [{ data: cats }, { data: orcs }, dre] = await Promise.all([
    supabase.from("dre_categorias").select("*").eq("ativo", true).order("ordem").then(conferir),
    supabase.from("orcamentos").select("categoria_id, valor").eq("ano_mes", mes).then(conferir),
    calcularDre(supabase, mes),
  ]);
  const orcado = new Map((orcs ?? []).map((o) => [o.categoria_id as string, Number(o.valor)]));
  const linhas = linhasDoOrcamento((cats as DreCategoria[]) ?? [], orcado, [...dre.porCategoria.values()]);
  return <OrcamentoClient key={mes} mes={mes} emCurso={mes === hojeSP().slice(0, 7)} linhas={linhas} real={{ entrou: dre.receitaBruta, resultado: dre.resultado }} />;
}
