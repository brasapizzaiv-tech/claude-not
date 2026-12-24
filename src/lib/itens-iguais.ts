// Itens iguais numa linha só no resumo do caixa (pedido do Rafael, 24/12/2026):
// com várias comandas juntas, 17 cervejas apareciam como 17 linhas de 1.
//
// Só junta pra MOSTRAR: quem paga continua sendo cada linha da sua comanda.
// Contas puras, sem tela (testes em scripts/itens-iguais.test.mjs).

export type LinhaIgualavel = {
  key: string;
  numero: number;
  tipo: "item" | "buffet";
  nome: string;
  qtd: number;
  /** O que falta pagar desta linha, sem o serviço. */
  valorSem: number;
  /** Uma parte já foi paga: fica sozinha, senão "2×" não bate com o valor. */
  parcial: boolean;
};

export type GrupoIgual<L extends LinhaIgualavel> = {
  chave: string;
  nome: string;
  tipo: "item" | "buffet";
  qtd: number;
  valorSem: number;
  /** Números das comandas, sem repetir, na ordem em que apareceram. */
  comandas: number[];
  linhas: L[];
};

const r2 = (n: number) => Math.round(n * 100) / 100;
const r3 = (n: number) => Math.round(n * 1000) / 1000;

/** O nome sem o recado pra cozinha ("Obs: Mesa 8"), que não muda o que se paga. */
export const nomeSemObs = (nome: string) =>
  nome.split("\n").filter((l) => !/^\s*obs\.?\s*:/i.test(l)).join("\n").trim();

/** Junta as linhas de mesmo item e mesmo preço unitário, na ordem da primeira. */
export function juntarIguais<L extends LinhaIgualavel>(linhas: L[]): GrupoIgual<L>[] {
  const grupos = new Map<string, GrupoIgual<L>>();
  for (const l of linhas) {
    const nome = nomeSemObs(l.nome);
    const chave = l.parcial || !(l.qtd > 0) ? l.key : `${l.tipo}|${nome}|${(l.valorSem / l.qtd).toFixed(2)}`;
    const g = grupos.get(chave);
    if (!g) {
      grupos.set(chave, { chave, nome: l.nome, tipo: l.tipo, qtd: l.qtd, valorSem: l.valorSem, comandas: [l.numero], linhas: [l] });
      continue;
    }
    g.nome = nome;
    g.qtd = r3(g.qtd + l.qtd);
    g.valorSem = r2(g.valorSem + l.valorSem);
    if (!g.comandas.includes(l.numero)) g.comandas.push(l.numero);
    g.linhas.push(l);
  }
  return [...grupos.values()];
}

/** Qual linha sai quando a pessoa tira "um" do grupo: a de menor quantidade (a última delas). */
export function linhaParaTirar<L extends LinhaIgualavel>(g: GrupoIgual<L>): L {
  return g.linhas.reduce((m, l) => (l.qtd <= m.qtd ? l : m));
}
