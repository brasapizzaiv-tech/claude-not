// "1.200" digitado como quantidade: no que é pesado é 1 quilo e 200 gramas (é
// assim que a balança mostra); no que se conta por unidade são mil e duzentas.
// "1.234,5", com ponto e vírgula, só pode ser milhar. Dinheiro é outra regra
// (src/lib/dinheiro.ts). Teste em scripts/contagens-tela.test.mjs.

const PESADO = /^(kg|quilos?|l|lt|litros?)$/i;
// Sem olhar para trás no regex: iPhone antigo não entende e a tela não abriria.
const MILHAR = /(^|[^\d.,])([1-9]\d{0,2}(?:\.\d{3})+)(?![\d.])/g, MILHAR_COM_VIRGULA = /(^|[^\d.,])([1-9]\d{0,2}(?:\.\d{3})+)(?=,\d)/g;

/** Tira o ponto de milhar de cada número da conta. Sem unidade, vale a regra do que é pesado. */
export function semPontoDeMilhar(texto: string, unidade?: string | null): string {
  const u = unidade?.trim();
  return texto.replace(!u || PESADO.test(u) ? MILHAR_COM_VIRGULA : MILHAR, (_, antes: string, n: string) => antes + n.split(".").join(""));
}
