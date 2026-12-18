import { CORS, origemDoPedido } from "./endereco";

// Descoberta do conector do Claude (RFC 9728): "este recurso (/mcp) é
// protegido, e quem dá o acesso é este mesmo servidor". Migration 0367.
// Respondido em /.well-known/oauth-protected-resource e no mesmo caminho
// com /mcp no fim, que é o primeiro que o Claude procura.

export function recursoProtegido(req: Request): Response {
  const origem = origemDoPedido(req);
  if (!origem) return new Response("Endereço desconhecido.", { status: 404 });
  return Response.json(
    {
      resource: `${origem}/mcp`,
      authorization_servers: [origem],
      bearer_methods_supported: ["header"],
      scopes_supported: ["sistema"],
      resource_name: "Motelli",
    },
    { headers: { ...CORS, "Cache-Control": "public, max-age=300" } },
  );
}

/** Descoberta do login (RFC 8414): onde registrar, onde o dono clica "Permitir" e onde o código vira acesso. */
export function servidorDeLogin(req: Request): Response {
  const origem = origemDoPedido(req);
  if (!origem) return new Response("Endereço desconhecido.", { status: 404 });
  return Response.json(
    {
      issuer: origem,
      authorization_endpoint: `${origem}/conectar`,
      token_endpoint: `${origem}/oauth/token`,
      registration_endpoint: `${origem}/oauth/register`,
      response_types_supported: ["code"],
      grant_types_supported: ["authorization_code", "refresh_token"],
      code_challenge_methods_supported: ["S256"],
      token_endpoint_auth_methods_supported: ["none"],
      scopes_supported: ["sistema"],
      authorization_response_iss_parameter_supported: true,
    },
    { headers: { ...CORS, "Cache-Control": "public, max-age=300" } },
  );
}

export function preflight(): Response {
  return new Response(null, { status: 204, headers: CORS });
}
