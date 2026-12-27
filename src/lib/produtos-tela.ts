// Regras da tela de Produtos (Etapa 8, dez/2026). Contas puras, sem banco: a tela,
// o servidor e o teste (scripts/produtos-tela.test.mjs) usam as mesmas.
import { bate } from "./busca-cardapio";

export type SituacaoProdutos = "ativos" | "sem-fornecedor" | "desativados";

/** Medida que quebra (dá para ter 1,25). O resto se conta inteiro. */
const QUEBRA = new Set(["kg", "l"]);

export type Lido = { ok: true; valor: number } | { ok: false; mensagem: string };

/**
 * Quantidade digitada (ideal, fardo). Vazio vale 0 ("não preenchido").
 *
 * O ponto seguido de três números é milhar no que se conta inteiro ("1.250" un →
 * 1250). Em kg e L pode ser as duas coisas (um quilo e 250 gramas ou mil duzentos
 * e cinquenta quilos): aí não adivinha, pede para escrever de um jeito só.
 */
export function lerQuantidade(texto: string | null | undefined, unidade: string): Lido {
  const t = String(texto ?? "").replace(/[\s ]/g, "");
  if (!t) return { ok: true, valor: 0 };
  if (/^\d{1,3}(,\d{3})+,\d/.test(t) || !/^[\d.,]+$/.test(t)) return { ok: false, mensagem: `Não entendi "${texto}". Digite só o número, por exemplo 12 ou 1,5.` };
  const milhar = /^[1-9]\d{0,2}(\.\d{3})+(,\d+)?$/.test(t);
  if (milhar && !t.includes(",") && t.split(".").length === 2 && QUEBRA.has(unidade.trim().toLowerCase())) {
    const inteiro = t.replace(".", ""), quebrado = t.replace(".", ",").replace(/0+$/, "").replace(/,$/, "");
    return { ok: false, mensagem: `"${t}" pode ser ${inteiro} ou ${quebrado}. Digite ${inteiro} ou ${quebrado}, sem ponto.` };
  }
  const limpo = milhar ? t.replace(/\./g, "").replace(",", ".") : t.replace(",", ".");
  const n = Number(limpo);
  if (!Number.isFinite(n) || (limpo.match(/\./g) ?? []).length > 1) return { ok: false, mensagem: `Não entendi "${texto}". Digite só o número, por exemplo 12 ou 1,5.` };
  return { ok: true, valor: n };
}

/** Número do banco → texto do campo, sempre com vírgula. Zero é campo vazio. */
export const campoQuantidade = (n: number | string | null | undefined) => (Number(n) > 0 ? String(Number(n)).replace(".", ",") : "");

export type LigadosDoProduto = { ativos: string[]; parados: string[] };

/** Fornecedores de cada produto, separando os desativados: só os ativos recebem
 *  cotação. Fornecedor que nem existe mais na lista conta como parado. */
export function fornecedoresPorProduto(vinculos: { produto_id: string; fornecedor_id: string }[], fornecedores: { id: string; ativo: boolean }[]): Map<string, LigadosDoProduto> {
  const ativo = new Set(fornecedores.filter((f) => f.ativo).map((f) => f.id));
  const m = new Map<string, LigadosDoProduto>();
  for (const v of vinculos) {
    let l = m.get(v.produto_id);
    if (!l) m.set(v.produto_id, (l = { ativos: [], parados: [] }));
    (ativo.has(v.fornecedor_id) ? l.ativos : l.parados).push(v.fornecedor_id);
  }
  return m;
}

/** O que está escrito no botão de fornecedores da linha. */
export function rotuloFornecedores(l: LigadosDoProduto | undefined): { texto: string; falta: boolean } {
  const n = l?.ativos.length ?? 0;
  if (n > 0) return { texto: `${n} fornecedor${n > 1 ? "es" : ""}`, falta: false };
  return { texto: l?.parados.length ? "só desativado" : "sem fornecedor", falta: true };
}

/** Nome ou marca, sem acento, palavras em qualquer ordem. */
export function filtrarProdutos<T extends { nome: string; marca: string | null; categorias?: { nome: string } | null }>(lista: T[], busca: string, categoria: string): T[] {
  return lista.filter((p) => (!busca.trim() || bate(`${p.nome} ${p.marca ?? ""}`, busca)) && (!categoria || p.categorias?.nome === categoria));
}

