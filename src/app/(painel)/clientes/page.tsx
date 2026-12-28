import { createClient } from "@/lib/supabase/server";
import { ClientesClient, type Cliente } from "./client";
import type { HistoricoDeFora } from "@/lib/clientes-tela";
import { perfilDaSessao } from "@/lib/sessao";

export default async function ClientesPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const { q } = await searchParams;
  const supabase = await createClient();
  // O PostgREST devolve no máximo 1000 linhas por consulta e já são 3.000+
  // clientes: sem paginar, quem estava depois do 1000º na ordem alfabética
  // "sumia" (parecia que o cadastro não salvava). Busca em blocos.
  const todos: Cliente[] = [];
  for (let de = 0; ; de += 1000) {
    const { data } = await supabase.from("clientes").select("*").eq("ativo", true).order("nome").order("id").range(de, de + 999);
    const lote = (data as Cliente[]) ?? [];
    todos.push(...lote);
    if (lote.length < 1000) break;
  }
  // Saldo de cashback de cada um (só os créditos em aberto — poucas linhas).
  const saldos: Record<string, number> = {};
  const agora = new Date().toISOString();
  for (let de = 0; ; de += 1000) {
    const { data } = await supabase.from("cashback_mov").select("cliente_id, restante")
      .eq("tipo", "credito").is("estornado_em", null).gt("restante", 0).gt("expira_em", agora)
      .order("id").range(de, de + 999);
    const lote = (data as { cliente_id: string; restante: number }[]) ?? [];
    for (const r of lote) saldos[r.cliente_id] = Math.round(((saldos[r.cliente_id] ?? 0) + Number(r.restante)) * 100) / 100;
    if (lote.length < 1000) break;
  }
  // Compras de antes do sistema (Suitable, até 26/11/2026): dado a mais do
  // cliente, guardado à parte (migration 0343).
  const historico: Record<string, HistoricoDeFora> = {};
  for (let de = 0; ; de += 1000) {
    const { data } = await supabase.from("clientes_historico_externo").select("cliente_id, pedidos, total, ultima")
      .order("cliente_id").order("fonte").range(de, de + 999);
    const lote = (data as { cliente_id: string; pedidos: number; total: number; ultima: string | null }[]) ?? [];
    for (const h of lote) {
      const a = historico[h.cliente_id];
      historico[h.cliente_id] = {
        pedidos: (a?.pedidos ?? 0) + Number(h.pedidos),
        total: Math.round(((a?.total ?? 0) + Number(h.total)) * 100) / 100,
        ultima: [a?.ultima, h.ultima].filter(Boolean).sort().pop() ?? null,
      };
    }
    if (lote.length < 1000) break;
  }
  const souDono = (await perfilDaSessao())?.papel === "dono";
  return <ClientesClient clientes={todos} buscaInicial={(q ?? "").slice(0, 80)} saldos={saldos} historico={historico} souDono={souDono} />;
}
