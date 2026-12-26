import type { CartLine } from "@/components/delivery-pedido-ui";

// O pedido que o garçom está montando (Etapa 5 da atualização, 26/12/2026). Fica
// guardado no celular até ser lançado ou descartado. Aqui só as contas, sem tela
// e sem armazenamento (testes em scripts/garcom-app.test.mjs).

/** O que foi mandado para o servidor da última vez, sem resposta certa ainda. */
export type Envio = { lancId: string; cart: CartLine[]; obs: string };
export type Rascunho = {
  cart: CartLine[];
  obs: string;
  /** Id da comanda, "nova" (escolhida) ou "" (mesa sem comanda: abre uma). */
  destino: string;
  /** Quando o primeiro item entrou. */
  em: number;
  envio: Envio | null;
};

/** Depois disso o pedido esquecido some: ninguém quer lançar hoje o de ontem. */
export const VALIDADE_MS = 12 * 3600_000;

const linhaBoa = (l: unknown): l is CartLine => {
  const x = l as CartLine | null;
  return !!x && typeof x.descricao === "string" && Number(x.qtd) > 0 && Number.isFinite(Number(x.preco)) && !!x.payload && typeof x.payload === "object";
};

/** Lê o guardado. Texto estragado ou vazio = não tem pedido. `novoUid` troca a
 *  marca repetida ou curta (a versão antiga usava l1, l2…, que se repetem). */
export function lerRascunho(texto: string | null, novoUid: () => string): Rascunho | null {
  if (!texto) return null;
  let g: Record<string, unknown>;
  try { g = JSON.parse(texto); } catch { return null; }
  if (!g || !Array.isArray(g.cart)) return null;
  const vistos = new Set<string>();
  const cart = g.cart.filter(linhaBoa).map((l) => {
    const uid = typeof l.uid === "string" && l.uid.length > 6 && !vistos.has(l.uid) ? l.uid : novoUid();
    vistos.add(uid);
    return { ...l, uid };
  });
  if (!cart.length) return null;
  const e = g.envio as Envio | null | undefined;
  return {
    cart,
    obs: typeof g.obs === "string" ? g.obs : "",
    destino: typeof g.destino === "string" ? g.destino : "",
    em: Number(g.em) || 0,
    envio: e && typeof e.lancId === "string" && Array.isArray(e.cart) ? { lancId: e.lancId, obs: String(e.obs ?? ""), cart: e.cart.filter(linhaBoa) } : null,
  };
}

/** O guardado pela versão anterior do app (só existia no recarregar) no formato novo. */
export function doFormatoAntigo(texto: string | null, agora: number, novoUid: () => string): Rascunho | null {
  let g: { cart?: unknown; obs?: string; comandaSel?: string; lancId?: string };
  try { g = JSON.parse(texto ?? ""); } catch { return null; }
  const r = lerRascunho(JSON.stringify({ cart: g?.cart, obs: g?.obs, destino: g?.comandaSel, em: agora }), novoUid);
  return r && g.lancId ? { ...r, envio: { lancId: g.lancId, cart: r.cart, obs: r.obs } } : r;
}

export const contarItens = (cart: CartLine[]) => cart.reduce((s, l) => s + (l.porKg ? 1 : l.qtd), 0);
export const totalDe = (cart: CartLine[]) => Math.round(cart.reduce((s, l) => s + l.preco * l.qtd, 0) * 100) / 100;

/** Tira 1 da última linha que serve (por kg sai a pesagem inteira). */
export function tirarUm(cart: CartLine[], serve: (l: CartLine) => boolean): CartLine[] {
  const alvo = cart.findLast(serve);
  if (!alvo) return cart;
  return alvo.porKg || alvo.qtd <= 1 ? cart.filter((l) => l !== alvo) : cart.map((l) => (l === alvo ? { ...l, qtd: l.qtd - 1 } : l));
}

/** O pedido mudou depois da tentativa que ficou sem resposta? */
export function mudouDepois(cart: CartLine[], obs: string, envio: Envio): boolean {
  const a = acertar(cart, obs, envio);
  return a.novas.length > 0 || a.tiradas.length > 0 || obs.trim() !== envio.obs.trim();
}

/**
 * A tentativa que ficou sem resposta tinha chegado ao servidor. O que ainda falta
 * ir (`novas`, com a `obs` se ela mudou), o que a pessoa tirou tarde demais
 * (`tiradas`) e se a observação nova ficou sem ter com o que ir (`obsPerdida`).
 */
export function acertar(cart: CartLine[], obs: string, envio: Envio) {
  const foi = new Map(envio.cart.map((l) => [l.uid, l]));
  const novas = cart.flatMap((l) => {
    const falta = l.qtd - (foi.get(l.uid)?.qtd ?? 0);
    return falta > 0 ? [{ ...l, qtd: falta }] : [];
  });
  const fica = new Map(cart.map((l) => [l.uid, l.qtd]));
  const tiradas = envio.cart.flatMap((l) => {
    const sobra = l.qtd - (fica.get(l.uid) ?? 0);
    return sobra > 0 ? [l.porKg ? l.descricao : `${sobra}× ${l.descricao.split("\n")[0]}`] : [];
  });
  const mudouObs = obs.trim() !== envio.obs.trim() && !!obs.trim();
  return { novas, tiradas, obs: mudouObs ? obs : "", obsPerdida: mudouObs && novas.length === 0 };
}
