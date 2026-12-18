// MONTAR O SALÃO (pedido do Rafael, 18/12/2026): arrastar, juntar e virar as
// mesas conforme as reservas. Aqui mora só a conta — planta, quem encosta em
// quem, quantos lugares cada grupo tem. Sem tela e sem banco, pra dar de testar
// (scripts/montar-salao.test.mjs).
//
// A planta saiu da ficha de serviço FS 03 (Mapa de mesas), em escala: 42 × 28 é
// a mesa de 4. Bancos, pilares e a mureta entre a 27 e a 7 são do desenho da
// ficha. O deck, que na ficha é maior, foi trazido pra mesma escala.

export type Ret = { x: number; y: number; w: number; h: number };
/** r: 1 = mesa virada (em pé). f: presa, não sai do lugar sem soltar. */
export type PosMesa = { x: number; y: number; r: 0 | 1; f?: boolean };
/** Grupo que não é reserva ("4 casais"), escrito à mão na montagem. */
export type Avulso = { id: string; nome: string; pessoas: number };
export type Montagem = {
  t: Record<string, PosMesa>;
  /** id do grupo (reserva ou avulso) → uma mesa de cada bloco onde ele fica. */
  grupos: Record<string, number[]>;
  avulsos: Avulso[];
  /** Cadeiras postas na PONTA da mesa, à mão: "19:-1", "24:1". */
  pontas: string[];
  kids: [number, number] | null;
};
export type Vista = { chave: string; rotulo: string; caixa: Ret };
export type Planta = {
  mesas: Record<string, { cap: number; x: number; y: number; r: 0 | 1 }>;
  presas: number[];
  solido: Ret[];
  banco: Ret[];
  area: Ret;
  vistas: Vista[];
  titulos: { x: number; y: number; texto: string }[];
  kids: [number, number] | null;
};

const ret = (x: number, y: number, X: number, Y: number): Ret => ({ x, y, w: X - x, h: Y - y });
const DECK_X = 392, DECK_Y = 6, DECK_K = 0.525;
const noDeck = (x: number, y: number): [number, number] => [DECK_X + x * DECK_K, DECK_Y + y * DECK_K];
const retDeck = (x: number, y: number, X: number, Y: number) => {
  const [a, b] = noDeck(x, y), [c, d] = noDeck(X, Y);
  return ret(a, b, c, d);
};

type Centro = [number, number, (0 | 1)?];

