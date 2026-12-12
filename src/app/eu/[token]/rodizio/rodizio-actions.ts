"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { createAdminClient } from "@/lib/supabase/admin";
import { pinConfere } from "@/lib/pin-colaborador";
import { MESAS_MAX, mesaExiste, type PedidoRodizio, type FracaoRodizio } from "@/lib/rodizio";
import { explicarErro } from "@/lib/erro-amigavel";

// Garçom pelo app pessoal: colaborador ativo, com "faz garçom" e PIN batendo.
// (Mesma regra do modo garçom — o rodízio faz parte dele.)
export async function colabRodizio(token: string) {
  const admin = createAdminClient();
  const { data } = await admin
    .from("colaboradores")
    .select("id, nome, ativo, faz_garcom, pin, empresa_id")
    .eq("token", token)
    .maybeSingle();
  if (!data || !data.ativo || !data.faz_garcom) return null;
  const jar = await cookies();
  const pin = jar.get(`eu_${token}`)?.value ?? "";
  if (!data.pin || !(await pinConfere(token, pin))) return null;
  return { id: data.id as string, nome: data.nome as string, empresaId: (data.empresa_id as string | null) ?? null };
}

export type SaborRodizio = { id: string; nome: string; tipo: "salgada" | "doce" };

export async function saboresRodizio(): Promise<SaborRodizio[]> {
  const admin = createAdminClient();
  const { data } = await admin
    .from("pdv_pizza_sabores")
    .select("id, nome, tipo")
    .eq("ativo", true)
    .eq("rodizio", true)
    .order("tipo")
    .order("nome");
  return ((data as { id: string; nome: string; tipo: string }[]) ?? []).map((s) => ({
    id: s.id,
    nome: s.nome.replace(/🆕/g, "").trim(),
    tipo: s.tipo === "doce" ? "doce" : "salgada",
  }));
}

// Pedidos abertos de uma mesa (pro garçom responder ao cliente).
export async function pedidosDaMesa(mesa: number): Promise<PedidoRodizio[]> {
  const admin = createAdminClient();
  const { data } = await admin
    .from("pedidos_rodizio")
    .select("id, mesa, sabor, tipo, molho, fracao, quantidade, observacao, status, criado_em, forno_em, pronto_em, garcom")
    .eq("mesa", mesa)
    .in("status", ["pendente", "forno", "pronto"])
    .gte("criado_em", new Date(Date.now() - 6 * 3600 * 1000).toISOString())
    .order("criado_em", { ascending: false })
    .limit(30);
  return (data as PedidoRodizio[]) ?? [];
}

export async function lancarPedidoRodizio(
  token: string,
  input: { mesa: number; saborId: string; fracao: FracaoRodizio; quantidade: number; observacao: string },
) {
  const colab = await colabRodizio(token);
  if (!colab) return { ok: false as const, mensagem: "Entre com o PIN de novo." };

  const mesa = Math.round(Number(input.mesa));
  if (!mesaExiste(mesa)) return { ok: false as const, mensagem: `Essa mesa não existe. Mesa de 1 a ${MESAS_MAX}.` };
  const fracao: FracaoRodizio = (["inteira", "meia", "quarto"] as const).includes(input.fracao) ? input.fracao : "inteira";
  const quantidade = Math.max(1, Math.min(20, Math.round(Number(input.quantidade) || 1)));

  const admin = createAdminClient();
  const { data: sabor } = await admin
    .from("pdv_pizza_sabores")
    .select("id, nome, tipo")
    .eq("id", input.saborId)
    .maybeSingle();
  if (!sabor) return { ok: false as const, mensagem: "Escolha o sabor na lista." };

  const { error } = await admin.from("pedidos_rodizio").insert({
    mesa,
    sabor: String(sabor.nome).replace(/🆕/g, "").trim(),
    sabor_id: sabor.id,
    tipo: sabor.tipo === "doce" ? "doce" : "salgada",
    fracao,
    quantidade,
    observacao: (input.observacao || "").trim().slice(0, 120) || null,
    colaborador_id: colab.id,
    garcom: colab.nome,
  });
  if (error) return { ok: false as const, mensagem: explicarErro(error) };
  revalidatePath(`/eu/${token}/rodizio`);
  return { ok: true as const };
}

