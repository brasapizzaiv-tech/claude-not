import { nomeDoBoletoJunto } from "@/lib/boleto-junto";

// A linha de Contas a pagar e o agrupamento por boleto, sem banco nem Next:
// usados pela tela (financeiro/contas) e pela consulta contas_a_pagar do
// conector do Claude.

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
