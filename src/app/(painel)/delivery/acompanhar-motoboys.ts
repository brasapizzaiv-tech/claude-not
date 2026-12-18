// Move os motoboys no mapa sem parar, igual no Google Maps e no OpenStreetMap.
// Busca os pontos novos em /api/delivery/motoboys e, a cada quadro da tela, põe
// cada um onde ele estava há poucos segundos (a conta: src/lib/motoboy-ao-vivo.ts).
import { BUSCA_MS, ajustarAtraso, atrasoDa, juntarPontos, posicaoEm, type Ponto } from "@/lib/motoboy-ao-vivo";
import type { BoyPino } from "./mapa";

/** Sem posição há mais que isto, sai do mapa (a mesma regra da tela). */
const SOME_MS = 20 * 60_000;

export type AlvoMapa = {
  /** Cria ou move o pino. */
  mover: (id: string, nome: string, pos: { lat: number; lng: number }, ultimoMs: number) => void;
  tirar: (id: string) => void;
};

export function acompanharMotoboys(alvo: AlvoMapa) {
  type Boy = { nome: string; trilha: Ponto[]; atraso: number | null; onde: string };
  const boys = new Map<string, Boy>();
  let desde = 0, diferenca: number | null = null, parou = false, buscando = false, quadro = 0, antes = performance.now();
  const relogio = () => Date.now() + (diferenca ?? 0); // a hora do servidor

  const por = (id: string, nome: string, pontos: Ponto[]) => {
    const b = boys.get(id) ?? { nome, trilha: [], atraso: null, onde: "" };
    b.nome = nome;
    b.trilha = juntarPontos(b.trilha, pontos);
    boys.set(id, b);
  };

  const buscar = async () => {
    if (parou || buscando || document.visibilityState !== "visible") return;
    buscando = true;
    try {
      const r = await fetch(`/api/delivery/motoboys${desde ? `?desde=${desde}` : ""}`, { cache: "no-store", signal: AbortSignal.timeout(10_000) });
      const j = r.ok ? ((await r.json()) as { agora: number; ate: number; pontos: ({ boy: string; nome: string } & Ponto)[] }) : null;
      if (j && !parou) {
        // A resposta mais rápida é a que erra menos a hora do servidor.
        diferenca = Math.max(diferenca ?? -Infinity, j.agora - Date.now());
        desde = j.ate;
        for (const p of j.pontos) por(p.boy, p.nome, [{ lat: p.lat, lng: p.lng, ms: p.ms }]);
      }
    } catch { /* internet piscou: tenta na próxima */ } finally { buscando = false; }
  };

  const desenhar = (t: number) => {
    if (parou) return;
    quadro = requestAnimationFrame(desenhar);
    const passou = t - antes, agora = relogio();
    antes = t;
    for (const [id, b] of boys) {
      const ultimo = b.trilha.at(-1);
      if (!ultimo || agora - ultimo.ms > SOME_MS) { boys.delete(id); alvo.tirar(id); continue; }
      const alvoAtraso = atrasoDa(b.trilha);
      // Aba que ficou escondida volta direto pro lugar certo, sem correr atrás.
      b.atraso = b.atraso === null || passou > 2_000 ? alvoAtraso : ajustarAtraso(b.atraso, alvoAtraso, passou);
      const pos = posicaoEm(b.trilha, agora - b.atraso);
      if (!pos) continue;
      const onde = `${pos.lat.toFixed(6)},${pos.lng.toFixed(6)},${b.nome},${ultimo.ms}`;
      if (onde === b.onde) continue;
      b.onde = onde;
      alvo.mover(id, b.nome, pos, ultimo.ms);
    }
  };

  const voltou = () => { if (document.visibilityState === "visible") void buscar(); };
  document.addEventListener("visibilitychange", voltou);
  const timer = setInterval(() => void buscar(), BUSCA_MS);
  void buscar();
  quadro = requestAnimationFrame(desenhar);

  return {
    /** A última posição que veio com a tela: quem está parado não manda ponto novo. */
    conhecidos(lista: BoyPino[]) {
      for (const b of lista) if (!boys.get(b.id)?.trilha.length) por(b.id, b.nome, [{ lat: b.lat, lng: b.lng, ms: new Date(b.em).getTime() }]);
    },
    parar() {
      parou = true;
      clearInterval(timer);
      cancelAnimationFrame(quadro);
      document.removeEventListener("visibilitychange", voltou);
      for (const id of boys.keys()) alvo.tirar(id);
      boys.clear();
    },
  };
}

export const haQuanto = (ms: number) => { const min = Math.max(0, Math.round((Date.now() - ms) / 60_000)); return min <= 1 ? "agora" : `há ${min} min`; };
