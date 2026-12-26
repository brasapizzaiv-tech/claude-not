import type { CartLine } from "@/components/delivery-pedido-ui";
import type { LinhaPedido } from "@/lib/delivery-core";

// O pedido do PDV de balcão (Etapa 6 da atualização, 26/12/2026): só as contas,
// sem tela e sem banco (testes em scripts/pdv-pedido.test.mjs). A linha é a mesma
// do garçom: produto simples, produto com escolhas, pizza ou pesagem.

export const MAIS_VENDIDOS = "Mais vendidos";
export const TODOS = "Todos";
export const PIZZAS = "Pizzas";
/** Quantos produtos entram em "Mais vendidos" (os tamanhos de pizza vêm depois). */
export const QTD_MAIS_VENDIDOS = 16;

export type Produto = { id: string; nome: string; categoria: string; preco: number; porKg?: boolean };
/** O que vai pro servidor: a linha do pedido com o preço que a tela mostrou. */
export type ItemVenda = LinhaPedido & { preco: number };

const r2 = (n: number) => Math.round(n * 100) / 100;

/** O nome da linha sem a observação (que tem o lugar dela). */
export const nomeDaLinha = (l: CartLine) => l.descricao.split("\nObs: ")[0];
/** Quanto a linha custa, arredondado como o servidor grava. */
export const valorDaLinha = (l: CartLine) => r2(l.preco * l.qtd);
/** Linha a linha: somar antes de arredondar daria 1 centavo de diferença com o servidor. */
export const totalDoPedido = (cart: CartLine[]) => r2(cart.reduce((s, l) => s + valorDaLinha(l), 0));

/** Mais um deste produto. Se o que já está no pedido tem observação, entra uma
 *  linha nova: "sem cebola" vale só pra quem pediu. */
export function porProduto(cart: CartLine[], i: Produto, novoUid: () => string): CartLine[] {
  const igual = cart.find((l) => l.payload.kind === "item" && l.payload.itemId === i.id && !l.porKg && !l.payload.obs);
  if (igual) return cart.map((l) => (l === igual ? { ...l, qtd: l.qtd + 1 } : l));
  return [...cart, { uid: novoUid(), descricao: i.nome, preco: i.preco, qtd: 1, payload: { kind: "item", itemId: i.id, qtd: 1 } }];
}

export function mudarObs(cart: CartLine[], uid: string, obs: string): CartLine[] {
  const o = obs.trim().slice(0, 200);
  return cart.map((l) => (l.uid === uid ? { ...l, descricao: nomeDaLinha(l) + (o ? `\nObs: ${o}` : ""), payload: { ...l.payload, obs: o || undefined } } : l));
}

export const mudarQtd = (cart: CartLine[], uid: string, qtd: number): CartLine[] =>
  qtd <= 0 ? cart.filter((l) => l.uid !== uid) : cart.map((l) => (l.uid === uid ? { ...l, qtd } : l));

/** Os produtos que mais saíram, na ordem. Sem histórico ainda: todos. */
export function maisVendidos<P extends { id: string }>(itens: P[], ranking: string[], quantos = QTD_MAIS_VENDIDOS): P[] {
  const porId = new Map(itens.map((i) => [i.id, i]));
  const saem = ranking.flatMap((id) => porId.get(id) ?? []).slice(0, quantos);
  return saem.length ? saem : itens;
}

/** Itens que podem ganhar o desconto de funcionário: o preço de UM (no vendido
 *  por kg, a pesagem inteira). */
export const itensDoDesconto = (cart: CartLine[]) =>
  cart.map((l) => ({ key: l.uid, nome: nomeDaLinha(l), preco: l.porKg ? valorDaLinha(l) : l.preco })).filter((i) => i.preco > 0);

export const paraEnviar = (cart: CartLine[]): ItemVenda[] => cart.map((l) => ({ ...l.payload, qtd: l.qtd, preco: l.preco }));

/** Confere o que veio da tela: só linha com quantidade e o que cada tipo precisa. */
export function linhasDaVenda(itens: ItemVenda[]): LinhaPedido[] {
  return (Array.isArray(itens) ? itens : []).filter((i) => Number(i?.qtd) > 0).flatMap((i): LinhaPedido[] => {
    const obs = String(i.obs ?? "").trim().slice(0, 200) || undefined;
    if (i.kind === "pizza") return i.tamanhoId && Array.isArray(i.saborIds) && i.saborIds.length ? [{ kind: "pizza", tamanhoId: i.tamanhoId, saborIds: i.saborIds.map(String), bordaId: i.bordaId || null, qtd: i.qtd, obs }] : [];
    if (!i.itemId) return [];
    return i.kind === "combo"
      ? [{ kind: "combo", itemId: i.itemId, opcaoIds: Array.isArray(i.opcaoIds) ? i.opcaoIds.map(String) : [], qtd: i.qtd, obs }]
      : [{ kind: "item", itemId: i.itemId, qtd: i.qtd, obs }];
  });
}

// ---------- a venda que ficou sem resposta ----------
/** O que o banco sabe do pedido mandado com aquela marca. */
export type VendaGravada = { numero: number; comandaId: string; paga: boolean; semCaixa: boolean; tefs: { idAgente: string; transacaoId: string; status: string }[] };

/**
 * A internet caiu no "Finalizar" e a venda tinha sido gravada: o que responder
 * quando a mesma venda chega de novo. Nunca lança nem cobra outra vez.
 * `cartoes` = os do pinpad que esta tentativa trouxe; null = só mandou pra cozinha.
 */
export function respostaDaGravada(v: VendaGravada, cartoes: string[] | null) {
  const base = { ok: true as const, numero: v.numero, comandaId: v.comandaId, semCaixa: v.semCaixa, jaGravada: true as const };
  if (cartoes === null) return { ...base, pago: v.paga, tefRegistros: [] };
  if (!v.paga) {
    return { ok: false as const, naCozinha: true as const, mensagem: `O pedido já tinha ido para a cozinha quando a internet caiu. A comanda #${v.numero} ficou aberta: receba no caixa.` };
  }
  const daTela = new Set(cartoes);
  const conhecidos = v.tefs.filter((t) => daTela.has(t.idAgente));
  // Cartão novo numa venda já paga, ou o da venda foi desfeito no pinpad quando a
  // internet caiu: alguém precisa olhar antes de cobrar outra vez.
  if (conhecidos.length < daTela.size || v.tefs.some((t) => !daTela.has(t.idAgente) && t.status === "aprovada")) {
    return { ok: false as const, naCozinha: true as const, mensagem: `A venda nº ${v.numero} já está gravada como paga no cartão, desde a hora em que a internet caiu, mas o cartão pode ter sido desfeito. Confira em Cartões (TEF) antes de cobrar de novo.` };
  }
  return { ...base, pago: true, tefRegistros: conhecidos.map(({ idAgente, transacaoId }) => ({ idAgente, transacaoId })) };
}
