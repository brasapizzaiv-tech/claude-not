// Aviso no navegador (Web Push), sem biblioteca: a mensagem vai cifrada para
// a chave do celular (RFC 8291, aes128gcm) e assinada com a nossa (RFC 8292,
// VAPID). O teste confere com o exemplo oficial da RFC.
import { createCipheriv, createECDH, createPrivateKey, hkdfSync, randomBytes, sign } from "node:crypto";

export type ChaveVapid = { publica: string; privada: string };
export type Destino = { endereco: string; p256dh: string; auth: string };

const de = (s: string) => Buffer.from(s, "base64url");
const hkdf = (chave: Buffer, sal: Buffer, info: Buffer, n: number) => Buffer.from(hkdfSync("sha256", chave, sal, info, n));

export function novaChaveVapid(): ChaveVapid {
  const e = createECDH("prime256v1");
  const publica = e.generateKeys();
  // A chave privada pode vir com zeros à esquerda cortados: completa 32 bytes.
  return { publica: publica.toString("base64url"), privada: Buffer.concat([Buffer.alloc(32), e.getPrivateKey()]).subarray(-32).toString("base64url") };
}

/** Corpo cifrado. `fixo` só existe para o teste repetir o exemplo da RFC. */
export function cifrar(texto: string, d: Pick<Destino, "p256dh" | "auth">, fixo?: { privada: string; sal: string }): Buffer {
  const e = createECDH("prime256v1");
  if (fixo) e.setPrivateKey(de(fixo.privada)); else e.generateKeys();
  const minha = e.getPublicKey();
  const dele = de(d.p256dh);
  const sal = fixo ? de(fixo.sal) : randomBytes(16);
  const ikm = hkdf(e.computeSecret(dele), de(d.auth), Buffer.concat([Buffer.from("WebPush: info\0"), dele, minha]), 32);
  const cek = hkdf(ikm, sal, Buffer.from("Content-Encoding: aes128gcm\0"), 16);
  const nonce = hkdf(ikm, sal, Buffer.from("Content-Encoding: nonce\0"), 12);
  const c = createCipheriv("aes-128-gcm", cek, nonce);
  const corpo = Buffer.concat([c.update(Buffer.concat([Buffer.from(texto, "utf8"), Buffer.from([2])])), c.final(), c.getAuthTag()]);
  const tamanho = Buffer.alloc(4);
  tamanho.writeUInt32BE(4096);
  return Buffer.concat([sal, tamanho, Buffer.from([minha.length]), minha, corpo]);
}

export function autorizacao(endereco: string, k: ChaveVapid, contato: string, agora = Date.now()): string {
  const pub = de(k.publica);
  const chave = createPrivateKey({ key: { kty: "EC", crv: "P-256", x: pub.subarray(1, 33).toString("base64url"), y: pub.subarray(33).toString("base64url"), d: k.privada }, format: "jwk" });
  const p = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const corpo = `${p({ typ: "JWT", alg: "ES256" })}.${p({ aud: new URL(endereco).origin, exp: Math.floor(agora / 1000) + 12 * 3600, sub: contato })}`;
  return `vapid t=${corpo}.${sign("sha256", Buffer.from(corpo), { key: chave, dsaEncoding: "ieee-p1363" }).toString("base64url")}, k=${k.publica}`;
}

// O endereço vem do celular de qualquer pessoa e é o SERVIDOR que chama: só
// aceita os serviços de aviso dos navegadores, nunca um endereço qualquer.
const SERVICOS = [/^fcm\.googleapis\.com$/, /(^|\.)push\.services\.mozilla\.com$/, /(^|\.)push\.apple\.com$/, /(^|\.)notify\.windows\.com$/];
export function enderecoDeAviso(url: string): boolean {
  try {
    const u = new URL(url);
    return u.protocol === "https:" && !u.port && !u.username && !u.password && url.length <= 1000 && SERVICOS.some((r) => r.test(u.hostname));
  } catch { return false; }
}
export const chavesValidas = (d: Pick<Destino, "p256dh" | "auth">) => { const p = de(d.p256dh); return p.length === 65 && p[0] === 4 && de(d.auth).length === 16; };

/** "morto" = o celular desinstalou ou bloqueou: o endereço pode ser apagado. */
export async function enviarWebPush(d: Destino, texto: string, k: ChaveVapid, o: { contato: string; segundos: number }): Promise<"ok" | "morto" | "falhou"> {
  try {
    const r = await fetch(d.endereco, {
      method: "POST",
      headers: { Authorization: autorizacao(d.endereco, k, o.contato), "Content-Encoding": "aes128gcm", "Content-Type": "application/octet-stream", TTL: String(Math.max(0, Math.round(o.segundos))), Urgency: "high" },
      body: new Uint8Array(cifrar(texto, d)),
      redirect: "error",
      signal: AbortSignal.timeout(8000),
    });
    if (r.ok) return "ok";
    return r.status === 404 || r.status === 410 ? "morto" : "falhou";
  } catch { return "falhou"; }
}
