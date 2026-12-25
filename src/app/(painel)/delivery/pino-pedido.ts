// O pino de cada pedido no mapa do delivery (Rafael, 18/12/2026): grande, com o
// número dentro e o resumo ao tocar. Igual no Google Maps e no OpenStreetMap,
// que querem HTML ou imagem crua em vez de React (como em lib/mapa-icones.ts).
import { NOME_ETAPA } from "@/lib/etapas-delivery";
import type { PinoPedido } from "./mapa";

/** Cor e nome de cada etapa. O número branco precisa de 4,5:1 sobre a cor. */
export const ETAPA_MAPA: Record<string, { cor: string; rotulo: string }> = {
  pendente: { cor: "#c81e4a", rotulo: NOME_ETAPA.pendente },
  aceito: { cor: "#2563eb", rotulo: NOME_ETAPA.aceito },
  em_preparo: { cor: "#b45309", rotulo: NOME_ETAPA.em_preparo },
  pronto: { cor: "#047857", rotulo: NOME_ETAPA.pronto },
  saiu: { cor: "#6d28d9", rotulo: NOME_ETAPA.saiu },
  entregue: { cor: "#6e635b", rotulo: NOME_ETAPA.entregue },
};
const etapa = (s: string) => ETAPA_MAPA[s] ?? { cor: "#6e635b", rotulo: s };

/** Entregue fica menor e atrás: é história, não é o que precisa de atenção. */
export const tamanhoPino = (status: string) => (status === "entregue" ? { l: 34, a: 43 } : { l: 44, a: 56 });

export function pinoPedidoSvg(p: Pick<PinoPedido, "numero" | "status">): string {
  const { l, a } = tamanhoPino(p.status);
  const n = p.numero == null ? "?" : String(p.numero);
  const letra = n.length <= 2 ? 19 : n.length === 3 ? 15 : 12;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${l}" height="${a}" viewBox="0 0 44 56">`
    + `<path d="M22 54C22 54 41 33.5 41 21A19 19 0 1 0 3 21C3 33.5 22 54 22 54Z" fill="${etapa(p.status).cor}" stroke="#ffffff" stroke-width="3" stroke-linejoin="round"/>`
    + `<text x="22" y="${21 + letra * 0.36}" text-anchor="middle" font-family="system-ui,Arial,sans-serif" font-size="${letra}" font-weight="700" fill="#ffffff">${n}</text></svg>`;
}
export const pinoPedidoUrl = (p: Pick<PinoPedido, "numero" | "status">) => `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(pinoPedidoSvg(p))}`;

export const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c] as string));
const hora = (iso: string) => new Date(iso).toLocaleTimeString("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" });

/** O que abre ao tocar no pino. O balão do mapa é sempre branco: cores fixas. */
export function resumoDoPino(p: PinoPedido): string {
  const e = etapa(p.status);
  const horas = [
    `Entrou ${hora(p.criadoEm)}`,
    p.agendadoPara && `para ${hora(p.agendadoPara)}`,
    p.saiuEm && `saiu ${hora(p.saiuEm)}`,
    p.entregueEm && `entregue ${hora(p.entregueEm)}`,
  ].filter(Boolean).join(" · ");
  return `<div style="font:14px/1.45 system-ui;color:#1c120c;min-width:210px;max-width:270px">`
    + `<div style="font-size:16px;font-weight:700">nº ${p.numero ?? "—"} · ${esc(p.nome)}</div>`
    + `<span style="display:inline-block;margin:4px 0;padding:1px 10px;border-radius:99px;background:${e.cor};color:#fff;font-size:12px;font-weight:700">${esc(e.rotulo)}</span>`
    + (p.endereco ? `<div>${esc(p.endereco)}</div>` : "")
    + `<div style="color:#6e635b">${esc(horas)}</div>`
    + (p.entregadorNome ? `<div>Entregador: <b>${esc(p.entregadorNome)}</b></div>` : "")
    + `<div>Total: <b>${esc(p.total)}</b></div>`
    + `<a href="/delivery/${p.id}" style="display:block;margin-top:8px;padding:11px;border-radius:12px;background:#e57a2c;color:#1c120c;font-weight:700;text-align:center;text-decoration:none">Abrir pedido</a></div>`;
}

/**
 * Pedidos no mesmo lugar (o mesmo prédio) ficam lado a lado, senão um esconde o
 * outro. `dx` = quantos pixels pro lado, igual em qualquer zoom.
 */
export function separarJuntos<T extends { lat: number; lng: number }>(pinos: T[]): (T & { dx: number })[] {
  const chave = (p: T) => `${p.lat.toFixed(4)},${p.lng.toFixed(4)}`;
  const total = new Map<string, number>(), vistos = new Map<string, number>();
  for (const p of pinos) total.set(chave(p), (total.get(chave(p)) ?? 0) + 1);
  return pinos.map((p) => {
    const k = vistos.get(chave(p)) ?? 0;
    vistos.set(chave(p), k + 1);
    return { ...p, dx: (k - (total.get(chave(p))! - 1) / 2) * 38 };
  });
}
