// O que as telas da Conferência mostram (dez/2026): situação de cada pedido, os
// filtros, as entregas esperadas e a frase de cada diferença. Sem banco: dá para
// testar. A conta das divergências continua em conferencia-core.ts.
import { semAcento } from "./ajudante/acoes/financeiro-core";
import type { Divergencia, ResumoDivergencias, TipoDivergencia } from "./conferencia-core";
import { somarDias } from "./etiqueta-vencimentos";
import { moedaBR } from "./format";
import { diaCurto, horaCurta } from "./notas-tela";

/** A lista abre com os pedidos deste tanto de dias; os mais antigos vêm no botão. */
export const DIAS_NA_CONFERENCIA = 60;

export type PedidoLinha = {
  id: string;
  fornecedor: string;
  /** Dia do pedido (AAAA-MM-DD). */
  data: string;
  status: string;
  total: number;
  equipeEm: string | null;
  equipePor: string | null;
  conferidoEm: string | null;
  naoVeio: boolean;
  /** O escritório encerrou o aviso de entrega: ninguém mais é cobrado. */
  encerrado: boolean;
  /** Quando deve chegar; só para quem ainda está sendo esperado. */
  entrega: string | null;
  nota: string | null;
  temNota: boolean;
  difs: Pick<ResumoDivergencias, "n" | "valor_a_mais"> & { faltou: boolean };
};

export type FiltroConferencia = "conferir" | "diferenca" | "semnota" | "todos";

const diaSP = (iso: string) => new Date(iso).toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
export const qtdBR = (n: number) => n.toLocaleString("pt-BR", { maximumFractionDigits: 3 });

export const jaConferido = (p: Pick<PedidoLinha, "equipeEm" | "status">) => !!p.equipeEm || p.status === "conferido";
export const paraConferir = (p: Pick<PedidoLinha, "equipeEm" | "status" | "encerrado">) => !jaConferido(p) && !p.encerrado;

export function filtrarPedidos(lista: PedidoLinha[], filtro: FiltroConferencia, busca: string): PedidoLinha[] {
  const q = semAcento(busca);
  return lista.filter((p) => (!q || semAcento(p.fornecedor).includes(q)) && (
    filtro === "todos" ? true : filtro === "conferir" ? paraConferir(p) : filtro === "diferenca" ? p.difs.n > 0 : jaConferido(p) && !p.temNota
  ));
}

/** "hoje" · "amanhã" · "ontem" · "26/12". */
export function diaPerto(dia: string, hoje: string): string {
  if (dia === hoje) return "hoje";
  if (dia === somarDias(hoje, 1)) return "amanhã";
  if (dia === somarDias(hoje, -1)) return "ontem";
  return diaCurto(dia, hoje);
}

/** A linha embaixo do nome do fornecedor. */
export function fraseDoPedido(p: PedidoLinha, hoje: string): string {
  const de = `Pedido de ${diaCurto(p.data, hoje)}.`;
  if (p.equipeEm) return `${de} Conferido por ${p.equipePor ?? "alguém da equipe"}, ${diaCurto(diaSP(p.equipeEm), hoje)} às ${horaCurta(p.equipeEm)}`;
  if (p.status === "conferido") return `${de} Conferido no escritório${p.conferidoEm ? `, ${diaCurto(diaSP(p.conferidoEm), hoje)}` : ""}`;
  if (p.encerrado) return `${de} Aviso de entrega encerrado`;
  if (p.naoVeio) return `${de} A equipe avisou que não veio`;
  if (p.status === "recebido") return `${de} Começado no escritório, falta confirmar`;
  if (!p.entrega) return `${de} Esperando a entrega`;
  return `${de} ${p.entrega > hoje ? "Chega" : "Era para chegar"} ${diaPerto(p.entrega, hoje)}`;
}

export type Selo = { texto: string; tom: "marca" | "urgente" | "ok" | "neutra" };
/** Diferença pequena perto do pedido (menos de 2%) fica em pêssego; daí para cima, vermelho. */
export function seloDoPedido(p: PedidoLinha): Selo {
  if (!jaConferido(p)) {
    if (p.encerrado) return { texto: "Encerrado", tom: "neutra" };
    return p.naoVeio ? { texto: "Não veio", tom: "urgente" } : { texto: "Falta conferir", tom: "marca" };
  }
  const { n, valor_a_mais: v, faltou } = p.difs;
  if (n === 0) return { texto: "Tudo certo", tom: "ok" };
  if (v > 0) return { texto: `${moedaBR(v)} a mais`, tom: v >= p.total * 0.02 ? "urgente" : "marca" };
  return faltou ? { texto: "Faltou item", tom: "urgente" } : { texto: n === 1 ? "Uma diferença" : `${n} diferenças`, tom: "marca" };
}

