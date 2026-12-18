import { origemConfiavel } from "./oauth";

// O endereço público do conector, tirado do pedido mas só quando o host é
// nosso: o domínio do restaurante (brasarestaurante.com.br), os sistemas dos
// clientes (*.motelli.com.br), *.vercel.app e localhost no desenvolvimento.
// Tudo o que o Claude lê nos documentos de descoberta (/.well-known/...) sai
// daqui, e o "resource" precisa bater com o endereço que o dono colou no
// Claude. Outro domínio novo entra em CONECTOR_DOMINIOS (separados por vírgula).

const PADRAO = ["brasarestaurante.com.br", "motelli.com.br"];

function dominios(): string[] {
  const extra = (process.env.CONECTOR_DOMINIOS ?? "")
    .split(",")
    .map((d) => d.trim())
    .filter(Boolean);
  return [...PADRAO, ...extra];
}

export function origemDeHost(host: string | null, proto: string | null): string | null {
  const origem = origemConfiavel(host, proto, dominios(), process.env.NODE_ENV === "production");
  // motelli.com.br puro é o site da marca (o proxy manda tudo para /motelli):
  // o conector mora nos sistemas, nunca ali.
  if (origem && /^https?:\/\/(www\.)?motelli\.com\.br(:\d+)?$/i.test(origem)) return null;
  return origem;
}

export function origemDoPedido(req: Request): string | null {
  const h = req.headers;
  return origemDeHost(h.get("x-forwarded-host") ?? h.get("host"), h.get("x-forwarded-proto") ?? new URL(req.url).protocol.replace(":", ""));
}

/** O endereço que o dono cola no Claude: o do sistema aberto agora. */
export function enderecoDoConector(origemAtual: string | null): string {
  return `${origemAtual ?? "http://localhost:3000"}/mcp`;
}

export const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, MCP-Protocol-Version",
};
