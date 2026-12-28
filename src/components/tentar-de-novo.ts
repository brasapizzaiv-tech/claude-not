"use client";

import { useEffect } from "react";
import { pareceVersaoVelha, recarregarUmaVez } from "@/components/vigia-versao";

// Fora do componente: a tela de erro nasce de novo a cada tentativa que falha.
let tentativas = 0;
let ultima = 0;
const MAXIMO = 5;

/** Para as telas de erro. Uma leitura que falhou costuma ser passageira, e o mapa
 *  das mesas se atualiza sozinho: tenta de novo a cada 5 s, até 5 vezes, pra ninguém
 *  ficar preso na tela de erro. Erro de versão antiga recarrega a página. */
export function useTentarDeNovo(error: unknown, retry: () => void) {
  useEffect(() => {
    if (pareceVersaoVelha(error)) { recarregarUmaVez(); return; }
    if (Date.now() - ultima > 5 * 60_000) tentativas = 0;
    if (tentativas >= MAXIMO) return;
    const t = setTimeout(() => { tentativas++; ultima = Date.now(); retry(); }, 5000);
    return () => clearTimeout(t);
  }, [error, retry]);
}
