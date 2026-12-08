"use client";

// Escolha lembrada neste navegador (localStorage), lida sem quebrar a
// hidratação: mesmo padrão do menu lateral e da voz do quiosque.
//
// O servidor não enxerga o localStorage. Se o componente lê a escolha já na
// primeira montagem (useState(() => localStorage...)), o navegador monta uma
// tela diferente da que o servidor mandou e o React acusa a diferença (erro
// #418). Aqui a primeira montagem sai igual à do servidor (sem escolha = null)
// e a escolha guardada entra logo em seguida.
//
// A escolha vale mesmo num navegador sem localStorage (fica só na memória da
// aba), como era com useState.
import { useCallback, useSyncExternalStore } from "react";

const memoria = new Map<string, string | null>();
const ouvintes = new Set<() => void>();

function assinar(avisar: () => void) {
  ouvintes.add(avisar);
  return () => { ouvintes.delete(avisar); };
}

function ler(chave: string): string | null {
  if (!memoria.has(chave)) {
    let v: string | null = null;
    try { v = localStorage.getItem(chave); } catch { /* sem storage */ }
    memoria.set(chave, v);
  }
  return memoria.get(chave) ?? null;
}

function gravar(chave: string, valor: string) {
  memoria.set(chave, valor);
  try { localStorage.setItem(chave, valor); } catch { /* sem storage */ }
  ouvintes.forEach((f) => f());
}

const noServidor = () => null;

/** [o que está guardado (null = nada), guardar]. */
export function useGuardado(chave: string): [string | null, (valor: string) => void] {
  const valor = useSyncExternalStore(assinar, () => ler(chave), noServidor);
  const guardar = useCallback((v: string) => gravar(chave, v), [chave]);
  return [valor, guardar];
}