/** As entregas em aberto, da mais atrasada para a mais longe (até 7 dias na frente). */
export function entregasEsperadas(lista: PedidoLinha[], hoje: string): { id: string; fornecedor: string; quando: string; atrasada: boolean }[] {
  const ate = somarDias(hoje, 7);
  return lista.filter((p) => paraConferir(p) && p.entrega && p.entrega <= ate).sort((a, b) => a.entrega!.localeCompare(b.entrega!) || a.fornecedor.localeCompare(b.fornecedor)).map((p) => ({
    id: p.id, fornecedor: p.fornecedor, atrasada: p.naoVeio || p.entrega! < hoje,
    quando: `${p.naoVeio ? "não veio " : p.entrega! < hoje ? "era para " : ""}${diaPerto(p.entrega!, hoje)}`,
  }));
}

/** O mês do quadro escuro: quanto foi cobrado a mais, em quantos pedidos e fornecedores. */
export function cobradoNoMes(lista: Pick<PedidoLinha, "data" | "fornecedor" | "difs">[], mes: string): { total: number; texto: string } {
  const com = lista.filter((p) => p.data.startsWith(mes) && p.difs.valor_a_mais > 0);
  const forn = new Set(com.map((p) => p.fornecedor)).size;
  return {
    total: Math.round(com.reduce((s, p) => s + p.difs.valor_a_mais, 0) * 100) / 100,
    texto: com.length === 0 ? "Nenhum pedido cobrado a mais." : `Em ${com.length} ${com.length === 1 ? "pedido" : "pedidos"} de ${forn} ${forn === 1 ? "fornecedor" : "fornecedores"}.`,
  };
}

/** "dezembro" · "dezembro de 2025" quando não é o ano de hoje. */
export function nomeDoMes(mes: string, hoje: string): string {
  const nome = new Date(`${mes}-15T12:00:00Z`).toLocaleDateString("pt-BR", { month: "long", timeZone: "UTC" });
  return mes.slice(0, 4) === hoje.slice(0, 4) ? nome : `${nome} de ${mes.slice(0, 4)}`;
}

// ---------- Uma diferença ----------
export const NOME_CURTO: Record<TipoDivergencia, string> = {
  faltou: "não veio",
  qtd_recebida: "quantidade diferente",
  cobrado_nao_recebido: "cobrado e não chegou",
  preco_nota_acima: "preço da nota acima",
  preco_nota_abaixo: "preço da nota abaixo",
  qtd_nota: "quantidade da nota diferente",
  nota_sem_pedido: "na nota, fora do pedido",
  unidade_diferente: "nota em outra unidade",
  veio_a_mais: "veio sem ter sido pedido",
};
export const GRAVES = new Set<TipoDivergencia>(["faltou", "cobrado_nao_recebido", "preco_nota_acima", "nota_sem_pedido"]);

/** Os números da diferença: "pedido 5, chegou 4". */
export function numerosDaDiferenca(d: Divergencia): string {
  const q = (n: number | null | undefined) => (n == null ? "sem contagem" : qtdBR(Number(n)));
  const m = (n: number | null | undefined) => (n == null ? "sem preço" : moedaBR(n));
  switch (d.tipo) {
    case "faltou":
    case "qtd_recebida": return `pedido ${q(d.pedido)}, chegou ${q(d.recebido)}`;
    case "cobrado_nao_recebido": return `nota ${q(d.nota)}, chegou ${q(d.recebido)}`;
    case "preco_nota_acima":
    case "preco_nota_abaixo": return `cotado ${m(d.preco_cotado)}, nota ${m(d.preco_nota)}`;
    case "qtd_nota": return `pedido ${q(d.pedido)}, nota ${q(d.nota)}`;
    case "nota_sem_pedido": return `${q(d.nota)} × ${m(d.preco_nota)}`;
    case "unidade_diferente": return `cotado ${m(d.preco_cotado)}, nota ${m(d.preco_nota)}: parece caixa de ${q(d.recebido)}. Diga na nota quanto vem em cada uma`;
    case "veio_a_mais": return `chegou ${q(d.recebido)}`;
  }
}

