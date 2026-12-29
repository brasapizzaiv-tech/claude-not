// O que as telas de Cotações mostram (dez/2026): em que passo cada uma está, os
// filtros, os prazos e as frases. Sem banco: dá para testar.
import { semAcento } from "./ajudante/acoes/financeiro-core";
import { venceu } from "./cotacao-prazo";
import { hojeSP, somarDias } from "./etiqueta-vencimentos";
import { moedaBR } from "./format";
import { diaCurto } from "./notas-tela";
import type { TomEtiqueta } from "@/components/pecas";

const TZ = "America/Sao_Paulo";
const plural = (n: number, um: string, mais: string) => `${n.toLocaleString("pt-BR")} ${n === 1 ? um : mais}`;

export type CotacaoLinha = {
  id: string;
  nome: string;
  /** Dia da cotação (AAAA-MM-DD). */
  data: string;
  contagem: string | null;
  itens: number;
  fechada: boolean;
  /** "Gerar pedidos" já foi apertado: não dá para gerar de novo. */
  gerada: boolean;
  ate: string | null;
  convidados: number;
  mandados: number;
  responderam: number;
  pedidos: number;
  itensPedidos: number;
  total: number;
};

export type FaseCotacao = "itens" | "esperando" | "escolher" | "feitos" | "parada";
export type FiltroCotacoes = "andamento" | "feitas" | "todas";

/** Depois deste tanto de dias sem pedido nenhum, a cotação não conta mais como "em andamento". */
export const DIAS_PARADA = 30;

/** Pedido adiantado não encerra a cotação: só conta como feita quando gerou todos,
 *  quando foi fechada, quando tudo que ela tinha já foi pedido, ou depois de uma semana. */
export function faseDaCotacao(c: CotacaoLinha, hoje: string, agora = Date.now()): FaseCotacao {
  if (c.pedidos > 0 && (c.gerada || c.fechada || c.itensPedidos >= c.itens || c.data < somarDias(hoje, -7))) return "feitos";
  if (c.data < somarDias(hoje, -DIAS_PARADA)) return "parada";
  if (c.itens === 0 || c.convidados === 0) return "itens";
  return c.fechada || c.responderam >= c.convidados || venceu(c.ate, agora) ? "escolher" : "esperando";
}

export const SELO_FASE: Record<FaseCotacao, { texto: string; tom: TomEtiqueta }> = {
  itens: { texto: "Escolhendo itens", tom: "neutra" },
  esperando: { texto: "Esperando preços", tom: "marca" },
  escolher: { texto: "Escolher os preços", tom: "aviso" },
  feitos: { texto: "Pedidos feitos", tom: "ok" },
  parada: { texto: "Sem pedido", tom: "neutra" },
};

/** Abrir leva direto ao passo em que a cotação está. */
export function caminhoDaFase(id: string, fase: FaseCotacao): string {
  const passo = { itens: "", parada: "", esperando: "/fornecedores", escolher: "/comparar", feitos: "/pedidos" }[fase];
  return `/cotacoes/${id}${passo}`;
}

export function filtrarCotacoes(lista: CotacaoLinha[], filtro: FiltroCotacoes, busca: string, hoje: string, agora = Date.now()): CotacaoLinha[] {
  const q = semAcento(busca);
  return lista.filter((c) => {
    if (q && !semAcento(c.nome).includes(q)) return false;
    const f = faseDaCotacao(c, hoje, agora);
    return filtro === "todas" || (filtro === "feitas" ? f === "feitos" : f !== "feitos" && f !== "parada");
  });
}

/** "hoje, 18h" / "amanhã, 12h30" / "30/12, 12h". */
export function prazoCurto(iso: string, agora = Date.now()): string {
  const d = new Date(iso), dia = d.toLocaleDateString("en-CA", { timeZone: TZ }), hoje = new Date(agora).toLocaleDateString("en-CA", { timeZone: TZ });
  const [h, m] = d.toLocaleTimeString("pt-BR", { timeZone: TZ, hour: "2-digit", minute: "2-digit" }).split(":");
  const hora = `${Number(h)}h${m === "00" ? "" : m}`;
  return `${dia === hoje ? "hoje" : dia === somarDias(hoje, 1) ? "amanhã" : diaCurto(dia, hoje)}, ${hora}`;
}

/** A linha do relógio, embaixo do nome da cotação. */
export function fraseDoPrazo(c: { fechada: boolean; ate: string | null }, agora = Date.now()): string {
  if (c.fechada) return c.ate && venceu(c.ate, agora) ? `Fechada para respostas desde ${prazoCurto(c.ate, agora)}` : "Fechada para respostas";
  return c.ate ? `Aceita preço até ${prazoCurto(c.ate, agora)}` : "Aceita preço sem prazo para fechar";
}

