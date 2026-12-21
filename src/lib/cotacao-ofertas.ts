import { custoComSt } from "./st";
import { lerTamanho } from "./embalagens";

// O que cada fornecedor cotou num item, do mais barato para o mais caro
// (consulta cotacao_precos do Ajudante e do conector do Claude). Mesma conta da
// tela Comparar preços: o preço já é o custo com a ST, cada "outra marca" é uma
// oferta, e quem marcou que não tem fica de fora.

export type LinhaPreco = {
  fornecedor_id: string;
  preco_unit: number | string | null;
  disponivel: boolean | null;
  marca?: string | null;
  embalagem: string | null;
  tamanho_embalagem: string | null;
  observacao: string | null;
  st_inclusa: boolean | null;
  st_pct: number | string | null;
};

export type Oferta = {
  fornecedor: string;
  preco: number;
  preco_sem_st?: number;
  por_medida?: string;
  acima_do_menor_pct?: number;
  marca?: string;
  embalagem?: string;
  tamanho?: string;
  obs?: string;
};

const arred = (n: number) => (Math.abs(n) < 1 ? Math.round(n * 10000) / 10000 : Math.round(n * 100) / 100);
// Texto digitado pelo fornecedor: só um pedaço, sem quebra de linha.
const curto = (s: string | null | undefined) => (s ?? "").replace(/\s+/g, " ").trim().slice(0, 80) || undefined;

export function ofertasDoItem(
  produto: { temSt: boolean; porTamanho: boolean },
  precos: LinhaPreco[],
  extras: LinhaPreco[],
  nomeDe: (fornecedorId: string) => string,
): { ofertas: Oferta[]; naoTem: string[] } {
  const semItem = new Set(precos.filter((p) => p.disponivel === false).map((p) => p.fornecedor_id));
  const linhas = [...precos, ...extras].filter((p) => !semItem.has(p.fornecedor_id) && p.preco_unit != null && Number(p.preco_unit) > 0);
  const contas = linhas
    .map((p) => {
      const bruto = Number(p.preco_unit);
      return { p, bruto, custo: custoComSt(bruto, produto.temSt, p.st_inclusa, p.st_pct != null ? Number(p.st_pct) : null) };
    })
    .sort((a, b) => a.custo - b.custo);
  const menor = contas[0]?.custo ?? 0;
  return {
    naoTem: [...semItem].map(nomeDe).sort((a, b) => a.localeCompare(b)),
    ofertas: contas.map(({ p, bruto, custo }) => {
      const t = produto.porTamanho ? lerTamanho(p.tamanho_embalagem) : null;
      const pct = menor > 0 ? Math.round(((custo - menor) / menor) * 1000) / 10 : 0;
      return {
        fornecedor: nomeDe(p.fornecedor_id),
        preco: arred(custo),
        ...(Math.abs(custo - bruto) > 0.001 ? { preco_sem_st: arred(bruto) } : {}),
        ...(t ? { por_medida: `${arred(custo / t.v)} por ${t.medida}` } : {}),
        ...(pct > 0 ? { acima_do_menor_pct: pct } : {}),
        ...(curto(p.marca) ? { marca: curto(p.marca) } : {}),
        ...(curto(p.embalagem) ? { embalagem: curto(p.embalagem) } : {}),
        ...(curto(p.tamanho_embalagem) ? { tamanho: curto(p.tamanho_embalagem) } : {}),
        ...(curto(p.observacao) ? { obs: curto(p.observacao) } : {}),
      };
    }),
  };
}
