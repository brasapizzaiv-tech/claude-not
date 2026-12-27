import { lerDinheiro } from "./dinheiro";

// Preço por tamanho do sabor e da borda da pizza (teste em scripts/precos-tamanho.test.mjs).
// Campo vazio ou zero = não vende naquele tamanho. Texto que não dá para entender
// NÃO é zero: antes "1,2,3" apagava o preço sem avisar (27/12/2026).

/** Preenchido, mas não é um valor ("1,2,3", "abc", "-5"). */
export function precoIlegivel(v: unknown): boolean {
  if (String(v ?? "").trim() === "") return false;
  const n = lerDinheiro(v);
  return n === null || n < 0;
}

export const recadoDoPreco = (v: unknown) => `Não entendi o preço "${String(v ?? "").trim().slice(0, 20)}". Escreva como 45,90. Nada foi salvo.`;

/** Campos "preco_<id do tamanho>": o que grava, o que apaga, ou o recado do primeiro ilegível. */
export function precosPorTamanho(campos: Iterable<[string, unknown]>):
  | { ok: true; com: { tamanho_id: string; preco: number }[]; sem: string[] }
  | { ok: false; mensagem: string } {
  const com: { tamanho_id: string; preco: number }[] = [];
  const sem: string[] = [];
  for (const [chave, valor] of campos) {
    const tamanho_id = chave.startsWith("preco_") ? chave.slice("preco_".length) : "";
    if (!tamanho_id) continue;
    if (precoIlegivel(valor)) return { ok: false, mensagem: recadoDoPreco(valor) };
    const preco = Math.round((lerDinheiro(valor) ?? 0) * 100) / 100;
    if (preco > 0) com.push({ tamanho_id, preco });
    else sem.push(tamanho_id);
  }
  return { ok: true, com, sem };
}
