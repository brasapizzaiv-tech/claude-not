// Conversa com a calculadora do Simples Nacional da Receita (CBS/IBS): monta o
// pedido e lê a resposta. Sem rede, sem banco e sem import: testado em
// scripts/calculadora-simples.test.mjs. Quem chama e grava é o index.ts.
//
// Calculadora 1.0.2, "não assistido": as alíquotas efetivas vão no pedido.

/** Alíquota de TESTE: o exemplo do manual da Receita, NÃO é a da empresa.
 *  Nunca vai para simples_aliquotas_efetivas. */
export const ALIQUOTA_TESTE = { cbs: "1.1612", ibs: "0.0129" } as const;

/** A calculadora recusa data antes disto (VSN-015). */
export const PRIMEIRA_DATA = "2027-01-01";

type Par = { pCBSSN: string; pIBSSN: string | null };
type ComIss = Par & { semRedistribuicaoISS?: Par };
export type Aliquotas = {
  fatorR?: boolean; impedimentoSublimite?: boolean;
  anexoI?: Par; anexoII?: Par; anexoIII?: ComIss; anexoIV?: ComIss; anexoV?: ComIss;
};
export type ItemCalculo = { cAtivSN: string; cClassTrib: string; ncm: string; baseCalculo: string };
export type PedidoSimples = {
  id: string; versao: string; data: string; tpDoc: "55" | "65"; CRT: "1" | "2"; tpRegimeIBSCBS?: "1";
  aliquotasEfetivas: Aliquotas;
  itens: (ItemCalculo & { numero: number; valorImpostoSeletivo: string })[];
};

/** A mesma alíquota de teste em todos os anexos: serve para qualquer atividade. */
export function aliquotasDeTeste(): Aliquotas {
  const par: Par = { pCBSSN: ALIQUOTA_TESTE.cbs, pIBSSN: ALIQUOTA_TESTE.ibs };
  return { fatorR: true, impedimentoSublimite: false, anexoI: par, anexoII: par, anexoIII: par, anexoIV: par, anexoV: par };
}

export function montarPedido(p: {
  id: string; data: string; documento: "55" | "65"; crt: "1" | "2"; aliquotas: Aliquotas; itens: ItemCalculo[];
}): PedidoSimples {
  return {
    id: p.id, versao: "1.0.0", data: p.data, tpDoc: p.documento, CRT: p.crt, aliquotasEfetivas: p.aliquotas,
    itens: p.itens.map((i, n) => ({ numero: n + 1, ...i, valorImpostoSeletivo: "0.00" })),
  };
}

/** Valor digitado ("10", "10,5", "1.234,50") no formato da calculadora
 *  ("1234.50"). null = não é um valor maior que zero. */
export function lerValor(v: unknown): string | null {
  const t = String(v ?? "").trim().replace(/^R\$\s*/, "");
  const n = t.includes(",") ? t.replace(/\.(?=\d{3}(\D|$))/g, "").replace(",", ".") : t;
  if (!/^\d{1,9}(\.\d{1,2})?$/.test(n) || Number(n) <= 0) return null;
  return Number(n).toFixed(2);
}

export type ItemCalculado = {
  numero: number; calculado: boolean; base: number | null;
  pCbs: string | null; cbs: number | null; pIbs: string | null; ibs: number | null; motivo: string | null;
};
export type ResultadoSimples = {
  situacao: "ok" | "parcial" | "erro"; cbs: number | null; ibs: number | null; itens: ItemCalculado[]; erro: string | null;
};

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : {});
const lista = (v: unknown): Obj[] => (Array.isArray(v) ? v.map(obj) : []);
const texto = (v: unknown): string | null => (v === null || v === undefined || v === "" ? null : String(v));
const num = (v: unknown): number | null => {
  const t = texto(v);
  return t === null || !Number.isFinite(Number(t)) ? null : Number(t);
};
const frases = (erros: Obj[]) =>
  erros.map((e) => [texto(e.code), texto(e.detail) ?? texto(e.title)].filter(Boolean).join(": ")).filter(Boolean).join(" ") || null;

/** Lê a resposta. HTTP 200 também pode trazer item com erro: o que vale é o
 *  estadoItem de cada um. Pedido recusado inteiro vem como 4xx com errors[]. */
export function lerResposta(status: number, corpo: unknown): ResultadoSimples {
  const c = obj(corpo);
  const nada = { cbs: null, ibs: null, itens: [] };
  if (status !== 200) {
    return { situacao: "erro", ...nada, erro: frases(lista(c.errors)) ?? texto(c.detail) ?? `A calculadora respondeu com erro ${status}.` };
  }
  const itens = lista(c.objetos).map((o): ItemCalculado => {
    const t = obj(o.tribCalc);
    const calculado = o.estadoItem === "CALCULADO";
    return {
      numero: num(o.nObj) ?? 0, calculado, base: num(t.vBC),
      pCbs: texto(t.pCBSSN), cbs: num(t.vCBSSN), pIbs: texto(t.pIBSSN), ibs: num(t.vIBSSN),
      motivo: calculado ? null : texto(obj(o.motivoEstado).descricao) ?? frases(lista(o.erros)) ?? `Item não calculado (${texto(o.estadoItem) ?? "sem motivo"}).`,
    };
  });
  if (!itens.length) return { situacao: "erro", ...nada, erro: "A calculadora respondeu sem nenhum item." };
  const certos = itens.filter((i) => i.calculado).length;
  const total = obj(c.total);
  return {
    situacao: certos === itens.length ? "ok" : certos ? "parcial" : "erro",
    cbs: certos ? num(total.vCBSSNtot) : null, ibs: certos ? num(total.vIBSSNtot) : null, itens,
    erro: itens.filter((i) => i.motivo).map((i) => `Item ${i.numero}: ${i.motivo}`).join(" ") || null,
  };
}
