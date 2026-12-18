// O motoboy andando no mapa do delivery (Rafael, 18/12/2026). O celular manda um
// ponto a cada poucos segundos; mostrar cada ponto quando chega dá pulos. Então o
// mapa mostra a posição de alguns segundos ATRÁS: como o ponto seguinte já
// chegou, dá pra deslizar de um pro outro sem parar. Conta pura, sem dependências
// (testes em scripts/motoboy-ao-vivo.test.mjs).

export type Ponto = { lat: number; lng: number; /** hora do servidor, em ms */ ms: number };

/** De quanto em quanto tempo o painel busca pontos novos. */
export const BUSCA_MS = 4_000;
const FOLGA_MS = BUSCA_MS + 2_000; // a busca + o caminho pela internet
const ATRASO_MIN_MS = 8_000;
const ATRASO_MAX_MS = 24_000;
/** Pausa maior que isto = parado ou sem sinal: não é o ritmo do celular. */
const PAUSA_MS = 25_000;
/** Depois de uma pausa, o trecho até o ponto novo é feito neste tempo, e não na pausa inteira. */
const TRECHO_MS = 8_000;
/** Ponto com erro maior que isto joga o motoboy pra outra quadra. */
export const PRECISAO_MAX_M = 80;
const GUARDA_MS = 90_000;

/** Junta os pontos novos na trilha: em ordem, sem repetir e só o rastro recente. */
export function juntarPontos(trilha: readonly Ponto[], novos: readonly Ponto[]): Ponto[] {
  const porHora = new Map<number, Ponto>();
  for (const p of [...trilha, ...novos]) if (Number.isFinite(p.lat) && Number.isFinite(p.lng) && Number.isFinite(p.ms)) porHora.set(p.ms, p);
  const t = [...porHora.values()].sort((a, b) => a.ms - b.ms);
  const corte = (t.at(-1)?.ms ?? 0) - GUARDA_MS;
  return t.filter((p, i) => p.ms >= corte || i === t.length - 1);
}

/** Quanto tempo atrás mostrar: o ritmo em que este celular manda os pontos, mais a folga. */
export function atrasoDa(trilha: readonly Ponto[]): number {
  const ritmo: number[] = [];
  for (let i = trilha.length - 1; i > 0 && ritmo.length < 6; i--) {
    const d = trilha[i].ms - trilha[i - 1].ms;
    if (d <= PAUSA_MS) ritmo.push(d);
  }
  if (!ritmo.length) return ATRASO_MIN_MS;
  // O maior dos últimos: com o menor, um ponto que demorasse já travava o boneco.
  return Math.min(ATRASO_MAX_MS, Math.max(ATRASO_MIN_MS, Math.max(...ritmo) + FOLGA_MS));
}

/** Onde o motoboy estava na hora `ms` (entre dois pontos, o lugar proporcional ao tempo). */
export function posicaoEm(trilha: readonly Ponto[], ms: number): { lat: number; lng: number } | null {
  if (!trilha.length) return null;
  let i = trilha.length - 1;
  while (i > 0 && trilha[i].ms > ms) i--;
  const a = trilha[i], b = trilha[i + 1];
  if (!b || ms <= a.ms) return { lat: a.lat, lng: a.lng };
  const de = b.ms - a.ms > PAUSA_MS ? b.ms - TRECHO_MS : a.ms;
  const f = Math.max(0, Math.min(1, (ms - de) / (b.ms - de)));
  return { lat: a.lat + (b.lat - a.lat) * f, lng: a.lng + (b.lng - a.lng) * f };
}

/** O atraso muda aos poucos: de uma vez, o motoboy pularia pra frente ou andaria de ré. */
export function ajustarAtraso(atual: number, alvo: number, passouMs: number): number {
  const passo = Math.max(0, passouMs) * 0.3;
  return Math.abs(alvo - atual) <= passo ? alvo : atual + Math.sign(alvo - atual) * passo;
}
