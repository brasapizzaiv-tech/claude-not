// Recompra: de quem comprou depois de uma campanha, quem pediu DE NOVO depois
// daquela primeira compra (pedido do Rafael, 13/12/2026: a campanha "volta"
// reativou 12 clientes; falta saber se eles ficam ou só usaram o desconto).
// Só conta: quem busca os dados é o wpp-retorno.ts.

export type CompraPessoa = { id: string; pessoa: string; em: string; valor: number; cupom: boolean };
export type PrimeiraCompra = { pessoa: string; id: string; em: string };

// Prazos, em dias, contados da primeira compra de CADA pessoa.
export const PRAZOS_RECOMPRA = [30, 60, 90] as const;
const DIA = 24 * 3600000;

export type FaixaRecompra = {
  dias: number;
  /** Quantas pessoas pediram de novo dentro do prazo. */
  pessoas: number;
  pedidos: number;
  valor: number;
  /** Desses pedidos, quantos usaram cupom. */
  comCupom: number;
  /** Até quando o prazo ainda está correndo pra alguém; null = já fechou pra todos. */
  contandoAte: string | null;
};
export type ResumoRecompra = { reativados: number; faixas: FaixaRecompra[] };

export function resumoRecompra(primeiras: PrimeiraCompra[], compras: CompraPessoa[], agora: number): ResumoRecompra {
  // Uma primeira compra por pessoa: a mais antiga.
  const primeiraDe = new Map<string, PrimeiraCompra>();
  for (const p of primeiras) {
    const atual = primeiraDe.get(p.pessoa);
    if (!atual || p.em < atual.em) primeiraDe.set(p.pessoa, p);
  }
  const faixas = PRAZOS_RECOMPRA.map((dias): FaixaRecompra => {
    const quem = new Set<string>();
    let pedidos = 0, valor = 0, comCupom = 0, fecha = 0;
    for (const p of primeiraDe.values()) {
      const t0 = Date.parse(p.em);
      const fim = t0 + dias * DIA;
      if (fim > fecha) fecha = fim;
      for (const c of compras) {
        if (c.pessoa !== p.pessoa || c.id === p.id) continue;
        const t = Date.parse(c.em);
        if (t <= t0 || t > fim) continue;
        quem.add(p.pessoa);
        pedidos++;
        valor += c.valor;
        if (c.cupom) comCupom++;
      }
    }
    return { dias, pessoas: quem.size, pedidos, valor: Math.round(valor * 100) / 100, comCupom, contandoAte: fecha > agora ? new Date(fecha).toISOString() : null };
  });
  return { reativados: primeiraDe.size, faixas };
}
