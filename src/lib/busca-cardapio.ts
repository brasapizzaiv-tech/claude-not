// Busca do cardápio online (/pedir). Sem servidor: a tela usa e o teste também.

/** "Coração " → "coracao": pra comparar sem acento e sem maiúscula. */
export const semAcento = (s: string) =>
  s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();

/** Todas as palavras digitadas aparecem no texto (em qualquer ordem). */
export function bate(texto: string, busca: string): boolean {
  const t = semAcento(texto);
  const palavras = semAcento(busca).split(" ").filter(Boolean);
  return palavras.length > 0 && palavras.every((p) => t.includes(p));
}

type Tamanho = { id: string; nome: string };
type Sabor = { id: string; nome: string; descricao?: string | null };

/**
 * Pizzas da busca. "grande" traz o tamanho; "calabresa" traz o sabor;
 * "calabresa grande" traz o sabor já com o tamanho escolhido (`tamanhoId`).
 */
export function buscarPizzas<T extends Tamanho, S extends Sabor>(busca: string, tamanhos: T[], sabores: S[]): { tamanhos: T[]; sabores: S[]; tamanhoId: string | null } {
  const q = semAcento(busca);
  if (!q) return { tamanhos: [], sabores: [], tamanhoId: null };
  const achados = tamanhos.filter((t) => bate(`pizza ${t.nome}`, q));
  const textoSabor = (s: S) => `pizza ${s.nome} ${s.descricao ?? ""}`;
  let doSabor = sabores.filter((s) => bate(textoSabor(s), q));
  let tamanhoId: string | null = null;
  // Sabor + tamanho juntos: tira o nome do tamanho e procura o resto no sabor.
  if (doSabor.length === 0) {
    for (const t of tamanhos) {
      const nome = semAcento(t.nome);
      if (!` ${q} `.includes(` ${nome} `)) continue;
      const resto = ` ${q} `.replace(` ${nome} `, " ").trim();
      if (!resto) continue;
      const r = sabores.filter((s) => bate(textoSabor(s), resto));
      if (r.length) { doSabor = r; tamanhoId = t.id; break; }
    }
  }
  return { tamanhos: achados, sabores: doSabor, tamanhoId };
}
