"use server";

import { lerDinheiro } from "@/lib/dinheiro";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { exigirAcesso } from "@/lib/permissoes-server";
import { explicarErro } from "@/lib/erro-amigavel";
import { COLUNAS_ENDERECO, ordenarEnderecos, type EnderecoCliente } from "@/lib/cliente-enderecos";

// Cadastro de clientes: só quem vende ou fatura (auditoria, 08/11/2026: antes
// qualquer funcionário logado salvava e removia).
export async function salvarCliente(formData: FormData) {
  await exigirAcesso("/clientes");
  const supabase = await createClient();
  const id = (formData.get("id") as string) || null;
  const nome = ((formData.get("nome") as string) || "").trim();
  if (!nome) return { ok: false as const, mensagem: "Informe o nome." };
  const t = (c: string) => ((formData.get(c) as string) || "").trim() || null;
  const payload = {
    nome,
    cpf_cnpj: t("cpf_cnpj"),
    ie: t("ie"),
    email: t("email"),
    telefone: t("telefone"),
    cep: t("cep"),
    logradouro: t("logradouro"),
    numero: t("numero"),
    complemento: t("complemento"),
    bairro: t("bairro"),
    municipio: t("municipio"),
    uf: t("uf"),
    cod_municipio: t("cod_municipio"),
    // WhatsApp: "sim" / "nao" / vazio (nunca perguntado — base importada).
    ...((): Record<string, unknown> => {
      const v = String(formData.get("aceita_promocoes") ?? "");
      if (v === "sim") return { aceita_promocoes: true, aceita_promocoes_em: new Date().toISOString(), wpp_sair_em: null };
      if (v === "nao") return { aceita_promocoes: false };
      return { aceita_promocoes: null };
    })(),
    nascimento: /^\d{4}-\d{2}-\d{2}$/.test(String(formData.get("nascimento") ?? "")) ? String(formData.get("nascimento")) : null,
    aceita_aniversario: formData.get("aceita_aniversario") === "on",
    // Sem benefícios (convênio): sem promoção no WhatsApp, sem cashback, sem
    // cupom. Ao marcar, o banco zera o saldo de cashback (migration 0341).
    sem_beneficios: formData.get("sem_beneficios") === "on",
    sem_beneficios_motivo: formData.get("sem_beneficios") === "on" ? t("sem_beneficios_motivo") : null,
    // Teto do fiado ("Saldo cliente" no caixa). Vazio = sem limite.
    limite_credito: (() => {
      const v = ((formData.get("limite_credito") as string) || "").trim();
      if (!v) return null;
      const n = lerDinheiro(v);
      return n !== null && n >= 0 ? n : null;
    })(),
  };
  const { data, error } = id
    ? await supabase.from("clientes").update(payload).eq("id", id)
    : await supabase.from("clientes").insert(payload).select("id").single();
  revalidatePath("/clientes");
  if (error) return { ok: false as const, mensagem: explicarErro(error) };
  return { ok: true as const, id: id ?? (data as { id: string } | null)?.id ?? null };
}

// ------------------------------------------------------------------ cashback
export type MovCashback = {
  id: string; tipo: "credito" | "resgate" | "ajuste"; valor: number; restante: number | null;
  expira_em: string | null; estornado_em: string | null; criado_em: string; obs: string | null;
  pedido_id: string | null; comanda_id: string | null; criado_por: string | null;
  numero: number | null;
};

// Saldo + extrato do cashback de um cliente (janela "Cashback" na lista).
export async function extratoCashback(clienteId: string) {
  await exigirAcesso("/clientes");
  if (!/^[0-9a-f-]{36}$/i.test(clienteId)) return { ok: false as const, mensagem: "Cliente inválido." };
  const supabase = await createClient();
  const [{ data: saldo }, { data: movs, error }, { data: cfg }] = await Promise.all([
    supabase.rpc("cashback_saldo", { p_cliente: clienteId }),
    supabase.from("cashback_mov")
      .select("id, tipo, valor, restante, expira_em, estornado_em, criado_em, obs, pedido_id, comanda_id, criado_por, delivery_pedidos(numero_turno)")
      .eq("cliente_id", clienteId).order("criado_em", { ascending: false }).limit(100),
    supabase.from("cashback_config").select("validade_dias, percentual, ativo").maybeSingle(),
  ]);
  if (error) return { ok: false as const, mensagem: explicarErro(error) };
  const lista = ((movs ?? []) as unknown as (Omit<MovCashback, "numero"> & { delivery_pedidos: { numero_turno: number | null } | { numero_turno: number | null }[] | null })[])
    .map(({ delivery_pedidos: dp, ...m }) => ({ ...m, numero: (Array.isArray(dp) ? dp[0] : dp)?.numero_turno ?? null }));
  const c = cfg as { validade_dias: number; percentual: number; ativo: boolean } | null;
  return { ok: true as const, saldo: Number(saldo ?? 0), movs: lista, validadeDias: c?.validade_dias ?? 30, percentual: Number(c?.percentual ?? 0), ativo: !!c?.ativo };
}

