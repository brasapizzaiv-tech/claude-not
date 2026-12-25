// Quadro de pedidos do rodízio: tipos e regras compartilhadas entre o app do
// garçom, a TV da cozinha e o tablet. Sem dependência de servidor (roda no
// navegador também).

export type StatusRodizio = "pendente" | "forno" | "pronto" | "cancelado";
export type FracaoRodizio = "inteira" | "meia" | "quarto";
// "massa" (12/12/2026): porção pequena de massa com molho, pedida pela folha da
// mesa. Entra no mesmo quadro das pizzas; o nome da massa vai em "sabor".
export type TipoSabor = "salgada" | "doce" | "massa";

export type PedidoRodizio = {
  id: string;
  mesa: number;
  sabor: string;
  tipo: TipoSabor;
  /** Só na massa: o molho escolhido. */
  molho?: string | null;
  fracao: FracaoRodizio;
  quantidade: number;
  observacao: string | null;
  status: StatusRodizio;
  criado_em: string;
  forno_em: string | null;
  pronto_em: string | null;
  garcom: string | null;
};

// 46 mesas, mas a numeração pula o 13 (ver src/lib/mesas.ts): vai até a 47.
export const MESAS_MAX = 47;
export const MESAS_PULADAS: readonly number[] = [13];
export const mesaExiste = (n: number) => Number.isInteger(n) && n >= 1 && n <= MESAS_MAX && !MESAS_PULADAS.includes(n);
export const ESPERA_ALERTA_MIN = 8;      // pendente há mais que isso fica vermelho
export const PRONTO_SOME_SEG = 90;       // "pronto" some da TV depois disso
export const PEDIDO_ABERTO_MAX_H = 10;   // aberto há mais que isso sai das TVs
export const VIRADA_DIA_H = 5;           // às 5h (Brasília) o que ficou da noite sai das TVs
export const CARDS_POR_COLUNA = 7;       // cabe na TV sem rolar (cartão medido em vh)

export const FRACAO_ROTULO: Record<FracaoRodizio, string> = {
  inteira: "INTEIRA",
  meia: "MEIA",
  quarto: "1/4",
};

// Cores por status, assentadas no grafite da marca (o fundo da TV deixou de
// ser preto puro). O status se lê de três jeitos ao mesmo tempo — a tarja
// grossa da esquerda, o tom do cartão e a palavra escrita — porque na cozinha
// a TV é vista de longe e de lado.
export const STATUS_COR: Record<StatusRodizio, { fundo: string; borda: string; texto: string; rotulo: string }> = {
  pendente: { fundo: "#3a2712", borda: "var(--marca-primaria)", texto: "#eac79c", rotulo: "PENDENTE" },
  forno:    { fundo: "#1c2c3d", borda: "#6aa9e0", texto: "#bcd9f2", rotulo: "NO FORNO" },
  pronto:   { fundo: "#1c2e20", borda: "#7ec98a", texto: "#c3e6c9", rotulo: "PRONTO" },
  cancelado:{ fundo: "#2b211b", borda: "#57463b", texto: "#9b8878", rotulo: "CANCELADO" },
};

// Pedido aberto feito antes disto foi esquecido (ninguém marcou "Pronto") e não
// prende mais as TVs no quadro. Vale o limite mais recente entre 10 h atrás e a
// última virada do dia: só com as 10 h, uma pizza das 23h de sexta segurava a
// TV até as 9h de sábado, bem na hora do cardápio (19/12/2026).
export function abertoDesdeTv(agora = Date.now()): string {
  const DIA = 86400000;
  const corte = (VIRADA_DIA_H + 3) * 3600000; // Brasília = UTC−3, sem horário de verão
  const virada = Math.floor((agora - corte) / DIA) * DIA + corte;
  return new Date(Math.max(virada, agora - PEDIDO_ABERTO_MAX_H * 3600000)).toISOString();
}

// Minutos desde uma data.
export function minutosDesde(iso: string, agora = Date.now()): number {
  return Math.max(0, Math.floor((agora - new Date(iso).getTime()) / 60000));
}

// "agora" · "há 1 min" · "há 12 min"
export function tempoEspera(iso: string, agora = Date.now()): string {
  const m = minutosDesde(iso, agora);
  if (m < 1) return "agora";
  return `há ${m} min`;
}

// O que a TV/tablet mostram: pendentes e no forno sempre; prontos só por um
// tempo (pra cozinha ver que saiu). Mais antigo em cima.
export function filaVisivel(pedidos: PedidoRodizio[], agora = Date.now()): PedidoRodizio[] {
  return pedidos
    .filter((p) => {
      if (p.status === "pendente" || p.status === "forno") return true;
      if (p.status === "pronto" && p.pronto_em) return agora - new Date(p.pronto_em).getTime() < PRONTO_SOME_SEG * 1000;
      return false;
    })
    .sort((a, b) => a.criado_em.localeCompare(b.criado_em));
}

export function separarColunas(fila: PedidoRodizio[]) {
  return {
    salgadas: fila.filter((p) => p.tipo !== "doce" && p.tipo !== "massa"),
    doces: fila.filter((p) => p.tipo === "doce"),
    massas: fila.filter((p) => p.tipo === "massa"),
  };
}

export const ehMassa = (p: Pick<PedidoRodizio, "tipo">) => p.tipo === "massa";

/** O pedido escrito numa linha: "Calabresa" ou "Penne · molho Bolonhesa". */
export function nomeDoPedido(p: Pick<PedidoRodizio, "sabor" | "tipo" | "molho">): string {
  const molho = (p.molho ?? "").trim();
  return ehMassa(p) && molho ? `${p.sabor.trim()} · ${rotuloMolho(molho)}` : p.sabor.trim();
}

/** Tem quem queira só a massa (18/12/2026). Fica gravado no pedido, como um molho:
 *  assim a cozinha lê "Sem molho" e não acha que o garçom esqueceu de marcar.
 *  O id não existe na tabela; quem não mandar nada continua sendo avisado. */
export const SEM_MOLHO = { id: "sem-molho", nome: "Sem molho" };

/** "Bolonhesa" → "molho Bolonhesa"; "Molho branco" e "Na manteiga" ficam como estão. */
export function rotuloMolho(molho: string): string {
  const m = molho.trim();
  return /^(molho|ao |à |a |na |no |com |sem )/i.test(m) ? m : `molho ${m}`;
}

/** A palavra do estado: a massa não vai pro forno, então não usa "NO FORNO". */
export function rotuloStatus(p: Pick<PedidoRodizio, "status" | "tipo">): string {
  if (ehMassa(p) && p.status === "forno") return "FAZENDO";
  return STATUS_COR[p.status].rotulo;
}

// Normaliza texto pra busca (sem acento, minúsculo).
export const normalizar = (s: string) =>
  String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();
