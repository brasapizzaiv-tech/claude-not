// Regras do tablet da cozinha (/cozinha) que não dependem de tela: o que está
// atrasado, a fila do rodízio, quantos pedidos ficaram fora da vista e o toque
// repetido. Os limites de tempo são os de sempre (rodizio.ts, cozinha-delivery.ts).
import { DELIVERY_ALERTA_MIN, DELIVERY_PRONTO_SOME_SEG, horaAlvo, type PedidoCozinha } from "./cozinha-delivery";
import { ESPERA_ALERTA_MIN, minutosDesde, type PedidoRodizio } from "./rodizio";

/** Passou da hora combinada ou da previsão; sem nenhuma das duas, 35 min na cozinha. */
export function deliveryAtrasado(p: PedidoCozinha, agora: number): boolean {
  const alvo = horaAlvo(p);
  return alvo ? agora > Date.parse(alvo) : minutosDesde(p.desde, agora) >= DELIVERY_ALERTA_MIN;
}

/** Esperando há 8 min ou mais sem ir pro forno. */
export const rodizioAtrasado = (p: PedidoRodizio, agora: number) =>
  p.status === "pendente" && minutosDesde(p.criado_em, agora) >= ESPERA_ALERTA_MIN;

/** A fila do tablet (mais antigo em cima) e os prontos dos últimos 2 min. */
export function separarRodizio(pedidos: PedidoRodizio[], agora: number) {
  return {
    fila: pedidos
      .filter((p) => p.status === "pendente" || p.status === "forno")
      .sort((a, b) => Date.parse(a.criado_em) - Date.parse(b.criado_em)),
    prontos: pedidos
      .filter((p) => p.status === "pronto" && !!p.pronto_em && agora - Date.parse(p.pronto_em) < DELIVERY_PRONTO_SOME_SEG * 1000)
      .sort((a, b) => Date.parse(b.pronto_em!) - Date.parse(a.pronto_em!)),
  };
}

export type ForaDaVista = {
  acima: number;
  abaixo: number;
  /** Nenhum pedido inteiro escondido, mas o último está cortado embaixo. */
  continua: boolean;
};

/** Quantos cartões a coluna esconde. Um pedaço que mal aparece (menos de 48 px)
 *  conta como escondido: não dá pra ler nem tocar. */
export function contarFora(cartoes: { topo: number; fim: number }[], topo: number, fim: number): ForaDaVista {
  const VISTO = 48;
  const abaixo = cartoes.filter((c) => c.topo > fim - VISTO).length;
  return {
    acima: cartoes.filter((c) => c.fim < topo + VISTO).length,
    abaixo,
    continua: abaixo === 0 && cartoes.some((c) => c.fim > fim + 8),
  };
}

export type Toque = { pedido: string; x: number; y: number; em: number };

/** Toque duplo que cairia no pedido ERRADO: quando um pedido sai da coluna, o de
 *  baixo sobe pro mesmo lugar, e o segundo toque do mesmo dedo pegaria nele.
 *  Mesmo lugar + menos de 1 s + outro pedido = ignora. */
export function toqueRepetido(antes: Toque | null, agora: Toque): boolean {
  return !!antes && antes.pedido !== agora.pedido && agora.em - antes.em < 1000
    && Math.abs(agora.x - antes.x) < 40 && Math.abs(agora.y - antes.y) < 40;
}
