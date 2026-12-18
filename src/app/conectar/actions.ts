"use server";

import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import { usuarioDaSessao } from "@/lib/sessao";
import { enderecoDeVolta, lerPedido } from "@/lib/conector/oauth";
import { criarCodigo, pessoaAgora, podeLigar, voltasDoCliente } from "@/lib/conector/servidor";
import { origemDeHost } from "@/lib/conector/endereco";

// O "Permitir" do conector do Claude (migration 0367).

export type EstadoConectar = { erro?: string };

function pedidoDoForm(f: FormData): Record<string, string | undefined> {
  const g = (k: string) => {
    const v = f.get(k);
    return typeof v === "string" ? v : undefined;
  };
  return {
    client_id: g("client_id"),
    redirect_uri: g("redirect_uri"),
    response_type: "code",
    code_challenge: g("code_challenge"),
    code_challenge_method: "S256",
    state: g("state"),
  };
}

async function emissor(): Promise<string | null> {
  const h = await headers();
  return origemDeHost(h.get("x-forwarded-host") ?? h.get("host"), h.get("x-forwarded-proto"));
}

/** Volta do login só para a própria tela /conectar (nunca para fora). */
function voltaSegura(v: unknown): string | null {
  if (typeof v !== "string" || v.length > 2000) return null;
  if (!v.startsWith("/conectar?") && v !== "/conectar") return null;
  if (v.includes("\\") || v.includes("//") || /[\u0000-\u001f]/.test(v)) return null;
  return v;
}

/** "Permitir": confere tudo de novo (o formulário pode ter sido mexido) e volta ao Claude com o código. */
export async function permitir(_anterior: EstadoConectar, formData: FormData): Promise<EstadoConectar> {
  const { user } = await usuarioDaSessao();
  if (!user) return { erro: "Sua sessão terminou. Entre de novo e repita a conexão pelo Claude." };
  const p = pedidoDoForm(formData);
  const lido = lerPedido(p, await voltasDoCliente(p.client_id ?? ""));
  if (lido.tipo !== "ok") return { erro: "Este pedido de conexão não vale mais. Comece de novo pelo Claude." };

  const pessoa = await pessoaAgora(user.id);
  if (!pessoa || !podeLigar(pessoa)) return { erro: "Só o dono do restaurante pode ligar o Claude." };

  const codigo = await criarCodigo(pessoa, lido.pedido);
  if (!codigo) return { erro: "Não consegui criar a conexão. Confira a internet e tente de novo." };
  redirect(enderecoDeVolta(lido.pedido.redirectUri, { code: codigo, state: lido.pedido.estado, iss: await emissor() }));
}

/** "Entrar com outro login": sai deste navegador e volta para cá depois da senha. */
export async function trocarLogin(formData: FormData): Promise<void> {
  const volta = voltaSegura(formData.get("voltar"));
  const supabase = await createClient();
  await supabase.auth.signOut({ scope: "local" });
  redirect(volta ? `/login?next=${encodeURIComponent(volta)}` : "/login");
}

/** "Não permitir": volta ao Claude dizendo que o dono recusou. */
export async function recusar(formData: FormData): Promise<void> {
  const p = pedidoDoForm(formData);
  const lido = lerPedido(p, await voltasDoCliente(p.client_id ?? ""));
  if (lido.tipo !== "ok") redirect("/dashboard");
  redirect(
    enderecoDeVolta(lido.pedido.redirectUri, {
      error: "access_denied",
      error_description: "O dono não permitiu a conexão.",
      state: lido.pedido.estado,
      iss: await emissor(),
    }),
  );
}
