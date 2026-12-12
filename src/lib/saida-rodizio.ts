// TV da SAÍDA DO RODÍZIO (05/12/2026): o que os garçons que passam pizza e
// grelhados precisam ver do lado de fora da cozinha — o mapa do salão (que
// mesa tem grelhados, que mesa tem observação) e as pizzas pedidas, com a mesa.
// Tipos e regras sem dependência de servidor (rodam na TV também).
import type { PedidoRodizio } from "@/lib/rodizio";

/** "Pronta" fica 2 min na TV da saída (na da cozinha são 90 s). */
export const PRONTO_SAIDA_SEG = 120;

export type MesaSaida = {
  mesa: number;
  comandas: number[];
  /** Pessoas no rodízio COM grelhados (adulto + kids). */
  grelhados: number;
  /** Pessoas no rodízio tradicional. */
  tradicional: number;
  obs: string[];
  /** Reclamações ("pouca pizza"): a mesa fica em vermelho até alguém tirar. */
  atencao: { texto: string; desde: string | null }[];
};
/** Comanda com grelhados que ainda está no Balcão: o garçom precisa pôr a mesa. */
export type GrelhadoSemMesa = { numero: number; local: string; grelhados: number };

export type DadosSaida = {
  agora: string;
  pedidos: PedidoRodizio[];
  mesas: MesaSaida[];
  semMesa: GrelhadoSemMesa[];
  canal: string;
};

export const ehGrelhado = (nome: string) => /grelh|grelad/i.test(nome);
export function numeroDaMesa(mesa: string | null | undefined): number | null {
  const m = String(mesa ?? "").trim().match(/^mesa\s*(\d{1,3})$/i);
  return m ? Number(m[1]) : null;
}

const ORDEM: Record<string, number> = { pronto: 0, forno: 1, pendente: 2 };
/** Pizzas que a TV da saída mostra: prontas primeiro (é a que sai agora),
 *  depois no forno, depois as pedidas — a mais antiga em cima. */
export function pizzasDaSaida(pedidos: PedidoRodizio[], agora = Date.now()): PedidoRodizio[] {
  return pedidos
    .filter((p) => p.status === "pendente" || p.status === "forno" ||
      (p.status === "pronto" && !!p.pronto_em && agora - Date.parse(p.pronto_em) < PRONTO_SAIDA_SEG * 1000))
    .sort((a, b) => (ORDEM[a.status] ?? 9) - (ORDEM[b.status] ?? 9) ||
      (a.status === "pronto" ? Date.parse(b.pronto_em ?? "") - Date.parse(a.pronto_em ?? "") : Date.parse(a.criado_em) - Date.parse(b.criado_em)));
}

/** Dados de mentira pra ver a tela cheia fora do horário (…/tv/saida?chave=…&exemplo=1). */
export function exemploSaida(agora = Date.now()): DadosSaida {
  const ha = (seg: number) => new Date(agora - seg * 1000).toISOString();
  const p = (id: number, mesa: number, sabor: string, status: PedidoRodizio["status"], seg: number, extra: Partial<PedidoRodizio> = {}): PedidoRodizio => ({
    id: `ex${id}`, mesa, sabor, tipo: "salgada", fracao: "inteira", quantidade: 1, observacao: null, status,
    criado_em: ha(seg), forno_em: status === "pendente" ? null : ha(seg - 60), pronto_em: status === "pronto" ? ha(40) : null, garcom: null, ...extra,
  });
  const m = (mesa: number, grelhados: number, tradicional: number, obs: string[] = [], atencao: string[] = []): MesaSaida =>
    ({ mesa, comandas: [mesa], grelhados, tradicional, obs, atencao: atencao.map((texto) => ({ texto, desde: ha(360) })) });
  return {
    agora: new Date(agora).toISOString(),
    canal: "",
    pedidos: [
      p(1, 12, "Quatro Queijos com Doritos", "pronto", 420),
      p(2, 37, "Chocolate Preto com Morangos", "pronto", 380, { tipo: "doce", fracao: "meia" }),
      p(3, 5, "Calabresa", "forno", 300),
      p(4, 28, "Strogonoff de Carne", "forno", 240, { observacao: "sem cebola" }),
      p(5, 44, "Banoffe", "pendente", 150, { tipo: "doce" }),
      p(6, 19, "Frango com Catupiry", "pendente", 60, { fracao: "meia" }),
      p(7, 8, "Penne", "pendente", 45, { tipo: "massa", molho: "Bolonhesa" }),
    ],
    mesas: [
      m(3, 4, 0, ["Criança pequena", "Sem lactose"]), m(5, 0, 3), m(8, 2, 2, ["Vegetariana"]), m(12, 0, 4), m(15, 6, 0), m(19, 0, 2, ["Alergia a camarão"]),
      m(22, 0, 5, [], ["Cliente reclamou de pouca pizza"]), m(28, 3, 1), m(31, 0, 2, ["Sem glúten"]), m(37, 0, 4, ["Aniversário"]), m(40, 2, 0), m(44, 0, 6, [], ["Não veio a de Calabresa que pediu"]),
    ],
    semMesa: [{ numero: 57, local: "Balcão", grelhados: 2 }],
  };
}