function plantaBrasa(): Planta {
  const de6 = [1, 6];
  const de2 = [2, 3, 4, 5, 15, 18, 21, 24, 30, 33, 44, 45, 46, 47];
  const salao: Record<number, Centro> = {
    35: [39, 49], 34: [39, 111], 31: [39, 173], 28: [41, 248], 26: [39.5, 315], 25: [81.5, 315], 23: [39.5, 380], 22: [81.5, 380],
    20: [39.5, 445], 19: [81.5, 445], 17: [39.5, 512], 16: [81.5, 512], 14: [39, 577], 12: [99, 577],
    33: [130, 95], 32: [184, 96], 30: [129, 157], 29: [184, 158], 27: [134, 231], 7: [192, 228], 24: [145, 301], 8: [191, 301],
    21: [145, 371], 9: [191, 370], 18: [145, 438], 10: [191, 438], 15: [145, 504], 11: [190, 504],
    6: [284.5, 305], 5: [260, 366], 4: [300, 366], 3: [260, 427], 2: [300, 427], 1: [282.5, 495],
  };
  const deck: Record<number, Centro> = {
    39: [102, 129, 1], 38: [102, 249, 1], 37: [102, 369, 1], 36: [102, 489, 1], 43: [239, 129, 1], 42: [241, 243, 1], 41: [241, 349, 1],
    40: [241, 455, 1], 47: [374, 147], 46: [374, 268], 45: [374, 388], 44: [374, 508],
  };
  const mesas: Planta["mesas"] = {};
  const por = (m: number, x: number, y: number, r: 0 | 1 = 0) => {
    mesas[m] = { cap: de6.includes(m) ? 6 : de2.includes(m) ? 2 : 4, x, y, r };
  };
  for (const [m, [x, y, r]] of Object.entries(salao)) por(Number(m), x, y, r);
  for (const [m, [x, y, r]] of Object.entries(deck)) {
    const [dx, dy] = noDeck(x, y);
    por(Number(m), dx, dy, r);
  }
  return {
    mesas,
    // As do canto com banco. A 5, a 30 e a 33 também estavam presas no começo,
    // mas o Rafael tirou as três do lugar na primeira montagem dele (18/12).
    presas: [31, 32, 34, 35, 1, 6],
    solido: [
      ret(6, -6, 18, 626), ret(6, -6, 321, 5), ret(315, 5, 321, 211), ret(315, 205, 376, 211), ret(160, 5, 170, 17), ret(160, 196, 170, 268),
      ret(160, 388, 170, 403), ret(315, 388, 325, 403), ret(178, 585, 285, 590), ret(325, 585, 371, 602), ret(18, 620, 122, 626),
      retDeck(18, 60, 400, 87), retDeck(18, 87, 35, 566), retDeck(400, 80, 412, 566), retDeck(18, 562, 400, 572),
    ],
    banco: [
      ret(18, 9, 61, 33), ret(18, 190, 61, 214), ret(18, 206, 60, 230), ret(161, 55, 213, 80), ret(204, 62, 213, 196), ret(161, 172, 213, 196),
      ret(171, 197, 211, 212), ret(252, 263, 324, 288), ret(316, 272, 324, 318), ret(252, 509, 315, 532), ret(314, 480, 322, 532),
      ret(18, 594, 122, 617), retDeck(35, 88, 66, 530),
    ],
    area: ret(-2, -12, 622, 636),
    vistas: [
      { chave: "tudo", rotulo: "Tudo", caixa: ret(-2, -12, 622, 636) },
      { chave: "salao", rotulo: "Salão", caixa: ret(-2, -12, 382, 636) },
      { chave: "deck", rotulo: "Deck", caixa: ret(DECK_X - 6, -8, DECK_X + 230, 322) },
    ],
    titulos: [{ x: 240, y: 25, texto: "SALÃO" }, { x: DECK_X + 112, y: 8, texto: "DECK" }],
    kids: [262, 40],
  };
}

// Uma planta por empresa (pelo apelido). Quem não tem planta desenhada vê o
// aviso na tela em vez do salão dos outros.
const PLANTAS: Record<string, () => Planta> = { brasa: plantaBrasa };
export function plantaDaEmpresa(slug: string | null | undefined): Planta | null {
  return slug && Object.hasOwn(PLANTAS, slug) ? PLANTAS[slug]() : null;
}

/* ---------------------------------------------------------------- montagem */

export function montagemNormal(p: Planta): Montagem {
  const t: Montagem["t"] = {};
  for (const [m, d] of Object.entries(p.mesas)) t[m] = { x: dec(d.x), y: dec(d.y), r: d.r, ...(p.presas.includes(Number(m)) ? { f: true } : {}) };
  return { t, grupos: {}, avulsos: [], pontas: [], kids: p.kids };
}

const obj = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const entre = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const dec = (n: number) => Math.round(n * 100) / 100;

/** Confere o que veio da tela ou do banco e devolve só o que faz sentido pra
 *  esta planta: mesa que não existe cai fora, mesa que falta volta ao lugar. */
