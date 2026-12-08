import { createHmac, timingSafeEqual } from "node:crypto";

// Todo POST do iFood no webhook vem com o cabeçalho X-IFood-Signature: o
// HMAC-SHA256 (em hexadecimal) do corpo CRU, com o client secret do aplicativo
// como chave. Confere sobre os bytes que chegaram, antes de ler o JSON (o
// mesmo JSON com um espaço a mais dá outra assinatura). A homologação manda
// eventos com assinatura errada de propósito: tem que recusar com 401.
export function assinaturaConfere(segredo: string, corpo: string | Uint8Array, assinatura: string | null | undefined): boolean {
  if (!segredo || !assinatura) return false;
  const esperado = createHmac("sha256", segredo).update(corpo).digest("hex");
  const a = Buffer.from(esperado);
  const b = Buffer.from(assinatura.trim().toLowerCase());
  return a.length === b.length && timingSafeEqual(a, b);
}
