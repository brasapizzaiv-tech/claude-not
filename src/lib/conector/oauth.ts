import { createHash, randomBytes } from "node:crypto";

// Regras do login do conector (OAuth 2.1 com PKCE), sem banco e sem Next:
// o teste roda direto (scripts/teste-conector.mts).
//
// Quem usa: o Claude (claude.ai, o app do computador e do celular) e o Claude
// Code no computador de quem testa. Só esses endereços podem receber o login
// de volta: sem essa lista, qualquer site registraria um "cliente" com o
// endereço dele, mandaria o link ao dono do restaurante e, com um clique em
// "Permitir", levaria um acesso aos dados.

export const VALIDADE_CODIGO_S = 5 * 60;
export const VALIDADE_ACESSO_S = 60 * 60;
export const VALIDADE_RENOVAR_S = 30 * 24 * 60 * 60;

/** Para onde o Claude pede para o login voltar (documentação do Claude, 2026). */
const VOLTAS_FIXAS = new Set(["https://claude.ai/api/mcp/auth_callback", "https://claude.com/api/mcp/auth_callback"]);

/**
 * O endereço de volta é de um Claude? Os do site são exatos; o do Claude Code
 * é o próprio computador (localhost ou 127.0.0.1, qualquer porta, /callback).
 */
export function voltaPermitida(uri: string): boolean {
  if (VOLTAS_FIXAS.has(uri)) return true;
  let u: URL;
  try {
    u = new URL(uri);
  } catch {
    return false;
  }
  if (u.protocol !== "http:") return false;
  if (u.hostname !== "localhost" && u.hostname !== "127.0.0.1") return false;
  if (u.username || u.password || u.hash) return false;
  return u.pathname === "/callback";
}

/** O nome que a tela mostra: o do registro é escrito por quem registrou, então vale o endereço. */
export function nomeDoCliente(uri: string): string {
  if (VOLTAS_FIXAS.has(uri)) return "Claude";
  return "Claude Code (neste computador)";
}

/** Segredo aleatório de 256 bits, com prefixo para reconhecer de onde veio. */
export function novoSegredo(prefixo: string): string {
  return `${prefixo}_${randomBytes(32).toString("base64url")}`;
}

/** O que fica no banco no lugar do segredo. */
export function resumo(segredo: string): string {
  return createHash("sha256").update(segredo).digest("hex");
}

/** PKCE S256: o code_verifier bate com o code_challenge guardado? */
export function pkceConfere(verificador: string, desafio: string): boolean {
  if (!/^[A-Za-z0-9\-._~]{43,128}$/.test(verificador)) return false;
  const calculado = createHash("sha256").update(verificador).digest("base64url");
  return calculado === desafio;
}

export type PedidoDeLogin = {
  clienteId: string;
  redirectUri: string;
  desafio: string;
  estado: string | null;
};

/**
 * Confere os parâmetros do /conectar. Volta:
 *  - `ok` com o pedido limpo;
 *  - `voltar`: o endereço de volta é bom, mas o pedido não (o erro volta para o Claude);
 *  - `parar`: nem o endereço de volta presta (mostra o erro na tela, sem redirecionar).
 */
export function lerPedido(
  p: Record<string, string | undefined>,
  urisDoCliente: readonly string[] | null,
):
  | { tipo: "ok"; pedido: PedidoDeLogin }
  | { tipo: "voltar"; redirectUri: string; erro: string; descricao: string; estado: string | null }
  | { tipo: "parar"; motivo: string } {
  const clienteId = (p.client_id ?? "").trim();
  const redirectUri = (p.redirect_uri ?? "").trim();
  const estado = p.state && p.state.length <= 500 ? p.state : null;
  if (!clienteId || !urisDoCliente) return { tipo: "parar", motivo: "Este pedido de conexão não é de um aplicativo conhecido. Comece de novo pelo Claude." };
  if (!redirectUri || !urisDoCliente.includes(redirectUri) || !voltaPermitida(redirectUri)) {
    return { tipo: "parar", motivo: "O endereço de volta deste pedido não é do Claude. Por segurança, a conexão foi recusada." };
  }
  const volta = (erro: string, descricao: string) => ({ tipo: "voltar" as const, redirectUri, erro, descricao, estado });
  if (p.response_type !== "code") return volta("unsupported_response_type", "Só response_type=code.");
  if (p.code_challenge_method !== "S256") return volta("invalid_request", "PKCE com S256 é obrigatório.");
  const desafio = (p.code_challenge ?? "").trim();
  if (!/^[A-Za-z0-9\-_]{43}$/.test(desafio)) return volta("invalid_request", "code_challenge inválido.");
  return { tipo: "ok", pedido: { clienteId, redirectUri, desafio, estado } };
}

/** O endereço de volta com o código (ou o erro), o state e o emissor. */
export function enderecoDeVolta(redirectUri: string, campos: Record<string, string | null | undefined>): string {
  const u = new URL(redirectUri);
  for (const [k, v] of Object.entries(campos)) if (v) u.searchParams.set(k, v);
  return u.toString();
}

/** Confere o corpo do registro (DCR, RFC 7591). */
export function lerRegistro(
  corpo: unknown,
): { ok: true; nome: string; uris: string[] } | { ok: false; erro: string; descricao: string } {
  if (!corpo || typeof corpo !== "object" || Array.isArray(corpo)) {
    return { ok: false, erro: "invalid_client_metadata", descricao: "Corpo inválido." };
  }
  const c = corpo as Record<string, unknown>;
  const uris = Array.isArray(c.redirect_uris) ? c.redirect_uris.filter((u): u is string => typeof u === "string") : [];
  if (uris.length === 0 || uris.length > 5 || uris.length !== (c.redirect_uris as unknown[]).length) {
    return { ok: false, erro: "invalid_redirect_uri", descricao: "redirect_uris é obrigatório (até 5)." };
  }
  const ruim = uris.find((u) => !voltaPermitida(u));
  if (ruim) return { ok: false, erro: "invalid_redirect_uri", descricao: `Endereço de volta não permitido: ${ruim.slice(0, 200)}` };
  const metodo = c.token_endpoint_auth_method;
  if (metodo !== undefined && metodo !== "none") {
    return { ok: false, erro: "invalid_client_metadata", descricao: "Só clientes públicos (token_endpoint_auth_method none)." };
  }
  const nome = typeof c.client_name === "string" && c.client_name.trim() ? c.client_name.trim().slice(0, 120) : "Claude";
  return { ok: true, nome, uris };
}

/**
 * O endereço público deste servidor, só se o host for nosso (nunca o que o
 * pedido inventar): os domínios do sistema (e subdomínios), *.vercel.app e,
 * fora da produção, localhost.
 */
export function origemConfiavel(host: string | null, proto: string | null, marcas: readonly string[], producao: boolean): string | null {
  const limpo = (host ?? "").trim().toLowerCase();
  if (!limpo || !/^[a-z0-9.\-]+(:\d+)?$/.test(limpo)) return null;
  const semPorta = limpo.split(":")[0];
  for (const marca of marcas) {
    const m = marca.trim().toLowerCase();
    if (m && (semPorta === m || semPorta.endsWith("." + m))) return `https://${limpo}`;
  }
  if (semPorta.endsWith(".vercel.app")) return `https://${limpo}`;
  if (!producao && (semPorta === "localhost" || semPorta.endsWith(".localhost") || semPorta === "127.0.0.1")) {
    return `${proto === "https" ? "https" : "http"}://${limpo}`;
  }
  return null;
}

