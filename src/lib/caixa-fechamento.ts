// Contas do fechamento do caixa, num lugar só: o Fechamento Z (servidor), a
// contagem às cegas e o "Mostrar as vendas" usam as mesmas somas.
import { tipoPeloNome } from "./formas-pagamento";

export type MovDoCaixa = { tipo: string; forma_pagamento: string | null; valor: number | string; recebe_fiado?: boolean | null };

const r2 = (n: number) => Math.round(n * 100) / 100;

/** `ehDinheiro`: a forma vai pra gaveta? Quem tem o cadastro passa pelo TIPO
 *  (a forma pode ter sido renomeada); sem ele, vale o nome. */
export function somarMovimento(movs: MovDoCaixa[], saldoInicial: number, ehDinheiro: (forma: string) => boolean = (f) => tipoPeloNome(f) === "dinheiro") {
  const vendasPorForma: Record<string, number> = {};
  // Cortesia e vale-presente fecham conta sem dinheiro: aparecem à parte e não somam.
  const semDinheiro: Record<string, number> = {};
  let suprimentos = 0;
  let sangrias = 0;
  // Acerto de fiado: conta na conferência por forma, mas não é venda nova (BUG-006).
  let recebidoFiado = 0;
  for (const m of movs) {
    const v = Number(m.valor);
    if (m.tipo === "venda") {
      const f = m.forma_pagamento || "Outros";
      vendasPorForma[f] = (vendasPorForma[f] || 0) + v;
      if (m.recebe_fiado) recebidoFiado += v;
    } else if (m.tipo === "suprimento") suprimentos += v;
    else if (m.tipo === "sangria") sangrias += v;
    else if (m.tipo === "cortesia" || m.tipo === "vale_presente") {
      const f = m.forma_pagamento || (m.tipo === "cortesia" ? "Cortesia" : "Vale-presente");
      semDinheiro[f] = (semDinheiro[f] || 0) + v;
    }
  }
  const vendasDinheiro = Object.entries(vendasPorForma).reduce((s, [f, v]) => s + (ehDinheiro(f) ? v : 0), 0);
  return {
    vendasPorForma,
    semDinheiro,
    suprimentos: r2(suprimentos),
    sangrias: r2(sangrias),
    recebidoFiado: r2(recebidoFiado),
    vendasDinheiro: r2(vendasDinheiro),
    totalVendas: r2(Object.values(vendasPorForma).reduce((s, v) => s + v, 0)),
    /** Quanto a gaveta deveria ter. */
    esperado: r2(saldoInicial + vendasDinheiro + suprimentos - sangrias),
  };
}

/** Bateu, falta ou sobra. */
export function resultadoDaContagem(contado: number, esperado: number) {
  const diferenca = r2(contado - esperado);
  return { diferenca, resultado: Math.abs(diferenca) < 0.01 ? "bateu" as const : diferenca < 0 ? "falta" as const : "sobra" as const };
}

/** O turno pelo horário em que o caixa abriu (a mesma regra dos Fechamentos). */
export const turnoDoCaixa = (abertoEm: string) =>
  Number(new Date(abertoEm).toLocaleTimeString("en-GB", { timeZone: "America/Sao_Paulo", hour: "2-digit", hour12: false })) < 16 ? "Almoço" as const : "Noite" as const;