export function limparMontagem(p: Planta, entrada: unknown): Montagem {
  const e = obj(entrada), base = montagemNormal(p), te = obj(e.t);
  const { x: ax, y: ay, w, h } = p.area;
  for (const m of Object.keys(base.t)) {
    const v = obj(te[m]);
    if (typeof v.x !== "number" || typeof v.y !== "number" || !Number.isFinite(v.x) || !Number.isFinite(v.y)) continue;
    base.t[m] = { x: dec(entre(v.x, ax, ax + w)), y: dec(entre(v.y, ay, ay + h)), r: v.r === 1 ? 1 : 0, ...(v.f === true ? { f: true } : {}) };
  }
  const ids = new Set<string>();
  for (const a of Array.isArray(e.avulsos) ? e.avulsos.slice(0, 60) : []) {
    const v = obj(a), id = String(v.id ?? ""), nome = String(v.nome ?? "").trim().slice(0, 40), pessoas = Math.round(Number(v.pessoas));
    if (!/^a[a-z0-9]{1,30}$/.test(id) || ids.has(id) || !nome || !(pessoas >= 1 && pessoas <= 500)) continue;
    ids.add(id);
    base.avulsos.push({ id, nome, pessoas });
  }
  const usadas = new Set<number>();
  for (const [id, lista] of Object.entries(obj(e.grupos)).slice(0, 300)) {
    if (!/^[a-z0-9-]{2,40}$/.test(id) || !Array.isArray(lista)) continue;
    const ms = [...new Set(lista.map(Number))].filter((m) => Object.hasOwn(base.t, m) && !usadas.has(m));
    ms.forEach((m) => usadas.add(m));
    if (ms.length) base.grupos[id] = ms;
  }
  base.pontas = [...new Set((Array.isArray(e.pontas) ? e.pontas : []).map(String))].filter((k) => {
    const [m, s, resto] = k.split(":");
    return resto === undefined && Object.hasOwn(base.t, m) && (s === "1" || s === "-1");
  });
  if (Array.isArray(e.kids) && e.kids.length === 2 && e.kids.every((n) => typeof n === "number" && Number.isFinite(n)))
    base.kids = [dec(entre(e.kids[0], ax, ax + w)), dec(entre(e.kids[1], ay, ay + h))];
  return base;
}

/* ------------------------------------------------------------------- conta */

const COMPRIDO: Record<number, number> = { 2: 28, 4: 42, 6: 63 };
const LARGO = 28;
/** Distância da cadeira até a borda da mesa. */
const CADEIRA = 6;

export function caixaDaMesa(p: Planta, m: number | string, pos: PosMesa): Ret {
  const c = COMPRIDO[p.mesas[m].cap] ?? 42;
  const w = pos.r ? LARGO : c, h = pos.r ? c : LARGO;
  return { x: pos.x - w / 2, y: pos.y - h / 2, w, h };
}
const bate = (a: Ret, b: Ret, folga = 1.2) =>
  a.x + folga < b.x + b.w && b.x + folga < a.x + a.w && a.y + folga < b.y + b.h && b.y + folga < a.y + a.h;
const emComum = (a0: number, a1: number, b0: number, b1: number) => Math.min(a1, b1) - Math.max(a0, b0);
/** De que jeito duas mesas se encostam: do lado, em cima/embaixo, ou nada. */
function encosta(a: Ret, b: Ret): "lado" | "pe" | null {
  const ox = emComum(a.x, a.x + a.w, b.x, b.x + b.w), oy = emComum(a.y, a.y + a.h, b.y, b.y + b.h);
  if (Math.abs(ox) < 1.5 && oy >= 10) return "lado";
  if (Math.abs(oy) < 1.5 && ox >= 10) return "pe";
  return null;
}
const dentro = (x: number, y: number, r: Ret) => x > r.x && x < r.x + r.w && y > r.y && y < r.y + r.h;

export type Cadeira = { x: number; y: number; mesa: number; noBanco: boolean; apertada: boolean; ponta: string | null };
export type Bloco = { mesas: number[]; lugares: number; grupo: string | null };
export type Conta = {
  mesas: number[];
  caixas: Record<number, Ret>;
  blocos: Bloco[];
  blocoDe: Record<number, number>;
  cadeiras: Cadeira[];
  /** Pontas livres, onde dá pra pôr uma cadeira à mão. */
  vagas: Cadeira[];
  /** Mesas em cima de outra, de parede ou de banco. */
  batendo: Set<number>;
  lugaresDe: Record<string, number>;
};

