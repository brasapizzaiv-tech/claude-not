"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { createAdminClient } from "@/lib/supabase/admin";
import { pinConfere } from "@/lib/pin-colaborador";
import { SEM_MOLHO, MESAS_MAX, mesaExiste, type PedidoRodizio, type FracaoRodizio } from "@/lib/rodizio";
import { explicarErro } from "@/lib/erro-amigavel";
import { registrarErro } from "@/lib/saude";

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
  const { data, error } = await admin
    .from("pedidos_rodizio")
    .select("id, mesa, sabor, tipo, molho, fracao, quantidade, observacao, status, criado_em, forno_em, pronto_em, garcom")
    .eq("mesa", mesa)
    .in("status", ["pendente", "forno", "pronto"])
    .gte("criado_em", new Date(Date.now() - 6 * 3600 * 1000).toISOString())
    .order("criado_em", { ascending: false })
    .limit(30);
  // Falhou: a tela mantém a lista que já mostrava (vazia pareceria "mesa sem pedido").
  if (error) throw new Error("Não consegui ler os pedidos da mesa.");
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
// A folha da mesa lista as massas e os molhos; a pessoa escolhe um de cada
// (ou a massa sem molho) e ganha uma porção pequena. A lista é a do cadastro (Rodízio → Massas).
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

// A massa também sai em papel na cozinha (12/12/2026): entra na fila de cada
// impressora marcada com "Recebe as massas do rodízio". Falha aqui nunca
// derruba o pedido: ele já está na TV e no tablet.
async function imprimirMassa(admin: ReturnType<typeof createAdminClient>, pedidoId: string, empresaId: string | null) {
  try {
    if (!empresaId) return;
    const { data, error } = await admin.from("impressoras").select("id").eq("empresa_id", empresaId).eq("ativo", true).eq("recebe_massas", true);
    if (error) throw error;
    const jobs = ((data as { id: string }[] | null) ?? []).map((im) => ({ tipo: "rodizio", ref_id: pedidoId, impressora_id: im.id, empresa_id: empresaId }));
    if (jobs.length) {
      const { error: naoFoi } = await admin.from("impressao_fila").insert(jobs);
      if (naoFoi) throw naoFoi;
    }
  } catch (e) { await registrarErro("rodizio:papel-massa", e, { pedidoId }, empresaId); /* sem papel, mas com o pedido no quadro */ }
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
  const molho = input.molhoId === SEM_MOLHO.id ? SEM_MOLHO : input.molhoId ? molhos.find((m) => m.id === input.molhoId) : null;
  if (molhos.length > 0 && !molho) return { ok: false as const, mensagem: "Escolha o molho na lista, ou Sem molho." };

  const admin = createAdminClient();
  const { data: criado, error } = await admin.from("pedidos_rodizio").insert({
    mesa,
    sabor: massa.nome,
    molho: molho?.nome ?? null,
    tipo: "massa",
    quantidade,
    observacao: (input.observacao || "").trim().slice(0, 120) || null,
    colaborador_id: colab.id,
    garcom: colab.nome,
    ...(colab.empresaId ? { empresa_id: colab.empresaId } : {}),
  }).select("id, empresa_id").single();
  if (error) return { ok: false as const, mensagem: explicarErro(error) };
  const novo = criado as { id: string; empresa_id: string | null } | null;
  if (novo) await imprimirMassa(admin, novo.id, novo.empresa_id);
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
    .select("id, tipo, empresa_id");
  if (error) return { ok: false as const, mensagem: explicarErro(error) };
  if (!data || data.length === 0) return { ok: false as const, mensagem: "A cozinha já pegou este pedido. Fale com a cozinha." };
  // Massa já tinha papel na cozinha: sai outro dizendo que foi cancelada.
  const cancelado = data[0] as { id: string; tipo: string | null; empresa_id: string | null };
  if (cancelado.tipo === "massa") await imprimirMassa(admin, cancelado.id, cancelado.empresa_id);
  return { ok: true as const };
}
