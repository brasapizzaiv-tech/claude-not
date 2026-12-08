"use client";

// O "agora" das telas que mostram tempo corrido ("há 12min", "atrasado 8 min").
//
// O problema que isto resolve: a tela é montada duas vezes, uma no servidor e
// outra no navegador, e o React confere se as duas saíram iguais. Se cada lado
// lê o próprio relógio, entre uma e outra passa um segundo e algum "10 min"
// vira "11 min": o React acusa a diferença (erro #418) e refaz a tela inteira.
//
// Aqui a primeira montagem no navegador usa a MESMA hora que o servidor usou
// (ela vem por prop, junto com a página); logo depois entra o relógio do
// navegador, que anda de 30 em 30 segundos. Um relógio só para a página toda.
import { useSyncExternalStore } from "react";

const PASSO_MS = 30_000;

let agora = 0; // 0 = ainda não leu o relógio do navegador
let relogio: ReturnType<typeof setInterval> | null = null;
const ouvintes = new Set<() => void>();

function assinar(avisar: () => void) {
  ouvintes.add(avisar);
  relogio ??= setInterval(() => {
    agora = Date.now();
    ouvintes.forEach((f) => f());
  }, PASSO_MS);
  return () => {
    ouvintes.delete(avisar);
    if (ouvintes.size === 0 && relogio) { clearInterval(relogio); relogio = null; }
  };
}

function ler() {
  // Sem ninguém ouvindo o relógio está parado: quem chega lê a hora de novo
  // (voltar pra tela depois de um tempo não mostra hora velha).
  if (!agora || (ouvintes.size === 0 && Date.now() - agora >= PASSO_MS)) agora = Date.now();
  return agora;
}

/** Hora de agora em ms. `agoraServidor` é o `Date.now()` que a página leu no servidor. */
export function useAgora(agoraServidor: number): number {
  return useSyncExternalStore(assinar, ler, () => agoraServidor);
}
