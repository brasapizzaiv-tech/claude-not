// Cidades onde o restaurante entrega (Delivery → Config → "Cidades onde
// entrega", guardado em delivery_config.config.cidades). Regras puras, usadas
// pelo painel e pelo app do cliente.
//
// Por que existe (07/12/2026): o campo Cidade nascia escrito "Ivoti" e quem
// mora em Lindolfo Collor não trocava — o mapa achava o endereço dentro de
// Ivoti, a taxa saía da área errada e o motoboy ia pro lugar errado. Com mais
// de uma cidade cadastrada, o app do cliente faz ESCOLHER a cidade.

const CIDADE_PADRAO = "Ivoti"; // o que o campo sempre trouxe, pra quem ainda não cadastrou as cidades

const chave = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\s+/g, " ").trim().toLowerCase();

/** Texto da Config ("Ivoti, Lindolfo Collor" ou uma por linha) → lista limpa, sem repetir. */
export function cidadesDoTexto(texto: string): string[] {
  const vistas = new Set<string>();
  const lista: string[] = [];
  for (const parte of String(texto ?? "").split(/[,;\n]/)) {
    const nome = parte.replace(/\s+/g, " ").trim().slice(0, 60);
    if (nome.length < 2 || vistas.has(chave(nome))) continue;
    vistas.add(chave(nome)); lista.push(nome);
  }
  return lista.slice(0, 30);
}

/** Cidades cadastradas (vazio = ainda não cadastrou). */
export function lerCidades(config: unknown): string[] {
  const c = (config as { cidades?: unknown } | null | undefined)?.cidades;
  return Array.isArray(c) ? cidadesDoTexto(c.filter((x) => typeof x === "string").join("\n")) : [];
}

/** A cidade que o campo traz quando não há o que lembrar: a 1ª cadastrada. */
export const cidadePrincipal = (cidades: string[]) => cidades[0] ?? CIDADE_PADRAO;

/** "lindolfo collor " → "Lindolfo Collor" (como está cadastrada); null se não é uma das cidades. */
export function cidadeDaLista(cidades: string[], texto: string | null | undefined): string | null {
  const k = chave(String(texto ?? ""));
  return (k && cidades.find((c) => chave(c) === k)) || null;
}

/** O app do cliente obriga a escolher quando há mais de uma cidade. */
export const precisaEscolherCidade = (cidades: string[]) => cidades.length > 1;

/** Cidade de um endereço guardado (último pedido do cliente): vale se ainda é
 *  atendida; senão a única cadastrada, ou vazio quando o cliente tem de escolher. */
export function cidadeLembrada(cidades: string[], texto: string | null | undefined): string {
  if (!cidades.length) return String(texto ?? "").trim() || CIDADE_PADRAO;
  return cidadeDaLista(cidades, texto) ?? (precisaEscolherCidade(cidades) ? "" : cidades[0]);
}
