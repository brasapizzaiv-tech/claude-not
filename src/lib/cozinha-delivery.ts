// Pedidos do delivery no tablet da cozinha (KDS, pedido do Rafael 27/11/2026).
// Sem dependência de servidor: o tablet usa pra desenhar o cartão.
//
// O que a cozinha vê: o pedido que JÁ foi pra cozinha (aceito e impresso, ou
// em preparo), com os itens do jeito que saem no papel, e um botão "Pronto".
// O agendado que ainda não foi liberado (almoço 10:30, noite 18:00) aparece à
// parte, como "mais tarde", pra cozinha saber o que vem.
import { ehLinhaDeBorda, linhasComSabores } from "@/lib/sabores-linhas";

export type PedidoCozinha = {
  id: string;
  numero: number | null;
  nome: string;
  tipo: "entrega" | "retirada";
  status: "aceito" | "em_preparo" | "pronto";
  /** Já está na cozinha (impresso). Falso = agendado guardado pra mais tarde. */
  naCozinha: boolean;
  agendado_para: string | null;
  previsao_em: string | null;
  /** Desde quando está na cozinha (preparo, aceite ou criação). */
  desde: string;
  pronto_em: string | null;
  observacao: string | null;
  /** O cliente (WhatsApp da retirada) ou o iFood já recebeu o "pronto". */
  avisado: boolean;
  itens: { qtd: number; descricao: string }[];
};

/** O pronto fica um pouco em "Prontos" (pra dar pra voltar o toque errado). */
export const DELIVERY_PRONTO_SOME_SEG = 120;
/** A barra "Desfazer" depois de cada Pronto (10 s combinados com o Rafael, 26/12/2026). */
export const DESFAZER_SEG = 10;
/** Quanto o servidor segura o WhatsApp do cliente e o aviso ao iFood depois do
 *  Pronto do tablet: a barra mais 2 s, pro "Desfazer" do último segundo chegar antes. */
export const SEGURA_AVISO_SEG = DESFAZER_SEG + 2;
/** Na cozinha há mais que isso sem previsão: o cartão avisa. */
export const DELIVERY_ALERTA_MIN = 35;

export type LinhaItem =
  | { tipo: "etapa"; texto: string }
  | { tipo: "escolha"; texto: string }
  | { tipo: "sabor"; texto: string }
  | { tipo: "borda"; texto: string }
  | { tipo: "obs"; texto: string };

/** Quebra a descrição do item (a mesma da comanda impressa) em partes:
 *  1ª linha = nome; "» Título" = etapa do combo; "- escolha"; "Obs: ...".
 *  Tira o preço das escolhas ("Pudim (+4)") — na cozinha não interessa. */
export function partesDoItem(descricao: string): { nome: string; sabores: string | null; linhas: LinhaItem[] } {
  // Sabores já vêm um por linha ("  • A"), como no papel.
  const [primeira = "", ...resto] = linhasComSabores(descricao);
  const semPreco = (s: string) => s.replace(/\s*\(\+\s*R?\$?\s*[\d.,]+\)\s*$/, "").trim();
  // Pizza avulsa vem numa linha só: "Pizza Grande 35cm — A / B / C".
  let nome = primeira.trim();
  let sabores: string | null = null;
  const traco = nome.indexOf(" — ");
  if (traco > 0) { sabores = nome.slice(traco + 3).trim(); nome = nome.slice(0, traco).trim(); }
  const linhas: LinhaItem[] = [];
  for (const bruta of resto) {
    const l = bruta.trim();
    if (!l) continue;
    if (l.startsWith("•")) linhas.push({ tipo: "sabor", texto: l.replace(/^•\s*/, "") });
    else if (ehLinhaDeBorda(l)) linhas.push({ tipo: "borda", texto: l.replace(/^»\s*/, "") });
    else if (l.startsWith("»")) linhas.push({ tipo: "etapa", texto: l.replace(/^»\s*/, "") });
    else if (/^(obs|📝)/i.test(l)) linhas.push({ tipo: "obs", texto: l.replace(/^(📝\s*)?obs\.?:?\s*/i, "") });
    else linhas.push({ tipo: "escolha", texto: semPreco(l.replace(/^[-•]\s*/, "")) });
  }
  return { nome, sabores, linhas };
}

/** O que mostrar: na cozinha (quem entrou primeiro em cima), os prontos dos
 *  últimos 2 min (o mais novo em cima) e, à parte, os agendados.
 *  Agendados liberados juntos (10:30, 18:00) entram no mesmo minuto: entre eles
 *  vale a hora combinada, e depois o número. */
export function separarDelivery(pedidos: PedidoCozinha[], agora = Date.now()) {
  const minuto = (p: PedidoCozinha) => Math.floor(Date.parse(p.desde) / 60000);
  const alvo = (p: PedidoCozinha) => Date.parse(horaAlvo(p) ?? "") || Infinity;
  const comparar = (a: number, b: number) => (a === b ? 0 : a - b);
  const maisAntigo = (a: PedidoCozinha, b: PedidoCozinha) =>
    minuto(a) - minuto(b) || comparar(alvo(a), alvo(b)) || comparar(a.numero ?? Infinity, b.numero ?? Infinity);
  return {
    cozinha: pedidos.filter((p) => p.naCozinha && p.status !== "pronto").sort(maisAntigo),
    prontos: pedidos
      .filter((p) => p.status === "pronto" && !!p.pronto_em && agora - Date.parse(p.pronto_em) < DELIVERY_PRONTO_SOME_SEG * 1000)
      .sort((a, b) => Date.parse(b.pronto_em!) - Date.parse(a.pronto_em!)),
    depois: pedidos
      .filter((p) => !p.naCozinha && p.status !== "pronto")
      .sort((a, b) => (a.agendado_para ?? "").localeCompare(b.agendado_para ?? "")),
  };
}

/** Hora marcada (agendado) ou a previsão; e se já passou. */
export function horaAlvo(p: PedidoCozinha): string | null {
  return p.agendado_para ?? p.previsao_em ?? null;
}
