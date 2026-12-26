// Regras do lançamento manual e da tela de Movimentações (Etapa 7, dez/2026).
// Contas puras, sem banco (teste em scripts/lancamento.test.mjs).

const r2 = (n: number) => Math.round(n * 100) / 100;

export type Repeticao = "nenhuma" | "parcelado" | "fixo";
export type Frequencia = "semanal" | "quinzenal" | "mensal" | "dias";

/** Avança a i-ésima repetição a partir de uma data, conforme a frequência. */
export function avancarData(iso: string, i: number, frequencia: string, dias: number): string {
  const [a, m, d] = iso.split("-").map(Number);
  let dt: Date;
  if (frequencia === "mensal") {
    // FIN-06: dia 29–31 em mês mais curto fica no último dia (31/01 → 28/02, e
    // não 03/03 pulando fevereiro).
    const ultimoDia = new Date(a, m + i, 0).getDate();
    dt = new Date(a, m - 1 + i, Math.min(d, ultimoDia));
  } else {
    const passo = frequencia === "semanal" ? 7 : frequencia === "quinzenal" ? 15 : dias;
    dt = new Date(a, m - 1, d + i * passo);
  }
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}`;
}

/** As contas de um lançamento repetido. Parcelado divide o total (a sobra dos
 *  centavos fica na última); mensal fixo repete o mesmo valor. A tela mostra e o
 *  servidor grava pela mesma conta. */
export function repeticoes({ valor, descricao, base, repeticao, vezes, frequencia, dias }: {
  valor: number; descricao: string | null; base: string; repeticao: Repeticao; vezes: number; frequencia: string; dias: number;
}): { descricao: string; valor: number; vencimento: string }[] {
  const parcela = repeticao === "parcelado" ? r2(valor / vezes) : valor;
  return Array.from({ length: vezes }, (_, i) => ({
    descricao: `${descricao ?? ""} (${repeticao === "parcelado" ? `${i + 1}/${vezes}` : `mês ${i + 1}`})`.trim(),
    valor: repeticao === "parcelado" && i === vezes - 1 ? r2(valor - parcela * (vezes - 1)) : parcela,
    vencimento: avancarData(base, i, frequencia, dias),
  }));
}

export function rotuloMes(mes: string): string {
  const [a, m] = mes.split("-").map(Number);
  return new Date(a, m - 1, 1).toLocaleDateString("pt-BR", { month: "long", year: "numeric" });
}

export type LancamentoDoMes = {
  id: string;
  data: string; // competência
  valor: number;
  origem: string;
  tipo: string | null;
  pago: boolean;
  pago_em: string | null;
  vencimento: string | null;
  lancamento_em: string | null;
};

/** O dia que aparece na lista. O lançamento manual e o da nota só guardam o MÊS
 *  (dia 1º): se o pagamento, o vencimento ou o cadastro caiu nesse mês, mostra esse
 *  dia. Caixa e cofre guardam o dia de verdade. */
export function diaNaLista(l: Pick<LancamentoDoMes, "data" | "origem" | "pago" | "pago_em" | "vencimento" | "lancamento_em">): string {
  if (l.origem === "caixa" || l.origem === "cofre" || !l.data.endsWith("-01")) return l.data;
  const mes = l.data.slice(0, 7);
  return [l.pago ? l.pago_em : null, l.vencimento, l.lancamento_em].find((d) => d?.slice(0, 7) === mes)?.slice(0, 10) ?? l.data;
}

export type LinhaDeFaturamento = { id: string; dia: string; nome: string; valor: number; fonte: "planilha" | "sistema" };

/** O faturamento (a mesma fonte do DRE) como linhas automáticas: almoço e noite. */
export function linhasDeFaturamento(dias: { dia: string; almoco: number; noite: number; fonte: "planilha" | "sistema" }[]): LinhaDeFaturamento[] {
  return dias.flatMap((d) => [
    { id: `fat|${d.dia}|noite`, dia: d.dia, nome: "Faturamento da noite", valor: d.noite, fonte: d.fonte },
    { id: `fat|${d.dia}|almoco`, dia: d.dia, nome: "Faturamento do almoço", valor: d.almoco, fonte: d.fonte },
  ]).filter((x) => x.valor !== 0);
}

/** A receita que o fechamento do caixa lançou num dia que já tem faturamento não
 *  soma de novo (mesma regra do DRE, src/lib/dre-calculo.ts). */
export const jaNoFaturamento = (l: Pick<LancamentoDoMes, "data" | "origem" | "tipo">, dias: Set<string>) =>
  l.tipo === "receita" && l.origem === "caixa" && dias.has(l.data);

/** Entrou, saiu e sobrou no mês. Sócios, empréstimos e investimentos
 *  ("não operacional") ficam fora, como no DRE. */
export function somaDoMes(lancs: LancamentoDoMes[], fat: LinhaDeFaturamento[]) {
  const dias = new Set(fat.map((f) => f.dia));
  let entrou = fat.reduce((s, f) => s + f.valor, 0), saiu = 0;
  for (const l of lancs) {
    if (jaNoFaturamento(l, dias) || l.tipo === "nao_operacional") continue;
    if (l.tipo === "receita") entrou += Number(l.valor); else saiu += Number(l.valor);
  }
  return { entrou: r2(entrou), saiu: r2(saiu), sobrou: r2(entrou - saiu) };
}
