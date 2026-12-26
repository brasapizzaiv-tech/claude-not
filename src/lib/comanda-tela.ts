// Contas da tela da comanda no painel (Etapa 5 da atualização, 26/12/2026): o que
// falta mandar para a cozinha, o que já foi, e quanto falta receber. Sem tela e
// sem banco (testes em scripts/comanda-tela.test.mjs).
//
// Cada toque no produto é UMA linha no banco e a tela junta as iguais só pra
// mostrar ("3×"). A quantidade de uma linha nunca muda depois de gravada: o caixa
// que está com a conta aberta relê a quantidade na hora de receber, e 2 que
// virasse 3 sairia como pago sem ninguém ter cobrado o terceiro.

export type ItemComanda = {
  id: string;
  item_id: string | null;
  descricao: string;
  qtd: number;
  preco: number;
  lancamento_id: string | null;
  criado_em: string;
  pago: boolean;
  /** Dinheiro que já entrou por esta linha (pode ter os 10% dentro). */
  valorPago: number;
  /** Quanto do PREÇO esse dinheiro cobriu (sem os 10%). */
  basePago: number;
  /** Alguma impressora da cozinha recebe este item. */
  cozinha: boolean;
};

export type LinhaJunta = {
  chave: string;
  nome: string;
  obs: string;
  qtd: number;
  valor: number;
  pago: "pago" | "parte" | null;
  itens: ItemComanda[];
};

const r2 = (n: number) => Math.round(n * 100) / 100;
const r3 = (n: number) => Math.round(n * 1000) / 1000;

// ---------- observação do item (mora na descrição, igual ao pedido do garçom) ----------
const OBS = /\nObs: ([\s\S]*)$/;

/** "Batata frita\nObs: sem sal" → { nome: "Batata frita", obs: "sem sal" }. */
export function separarObs(descricao: string): { nome: string; obs: string } {
  const m = descricao.match(OBS);
  return m ? { nome: descricao.slice(0, m.index), obs: m[1].trim() } : { nome: descricao, obs: "" };
}

/** Troca (ou tira) a observação sem mexer no resto da descrição. */
export function trocarObs(descricao: string, obs: string): string {
  const limpa = obs.replace(/\s+/g, " ").trim().slice(0, 200);
  return separarObs(descricao).nome + (limpa ? `\nObs: ${limpa}` : "");
}

// ---------- linhas iguais ----------
/** Junta as linhas de mesmo produto, observação e preço. Paga e paga em parte
 *  ficam separadas das outras (o que se pode fazer com elas é diferente). */
export function juntarLinhas(itens: ItemComanda[]): LinhaJunta[] {
  const grupos = new Map<string, LinhaJunta>();
  for (const i of itens) {
    const pago = i.pago ? "pago" : i.valorPago > 0.005 ? "parte" : null;
    // Vendido por kg: cada peso é um prato, não soma com outro.
    const sozinha = pago === "parte" || !Number.isInteger(i.qtd);
    const chave = sozinha ? i.id : `${i.descricao}|${i.preco}|${pago ?? ""}`;
    const g = grupos.get(chave);
    if (g) {
      g.itens.push(i);
      g.qtd = r3(g.qtd + i.qtd);
      g.valor = r2(g.valor + i.qtd * i.preco);
    } else {
      grupos.set(chave, { chave, ...separarObs(i.descricao), qtd: i.qtd, valor: r2(i.qtd * i.preco), pago, itens: [i] });
    }
  }
  return [...grupos.values()];
}

/** A linha que sai quando a pessoa tira do grupo: a de menor quantidade, a mais nova delas. */
export const linhaQueSai = (g: LinhaJunta): ItemComanda => g.itens.reduce((m, i) => (i.qtd <= m.qtd ? i : m));

// ---------- os blocos da direita ----------
export type PedidoMandado = { lanc: string; quando: string; cozinha: boolean; linhas: LinhaJunta[] };