/** O que aparece embaixo do produto enquanto a pessoa confere, já com o que ela digitou. */
export function avisosDoItem(i: { qtd: number; chegou: number; cotado: number | null; notaQtd: number | null; notaPreco: number | null; unidade: string; equipe: number | null }): { texto: string; ruim: boolean }[] {
  const un = i.unidade || "un", r3 = (n: number) => Math.round(n * 1000) / 1000, r2 = (n: number) => Math.round(n * 100) / 100;
  const out: { texto: string; ruim: boolean }[] = [];
  const falta = r3(i.qtd - i.chegou);
  const outraUnidade = i.notaPreco !== null && !!i.cotado && i.cotado > 0 && i.notaPreco / i.cotado >= 1.5;
  const cobrado = !outraUnidade && i.notaQtd !== null && i.notaQtd > i.chegou + 0.0005 ? r2((i.notaQtd - i.chegou) * (i.notaPreco ?? 0)) : 0;
  if (i.qtd === 0) out.push({ texto: "Não estava no pedido", ruim: false });
  else if (falta > 0) out.push({ texto: `${i.chegou === 0 ? "Não veio" : `Faltou ${qtdBR(falta)} ${un}`}${cobrado > 0 ? ` e foi cobrado: ${moedaBR(cobrado)}` : ""}`, ruim: true });
  else if (falta < 0) out.push({ texto: `Veio ${qtdBR(-falta)} ${un} a mais`, ruim: false });
  if (cobrado > 0 && !(i.qtd > 0 && falta > 0)) out.push({ texto: `A nota cobra ${qtdBR(r3(i.notaQtd! - i.chegou))} ${un} que não chegou: ${moedaBR(cobrado)}`, ruim: true });
  if (outraUnidade) out.push({ texto: `A nota parece vir em caixa de ${Math.round(i.notaPreco! / i.cotado!)}: diga na nota quanto vem em cada uma`, ruim: false });
  else if (i.notaPreco !== null && i.cotado !== null) {
    const dif = r2((i.notaPreco - i.cotado) * (i.notaQtd ?? 0));
    if (i.notaPreco > i.cotado + 0.004) out.push({ texto: `Preço da nota acima: ${moedaBR(dif)} a mais`, ruim: true });
    else if (i.notaPreco < i.cotado - 0.004) out.push({ texto: `Preço da nota abaixo: ${moedaBR(-dif)} a menos`, ruim: false });
  }
  if (!outraUnidade && i.notaQtd !== null && i.qtd > 0 && r3(i.notaQtd) !== r3(i.qtd) && r3(i.notaQtd) !== r3(i.chegou)) out.push({ texto: `Na nota: ${qtdBR(i.notaQtd)} ${un}`, ruim: false });
  if (i.equipe !== null && r3(i.equipe) !== r3(i.chegou)) out.push({ texto: `A equipe contou ${qtdBR(i.equipe)} ${un}`, ruim: false });
  return out;
}

// ---------- Divergências do período ----------
export type PedidoComDiferenca = {
  id: string;
  data: string;
  fornecedorId: string | null;
  fornecedor: string;
  por: string | null;
  temNota: boolean;
  aMais: number;
  itens: Divergencia[];
};
export type FornecedorComDiferenca = { id: string; nome: string; pedidos: PedidoComDiferenca[]; diferencas: number; aMais: number; maisComum: string };

export function porFornecedor(pedidos: PedidoComDiferenca[]): FornecedorComDiferenca[] {
  const mapa = new Map<string, PedidoComDiferenca[]>();
  for (const p of pedidos) mapa.set(p.fornecedorId ?? "?", [...(mapa.get(p.fornecedorId ?? "?") ?? []), p]);
  return [...mapa.entries()].map(([id, ps]) => {
    const vezes = new Map<TipoDivergencia, number>();
    for (const d of ps.flatMap((p) => p.itens)) vezes.set(d.tipo, (vezes.get(d.tipo) ?? 0) + 1);
    const top = [...vezes.entries()].sort((a, b) => b[1] - a[1])[0];
    return { id, nome: ps[0].fornecedor, pedidos: ps, diferencas: ps.reduce((s, p) => s + p.itens.length, 0), aMais: Math.round(ps.reduce((s, p) => s + p.aMais, 0) * 100) / 100, maisComum: top ? NOME_CURTO[top[0]] : "" };
  }).sort((a, b) => b.aMais - a.aMais || b.diferencas - a.diferencas || a.nome.localeCompare(b.nome));
}

/** "3 de preço acima e 4 de quantidade ou falta." */
export function resumoDosTipos(pedidos: PedidoComDiferenca[]): string {
  const todos = pedidos.flatMap((p) => p.itens), preco = todos.filter((d) => d.tipo === "preco_nota_acima").length, qtd = todos.filter((d) => d.tipo === "faltou" || d.tipo === "qtd_recebida").length;
  const partes = [preco > 0 ? `${preco} de preço acima` : "", qtd > 0 ? `${qtd} de quantidade ou falta` : ""].filter(Boolean);
  return partes.length ? `${partes.join(" e ")}.` : "";
}

/** Os últimos meses para escolher, do atual para trás. */
export function ultimosMeses(hoje: string, quantos = 12): { mes: string; de: string; ate: string }[] {
  const [a, m] = hoje.split("-").map(Number);
  return Array.from({ length: quantos }, (_, i) => {
    const mes = new Date(Date.UTC(a, m - 1 - i, 1)).toISOString().slice(0, 7), fim = new Date(Date.UTC(a, m - i, 0)).toISOString().slice(0, 10);
    return { mes, de: `${mes}-01`, ate: fim };
  });
}
