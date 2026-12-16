import { createClient } from "@/lib/supabase/server";
import { nomeDoBoletoJunto } from "@/lib/boleto-junto";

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

export type LinhaConta = {
  id: string;
  ids?: string[]; // lançamentos agrupados neste boleto (nota) — para pagar juntos
  nota_id?: string | null;
  /** Boleto de várias notas (0366): as contas delas têm o mesmo grupo. */
  grupo_id?: string | null;
  /** As notas pagas por este boleto (preenchido ao agrupar). */
  notas?: string[];
  /** Conta "Compra conferida": o pedido de onde ela veio (para ligar a um pagamento em dinheiro já feito). */
  pedido_id?: string | null;
  data: string | null;          // competência (mês da despesa)
  emissao?: string | null;      // data da nota/recibo
  lancamento_em: string | null; // quando foi cadastrada no sistema
  descricao: string | null;
  valor: number;
  vencimento: string | null;
  pago: boolean;
  pago_em: string | null;
  banco: string | null;
  forma_pagamento: string | null;
  origem: string;
  ajuste?: boolean | null; // lançamento de custas/juros do boleto
  custas?: number; // soma dos ajustes agrupados nesta linha
  categoria_id: string | null;
  dre_categorias: { nome?: string; tipo?: string } | null;
  fornecedores: { nome?: string } | null;
  /** Tudo o que a busca da tela procura: descrição, fornecedor e categoria de
   *  TODOS os lançamentos do boleto (antes só os do primeiro). */
  texto_busca?: string;
};

// Agrupa os lançamentos de uma MESMA nota + vencimento (= um boleto) numa linha
// só, somando o valor. Boleto que paga várias notas (0366) também é uma linha
// só. Usado só na TELA de Contas a pagar (o relatório da
// contabilidade continua detalhado por categoria).
export function agruparContas(linhas: LinhaConta[]): LinhaConta[] {
  const grupos = new Map<string, LinhaConta>();
  const cats = new Map<string, Set<string>>();
  const nomes = new Map<string, (string | null)[]>();
  // O ajuste entra por último para a linha do boleto herdar a descrição da nota.
  for (const l of [...linhas].sort((a, b) => Number(!!a.ajuste) - Number(!!b.ajuste))) {
    const key =
      l.nota_id && l.origem === "nota" && l.grupo_id
        ? `boleto|${l.grupo_id}|${l.pago ? "1" : "0"}`
        : l.nota_id && l.origem === "nota"
        ? `nota|${l.nota_id}|${l.vencimento ?? ""}|${l.pago ? "1" : "0"}`
        : `lanc|${l.id}`;
    const custas = l.ajuste ? Number(l.valor) : 0;
    // Forma e banco também: "cartão" acha as pagas no cartão de crédito.
    const texto = [l.descricao, l.fornecedores?.nome, l.dre_categorias?.nome, l.forma_pagamento, l.banco].filter(Boolean).join(" ");
    if (!l.ajuste) nomes.set(key, [...(nomes.get(key) ?? []), l.descricao]);
    const g = grupos.get(key);
    if (!g) {
      grupos.set(key, { ...l, ids: [l.id], notas: l.nota_id ? [l.nota_id] : [], custas, texto_busca: texto });
      // O ajuste (custas do boleto) não conta como "categoria" da linha.
      cats.set(
        key,
        new Set(!l.ajuste && l.dre_categorias?.nome ? [l.dre_categorias.nome] : []),
      );
    } else {
      g.valor = Math.round((Number(g.valor) + Number(l.valor)) * 100) / 100;
      g.custas = Math.round(((g.custas ?? 0) + custas) * 100) / 100;
      g.ids!.push(l.id);
      if (l.nota_id && !g.notas!.includes(l.nota_id)) g.notas!.push(l.nota_id);
      g.texto_busca = `${g.texto_busca ?? ""} ${texto}`;
      if (!l.ajuste && l.dre_categorias?.nome)
        cats.get(key)!.add(l.dre_categorias.nome);
    }
  }
  // Categoria mostrada: única se só tem uma; senão "Vários itens".
  for (const [key, g] of grupos) {
    if (g.notas!.length > 1) g.descricao = nomeDoBoletoJunto(nomes.get(key) ?? []) || g.descricao;
    const categorias = [...(cats.get(key) ?? [])];
    if (categorias.length > 1) g.dre_categorias = { nome: "Vários itens", tipo: "despesa" };
  }
  return [...grupos.values()];
}

function proxMes(comp: string) {
  const [a, m] = comp.split("-").map(Number);
  const d = new Date(a, m, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-01`;
}

export async function consultarContas(f: FiltroContas): Promise<LinhaConta[]> {
  const supabase = await createClient();
  // Monta a consulta com os filtros. Função (e não uma variável só) porque
  // cada página precisa de uma consulta nova.
  const montar = () => {
    let q = supabase
      .from("lancamentos")
      .select(
        "id, nota_id, grupo_id, pedido_id, data, emissao, lancamento_em, descricao, valor, vencimento, pago, pago_em, banco, forma_pagamento, origem, ajuste, categoria_id, dre_categorias(nome, tipo), fornecedores(nome)",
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
  // sumiam até da busca. Agora busca em páginas de 1000 até acabar.
  const PAGINA = 1000;
  const MAXIMO = 20000;
  const todas: LinhaConta[] = [];
  for (let de = 0; de < MAXIMO; de += PAGINA) {
    const { data, error } = await montar().range(de, de + PAGINA - 1);
    if (error) break;
    const lote = (data as unknown as LinhaConta[]) ?? [];
    todas.push(...lote);
    if (lote.length < PAGINA) break;
  }

  // Só despesas (não receitas) entram em contas a pagar.
  return todas.filter((l) => l.dre_categorias?.tipo !== "receita");
}