/**
 * - `falta`: lançado aqui e a cozinha ainda não viu;
 * - `direto`: lançado aqui e nenhuma impressora recebe (bebida, doce, buffet);
 * - `pedidos`: o que já foi, um bloco por pedido, o mais novo primeiro.
 * `mandadoEm`: quando cada pedido foi para a impressora (sem isso, a hora do item).
 */
export function separarItens(itens: ItemComanda[], mandadoEm: Record<string, string> = {}) {
  const soltos = itens.filter((i) => !i.lancamento_id);
  const porPedido = new Map<string, ItemComanda[]>();
  for (const i of itens) if (i.lancamento_id) porPedido.set(i.lancamento_id, [...(porPedido.get(i.lancamento_id) ?? []), i]);
  const pedidos: PedidoMandado[] = [...porPedido].map(([lanc, l]) => ({
    lanc,
    quando: mandadoEm[lanc] ?? l.reduce((m, i) => (i.criado_em < m ? i.criado_em : m), l[0].criado_em),
    cozinha: l.some((i) => i.cozinha),
    linhas: juntarLinhas(l),
  }));
  pedidos.sort((a, b) => (Date.parse(b.quando) || 0) - (Date.parse(a.quando) || 0));
  return { falta: juntarLinhas(soltos.filter((i) => i.cozinha)), direto: juntarLinhas(soltos.filter((i) => !i.cozinha)), pedidos };
}

/** Quantos itens são (0,452 kg conta como 1). */
export const contarItens = (linhas: LinhaJunta[]) => linhas.reduce((s, l) => s + (Number.isInteger(l.qtd) ? l.qtd : 1), 0);

// ---------- dinheiro ----------
export type BuffetComanda = { valor: number; pago: boolean; valorPago: number; basePago: number };

/** O que já entrou, o que falta (com o serviço) e se só falta fechar. `servicoFechada`: o gravado na comanda fechada. */
export function contaDaComanda({ itens, buffet, percServico, servicoFechada = null }: { itens: ItemComanda[]; buffet: BuffetComanda; percServico: number; servicoFechada?: number | null }) {
  const subtotal = r2(buffet.valor + itens.reduce((s, i) => s + i.qtd * i.preco, 0));
  const jaPago = r2(buffet.valorPago + itens.reduce((s, i) => s + i.valorPago, 0));
  if (servicoFechada != null) return { subtotal, servico: r2(servicoFechada), total: r2(subtotal + servicoFechada), jaPago, falta: 0, soFaltaFechar: false };
  const faltaBase =
    (buffet.pago ? 0 : Math.max(0, buffet.valor - buffet.basePago)) +
    itens.reduce((s, i) => s + (i.pago ? 0 : Math.max(0, i.qtd * i.preco - i.basePago)), 0);
  const falta = r2(faltaBase * (1 + percServico / 100));
  const recebeu = jaPago > 0.005 || buffet.pago || itens.some((i) => i.pago);
  const total = r2(jaPago + falta);
  return { subtotal, servico: Math.max(0, r2(total - subtotal)), total, jaPago, falta, soFaltaFechar: recebeu && faltaBase < 0.005 };
}

// ---------- papel da cozinha ----------
/** No papel, linhas iguais seguidas ou não saem como uma só ("2 Batata frita"). */
export function juntarNoPapel<L extends { qtd: number; descricao: string; item_id: string | null; preco_unit: number | null }>(itens: L[]): L[] {
  const out: L[] = [];
  for (const i of itens) {
    const igual = Number.isInteger(Number(i.qtd)) ? out.find((o) => o.descricao === i.descricao && o.item_id === i.item_id && Number(o.preco_unit) === Number(i.preco_unit) && Number.isInteger(Number(o.qtd))) : undefined;
    if (igual) igual.qtd = Number(igual.qtd) + Number(i.qtd);
    else out.push({ ...i });
  }
  return out;
}
