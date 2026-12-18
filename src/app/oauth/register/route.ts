import { CORS } from "@/lib/conector/endereco";
import { lerRegistro } from "@/lib/conector/oauth";
import { registrarCliente } from "@/lib/conector/servidor";

// Registro automático do Claude (DCR, RFC 7591), migration 0367. Só aceita
// endereços de volta do próprio Claude (src/lib/conector/oauth.ts).

export const runtime = "nodejs";

function erro(status: number, error: string, descricao: string) {
  return Response.json({ error, error_description: descricao }, { status, headers: CORS });
}

export async function POST(req: Request) {
  let corpo: unknown;
  try {
    corpo = await req.json();
  } catch {
    return erro(400, "invalid_client_metadata", "Corpo JSON inválido.");
  }
  const r = lerRegistro(corpo);
  if (!r.ok) return erro(400, r.erro, r.descricao);
  const salvo = await registrarCliente(r.nome, r.uris);
  if ("erro" in salvo) {
    return salvo.erro === "muitos"
      ? erro(429, "temporarily_unavailable", "Muitos registros agora. Tente em alguns minutos.")
      : erro(500, "server_error", "Não consegui registrar. Tente de novo.");
  }
  return Response.json(
    {
      client_id: salvo.id,
      client_id_issued_at: Math.floor(Date.now() / 1000),
      client_name: r.nome,
      redirect_uris: r.uris,
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
      token_endpoint_auth_method: "none",
    },
    { status: 201, headers: CORS },
  );
}

export function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS });
}
