// Lista de conferência das marmitas do Kern pelo WhatsApp (24/12/2026): cinco
// minutos depois de fechar os pedidos, o PDF vai sozinho para os números
// cadastrados em Delivery → Kern → Ajustes. Aqui só as regras, sem banco nem
// internet, para o teste rodar direto no node. O envio está em kern-lista-envio.ts.

/** filial vazia = recebe a lista de todas. */
export type Destino = { id: string; nome: string; telefone: string; filial: string };
export type ConfigLista = { ligada: boolean; destinos: Destino[] };
export type Envio = { situacao: "mandando" | "foi" | "falhou"; vezes: number; em: string; waId?: string; erro?: string };
export type EstadoLista = { data: string; envios: Record<string, Envio> };

export const MODELO_LISTA = "lista_marmitas_convenio";
export const DESTINOS_MAX = 5;
/** Quanto depois de fechar os pedidos a lista sai, e até quando ainda tenta. */
export const LISTA_DEPOIS_MIN = 5;
const TENTA_ATE_MIN = 65;
export const TENTATIVAS = 3;
/** "Mandando" há mais que isto é envio que caiu no meio: tenta de novo. */
const TRAVADO_MS = 4 * 60_000;

const lerJson = (v: unknown): Record<string, unknown> => {
  try { const o = JSON.parse(String(v ?? "")); return o && typeof o === "object" && !Array.isArray(o) ? o : {}; } catch { return {}; }
};

export function lerConfigLista(valor: unknown): ConfigLista {
  const o = lerJson(valor);
  const destinos = (Array.isArray(o.destinos) ? o.destinos : []).filter((d): d is Destino => !!d && typeof d.id === "string" && typeof d.telefone === "string")
    .map((d) => ({ id: d.id, nome: String(d.nome ?? ""), telefone: d.telefone, filial: String(d.filial ?? "") }));
  return { ligada: o.ligada === true, destinos };
}

/** O que já saiu hoje. O de outro dia não conta. */
export function lerEstadoLista(valor: unknown, data: string): EstadoLista {
  const o = lerJson(valor);
  return o.data === data && o.envios && typeof o.envios === "object" ? { data, envios: o.envios as Record<string, Envio> } : { data, envios: {} };
}

const minutos = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));
export const horaDaLista = (limite: string) => {
  const m = minutos(limite) + LISTA_DEPOIS_MIN;
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
};
export function horaDeMandar(limite: string, agora: string): boolean {
  const passou = minutos(agora) - minutos(limite);
  return passou >= LISTA_DEPOIS_MIN && passou <= TENTA_ATE_MIN;
}

/** Quem ainda falta receber hoje. */
export function faltaMandar(destinos: Destino[], estado: EstadoLista, agoraMs: number): Destino[] {
  return destinos.filter((d) => {
    const e = estado.envios[d.id];
    if (!e) return true;
    if (e.situacao === "foi" || e.vezes >= TENTATIVAS) return false;
    return e.situacao === "falhou" || agoraMs - Date.parse(e.em) > TRAVADO_MS;
  });
}

export const doDestino = <T extends { filial: string }>(pedidos: T[], d: Pick<Destino, "filial">) => (d.filial ? pedidos.filter((p) => p.filial === d.filial) : pedidos);

/** "74 marmitas (Matriz 32, Centro 34)", na ordem das filiais do cadastro. */
export function resumoDaLista(pedidos: { filial: string }[], ordem: string[]): string {
  const por = new Map<string, number>();
  for (const p of pedidos) por.set(p.filial, (por.get(p.filial) ?? 0) + 1);
  const pos = (f: string) => { const i = ordem.indexOf(f); return i < 0 ? 99 : i; };
  const partes = [...por].sort((a, b) => pos(a[0]) - pos(b[0]) || a[0].localeCompare(b[0], "pt-BR")).map(([f, n]) => `${f} ${n}`);
  return `${pedidos.length} ${pedidos.length === 1 ? "marmita" : "marmitas"} (${partes.join(", ")})`;
}

/** Confere o que a pessoa digitou para um número novo. `telefone` já vem normalizado (55 + DDD + número) ou nulo. */
export function problemaDoDestino(cfg: ConfigLista, novo: { nome: string; telefone: string | null; filial: string }, filiais: string[]): string | null {
  if (!novo.nome.trim()) return "Escreva de quem é o número.";
  if (!novo.telefone) return "Confira o número: DDD e os 9 dígitos do celular.";
  if (novo.filial && !filiais.includes(novo.filial)) return "Escolha a filial.";
  if (cfg.destinos.length >= DESTINOS_MAX) return `Cabem até ${DESTINOS_MAX} números.`;
  if (cfg.destinos.some((d) => d.telefone === novo.telefone && (!d.filial || !novo.filial || d.filial === novo.filial))) return "Esse número já recebe essa lista.";
  return null;
}

/** (51) 9••••-1234: dá para reconhecer sem mostrar o número inteiro na tela. */
export const telefoneCurto = (t: string) => `(${t.slice(2, 4)}) ${t.slice(4, 5)}••••-${t.slice(-4)}`;
