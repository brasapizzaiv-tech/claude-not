// A busca, os filtros e os textos da tela de Clientes (dez/2026).
import { semAcento } from "./ajudante/acoes/financeiro-core";

/** Compras de antes do sistema (Suitable): pedidos, total e a última data. */
export type HistoricoDeFora = { pedidos: number; total: number; ultima: string | null };
export type FiltroClientes = "todos" | "cashback" | "sem";

const soDigitos = (s: string | null | undefined) => String(s ?? "").replace(/\D/g, "");
export const dataBR = (iso: string) => iso.slice(0, 10).split("-").reverse().join("/");

/** Nome sem ligar pra acento; telefone e documento com ou sem pontuação (4 números ou mais). */
export function filtrarClientes<T extends { id: string; nome: string; cpf_cnpj: string | null; telefone: string | null; sem_beneficios?: boolean }>(
  clientes: T[], { busca, filtro, saldoDe }: { busca: string; filtro: FiltroClientes; saldoDe: (id: string) => number },
): T[] {
  const q = semAcento(busca);
  const digitos = soDigitos(q);
  const porNumero = digitos.length >= 4 && !/[a-z]/.test(q);
  return clientes.filter((c) =>
    (filtro === "todos" || (filtro === "cashback" ? saldoDe(c.id) > 0 : !!c.sem_beneficios)) &&
    (!q || semAcento(c.nome).includes(q) || (c.cpf_cnpj ?? "").toLowerCase().includes(q) || (porNumero && (soDigitos(c.telefone).includes(digitos) || soDigitos(c.cpf_cnpj).includes(digitos)))));
}

/** "2 pedidos, último em 27/10/2026" · "1 pedido, em 28/10/2026". */
export function compraDeFora(h: HistoricoDeFora | undefined): string {
  if (!h || h.pedidos <= 0) return "";
  const quantos = `${h.pedidos} ${h.pedidos === 1 ? "pedido" : "pedidos"}`;
  return h.ultima ? `${quantos}, ${h.pedidos === 1 ? "em" : "último em"} ${dataBR(h.ultima)}` : quantos;
}