// Pôr (valor > 0) ou tirar (valor < 0) cashback na mão, com motivo. Só o dono
// (a função do banco confere de novo — SEC-09).
export async function ajustarCashback(clienteId: string, valor: number, motivo: string) {
  await exigirAcesso("/clientes");
  if (!/^[0-9a-f-]{36}$/i.test(clienteId)) return { ok: false as const, mensagem: "Cliente inválido." };
  const v = Math.round(Number(valor) * 100) / 100;
  if (!Number.isFinite(v) || v === 0) return { ok: false as const, mensagem: "Informe o valor." };
  if (Math.abs(v) > 1000) return { ok: false as const, mensagem: "Valor alto demais para um ajuste de cashback." };
  const m = String(motivo ?? "").trim().slice(0, 200);
  if (!m) return { ok: false as const, mensagem: "Escreva o motivo (fica no extrato)." };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("cashback_ajustar", { p_cliente: clienteId, p_valor: v, p_motivo: m });
  if (error) {
    const txt = error.message || "";
    if (txt.includes("so_dono")) return { ok: false as const, mensagem: "Só o dono ajusta o cashback." };
    if (txt.includes("sem_beneficios")) return { ok: false as const, mensagem: "Este cliente está sem benefícios. Tire a marcação no cadastro antes de dar cashback." };
    return { ok: false as const, mensagem: explicarErro(error) };
  }
  revalidatePath("/clientes");
  return { ok: true as const, saldo: Number(data ?? 0) };
}

// LGPD (SEC-16, migration 0299): "Remover" apaga os dados pessoais do cliente
// em todo o sistema (nome, telefone, endereço, CPF/CNPJ — nos pedidos,
// reservas, vales e mensagens também). Valores, fiado, cashback e notas
// fiscais ficam. Quem ainda deve fiado não sai. Não dá pra desfazer.
export async function excluirCliente(id: string) {
  await exigirAcesso("/clientes");
  if (!/^[0-9a-f-]{36}$/i.test(id)) return { ok: false as const, mensagem: "Cliente inválido." };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("anonimizar_cliente", { p_cliente: id });
  revalidatePath("/clientes");
  if (error) return { ok: false as const, mensagem: "Não consegui apagar agora. Tente de novo." };
  const r = data as { ok: boolean; erro?: string } | null;
  if (!r?.ok) return { ok: false as const, mensagem: r?.erro ?? "Não consegui apagar." };
  return { ok: true as const };
}

// ------------------------------------------------- endereços de entrega (0356)
// Cada cliente tem uma lista de endereços de entrega. Ela se enche sozinha a
// cada pedido de entrega (gatilho no banco) e pode ser arrumada aqui.
const ID = /^[0-9a-f-]{36}$/i;

export async function enderecosDoCadastro(clienteId: string): Promise<EnderecoCliente[]> {
  await exigirAcesso("/clientes");
  if (!ID.test(clienteId)) return [];
  const supabase = await createClient();
  const { data } = await supabase.from("cliente_enderecos").select(COLUNAS_ENDERECO).eq("cliente_id", clienteId).limit(50);
  return ordenarEnderecos((data ?? []) as unknown as EnderecoCliente[]);
}

export async function salvarEnderecoCliente(d: {
  id?: string | null; clienteId: string; apelido: string; logradouro: string; numero: string;
  complemento: string; bairro: string; municipio: string; cep: string; referencia: string;
}): Promise<{ ok: true; lista: EnderecoCliente[] } | { ok: false; mensagem: string }> {
  await exigirAcesso("/clientes");
  if (!ID.test(d.clienteId) || (d.id && !ID.test(d.id))) return { ok: false, mensagem: "Endereço inválido. Feche a janela e abra de novo." };
  const limpo = (v: string, max: number) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max) || null;
  const logradouro = limpo(d.logradouro, 160);
  if (!logradouro) return { ok: false, mensagem: "Informe a rua." };
  const linha = {
    apelido: limpo(d.apelido, 30), logradouro, numero: limpo(d.numero, 20), complemento: limpo(d.complemento, 120),
    bairro: limpo(d.bairro, 80), municipio: limpo(d.municipio, 60),
    cep: String(d.cep ?? "").replace(/\D/g, "").slice(0, 8) || null, referencia: limpo(d.referencia, 160),
  };
  const supabase = await createClient();
  const { error } = d.id
    ? await supabase.from("cliente_enderecos").update(linha).eq("id", d.id).eq("cliente_id", d.clienteId)
    : await supabase.from("cliente_enderecos").insert({ ...linha, cliente_id: d.clienteId });
  if (error?.code === "23505") return { ok: false, mensagem: "Esse cliente já tem um endereço com essa rua e esse número. Altere o que já existe." };
  if (error) return { ok: false, mensagem: explicarErro(error) };
  return { ok: true, lista: await enderecosDoCadastro(d.clienteId) };
}

export async function excluirEnderecoCliente(clienteId: string, id: string): Promise<{ ok: true; lista: EnderecoCliente[] } | { ok: false; mensagem: string }> {
  await exigirAcesso("/clientes");
  if (!ID.test(clienteId) || !ID.test(id)) return { ok: false, mensagem: "Endereço inválido. Feche a janela e abra de novo." };
  const supabase = await createClient();
  const { error } = await supabase.from("cliente_enderecos").delete().eq("id", id).eq("cliente_id", clienteId);
  if (error) return { ok: false, mensagem: "Não consegui excluir agora. Confira a internet e tente de novo." };
  return { ok: true, lista: await enderecosDoCadastro(clienteId) };
}
