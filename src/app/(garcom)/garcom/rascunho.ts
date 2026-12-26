"use client";

// O pedido do garçom guardado NO CELULAR, um por mesa: não se perde ao voltar para
// as mesas, ao fechar o app nem quando o sistema é atualizado. O armazenamento é a
// fonte da verdade (a tela lê daqui), então não existe "esqueceu de salvar".
import { useMemo, useSyncExternalStore } from "react";
import { doFormatoAntigo, lerRascunho, VALIDADE_MS, type Rascunho } from "@/lib/garcom-rascunho";

const PREFIXO = "garcom_pedido_";
const ANTIGO = "garcom_carrinho_"; // versão anterior a 26/12/2026 (sessionStorage)
// Celular sem espaço ou com o armazenamento bloqueado: vale enquanto o app está aberto.
const memoria = new Map<string, string>();
const ouvintes = new Set<() => void>();

export function novoUuid(): string {
  try { return crypto.randomUUID(); } catch { /* fora do https não existe */ }
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 15) | 64;
  b[8] = (b[8] & 63) | 128;
  const h = [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

function ler(chave: string): string | null {
  const m = memoria.get(chave);
  if (m !== undefined) return m;
  try { return localStorage.getItem(chave); } catch { return null; }
}
function gravar(chave: string, valor: string | null) {
  memoria.delete(chave);
  try {
    if (valor === null) localStorage.removeItem(chave);
    else localStorage.setItem(chave, valor);
  } catch {
    if (valor !== null) memoria.set(chave, valor);
  }
}
function chaves(): string[] {
  const todas = new Set(memoria.keys());
  try { for (let i = 0; i < localStorage.length; i++) todas.add(localStorage.key(i) ?? ""); } catch { /* sem armazenamento */ }
  return [...todas].filter((k) => k.startsWith(PREFIXO)).sort();
}

/** Joga fora o vencido e traz o que a versão anterior tinha guardado. */
function arrumar() {
  const agora = Date.now();
  for (const k of chaves()) {
    const r = lerRascunho(ler(k), novoUuid);
    if (!r || agora - r.em > VALIDADE_MS) gravar(k, null);
  }
  try {
    for (const k of Object.keys(sessionStorage).filter((x) => x.startsWith(ANTIGO))) {
      const r = doFormatoAntigo(sessionStorage.getItem(k), agora, novoUuid);
      sessionStorage.removeItem(k);
      const nova = PREFIXO + k.slice(ANTIGO.length);
      if (r && !ler(nova)) gravar(nova, JSON.stringify(r));
    }
  } catch { /* sem armazenamento */ }
}

function assinar(avisa: () => void) {
  arrumar();
  ouvintes.add(avisa);
  window.addEventListener("storage", avisa);
  return () => { ouvintes.delete(avisa); window.removeEventListener("storage", avisa); };
}

const doTexto = (t: string | null) => lerRascunho(t, novoUuid);

export function useRascunho(mesa: string): Rascunho | null {
  const texto = useSyncExternalStore(assinar, () => ler(PREFIXO + mesa), () => null);
  return useMemo(() => doTexto(texto), [texto]);
}

/** Muda o pedido da mesa. Devolver null (ou pedido sem item) apaga. */
export function mudarRascunho(mesa: string, muda: (r: Rascunho | null) => Rascunho | null) {
  const r = muda(doTexto(ler(PREFIXO + mesa)));
  gravar(PREFIXO + mesa, r && r.cart.length ? JSON.stringify(r) : null);
  ouvintes.forEach((f) => f());
}

/** Os pedidos deste celular que ainda não foram lançados. */
export function useRascunhos(): { mesa: string; rascunho: Rascunho }[] {
  const texto = useSyncExternalStore(assinar, () => JSON.stringify(chaves().map((k) => [k.slice(PREFIXO.length), ler(k)])), () => "[]");
  return useMemo(() => (JSON.parse(texto) as [string, string | null][]).flatMap(([mesa, t]) => {
    const rascunho = doTexto(t);
    return rascunho ? [{ mesa, rascunho }] : [];
  }), [texto]);
}
