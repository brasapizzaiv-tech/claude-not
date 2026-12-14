// Deixar um pedido de compra igual ao que foi escolhido para o fornecedor na
// comparação da cotação: o que entra, o que sai e o que muda. Sem banco, para
// dar para testar (scripts/pedido-sincronia.test.mjs).
//
// Item colocado à mão no pedido (avulso, migration 0363) não está na
// comparação e mesmo assim fica: só sai quando o dono tira.

export type ItemAtual = { id: string; produto_id: string; qtd: number; preco_unit: number | null; marca: string | null; avulso: boolean };
export type ItemQuerido = { produto_id: string; qtd: number; preco_unit: number | null; marca?: string | null };

export type PlanoSincronia<T extends ItemQuerido> = {
  /** ids de pedido_itens que saem. */
  sair: string[];
  /** linhas que continuam, com quantidade, preço ou marca diferentes. */
  mudar: { id: string; qtd: number; preco_unit: number | null; marca: string | null }[];
  /** escolhas que ainda não estão no pedido. */
  novos: T[];
  /** quantos itens o pedido tem depois. */
  restam: number;
  /** quantos ficaram por terem sido colocados à mão. */
  aMao: number;
};

export function planoDeSincronia<T extends ItemQuerido>(atuais: ItemAtual[], itens: T[]): PlanoSincronia<T> {
  const quer = new Map(itens.map((i) => [i.produto_id, i]));
  const visto = new Set<string>();
  const sair: string[] = [];
  const mudar: PlanoSincronia<T>["mudar"] = [];
  let aMao = 0;
  for (const a of atuais) {
    const pid = a.produto_id;
    const e = quer.get(pid);
    if (visto.has(pid)) { sair.push(a.id); continue; }
    if (!e) {
      if (a.avulso) { visto.add(pid); aMao++; } else sair.push(a.id);
      continue;
    }
    visto.add(pid);
    const preco = a.preco_unit != null ? Number(a.preco_unit) : null;
    const precoMudou = (preco == null) !== (e.preco_unit == null) || Math.abs((preco ?? 0) - (e.preco_unit ?? 0)) > 0.005;
    if (Math.abs(Number(a.qtd) - e.qtd) > 0.0005 || precoMudou || (a.marca ?? null) !== (e.marca ?? null)) {
      mudar.push({ id: a.id, qtd: e.qtd, preco_unit: e.preco_unit, marca: e.marca ?? null });
    }
  }
  const novos = itens.filter((i) => !visto.has(i.produto_id));
  return { sair, mudar, novos, restam: visto.size + novos.length, aMao };
}