/** ids = grupos que existem hoje (reserva cancelada não segura mesa). */
export function calcular(p: Planta, mt: Montagem, ids: string[]): Conta {
  const mesas = Object.keys(mt.t).map(Number);
  const caixas: Conta["caixas"] = {};
  for (const m of mesas) caixas[m] = caixaDaMesa(p, m, mt.t[m]);

  const blocos: Bloco[] = [], blocoDe: Record<number, number> = {};
  for (const m of mesas) {
    if (blocoDe[m] !== undefined) continue;
    const i = blocos.length, fila = [m], juntas: number[] = [];
    blocoDe[m] = i;
    while (fila.length) {
      const a = fila.pop()!;
      juntas.push(a);
      for (const b of mesas) if (blocoDe[b] === undefined && encosta(caixas[a], caixas[b])) { blocoDe[b] = i; fila.push(b); }
    }
    blocos.push({ mesas: juntas.sort((a, b) => a - b), lugares: 0, grupo: null });
  }

  const cadeiras: Cadeira[] = [], vagas: Cadeira[] = [], postas = new Set(mt.pontas);
  for (const m of mesas) {
    const t = mt.t[m], cap = p.mesas[m].cap, n = cap / 2, c = COMPRIDO[cap];
    const pontos: { a: number; b: number; ponta: string | null }[] = [];
    for (const s of [-1, 1]) {
      for (let i = 0; i < n; i++) pontos.push({ a: (i - (n - 1) / 2) * (c / n), b: s * (LARGO / 2 + CADEIRA), ponta: null });
      pontos.push({ a: s * (c / 2 + CADEIRA), b: 0, ponta: `${m}:${s}` });
    }
    for (const q of pontos) {
      const x = t.r ? t.x - q.b : t.x + q.a, y = t.r ? t.y + q.a : t.y + q.b;
      if (mesas.some((o) => o !== m && dentro(x, y, caixas[o])) || p.solido.some((r) => dentro(x, y, r))) continue;
      const noBanco = p.banco.some((r) => dentro(x, y, r));
      const cad: Cadeira = { x, y, mesa: m, noBanco, apertada: false, ponta: q.ponta };
      if (q.ponta && !postas.has(q.ponta)) { if (!noBanco) vagas.push(cad); continue; }
      blocos[blocoDe[m]].lugares++;
      cadeiras.push(cad);
    }
  }
  for (let i = 0; i < cadeiras.length; i++)
    for (let j = i + 1; j < cadeiras.length; j++) {
      const a = cadeiras[i], b = cadeiras[j];
      if (Math.hypot(a.x - b.x, a.y - b.y) < 8.5 && !(a.noBanco && b.noBanco)) a.apertada = b.apertada = true;
    }

  for (const id of ids) for (const m of mt.grupos[id] ?? []) {
    const b = blocos[blocoDe[m]];
    if (b && !b.grupo) b.grupo = id;
  }
  const lugaresDe: Record<string, number> = {};
  for (const b of blocos) if (b.grupo) lugaresDe[b.grupo] = (lugaresDe[b.grupo] ?? 0) + b.lugares;

  const batendo = new Set<number>();
  for (const m of mesas)
    if (mesas.some((o) => o !== m && bate(caixas[m], caixas[o])) || p.solido.some((r) => bate(caixas[m], r, 2)) || p.banco.some((r) => bate(caixas[m], r, 5)))
      batendo.add(m);
  return { mesas, caixas, blocos, blocoDe, cadeiras, vagas, batendo, lugaresDe };
}

/** "36 a 39, 41" — como vai pra reserva e pro celular da recepção. */
export function textoMesas(mesas: number[]): string {
  const o = [...new Set(mesas)].sort((a, b) => a - b), partes: string[] = [];
  for (let i = 0; i < o.length; ) {
    let j = i;
    while (o[j + 1] === o[j] + 1) j++;
    if (j - i >= 2) partes.push(`${o[i]} a ${o[j]}`);
    else for (let k = i; k <= j; k++) partes.push(String(o[k]));
    i = j + 1;
  }
  return partes.join(", ");
}
export const mesasDoGrupo = (c: Conta, id: string) => c.blocos.filter((b) => b.grupo === id).flatMap((b) => b.mesas).sort((a, b) => a - b);
/** "Mesa 12" ou "Mesas 36 a 39". */
export const rotuloMesa = (texto: string) => `${/\d.*(,| a | e |\/|-).*\d/.test(texto) ? "Mesas" : "Mesa"} ${texto.trim()}`;

/* --------------------------------------------------------------- movimentos */

