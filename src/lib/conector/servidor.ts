import { createAdminClient } from "@/lib/supabase/admin";
import {
  VALIDADE_ACESSO_S,
  VALIDADE_CODIGO_S,
  VALIDADE_RENOVAR_S,
  nomeDoCliente,
  novoSegredo,
  pkceConfere,
  resumo,
} from "./oauth";

// O banco do conector do Claude (migration 0367). Usa a chave mestra porque,
// como o app da equipe e a TV, recebe só um segredo e precisa achar de quem
// ele é antes de saber a empresa. Daqui só sai: quem é a pessoa e qual
// empresa. Os dados do restaurante são lidos depois por adminDaEmpresa, que
// prende toda consulta à empresa.
//
// Só o DONO liga o Claude (decisão do Rafael, 18/12/2026): o perfil é relido a
// cada pergunta, então quem deixa de ser dono (ou a empresa desativada) perde
// o acesso na hora, sem esperar o acesso vencer.

export type Empresa = { id: string; nome: string; modulos: string[] | null };

export type Pessoa = {
  usuarioId: string;
  empresa: Empresa;
  nome: string | null;
  dono: boolean;
  permissoes: string[];
};

type PerfilLinha = { nome: string | null; papel: string | null; permissoes: string[] | null; empresa_id: string | null };
type EmpresaLinha = { id: string; nome: string; ativo: boolean | null; modulos: string[] | null };

/** Quem pode ligar o Claude: só o dono. */
export function podeLigar(p: { dono: boolean }): boolean {
  return p.dono;
}

/** A pessoa agora, lida do perfil: login, papel e empresa de hoje (null = não vale mais). */
export async function pessoaAgora(usuarioId: string): Promise<Pessoa | null> {
  const admin = createAdminClient();
  const { data: perfil } = await admin
    .from("profiles")
    .select("nome, papel, permissoes, empresa_id")
    .eq("id", usuarioId)
    .maybeSingle();
  const p = perfil as PerfilLinha | null;
  if (!p?.empresa_id) return null;
  const { data: emp } = await admin.from("empresas").select("id, nome, ativo, modulos").eq("id", p.empresa_id).maybeSingle();
  const e = emp as EmpresaLinha | null;
  if (!e || e.ativo === false) return null;
  const nome = p.nome?.trim() && !p.nome.includes("@") ? p.nome.trim() : null;
  return {
    usuarioId,
    empresa: { id: e.id, nome: e.nome, modulos: Array.isArray(e.modulos) ? e.modulos : null },
    nome,
    dono: p.papel === "dono",
    permissoes: p.permissoes ?? [],
  };
}

/** A pessoa nesta empresa, ainda dono? (para o acesso de uma empresa certa) */
async function donoNaEmpresa(usuarioId: string, empresaId: string): Promise<Pessoa | null> {
  const p = await pessoaAgora(usuarioId);
  if (!p || p.empresa.id !== empresaId || !podeLigar(p)) return null;
  return p;
}

/** As voltas registradas por este cliente, ou null se ele não existe. */
export async function voltasDoCliente(clienteId: string): Promise<string[] | null> {
  if (!/^mtc_[A-Za-z0-9_-]{10,80}$/.test(clienteId)) return null;
  const { data } = await createAdminClient().from("conector_clientes").select("redirect_uris").eq("id", clienteId).maybeSingle();
  return (data as { redirect_uris: string[] } | null)?.redirect_uris ?? null;
}

/** Registro automático (DCR). Freio: muitos registros na última hora param tudo. */
export async function registrarCliente(nome: string, uris: string[]): Promise<{ id: string } | { erro: "muitos" | "falha" }> {
  const admin = createAdminClient();
  const umaHora = new Date(Date.now() - 3600_000).toISOString();
  const { count } = await admin.from("conector_clientes").select("id", { count: "exact", head: true }).gte("criado_em", umaHora);
  if ((count ?? 0) >= 300) return { erro: "muitos" };
  const id = novoSegredo("mtc").slice(0, 40);
  const { error } = await admin.from("conector_clientes").insert({ id, nome, redirect_uris: uris });
  return error ? { erro: "falha" } : { id };
}

/** O "Permitir": grava o código (só o resumo) e devolve o código para ir ao Claude. */
export async function criarCodigo(
  pessoa: Pessoa,
  pedido: { clienteId: string; redirectUri: string; desafio: string },
): Promise<string | null> {
  if (!podeLigar(pessoa)) return null;
  const codigo = novoSegredo("mtcode");
  const { error } = await createAdminClient()
    .from("conector_codigos")
    .insert({
      hash: resumo(codigo),
      empresa_id: pessoa.empresa.id,
      cliente_id: pedido.clienteId,
      usuario_id: pessoa.usuarioId,
      redirect_uri: pedido.redirectUri,
      desafio: pedido.desafio,
      expira_em: new Date(Date.now() + VALIDADE_CODIGO_S * 1000).toISOString(),
    });
  return error ? null : codigo;
}

export type Tokens = { access_token: string; refresh_token: string; expires_in: number };
export type ErroToken = { erro: "invalid_grant" | "invalid_request" | "server_error"; descricao: string };

