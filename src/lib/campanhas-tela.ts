// Frases e contas das telas de Campanhas e Gatilhos (Delivery, dez/2026). Puro, sem
// banco (teste em scripts/campanhas-tela.test.mjs). Quem manda as mensagens é o motor.
import { moedaBR } from "./format";
import { GUARDADA_TETO, PUBLICOS, type TipoPublico } from "./whatsapp-catalogo";

export type Tom = "marca" | "ok" | "urgente" | "aviso" | "info" | "neutra";
export type PublicoCampanha = { tipo?: string; dias?: number | null; min?: number | null };

export const SITUACAO_CAMPANHA: Record<string, { nome: string; tom: Tom }> = {
  rascunho: { nome: "Rascunho", tom: "neutra" },
  agendada: { nome: "Agendada", tom: "info" },
  enviando: { nome: "Enviando", tom: "ok" },
  pausada: { nome: "Pausada", tom: "urgente" },
  concluida: { nome: "Terminou", tom: "neutra" },
  cancelada: { nome: "Cancelada", tom: "neutra" },
};
export const situacaoDaCampanha = (s: string) => SITUACAO_CAMPANHA[s] ?? { nome: s, tom: "neutra" as Tom };

export function publicoEmTexto(p: PublicoCampanha | null | undefined): string {
  const nome = PUBLICOS[(p?.tipo ?? "todos") as TipoPublico];
  if (!nome) return "Público que não existe mais";
  return nome.replace("X dias", `${p?.dias ?? "X"} dias`).replace("X vezes", `${p?.min ?? "X"} vezes`);
}

const DIAS = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
/** [1,2,3,4,5,6] → "seg a sáb"; [1,3] → "seg e qua". A semana começa na segunda. */
export function diasEmTexto(dias: number[] | null | undefined): string {
  const l = [...new Set(dias ?? [])].filter((d) => d >= 0 && d <= 6).map((d) => (d + 6) % 7).sort((a, b) => a - b);
  const nome = (i: number) => DIAS[(i + 1) % 7];
  if (!l.length) return "nenhum dia";
  if (l.length === 7) return "todos os dias";
  if (l.length > 2 && l[l.length - 1] - l[0] === l.length - 1) return `${nome(l[0])} a ${nome(l[l.length - 1])}`;
  return l.length === 1 ? nome(l[0]) : `${l.slice(0, -1).map(nome).join(", ")} e ${nome(l[l.length - 1])}`;
}

/** "10:00:00" → "10h"; "10:30" → "10h30". */
export function horaCurta(h: string | null | undefined): string {
  const [a, b] = String(h ?? "").split(":");
  return a ? `${Number(a)}h${b && b !== "00" ? b : ""}` : "";
}
export const faixaDeHora = (ini: string | null | undefined, fim: string | null | undefined) => `${horaCurta(ini)} às ${horaCurta(fim)}`;

/** "18/12, 10h02", no horário de Brasília. */
export function quando(iso: string | null | undefined): string {
  if (!iso) return "";
  const p = Object.fromEntries(new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date(iso)).map((x) => [x.type, x.value]));
  return `${p.day}/${p.month}, ${Number(p.hour)}h${p.minute === "00" ? "" : p.minute}`;
}

/** Quanto voltou para cada real gasto na Meta; null quando não dá para saber. */
export const voltou = (porReal: number | null | undefined) => (porReal == null ? null : moedaBR(porReal));
export const porcento = (parte: number, todo: number) => (todo > 0 ? `${Math.round((parte / todo) * 100)}%` : "");
export const plural = (n: number, um: string, varios: string) => `${n.toLocaleString("pt-BR")} ${n === 1 ? um : varios}`;

export type EnvioTela = { status: string; erro: string | null };
/** A etiqueta de cada mensagem: comprou, leu, não chegou... */
export function situacaoDoEnvio(e: EnvioTela, valorDaCompra: number | null): { nome: string; tom: Tom } {
  if (valorDaCompra != null) return { nome: `Comprou ${moedaBR(valorDaCompra)}`, tom: "ok" };
  if (e.status === "pulada") return { nome: e.erro === GUARDADA_TETO ? "Ficou fora do limite" : "Não enviada", tom: "neutra" };
  const nomes: Record<string, [string, Tom]> = { fila: ["Na fila", "neutra"], enviada: ["Enviada", "neutra"], entregue: ["Entregue", "neutra"], lida: ["Leu", "neutra"], falha: ["Não chegou", "urgente"] };
  const [nome, tom] = nomes[e.status] ?? [e.status, "neutra"];
  return { nome, tom };
}

/** Quantas mensagens saem de verdade e em quantos dias, pelo limite de cada dia. */
export function previsao(clientes: number | null, teto: number | null, limiteDia: number, preco: number | null) {
  if (clientes == null) return null;
  const saem = teto != null ? Math.min(clientes, teto) : clientes;
  return { saem, dias: limiteDia > 0 ? Math.ceil(saem / limiteDia) : 1, custo: preco != null && preco > 0 ? Math.round(saem * preco * 100) / 100 : null };
}

export const PASSOS = ["Para quem", "Mensagem", "Quando e limite", "Revisar"] as const;
export type RascunhoCampanha = {
  nome: string; tipo: TipoPublico; dias: string; min: string;
  modelo: string; pedeImagem: boolean; imagemUrl: string | null;
  /** O texto da resposta ou do lembrete usa {cupom} e a campanha não tem cupom. */
  cupomFaltando: boolean;
  /** Horas até o lembrete, ou null quando não há lembrete. */
  horasLembrete: string | null;
  diasSemana: number[]; horaIni: string; horaFim: string; teto: string;
};
const inteiro = (v: string) => (/^\d+$/.test(v.trim()) ? Number(v) : NaN);
/** O que falta para passar de um passo (null = pode seguir). */
export function faltaNoPasso(passo: number, r: RascunhoCampanha): string | null {
  if (passo === 0) {
    if (r.nome.trim().length < 2) return "Dê um nome para a campanha.";
    if ((r.tipo === "recentes" || r.tipo === "inativos") && !(inteiro(r.dias) > 0)) return "Digite quantos dias.";
    if (r.tipo === "frequentes" && !(inteiro(r.min) > 0)) return "Digite quantas compras.";
  }
  if (passo === 1) {
    if (!r.modelo) return "Escolha o modelo da mensagem.";
    if (r.pedeImagem && !r.imagemUrl) return "Escolha a imagem que vai no topo da mensagem.";
    if (r.cupomFaltando) return "O texto usa {cupom}, mas a campanha está sem cupom.";
    if (r.horasLembrete != null && !(inteiro(r.horasLembrete) >= 1 && inteiro(r.horasLembrete) <= 23)) return "O lembrete precisa sair entre 1 e 23 horas depois.";
  }
  if (passo === 2) {
    if (!r.diasSemana.length) return "Escolha pelo menos um dia da semana.";
    if (!r.horaIni || !r.horaFim) return "Confira o horário.";
    if (r.teto.trim() !== "" && !(inteiro(r.teto) > 0)) return "O limite precisa ser maior que zero. Em branco, vai para todos.";
  }
  return null;
}
