// Regras da tela Comparar preços da cotação, sem tela: a lista de ofertas de um
// item (do mais barato pro mais caro) e o que muda no pedido de um fornecedor.
import type { Cel, PedidoAtual, ProdutoLinha } from "@/app/(painel)/cotacoes/[id]/comparar/usar-comparacao";
import { lerTamanho } from "./embalagens";
import { moedaBR } from "./format";

// Preço por kg (ou L) quando o fornecedor disse o tamanho da embalagem
// ("1kg", "1,7 kg", "500 g"): compara de verdade quem vende tamanhos diferentes.
export function porMedida(preco: number | null, tam: string | null) {
  const t = lerTamanho(tam);
  return preco != null && t ? { v: preco / t.v, medida: t.medida } : null;
}

/** Vende em tamanho diferente de 1 kg/L? Só aí vale mostrar o preço por kg. */
export const embalagemDiferente = (tam: string | null) => { const t = lerTamanho(tam); return !!t && Math.abs(t.v - 1) > 0.0001; };

// Embalagem "Unidade" em todo preço só polui a tela: só mostra quando diz algo.
const embUtil = (e: string | null) => (e && !/^(unidade|un|und|unid)\.?$/i.test(e.trim()) ? e : null);

/** O que o fornecedor explicou do preço: ST, embalagem, tamanho e recado. */
export const detalheDoPreco = (c: Pick<Cel, "temSt" | "preco" | "precoBruto" | "tam" | "obs"> & { emb?: string | null }) =>
  [c.temSt ? (c.precoBruto != null && c.preco != null && Math.abs(c.preco - c.precoBruto) > 0.001 ? `com ST, sem ela ${moedaBR(c.precoBruto)}` : "ST inclusa") : null, embUtil(c.emb ?? null), c.tam, c.obs].filter(Boolean).join(", ");

/** Como a oferta de outra marca aparece na tela e no pedido, mesmo sem o nome da marca. */
export const nomeDaMarca = (m: string | null) => m?.trim() || "outra marca";

/** Qual preço do fornecedor vale num item: "main" (a marca principal) ou o id da oferta de outra
 *  marca. Vale a que a pessoa tocou; sem isso, a que já está no pedido feito; sem pedido, a mais
 *  barata dele, porque foi por ela que ele veio escolhido. */
export function ofertaInicial(cel: Pick<Cel, "preco" | "extras"> | undefined, tocada: string | undefined, noPedido: { marca: string | null } | undefined, travada: boolean): string {
  if (!cel || tocada === "main") return "main";
  if (tocada && cel.extras.some((e) => e.id === tocada)) return tocada;
  if (noPedido) return (noPedido.marca && cel.extras.find((e) => nomeDaMarca(e.marca) === noPedido.marca)?.id) || "main";
  if (travada) return "main";
  let of = "main", menor = cel.preco ?? Infinity;
  for (const e of cel.extras) if (e.preco != null && e.preco < menor) { menor = e.preco; of = e.id; }
  return of;
}

export type Oferta = {
  forn: string;
  nome: string;
  /** "main" (a marca principal) ou o id da oferta de outra marca. */
  of: string;
  marca: string | null;
  preco: number;
  /** Quanto está acima da mais barata (0,03 = 3%). */
  acima: number;
  /** "R$ 32,00/kg", só no produto que vem em vários tamanhos. */
  porKg: string | null;
  detalhe: string;
  foto: string | null;
};