/** Trocar a lista de fornecedores: quem entra e quem sai. */
export function trocaDeFornecedores(atuais: string[], novos: string[]) {
  return { entram: [...new Set(novos)].filter((f) => !atuais.includes(f)), saem: atuais.filter((f) => !novos.includes(f)) };
}

// ---------- O cadastro (os campos do painel, como texto) ----------

export type AbaProduto = "basico" | "contagem" | "fiscal";
export type CamposProduto = {
  nome: string; categoria_id: string; unidade: string; estoque_ideal: string; observacoes: string;
  fardo: string; tamanhos: string; medida: string; contagem_sim_nao: boolean;
  validade_congelado: string; validade_resfriado: string; validade_ambiente: string;
  tem_st: boolean; st_pct_padrao: string; ncm: string; cfop: string; csosn: string; cest: string; origem: string;
};
export type ProdutoDoCadastro = {
  nome: string; categoria_id: string | null; unidade: string; estoque_ideal: number; observacoes: string | null;
  fardo: number; tamanhos?: number[] | null; medida?: string | null; contagem_sim_nao?: boolean;
  validade_congelado: number | null; validade_resfriado: number | null; validade_ambiente: number | null;
  tem_st: boolean; st_pct_padrao: number | null; ncm: string | null; cfop: string | null; csosn: string | null; cest: string | null; origem: string | null;
};

const texto = (v: number | string | null | undefined) => (v == null ? "" : typeof v === "number" ? String(v).replace(".", ",") : v);

export function camposDoProduto(p?: ProdutoDoCadastro | null): CamposProduto {
  return {
    nome: p?.nome ?? "", categoria_id: p?.categoria_id ?? "", unidade: p?.unidade ?? "un", estoque_ideal: campoQuantidade(p?.estoque_ideal), observacoes: p?.observacoes ?? "",
    fardo: campoQuantidade(p?.fardo), tamanhos: (p?.tamanhos ?? []).map((n) => texto(n)).join("; "), medida: p?.medida ?? "kg", contagem_sim_nao: p?.contagem_sim_nao ?? false,
    validade_congelado: texto(p?.validade_congelado), validade_resfriado: texto(p?.validade_resfriado), validade_ambiente: texto(p?.validade_ambiente),
    tem_st: p?.tem_st ?? false, st_pct_padrao: texto(p?.st_pct_padrao), ncm: p?.ncm ?? "", cfop: p?.cfop ?? "", csosn: p?.csosn ?? "", cest: p?.cest ?? "", origem: p?.origem ?? "0",
  };
}

export const mudouAlgo = (antes: CamposProduto, agora: CamposProduto) => (Object.keys(antes) as (keyof CamposProduto)[]).some((k) => antes[k] !== agora[k]);

/** O que impede de salvar, e em que aba está. Nada → null. */
export function conferirProduto(c: CamposProduto): { aba: AbaProduto; mensagem: string } | null {
  if (!c.nome.trim()) return { aba: "basico", mensagem: "Digite o nome do produto." };
  const ideal = lerQuantidade(c.estoque_ideal, c.unidade);
  if (!ideal.ok) return { aba: "basico", mensagem: `Estoque ideal: ${ideal.mensagem}` };
  const fardo = lerQuantidade(c.fardo, "un");
  if (!fardo.ok) return { aba: "contagem", mensagem: `Fardo: ${fardo.mensagem}` };
  for (const [k, nome] of [["validade_congelado", "congelado"], ["validade_resfriado", "resfriado"], ["validade_ambiente", "ambiente"]] as const)
    if (c[k].trim() && !/^\d{1,4}$/.test(c[k].trim())) return { aba: "contagem", mensagem: `Validade ${nome}: digite só o número de dias.` };
  if (c.tem_st && c.st_pct_padrao.trim() && !/^\d{1,3}([.,]\d+)?$/.test(c.st_pct_padrao.trim())) return { aba: "fiscal", mensagem: "% de ST: digite só o número, por exemplo 17 ou 17,5." };
  return null;
}
