import { CORS } from "@/lib/conector/endereco";
import { renovar, trocarCodigo } from "@/lib/conector/servidor";

// Onde o Claude troca o código do "Permitir" pelo acesso, e renova o acesso
// (migration 0367). Corpo em application/x-www-form-urlencoded, como manda o
// OAuth; JSON também é aceito.

export const runtime = "nodejs";

function erro(status: number, error: string, descricao: string) {
  return Response.json({ error, error_description: descricao }, { status, headers: { ...CORS, "Cache-Control": "no-store" } });
}

async function lerCorpo(req: Request): Promise<Record<string, string>> {
  const tipo = req.headers.get("content-type") ?? "";
  if (tipo.includes("application/json")) {
    const j = (await req.json()) as Record<string, unknown>;
    return Object.fromEntries(Object.entries(j ?? {}).filter(([, v]) => typeof v === "string")) as Record<string, string>;
  }
  return Object.fromEntries(new URLSearchParams(await req.text()));
}

export async function POST(req: Request) {
  let c: Record<string, string>;
  try {
    c = await lerCorpo(req);
  } catch {
    return erro(400, "invalid_request", "Corpo inválido.");
  }
  // Cliente público: o client_id vem no corpo (ou no Basic, se o cliente insistir).
  let clienteId = c.client_id ?? "";
  const basic = /^Basic\s+(.+)$/i.exec(req.headers.get("authorization") ?? "")?.[1];
  if (!clienteId && basic) {
    try {
      clienteId = decodeURIComponent(Buffer.from(basic, "base64").toString("utf8").split(":")[0] ?? "");
    } catch {
      /* fica vazio */
    }
  }

  let r;
  if (c.grant_type === "authorization_code") {
    if (!c.code || !c.redirect_uri || !c.code_verifier || !clienteId) return erro(400, "invalid_request", "Faltam code, redirect_uri, code_verifier ou client_id.");
    r = await trocarCodigo({ codigo: c.code, clienteId, redirectUri: c.redirect_uri, verificador: c.code_verifier });
  } else if (c.grant_type === "refresh_token") {
    if (!c.refresh_token) return erro(400, "invalid_request", "Falta refresh_token.");
    r = await renovar({ renovar: c.refresh_token, clienteId });
  } else {
    return erro(400, "unsupported_grant_type", "Só authorization_code e refresh_token.");
  }
  if ("erro" in r) return erro(r.erro === "server_error" ? 500 : 400, r.erro, r.descricao);
  return Response.json(
    { access_token: r.access_token, token_type: "Bearer", expires_in: r.expires_in, refresh_token: r.refresh_token, scope: "sistema" },
    { headers: { ...CORS, "Cache-Control": "no-store", Pragma: "no-cache" } },
  );
}

export function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS });
}
