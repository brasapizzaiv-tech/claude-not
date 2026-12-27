import { createClient } from "@/lib/supabase/server";

export type FiltroContas = {
  status?: string; // "aberto" (padrão) | "pagas" | "todas"
  comp?: string; // competência AAAA-MM
  vde?: string; // vencimento de
  vate?: string; // vencimento até
  lde?: string; // lançamento de
  late?: string; // lançamento até
  pde?: string; // pago de (dia do pagamento)
  pate?: string; // pago até
  banco?: string; // origem do pagamento
  forma?: string; // tipo de pagamento
  cat?: string; // categoria_id
};

export { agruparContas, type LinhaConta } from "@/lib/contas-agrupar";
import type { LinhaConta } from "@/lib/contas-agrupar";

function proxMes(comp: string) {
  const [a, m] = comp.split("-").map(Number);
  const d = new Date(a, m, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-01`;
}

export async function consultarContas(f: FiltroContas): Promise<LinhaConta[]> {
  const supabase = await createClient();
  // Monta a consulta com os filtros. Função (e não uma variável só) porque
  // cada página precisa de uma consulta nova.
  const montar = (contar?: { count: "exact" }) => {
    let q = supabase
      .from("lancamentos")
      .select(
        "id, nota_id, grupo_id, pedido_id, data, emissao, lancamento_em, descricao, valor, vencimento, pago, pago_em, banco, forma_pagamento, origem, ajuste, categoria_id, dre_categorias(nome, tipo), fornecedores(nome)",
        contar,
      );

    if (f.status === "pagas") q = q.eq("pago", true);
    else if (f.status !== "todas") q = q.eq("pago", false);

    if (f.comp && /^\d{4}-\d{2}$/.test(f.comp)) {
      q = q.gte("data", `${f.comp}-01`).lt("data", proxMes(f.comp));
    }
    if (f.vde) q = q.gte("vencimento", f.vde);
    if (f.vate) q = q.lte("vencimento", f.vate);
    if (f.lde) q = q.gte("lancamento_em", f.lde);
    if (f.late) q = q.lte("lancamento_em", f.late);
    // Dia do pagamento (pago_em é data+hora: o "até" vai até o fim do dia).
    if (f.pde) q = q.gte("pago_em", f.pde);
    if (f.pate) q = q.lte("pago_em", `${f.pate}T23:59:59.999`);
    if (f.banco) q = q.eq("banco", f.banco);
    if (f.forma) q = q.eq("forma_pagamento", f.forma);
    if (f.cat) q = q.eq("categoria_id", f.cat);
    return q
      .order("vencimento", { ascending: true, nullsFirst: false })
      .order("id", { ascending: true }); // desempate: página estável
  };

  // O banco devolve no máximo 1000 linhas por consulta. Antes pedia 2000 de
  // uma vez e vinham só 1000: com "Todas" ou "Pagas" (3 mil+ contas em out/2026)
  // a lista cortava em silêncio, e as sem vencimento (que vêm por último)
  // sumiam até da busca. Agora a primeira página diz quantas são e as outras vêm
  // juntas. Uma que falhe derruba tudo: número pela metade não aparece como certo.
  const PAGINA = 1000;
  const primeira = await montar({ count: "exact" }).range(0, PAGINA - 1);
  const quantas = Math.ceil((primeira.count ?? 0) / PAGINA);
  const paginas = [primeira, ...(await Promise.all(Array.from({ length: Math.max(0, quantas - 1) }, (_, i) => montar().range((i + 1) * PAGINA, (i + 2) * PAGINA - 1))))];
  if (paginas.some((p) => p.error)) throw new Error("Não consegui ler as contas agora.");
  const todas = paginas.flatMap((p) => (p.data as unknown as LinhaConta[]) ?? []);

  // Só despesas (não receitas) entram em contas a pagar.
  return todas.filter((l) => l.dre_categorias?.tipo !== "receita");
}
