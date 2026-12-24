// Leitura de dinheiro digitado: UMA função para o sistema inteiro (24/12/2026).
// Antes cada tela fazia a sua conta: em 24 lugares "12.50" virava R$ 1.250,00 e
// em outros "1.250,00" virava zero. Contas puras, sem banco (teste em
// scripts/dinheiro.test.mjs).
//
// SÓ para dinheiro e porcentagem. Peso e quantidade continuam em `numeroBR`
// (src/lib/format.ts): "1.250" kg é um quilo e 250 gramas, não mil e duzentos.

/**
 * "12,50", "12.50", "R$ 12,50" → 12.5 · "1.250,00", "1250" → 1250.
 *
 * O ponto sozinho é ambíguo, e a regra é: seguido de EXATAMENTE três números é
 * milhar ("1.250" → 1250, "12.500" → 12500); com um, dois ou quatro números são
 * centavos ("12.5" → 12.5). "0.250" não existe como milhar: é 0.25.
 *
 * Vazio ou o que não dá para entender ("abc", "1,2,3", "1.25,00") → null, para a
 * tela avisar em vez de gravar zero. Número que já é número passa como veio.
 */
export function lerDinheiro(v: unknown): number | null {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  let t = String(v ?? "").replace(/[\s\u00a0]/g, "").replace(/^(-?)R\$/i, "$1");
  if (!t) return null;
  const negativo = t.startsWith("-");
  if (negativo) t = t.slice(1);
  if (/^R\$/i.test(t)) t = t.slice(2);

  const MILHAR = /^[1-9]\d{0,2}(\.\d{3})+$/;
  let limpo: string;
  if (t.includes(",")) {
    const partes = t.split(",");
    if (partes.length !== 2) return null;
    const [inteiro, resto] = partes;
    if (!/^\d*$/.test(resto) || !(inteiro === "" || /^\d+$/.test(inteiro) || MILHAR.test(inteiro))) return null;
    if (inteiro === "" && resto === "") return null;
    limpo = `${inteiro.replace(/\./g, "") || "0"}.${resto || "0"}`;
  } else if (MILHAR.test(t)) {
    limpo = t.replace(/\./g, "");
  } else {
    if (!/^(\d+\.?\d*|\.\d+)$/.test(t)) return null;
    limpo = t;
  }
  const n = Number(limpo);
  if (!Number.isFinite(n)) return null;
  return negativo && n !== 0 ? -n : n;
}

/** Igual, com 0 no lugar do que está vazio ou não dá para entender. Só onde a
 *  tela trata zero como "não preenchido"; onde zero é gravado, use `lerDinheiro`. */
export function dinheiroOuZero(v: unknown): number {
  return lerDinheiro(v) ?? 0;
}

/** Número do banco → texto que entra num campo de dinheiro, sempre com vírgula:
 *  1.285 vira "1,285" (com ponto seria lido de volta como mil duzentos e oitenta e cinco). */
export function campoDinheiro(n: number | string | null | undefined): string {
  return n == null || n === "" ? "" : String(n).replace(".", ",");
}