// ── Massas do rodízio ──────────────────────────────────────────────────────
// A folha da mesa lista as massas e os molhos; a pessoa escolhe um de cada e
// ganha uma porção pequena. A lista é a do cadastro (Rodízio → Massas).
export type OpcaoMassa = { id: string; nome: string };

export async function massasRodizio(token: string): Promise<{ massas: OpcaoMassa[]; molhos: OpcaoMassa[] }> {
  const colab = await colabRodizio(token);
  if (!colab) return { massas: [], molhos: [] };
  const admin = createAdminClient();
  let q = admin.from("rodizio_massas").select("id, nome, grupo").eq("ativo", true).order("ordem").order("nome").limit(200);
  if (colab.empresaId) q = q.eq("empresa_id", colab.empresaId);
  const { data } = await q;
  const linhas = (data as { id: string; nome: string; grupo: string }[]) ?? [];
  const de = (g: string) => linhas.filter((l) => l.grupo === g).map((l) => ({ id: l.id, nome: l.nome }));
  return { massas: de("massa"), molhos: de("molho") };
}

export async function lancarMassaRodizio(
  token: string,
  input: { mesa: number; massaId: string; molhoId: string | null; quantidade: number; observacao: string },
) {
  const colab = await colabRodizio(token);
  if (!colab) return { ok: false as const, mensagem: "Entre com o PIN de novo." };

  const mesa = Math.round(Number(input.mesa));
  if (!mesaExiste(mesa)) return { ok: false as const, mensagem: `Essa mesa não existe. Mesa de 1 a ${MESAS_MAX}.` };
  const quantidade = Math.max(1, Math.min(20, Math.round(Number(input.quantidade) || 1)));

  // Confere as duas escolhas na lista de hoje (ativas, da mesma casa): a tela
  // pode estar aberta desde antes de alguém desligar uma massa.
  const { massas, molhos } = await massasRodizio(token);
  const massa = massas.find((m) => m.id === input.massaId);
  if (!massa) return { ok: false as const, mensagem: "Escolha a massa na lista." };
  const molho = input.molhoId ? molhos.find((m) => m.id === input.molhoId) : null;
  if (molhos.length > 0 && !molho) return { ok: false as const, mensagem: "Escolha o molho na lista." };

  const admin = createAdminClient();
  const { error } = await admin.from("pedidos_rodizio").insert({
    mesa,
    sabor: massa.nome,
    molho: molho?.nome ?? null,
    tipo: "massa",
    quantidade,
    observacao: (input.observacao || "").trim().slice(0, 120) || null,
    colaborador_id: colab.id,
    garcom: colab.nome,
    ...(colab.empresaId ? { empresa_id: colab.empresaId } : {}),
  });
  if (error) return { ok: false as const, mensagem: explicarErro(error) };
  revalidatePath(`/eu/${token}/rodizio`);
  return { ok: true as const };
}

// O garçom lançou errado e ainda não foi pro forno: pode desfazer.
export async function cancelarPedidoRodizio(token: string, id: string) {
  const colab = await colabRodizio(token);
  if (!colab) return { ok: false as const, mensagem: "Entre com o PIN de novo." };
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("pedidos_rodizio")
    .update({ status: "cancelado", cancelado_em: new Date().toISOString() })
    .eq("id", id)
    .eq("status", "pendente")
    .select("id");
  if (error) return { ok: false as const, mensagem: explicarErro(error) };
  if (!data || data.length === 0) return { ok: false as const, mensagem: "A cozinha já pegou este pedido. Fale com a cozinha." };
  return { ok: true as const };
}