function datas() {
  const agora = Date.now();
  return {
    token_expira: new Date(agora + VALIDADE_ACESSO_S * 1000).toISOString(),
    renovar_expira: new Date(agora + VALIDADE_RENOVAR_S * 1000).toISOString(),
  };
}

/** Troca o código pelo acesso (uma vez só, em até 5 minutos, com o PKCE certo). */
export async function trocarCodigo(p: {
  codigo: string;
  clienteId: string;
  redirectUri: string;
  verificador: string;
}): Promise<Tokens | ErroToken> {
  const admin = createAdminClient();
  // Marca como usado numa operação só: dois pedidos com o mesmo código, um só vence.
  const { data, error } = await admin
    .from("conector_codigos")
    .update({ usado_em: new Date().toISOString() })
    .eq("hash", resumo(p.codigo))
    .is("usado_em", null)
    .gt("expira_em", new Date().toISOString())
    .select("empresa_id, cliente_id, usuario_id, redirect_uri, desafio")
    .maybeSingle();
  if (error) return { erro: "server_error", descricao: "Tente de novo." };
  const c = data as { empresa_id: string; cliente_id: string; usuario_id: string; redirect_uri: string; desafio: string } | null;
  if (!c) return { erro: "invalid_grant", descricao: "Código vencido, já usado ou que não existe." };
  if (c.cliente_id !== p.clienteId || c.redirect_uri !== p.redirectUri) {
    return { erro: "invalid_grant", descricao: "O código não é deste cliente." };
  }
  if (!pkceConfere(p.verificador, c.desafio)) return { erro: "invalid_grant", descricao: "code_verifier não confere." };

  if (!(await donoNaEmpresa(c.usuario_id, c.empresa_id))) {
    return { erro: "invalid_grant", descricao: "Este login não pode mais ligar o Claude nesta empresa." };
  }

  const access = novoSegredo("mtat");
  const refresh = novoSegredo("mtrt");
  const { error: e2 } = await admin.from("conector_acessos").insert({
    empresa_id: c.empresa_id,
    usuario_id: c.usuario_id,
    cliente_id: c.cliente_id,
    cliente_nome: nomeDoCliente(c.redirect_uri),
    token_hash: resumo(access),
    renovar_hash: resumo(refresh),
    ...datas(),
  });
  if (e2) return { erro: "server_error", descricao: "Tente de novo." };
  return { access_token: access, refresh_token: refresh, expires_in: VALIDADE_ACESSO_S };
}

/** Renova: troca os dois segredos (o velho deixa de valer na mesma operação). */
export async function renovar(p: { renovar: string; clienteId: string }): Promise<Tokens | ErroToken> {
  const admin = createAdminClient();
  const velho = resumo(p.renovar);
  const { data: a } = await admin
    .from("conector_acessos")
    .select("id, empresa_id, usuario_id, cliente_id, renovar_expira, desligado_em")
    .eq("renovar_hash", velho)
    .maybeSingle();
  const acesso = a as { id: string; empresa_id: string; usuario_id: string; cliente_id: string; renovar_expira: string; desligado_em: string | null } | null;
  const morto = { erro: "invalid_grant" as const, descricao: "Conexão desligada ou vencida. Conecte de novo." };
  if (!acesso || acesso.desligado_em || acesso.renovar_expira < new Date().toISOString()) return morto;
  if (p.clienteId && p.clienteId !== acesso.cliente_id) return morto;
  if (!(await donoNaEmpresa(acesso.usuario_id, acesso.empresa_id))) return morto;

  const access = novoSegredo("mtat");
  const refresh = novoSegredo("mtrt");
  const { data: trocado } = await admin
    .from("conector_acessos")
    .update({ token_hash: resumo(access), renovar_hash: resumo(refresh), ...datas() })
    .eq("id", acesso.id)
    .eq("renovar_hash", velho)
    .is("desligado_em", null)
    .select("id")
    .maybeSingle();
  if (!trocado) return morto; // outro pedido renovou antes (só um vence)
  return { access_token: access, refresh_token: refresh, expires_in: VALIDADE_ACESSO_S };
}

export type AcessoValido = { id: string; pessoa: Pessoa };

/** O acesso que veio no "Authorization: Bearer": válido, não desligado, de quem ainda é dono. */
export async function acessoDoToken(token: string): Promise<AcessoValido | null> {
  if (!/^mtat_[A-Za-z0-9_-]{20,80}$/.test(token)) return null;
  const admin = createAdminClient();
  const { data } = await admin
    .from("conector_acessos")
    .select("id, empresa_id, usuario_id, token_expira, desligado_em, usado_em")
    .eq("token_hash", resumo(token))
    .maybeSingle();
  const a = data as { id: string; empresa_id: string; usuario_id: string; token_expira: string; desligado_em: string | null; usado_em: string | null } | null;
  if (!a || a.desligado_em || a.token_expira < new Date().toISOString()) return null;
  const pessoa = await donoNaEmpresa(a.usuario_id, a.empresa_id);
  if (!pessoa) return null;
  // "Último uso" na tela: no máximo uma gravação a cada 5 minutos.
  if (!a.usado_em || Date.now() - new Date(a.usado_em).getTime() > 5 * 60_000) {
    await admin.from("conector_acessos").update({ usado_em: new Date().toISOString() }).eq("id", a.id);
  }
  return { id: a.id, pessoa };
}
