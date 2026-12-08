// O que a tela de pagamento (src/components/caixa/tela-pagamento.tsx) precisa
// além da conta, igual no caixa do salão, no delivery e no PDV: os funcionários
// (pra "Compra da equipe", com quanto cada um já deve) e os convênios de empresa.
import type { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { empresaAtualId } from "@/lib/empresa";
import { lerConvenios, type Convenio } from "@/lib/convenios";
import { saldoFiado } from "@/lib/fiado-saldo";

type Db = Awaited<ReturnType<typeof createClient>>;

export type ColabDoCaixa = { id: string; nome: string; aberto: number };

/** Funcionários ativos + quanto cada um já deve em Compras internas. */
export async function equipeDoCaixa(supabase: Db): Promise<ColabDoCaixa[]> {
  const [{ data: colabRows }, { data: retRows }] = await Promise.all([
    supabase.from("colaboradores").select("id, nome").eq("ativo", true).order("nome"),
    // Compras internas só abrem pra quem tem o módulo (SEC-04): o saldo de cada
    // um vem pelo servidor, filtrado pela empresa, só quem e quanto.
    createAdminClient().from("retiradas").select("colaborador_id, valor").eq("empresa_id", (await empresaAtualId()) ?? "00000000-0000-0000-0000-000000000000").eq("status", "aberto"),
  ]);
  const aberto = new Map<string, number>();
  for (const r of ((retRows as { colaborador_id: string | null; valor: number }[]) ?? [])) {
    if (!r.colaborador_id) continue;
    aberto.set(r.colaborador_id, Math.round(((aberto.get(r.colaborador_id) ?? 0) + Number(r.valor)) * 100) / 100);
  }
  return ((colabRows as { id: string; nome: string }[]) ?? []).map((c) => ({ id: c.id, nome: c.nome, aberto: aberto.get(c.id) ?? 0 }));
}

/** Convênios de empresa (pdv_config "convenios"): o botão que dá o desconto. */
export async function conveniosDoCaixa(supabase: Db): Promise<Convenio[]> {
  const { data } = await supabase.from("pdv_config").select("chave, valor").eq("chave", "convenios");
  const cfg: Record<string, string> = {};
  for (const r of ((data as { chave: string; valor: string }[]) ?? [])) cfg[r.chave] = r.valor;
  return lerConvenios(cfg);
}

/** Cliente ligado à conta, pro "Saldo cliente": quanto já deve e o limite. */
export async function fiadoDoCliente(supabase: Db, clienteId: string | null): Promise<{ nome: string; saldo: number; limite: number | null } | null> {
  if (!clienteId) return null;
  const { data } = await supabase.from("clientes").select("nome, limite_credito").eq("id", clienteId).maybeSingle();
  const c = data as { nome: string; limite_credito: number | null } | null;
  if (!c) return null;
  return { nome: c.nome, saldo: await saldoFiado(supabase, clienteId), limite: c.limite_credito == null ? null : Number(c.limite_credito) };
}
