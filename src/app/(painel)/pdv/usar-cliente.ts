"use client";

// O cliente da venda: cashback e fiado, carregados quando ele é escolhido.
import { useRef, useState } from "react";
import { cashbackClientePdv, fiadoClientePdv } from "./actions";

export type ClienteDaVenda = {
  id: string;
  nome: string;
  situacao: "carregando" | "pronto" | "falhou";
  /** null = o cashback está desligado no balcão. */
  cashback: { saldo: number; percentual: number; maxResgate: number | null } | null;
  fiado: { nome: string; saldo: number; limite: number | null } | null;
  usar: boolean;
};

/** Quanto de cashback entra nesta venda (o servidor confere e tem a palavra final). */
export const cashbackDoCliente = (c: ClienteDaVenda | null) =>
  c?.usar && c.cashback && c.cashback.saldo > 0 ? Math.min(c.cashback.saldo, c.cashback.maxResgate ?? Infinity) : 0;

export function useCliente() {
  const [cliente, setCliente] = useState<ClienteDaVenda | null>(null);
  const vez = useRef(0);
  function escolher(c: { id: string; nome: string } | null) {
    const esta = ++vez.current; // resposta atrasada de outro cliente não vale
    setCliente(c && { id: c.id, nome: c.nome, situacao: "carregando", cashback: null, fiado: null, usar: true });
    if (!c) return;
    Promise.all([cashbackClientePdv(c.id), fiadoClientePdv(c.id)]).then(
      ([cashback, fiado]) => { if (vez.current === esta) setCliente((x) => x && { ...x, cashback, fiado, situacao: "pronto" }); },
      () => { if (vez.current === esta) setCliente((x) => x && { ...x, situacao: "falhou" }); },
    );
  }
  const usarCashback = (usar: boolean) => setCliente((x) => x && { ...x, usar });
  return { cliente, escolher, usarCashback };
}
