// Contas da tela da cotação (sem servidor): usadas pela página, pela tela e
// pelos testes (scripts/cotacao-sugestao.test.mjs).

// Quanto pedir: o que falta pro estoque ideal, arredondado pra CIMA até fechar
// fardos inteiros (quando o produto tem fardo). Item "precisa comprar?" da
// contagem não tem número: precisa → o ideal (ou um fardo, ou 1); tem → nada.
export function sugestaoCompra(p: { ideal: number; contado: number; fardo: number; precisaComprar?: boolean }): number {
  const { ideal, contado, fardo, precisaComprar: sn } = p;
  const bruta = sn === undefined ? Math.max(0, ideal - contado) : sn ? Math.max(ideal, fardo > 1 ? fardo : 1) : 0;
  return fardo > 1 && bruta > 0 ? Math.ceil(bruta / fardo) * fardo : arred(bruta);
}

// Estoque ideal pelo consumo: o que se gasta em `semanas` semanas, pra cima
// (fardo inteiro; número inteiro a partir de 1; décimo abaixo de 1).
export function idealPeloConsumo(consumoSemana: number, semanas: number, fardo: number): number {
  const alvo = consumoSemana * semanas;
  if (!(alvo > 0)) return 0;
  if (fardo > 1) return Math.ceil(alvo / fardo - 1e-9) * fardo;
  return alvo >= 1 ? Math.ceil(alvo - 1e-9) : Math.ceil(alvo * 10 - 1e-9) / 10;
}

// Sugere AUMENTAR o ideal quando ele não dura o tempo escolhido: devolve o
// ideal novo, ou null (sem consumo medido, ou o ideal já dá conta — folga de
// 10% pra não ficar sugerindo por diferença pequena).
export function idealSugerido(p: { ideal: number; consumoSemana: number | null; semanas: number; fardo: number }): number | null {
  if (p.consumoSemana == null || p.consumoSemana < 0.05) return null;
  const novo = idealPeloConsumo(p.consumoSemana, p.semanas, p.fardo);
  return novo > 0 && p.ideal < novo * 0.9 ? novo : null;
}

const arred = (n: number) => Math.round(n * 1000) / 1000;