/** Coluna Respostas da lista: a conta em cima e o detalhe embaixo. */
export function respostasDaLista(c: CotacaoLinha, hoje: string, agora = Date.now()): { conta: string | null; detalhe: string } {
  const fase = faseDaCotacao(c, hoje, agora), conta = c.convidados ? `${c.responderam} de ${c.convidados}` : null;
  const pedidos = c.pedidos ? `${plural(c.pedidos, "pedido", "pedidos")}, ${moedaBR(c.total)}` : "";
  if (fase === "feitos") return { conta, detalhe: pedidos };
  if (!conta) return { conta, detalhe: pedidos || "Ninguém convidado" };
  const prazo = c.mandados === 0 && c.responderam === 0 ? "nenhum link mandado" : c.fechada ? "prazo encerrado" : c.ate ? `até ${prazoCurto(c.ate, agora)}` : "sem prazo";
  return { conta, detalhe: pedidos ? `${prazo}, ${pedidos}` : prazo };
}

export type Destaque = { rotulo: string; valor: string; frase: string; botao: string; href: string };

/** O cartão escuro da lista: a cotação em andamento mais nova. */
export function destaqueDaLista(lista: CotacaoLinha[], hoje: string, agora = Date.now()): Destaque | null {
  const c = filtrarCotacoes(lista, "andamento", "", hoje, agora)[0];
  if (!c) return null;
  const fase = faseDaCotacao(c, hoje, agora), href = caminhoDaFase(c.id, fase), faltam = c.convidados - c.responderam;
  if (fase === "itens") return { rotulo: "Escolhendo itens", valor: plural(c.itens, "item", "itens"), frase: `${c.nome}. Falta convidar os fornecedores.`, botao: "Continuar", href };
  if (fase === "escolher") return { rotulo: "Preços para escolher", valor: `${c.responderam} de ${c.convidados}`, frase: `${c.nome}. ${c.responderam === c.convidados ? "Todos responderam." : "O prazo para responder acabou."}`, botao: "Comparar preços", href };
  const naoMandados = c.convidados - c.mandados;
  const falta = faltam === 1 ? "Um fornecedor ainda não respondeu." : `${faltam} fornecedores ainda não responderam.`;
  return {
    rotulo: "Esperando preços", valor: `${c.responderam} de ${c.convidados}`,
    frase: `${falta} ${c.ate ? `Prazo: ${prazoCurto(c.ate, agora)}.` : "Sem prazo para fechar."}`,
    botao: naoMandados >= faltam ? "Mandar os links" : "Lembrar quem falta", href: `${href}?ver=${naoMandados >= faltam ? "mandar" : "semresposta"}`,
  };
}

// ---------- Os quatro passos ----------

export type Etapas = { itens: number; convidados: number; responderam: number; comPreco: number; pedidos: number; gerada: boolean };

export const PASSOS = [["Itens", ""], ["Fornecedores", "/fornecedores"], ["Comparar", "/comparar"], ["Pedidos", "/pedidos"]] as const;

export function fraseDoPasso(e: Etapas, passo: number, faltaEscolher?: number): string {
  if (passo === 0) return e.itens ? plural(e.itens, "escolhido", "escolhidos") : "nenhum ainda";
  if (passo === 1) return e.convidados ? `${e.responderam} de ${e.convidados} ${e.convidados === 1 ? "respondeu" : "responderam"}` : "ninguém convidado";
  if (passo === 2) {
    if (e.gerada) return "tudo escolhido";
    if (faltaEscolher !== undefined) return faltaEscolher ? `falta escolher ${faltaEscolher}` : "tudo escolhido";
    return e.comPreco ? `${e.comPreco} com preço` : "nenhum preço ainda";
  }
  return e.pedidos ? plural(e.pedidos, "gerado", "gerados") : "nenhum ainda";
}

// ---------- Nova cotação ----------

export type OpcaoPrazo = { valor: string; nome: string };

/** Os prazos prontos da janela Nova cotação. "padrao" = o prazo de sempre, que só
 *  começa a contar quando o primeiro link é mandado. */
export function opcoesDePrazo(padraoHoras: number | null, agora = Date.now()): OpcaoPrazo[] {
  const hoje = new Date(agora).toLocaleDateString("en-CA", { timeZone: TZ });
  const em = (dias: number, h: number) => new Date(`${somarDias(hoje, dias)}T${String(h).padStart(2, "0")}:00:00-03:00`).toISOString();
  const prontos = [em(0, 18), em(1, 12), em(1, 18), em(2, 12)].filter((iso) => new Date(iso).getTime() > agora + 30 * 60000);
  const nome = (iso: string) => { const t = prazoCurto(iso, agora); return t[0].toUpperCase() + t.slice(1); };
  return [
    padraoHoras ? { valor: "padrao", nome: `${textoHoras(padraoHoras)} depois de mandar o primeiro link` } : { valor: "", nome: "Sem prazo" },
    ...prontos.map((iso) => ({ valor: iso, nome: nome(iso) })),
    { valor: "outro", nome: "Outro dia e hora" },
  ];
}

