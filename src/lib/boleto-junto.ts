// Um boleto que paga mais de uma nota (migration 0366): o fornecedor entrega
// dois pedidos no mesmo dia, com duas notas, e cobra tudo num boleto só.
// Aqui só as contas e os textos, sem banco. Quem grava é a função
// juntar_boleto, no banco, para entrar tudo ou nada.

/** Outra nota do mesmo fornecedor, vista da tela de uma nota. */
export type NotaIrma = {
  id: string;
  numero: string | null;
  valor: number;
  /** Valor do boleto guardado nela (se já está junto, é só a parte dela). */
  valorBoleto: number | null;
  emissao: string | null;
  vencimento: string | null;
  situacao: string; // pendente | lancada
  paga: boolean;
  /** Já está no mesmo boleto da nota aberta. */
  junta: boolean;
};

const r2 = (n: number) => Math.round(n * 100) / 100 || 0; // || 0: nunca devolve -0

/** Custas de boleto são de poucos reais: acima disso a soma não "explica" o valor. */
export const FOLGA_CUSTAS = 10;

/** Custas (positivo) ou desconto (negativo) do boleto sobre a soma das notas. */
export const custasDoBoleto = (total: number, notas: { valor: number }[]) =>
  r2(total - notas.reduce((s, n) => s + Number(n.valor), 0));

/**
 * O valor digitado parece ser de um boleto que junta esta nota com outras?
 * Devolve as outras notas, ou lista vazia. Duas pistas:
 *  1) outra nota já está com exatamente este valor de boleto, que não é o de
 *     nenhuma das duas sozinha (foi o caso de 14/12/2026);
 *  2) o valor fecha com a soma desta nota com uma, duas ou três outras, com a
 *     folga de custas pequenas. Ganha a combinação com menos notas e, entre
 *     elas, a que fecha mais perto.
 */
export function notasDoMesmoBoleto(total: number, nota: { valor: number }, irmas: NotaIrma[]): NotaIrma[] {
  const v = r2(total);
  // Fecha com a nota sozinha: é o caso comum (custas de R$ 1,80).
  if (!(v > 0) || Math.abs(v - Number(nota.valor)) <= FOLGA_CUSTAS) return [];
  const livres = irmas.filter((n) => !n.junta).slice(0, 12);

  const mesmoValor = livres.filter(
    (n) => n.valorBoleto != null && r2(n.valorBoleto) === v && Math.abs(v - Number(n.valor)) > FOLGA_CUSTAS,
  );
  if (mesmoValor.length > 0 && Math.abs(custasDoBoleto(v, [nota, ...mesmoValor])) <= FOLGA_CUSTAS) return mesmoValor;

  for (let tamanho = 1; tamanho <= 3; tamanho++) {
    let melhor: { notas: NotaIrma[]; dif: number } | null = null;
    const combinar = (inicio: number, escolhidas: NotaIrma[]) => {
      if (escolhidas.length === tamanho) {
        const dif = Math.abs(custasDoBoleto(v, [nota, ...escolhidas]));
        if (dif <= FOLGA_CUSTAS && (!melhor || dif < melhor.dif)) melhor = { notas: escolhidas, dif };
        return;
      }
      for (let i = inicio; i < livres.length; i++) combinar(i + 1, [...escolhidas, livres[i]]);
    };
    combinar(0, []);
    const achou = melhor as { notas: NotaIrma[]; dif: number } | null;
    if (achou) return achou.notas;
  }
  return [];
}

/** "NF 1", "NF 1 e NF 2", "NF 1, NF 2 e NF 3". */
export function listaDeNotas(numeros: (string | null)[]): string {
  const n = numeros.map((x) => `NF ${x ?? "—"}`);
  return n.length < 2 ? (n[0] ?? "") : `${n.slice(0, -1).join(", ")} e ${n[n.length - 1]}`;
}

/** Nome da conta no Contas a pagar: "NF 1 + NF 2 — FORNECEDOR". */
export function nomeDoBoletoJunto(descricoes: (string | null)[]): string {
  const unicas = [...new Set(descricoes.map((d) => (d ?? "").trim()).filter(Boolean))].sort();
  if (unicas.length < 2) return unicas[0] ?? "";
  const partes = unicas.map((d) => {
    const i = d.indexOf(" — ");
    return i < 0 ? { cabeca: d, resto: "" } : { cabeca: d.slice(0, i), resto: d.slice(i) };
  });
  return partes.map((p) => p.cabeca).join(" + ") + (partes.find((p) => p.resto)?.resto ?? "");
}

/** Valor que a pergunta "qual o valor do boleto?" já traz. Contas com o mesmo
 *  valor são o boleto inteiro repetido em cada nota; senão, é a soma delas. */
export function valorSugeridoDoBoleto(valores: number[]): number {
  const v = valores.map(r2);
  return v.length > 0 && v.every((x) => x === v[0]) ? v[0] : r2(v.reduce((s, x) => s + x, 0));
}
