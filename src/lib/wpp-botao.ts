// Campanha com botão de resposta (migration 0357): o toque do cliente abre a
// janela de 24 h da Meta e o sistema responde em texto livre (cupom + link) e
// manda um lembrete antes de a janela fechar. Aqui só as regras, sem servidor:
// servem nas telas, no motor e nos testes.

/** Mensagem de teste da conversa: fica em wpp_envios com este "gatilho" e a campanha no começo do ref. */
export const GATILHO_TESTE = "teste_campanha";
/** A Meta aceita até 25 letras no botão de resposta. */
export const BOTAO_MAX = 25;
/** Texto livre só sai até 24 h depois da última mensagem do cliente (folga de meia hora). */
export const JANELA_TEXTO_H = 23.5;
/** Depois disso a rotina nem olha mais o toque (a janela já fechou faz tempo). */
export const LEMBRETE_LIMITE_H = 48;

export const SUGESTAO_BOTAO = "Quero meu cupom";
export const SUGESTAO_MODELO = "Oi {{1}}, faz tempo que você não pede com a gente! Separamos um cupom de desconto pra você. Quer receber?";

export const sugestaoResposta = (temCupom: boolean) => temCupom
  ? "Oi {nome}! Aqui está o seu cupom: *{cupom}*\nPedindo por este link ele já entra sozinho:\n{link}"
  : "Oi {nome}! O nosso cardápio está aqui:\n{link}";
export const sugestaoLembrete = (temCupom: boolean) => temCupom
  ? "Oi {nome}, o seu cupom *{cupom}* continua esperando. É só pedir por aqui:\n{link}"
  : "Oi {nome}, ainda dá tempo de pedir hoje:\n{link}";
/** O cliente tocou, mas o cupom da campanha já venceu ou esgotou. */
export const RESPOSTA_CUPOM_ENCERRADO = "Oi {nome}! O cupom {cupom} já encerrou, mas o nosso cardápio está aqui:\n{link}";

export type DadosTexto = { nome: string | null; cupom: string | null; link: string };

const primeiroNome = (nome: string | null | undefined) => {
  const n = String(nome ?? "").trim().split(/\s+/)[0] || "";
  return n ? n.charAt(0).toUpperCase() + n.slice(1).toLowerCase() : "";
};

/** Troca {nome}, {cupom} e {link}. Sem nome, some o "{nome}" e a vírgula/espaço que sobrou. */
export function textoDoBotao(modelo: string, d: DadosTexto): string {
  const nome = primeiroNome(d.nome);
  let t = modelo;
  if (!nome) t = t.replace(/[ ,]*\{nome\}/gi, "");
  return t
    .replace(/\{nome\}/gi, nome)
    .replace(/\{cupom\}/gi, d.cupom || "")
    .replace(/\{link\}/gi, d.link)
    .replace(/[ \t]+\n/g, "\n")
    .trim()
    .slice(0, 4000);
}

/** O texto usa {cupom} mas a campanha não tem cupom: sairia um buraco. */
export const usaCupomSemCupom = (texto: string | null | undefined, cupom: string | null | undefined) =>
  /\{cupom\}/i.test(texto ?? "") && !cupom;

export type CupomSituacao = { ativo: boolean; validade: string | null; max_usos: number | null; usos: number } | null;
/** O cupom ainda pode ser usado hoje? (hoje = "AAAA-MM-DD" em São Paulo) */
export function cupomValendo(c: CupomSituacao, hoje: string): boolean {
  if (!c || !c.ativo) return false;
  if (c.validade != null && c.validade < hoje) return false;
  if (c.max_usos != null && c.usos >= c.max_usos) return false;
  return true;
}

/**
 * Hora do lembrete? Só depois de `horas` do toque, e só enquanto a janela de
 * texto livre está aberta (conta da ÚLTIMA mensagem do cliente, que pode ser
 * depois do toque).
 */
export function horaDoLembrete(a: { tocouEm: string; ultimaMensagemEm: string | null; horas: number; agora: number }): "cedo" | "agora" | "fechou" {
  const toque = Date.parse(a.tocouEm);
  const ultima = Math.max(toque, a.ultimaMensagemEm ? Date.parse(a.ultimaMensagemEm) : 0);
  if (a.agora >= ultima + JANELA_TEXTO_H * 3600000) return "fechou";
  if (a.agora < toque + a.horas * 3600000) return "cedo";
  return "agora";
}

/** Horas do lembrete digitadas na tela: inteiro de 1 a 23 (padrão 20). */
export function horasLembrete(v: unknown): number {
  const n = Math.round(Number(v));
  return Number.isFinite(n) && n >= 1 && n <= 23 ? n : 20;
}

/** Pedidos pra sair da lista (texto digitado ou o botão "Parar promoções" da Meta). */
export const SAIR = /^(sair|parar|pare|stop|cancelar|descadastrar|nao quero|não quero|parar promo(c|ç)(o|õ)es|stop promotions)[.!]*$/i;
export const pedeSair = (texto: string | null | undefined) => SAIR.test(String(texto ?? "").trim().normalize("NFC"));
/** Os botões do modelo que pedem resposta (o de sair da lista não conta). */
export const botoesDeResposta = (botoes: string[] | null | undefined) => (botoes ?? []).filter((b) => b.trim() && !pedeSair(b));

/** Botão do modelo: até 25 letras, sem quebra de linha. */
export const limparBotao = (v: string | null | undefined) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, BOTAO_MAX);