/** Todos os preços do item, do mais barato pro mais caro. Quem está em falta fica de fora. */
export function ofertasDoItem(p: ProdutoLinha, fornecedores: { id: string; nome: string }[]): Oferta[] {
  const lista: Omit<Oferta, "acima">[] = [];
  const temTamanho = !!p.porTamanho && fornecedores.some((f) => embalagemDiferente(p.precos[f.id]?.tam ?? null));
  const kg = (preco: number, tam: string | null) => { const k = temTamanho ? porMedida(preco, tam) : null; return k ? `${moedaBR(k.v)}/${k.medida}` : null; };
  for (const f of fornecedores) {
    const c = p.precos[f.id];
    if (!c || !c.disp) continue;
    if (c.preco != null) lista.push({ forn: f.id, nome: f.nome, of: "main", marca: null, preco: c.preco, porKg: kg(c.preco, c.tam), detalhe: detalheDoPreco(c), foto: c.foto });
    for (const e of c.extras) if (e.preco != null) lista.push({ forn: f.id, nome: f.nome, of: e.id, marca: nomeDaMarca(e.marca), preco: e.preco, porKg: kg(e.preco, e.tam), detalhe: detalheDoPreco(e), foto: null });
  }
  lista.sort((a, b) => a.preco - b.preco);
  const menor = lista[0]?.preco ?? 0;
  return lista.map((o) => ({ ...o, acima: menor > 0 ? (o.preco - menor) / menor : 0 }));
}

/** Os preços que cabem na linha: os mais baratos e, sempre, o escolhido. */
export function ofertasDaLinha(ofertas: Oferta[], escolhida: Oferta | null, cabem = 3): Oferta[] {
  const primeiras = ofertas.slice(0, cabem);
  if (!escolhida || primeiras.includes(escolhida)) return primeiras;
  return [...ofertas.slice(0, cabem - 1), escolhida];
}

export type EscolhaPedido = { fornecedor_id: string; produto_id: string; qtd: number; preco_unit: number | null; marca: string | null };
export type Diferenca = { entra: string[]; sai: string[]; muda: string[]; total: number; vazio: boolean };

/** O que muda no pedido já feito se ele ficar igual ao escolhido agora. null = não tem pedido que mude. */
export function diferencaDoPedido(atual: PedidoAtual | undefined, quer: EscolhaPedido[], nomeDe: (id: string) => string): Diferenca | null {
  if (!atual?.mexivel) return null;
  const entra: string[] = [], muda: string[] = [];
  for (const e of quer) {
    const a = atual.itens[e.produto_id];
    if (!a) entra.push(nomeDe(e.produto_id));
    else if (Math.abs(a.qtd - e.qtd) > 0.0005 || (a.preco == null) !== (e.preco_unit == null) || Math.abs((a.preco ?? 0) - (e.preco_unit ?? 0)) > 0.005 || (a.marca ?? null) !== (e.marca ?? null)) muda.push(nomeDe(e.produto_id));
  }
  const ficam = new Set(quer.map((e) => e.produto_id)), sai = Object.entries(atual.itens).filter(([id]) => !ficam.has(id)).map(([, a]) => a.nome);
  return { entra, sai, muda, total: entra.length + sai.length + muda.length, vazio: quer.length === 0 };
}
export const resumoDaDiferenca = (d: Diferenca) => [
  d.entra.length ? `entra ${d.entra.join(", ")}` : "", d.sai.length ? `sai ${d.sai.join(", ")}` : "", d.muda.length ? `muda quantidade ou preço de ${d.muda.join(", ")}` : "",
].filter(Boolean).join("; ");

/** Texto do pedido pro WhatsApp: o mesmo aqui e no passo Pedidos. */
export function textoDoPedido(empresa: string, fornecedor: string, itens: { nome: string; unidade: string; marca?: string | null; qtd: number; preco: number | null }[]): string {
  const total = itens.reduce((s, i) => s + (i.preco ?? 0) * i.qtd, 0);
  return `*Pedido - ${empresa}*\n${fornecedor}\n\n${itens.map((i) => `- ${i.nome}${i.marca ? `, ${i.marca}` : ""}: ${i.qtd.toLocaleString("pt-BR", { maximumFractionDigits: 3 })} ${i.unidade}${i.preco != null ? ` (${moedaBR(i.preco)})` : ""}`).join("\n")}\n\nTotal: ${moedaBR(total)}`;
}