export function mover(mt: Montagem, ms: number[], dx: number, dy: number): Montagem {
  const t = { ...mt.t };
  for (const m of ms) t[m] = { ...t[m], x: dec(t[m].x + dx), y: dec(t[m].y + dy) };
  return { ...mt, t };
}

/** Ímã: encosta as mesas arrastadas na vizinha mais perto. */
export function grudar(p: Planta, mt: Montagem, ms: number[]): Montagem {
  const fora = Object.keys(mt.t).map(Number).filter((m) => !ms.includes(m)).map((m) => caixaDaMesa(p, m, mt.t[m]));
  let melhor: { dx: number; dy: number; d: number } | null = null;
  const perto = (d: number) => (Math.abs(d) < 9 ? d : 0);
  for (const m of ms) {
    const a = caixaDaMesa(p, m, mt.t[m]);
    for (const b of fora) {
      const op: [number, number][] = [];
      if (emComum(a.y, a.y + a.h, b.y, b.y + b.h) > 6)
        for (const dx of [b.x + b.w - a.x, b.x - a.w - a.x]) if (Math.abs(dx) < 9)
          for (const dy of [b.y - a.y, b.y + b.h - a.h - a.y, b.y + b.h / 2 - a.h / 2 - a.y]) op.push([dx, perto(dy)]);
      if (emComum(a.x, a.x + a.w, b.x, b.x + b.w) > 6)
        for (const dy of [b.y + b.h - a.y, b.y - a.h - a.y]) if (Math.abs(dy) < 9)
          for (const dx of [b.x - a.x, b.x + b.w - a.w - a.x, b.x + b.w / 2 - a.w / 2 - a.x]) op.push([perto(dx), dy]);
      for (const [dx, dy] of op) {
        const n = { ...a, x: a.x + dx, y: a.y + dy };
        const d = Math.hypot(dx, dy) + (fora.some((f) => bate(n, f)) ? 50 : 0);
        if (!melhor || d < melhor.d) melhor = { dx, dy, d };
      }
    }
  }
  return melhor && melhor.d < 14 ? mover(mt, ms, melhor.dx, melhor.dy) : mt;
}

/** Vira uma mesa ou a fileira inteira (um quarto de volta em torno do meio). */
export function virar(p: Planta, mt: Montagem, ms: number[]): Montagem {
  const q = ms.map((m) => caixaDaMesa(p, m, mt.t[m]));
  const X = (Math.min(...q.map((a) => a.x)) + Math.max(...q.map((a) => a.x + a.w))) / 2;
  const Y = (Math.min(...q.map((a) => a.y)) + Math.max(...q.map((a) => a.y + a.h))) / 2;
  const t = { ...mt.t };
  for (const m of ms) {
    const o = t[m], dx = o.x - X, dy = o.y - Y;
    t[m] = { ...o, x: dec(X - dy), y: dec(Y + dx), r: o.r ? 0 : 1 };
  }
  // A ponta troca de lado quando a mesa que estava em pé volta a deitar.
  const pontas = mt.pontas.map((k) => {
    const [m, s] = k.split(":");
    return ms.includes(Number(m)) && mt.t[m].r ? `${m}:${s === "1" ? "-1" : "1"}` : k;
  });
  return { ...mt, t, pontas };
}

/** A mesa de 2 é quadrada: ao encostar numa fileira ela ficava de lado e perdia
 *  as cadeiras (foi o que aconteceu com a 44 e a 45 na montagem do Rafael).
 *  Aqui ela se vira sozinha pra ficar com as cadeiras do lado de fora. */
export function acertarQuadradas(p: Planta, mt: Montagem, mexidas: number[]): Montagem {
  const caixas = Object.keys(mt.t).map((m) => ({ m: Number(m), c: caixaDaMesa(p, m, mt.t[m]) }));
  const jeitosDe = (m: number) => {
    const eu = caixaDaMesa(p, m, mt.t[m]);
    return caixas.filter((o) => o.m !== m).map((o) => ({ m: o.m, j: encosta(eu, o.c) })).filter((o) => o.j);
  };
  const alvo = new Set(mexidas.flatMap((m) => [m, ...jeitosDe(m).map((o) => o.m)]));
  const t = { ...mt.t };
  let mudou = false;
  for (const m of alvo) {
    if (p.mesas[m].cap !== 2) continue;
    const jeitos = new Set(jeitosDe(m).map((o) => o.j));
    if (jeitos.size !== 1) continue;
    const r: 0 | 1 = jeitos.has("pe") ? 1 : 0;
    if (t[m].r !== r) { t[m] = { ...t[m], r }; mudou = true; }
  }
  return mudou ? { ...mt, t } : mt;
}