export const textoHoras = (h: number) => (h >= 24 && h % 24 === 0 ? plural(h / 24, "dia", "dias") : plural(h, "hora", "horas"));

export function detalheDaContagem(produtos: number, data: string, hoje = hojeSP()): string {
  return `${plural(produtos, "produto", "produtos")}, ${data === hoje ? "de hoje" : data === somarDias(hoje, -1) ? "de ontem" : `do dia ${diaCurto(data, hoje)}`}`;
}

// ---------- Fornecedores ----------

export type SituacaoFornecedor = "fora" | "respondeu" | "semresposta" | "mandar";
export type FiltroConvite = "todos" | "mandar" | "semresposta" | "responderam";

type Convite = { nome: string; convidado: boolean; respondido: boolean; enviado: boolean };

export const situacaoDoConvite = (f: Convite): SituacaoFornecedor => (!f.convidado ? "fora" : f.respondido ? "respondeu" : f.enviado ? "semresposta" : "mandar");

export function filtrarConvites<T extends Convite>(lista: T[], filtro: FiltroConvite, busca: string): T[] {
  const q = semAcento(busca);
  return lista.filter((f) => {
    if (q && !semAcento(f.nome).includes(q)) return false;
    const s = situacaoDoConvite(f);
    return filtro === "todos" || (filtro === "responderam" ? s === "respondeu" : s === filtro);
  });
}

export function resumoDosConvites(lista: Convite[]): { valor: string; frase: string } {
  const conv = lista.filter((f) => f.convidado), n = (s: SituacaoFornecedor) => conv.filter((f) => situacaoDoConvite(f) === s).length;
  const resp = n("respondeu"), falta = n("semresposta"), mandar = n("mandar");
  if (!conv.length) return { valor: "0", frase: "Convide os fornecedores para começar." };
  const partes = [falta && plural(falta, "resposta", "respostas"), mandar && `${plural(mandar, "link", "links")} para mandar`].filter(Boolean).join(" e ");
  return { valor: `${resp} de ${conv.length}`, frase: partes ? `${falta + mandar === 1 ? "Falta" : "Faltam"} ${partes}.` : "Todos os convidados responderam." };
}

export const MSG_PADRAO_ANTIGA = "Olá! Segue o link para você nos passar os preços da nossa cotação ({itens} itens): {link}";
export const MSG_PADRAO = "Olá {nome}! Aqui é da {empresa}. Segue o link para você nos passar os preços da nossa cotação ({itens} itens): {link}";

type DadosMsg = { itens: number; nome: string; empresa: string; link: string; prazo: string };

/** A mensagem do WhatsApp com os campos trocados. O prazo, se o texto não usa {prazo}, vai no fim. */
export function textoDoConvite(modelo: string, d: DadosMsg): string {
  const base = modelo.replaceAll("{itens}", String(d.itens)).replaceAll("{nome}", d.nome).replaceAll("{empresa}", d.empresa).replaceAll("{link}", d.link);
  if (modelo.includes("{prazo}")) return base.replaceAll("{prazo}", d.prazo);
  return d.prazo ? `${base}\nPode responder até ${d.prazo}.` : base;
}

export const textoDoLembrete = (d: DadosMsg) =>
  `Olá ${d.nome}! Aqui é da ${d.empresa}. Passando para lembrar da nossa cotação: ainda falta o seu preço.${d.prazo ? ` Dá para responder até ${d.prazo}.` : ""} O link é este: ${d.link}`;

// ---------- Itens ----------

/** Consumo e duração: sem casa depois da vírgula a partir de 10. */
export function numConsumo(v: number): string {
  return (v >= 10 ? Math.round(v) : Math.round(v * 10) / 10).toLocaleString("pt-BR");
}

// ---------- Comparar ----------

/** "R$ 24,30 menos" / "R$ 70,40 mais" que na última compra (o total do item). */
export function diferencaDaUltima(total: number, qtd: number, ultima: number | null): { texto: string; tom: "ok" | "urgente" | "igual" } | null {
  if (ultima == null || ultima <= 0 || qtd <= 0) return null;
  const dif = Math.round((total - ultima * qtd) * 100) / 100;
  if (Math.abs(total / qtd - ultima) / ultima < 0.005) return { texto: "igual à última", tom: "igual" };
  return { texto: `${moedaBR(Math.abs(dif))} ${dif > 0 ? "mais" : "menos"}`, tom: dif > 0 ? "urgente" : "ok" };
}

export const pctBR = (v: number) => `${v > 0 ? "+" : ""}${(v * 100).toLocaleString("pt-BR", { maximumFractionDigits: v !== 0 && Math.abs(v) < 0.1 ? 1 : 0 })}%`;
