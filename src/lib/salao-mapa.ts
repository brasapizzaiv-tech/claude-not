// MAPA DO SALÃO pra TV da saída do rodízio.
//
// Tirado da ficha de serviço FS 03 "Mapa de mesas" (revisão 02, mandada pelo
// Rafael em 05/12/2026): salão interno com as mesas 1 a 35 e o deck com as
// mesas 36 a 47 (a numeração PULA O 13: no desenho ele aparece, no salão não). Os números abaixo são o CENTRO de cada mesa medido no desenho
// da ficha (em pontos da folha); a TV estica cada área pra caber, mantendo
// quem é vizinho de quem. Mudou a disposição das mesas? É só corrigir aqui.
export type AreaMapa = {
  chave: string;
  titulo: string;
  /** Limites do desenho (na medida da ficha) que viram 0–100% da área na TV. */
  x0: number; x1: number; y0: number; y1: number;
  /** Tamanho do quadradinho da mesa, em % da área. */
  w: number; h: number;
  mesas: { mesa: number; x: number; y: number; larga?: boolean }[];
};

export const MAPA_SALAO: AreaMapa[] = [
  {
    chave: "salao", titulo: "SALÃO INTERNO",
    x0: 96, x1: 455, y0: 215, y1: 900, w: 12.4, h: 9.6,
    mesas: [
      { mesa: 35, x: 123, y: 250 }, { mesa: 34, x: 123, y: 322 }, { mesa: 31, x: 123, y: 394 }, { mesa: 28, x: 126, y: 482 },
      { mesa: 26, x: 124, y: 557 }, { mesa: 25, x: 172, y: 557 }, { mesa: 23, x: 124, y: 635 }, { mesa: 22, x: 172, y: 635 },
      { mesa: 20, x: 124, y: 712 }, { mesa: 19, x: 172, y: 712 }, { mesa: 17, x: 124, y: 788 }, { mesa: 16, x: 172, y: 788 },
      { mesa: 14, x: 124, y: 864 }, { mesa: 12, x: 191, y: 864 },
      { mesa: 33, x: 238, y: 301 }, { mesa: 32, x: 296, y: 301 }, { mesa: 30, x: 238, y: 374 }, { mesa: 29, x: 296, y: 374 },
      { mesa: 27, x: 238, y: 459 }, { mesa: 7, x: 298, y: 459 },
      { mesa: 24, x: 246, y: 545 }, { mesa: 8, x: 300, y: 545 }, { mesa: 21, x: 246, y: 623 }, { mesa: 9, x: 300, y: 623 },
      { mesa: 18, x: 246, y: 702 }, { mesa: 10, x: 300, y: 702 }, { mesa: 15, x: 246, y: 780 }, { mesa: 11, x: 300, y: 780 },
      { mesa: 6, x: 403, y: 548, larga: true }, { mesa: 5, x: 379, y: 620 }, { mesa: 4, x: 428, y: 620 },
      { mesa: 3, x: 379, y: 692 }, { mesa: 2, x: 428, y: 692 }, { mesa: 1, x: 403, y: 768, larga: true },
    ],
  },
  {
    chave: "deck", titulo: "DECK",
    x0: 110, x1: 550, y0: 270, y1: 835, w: 25, h: 17,
    mesas: [
      { mesa: 39, x: 177, y: 339 }, { mesa: 38, x: 177, y: 473 }, { mesa: 37, x: 177, y: 610 }, { mesa: 36, x: 177, y: 740 },
      { mesa: 43, x: 333, y: 339 }, { mesa: 42, x: 333, y: 465 }, { mesa: 41, x: 333, y: 580 }, { mesa: 40, x: 333, y: 702 },
      { mesa: 47, x: 484, y: 358 }, { mesa: 46, x: 484, y: 493 }, { mesa: 45, x: 484, y: 630 }, { mesa: 44, x: 484, y: 766 },
    ],
  },
];

/** Lugar da mesa dentro da área, em % (canto de cima à esquerda). */
export function lugarNaArea(a: AreaMapa, m: { x: number; y: number; larga?: boolean }) {
  const w = m.larga ? a.w * 1.9 : a.w;
  const cx = ((m.x - a.x0) / (a.x1 - a.x0)) * 100;
  const cy = ((m.y - a.y0) / (a.y1 - a.y0)) * 100;
  return { left: Math.max(0, Math.min(100 - w, cx - w / 2)), top: Math.max(0, Math.min(100 - a.h, cy - a.h / 2)), w, h: a.h };
}