/** Quanto dá pra andar sem a mesa sair da folha. */
export function limitar(p: Planta, mt: Montagem, ms: number[], dx: number, dy: number): [number, number] {
  let X = dx, Y = dy;
  for (const m of ms) {
    X = entre(X, p.area.x + 20 - mt.t[m].x, p.area.x + p.area.w - 20 - mt.t[m].x);
    Y = entre(Y, p.area.y + 20 - mt.t[m].y, p.area.y + p.area.h - 20 - mt.t[m].y);
  }
  return [X, Y];
}

/** A mesa saiu da fileira: a reserva fica com as que ficaram. */
export function passarReserva(mt: Montagem, c: Conta, m: number): Montagem {
  const longe = (o: number) => Math.hypot(mt.t[o].x - mt.t[m].x, mt.t[o].y - mt.t[m].y);
  const fica = c.blocos[c.blocoDe[m]].mesas.filter((o) => o !== m).sort((a, b) => longe(a) - longe(b))[0];
  if (!fica) return mt;
  const grupos: Montagem["grupos"] = {};
  for (const [id, l] of Object.entries(mt.grupos)) grupos[id] = [...new Set(l.map((o) => (o === m ? fica : o)))];
  return { ...mt, grupos };
}

/** Põe o grupo no bloco da mesa m; se já estava ali, tira. */
export function porGrupo(mt: Montagem, c: Conta, id: string, m: number): Montagem {
  const bloco = c.blocos[c.blocoDe[m]], estava = bloco.grupo === id, grupos: Montagem["grupos"] = {};
  for (const [g, l] of Object.entries(mt.grupos)) {
    const resto = l.filter((o) => !bloco.mesas.includes(o));
    if (resto.length) grupos[g] = resto;
  }
  if (!estava) grupos[id] = [...(grupos[id] ?? []), m];
  return { ...mt, grupos };
}

/** Cadeira de ponta que ficou tampada depois de mexer some de vez. */
export function limparPontas(p: Planta, mt: Montagem): Montagem {
  if (!mt.pontas.length) return mt;
  const vivas = new Set(calcular(p, mt, []).cadeiras.map((c) => c.ponta));
  const pontas = mt.pontas.filter((k) => vivas.has(k));
  return pontas.length === mt.pontas.length ? mt : { ...mt, pontas };
}

/** "cabe, sobra 1" / "faltam 3 lugares" / "sem mesa". */
export function situacaoDoGrupo(pessoas: number, lugares: number): { ok: boolean; texto: string } {
  const d = lugares - pessoas;
  if (!lugares) return { ok: false, texto: "sem mesa" };
  if (d < 0) return { ok: false, texto: d === -1 ? "falta 1 lugar" : `faltam ${-d} lugares` };
  return { ok: true, texto: d === 0 ? "cabe certinho" : d === 1 ? "cabe, sobra 1" : `cabe, sobram ${d}` };
}

/** Primeiro nome, com a inicial do segundo quando dois grupos se chamam igual. */
export function nomesCurtos(grupos: { id: string; nome: string; avulso?: boolean }[]): Record<string, string> {
  const cap = (s: string) => s.charAt(0).toLocaleUpperCase("pt-BR") + s.slice(1);
  const partes = grupos.map((g) => (g.avulso ? [g.nome.trim()] : g.nome.trim().split(/\s+/)));
  const r: Record<string, string> = {};
  grupos.forEach((g, i) => {
    const igual = partes.some((o, j) => j !== i && o[0].toLowerCase() === partes[i][0].toLowerCase());
    r[g.id] = cap(partes[i][0]) + (igual && partes[i][1] ? ` ${partes[i][1].charAt(0).toLocaleUpperCase("pt-BR")}.` : "");
  });
  return r;
}
