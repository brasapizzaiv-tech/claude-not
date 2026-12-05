import { createClient } from "@/lib/supabase/server";
import { ClientesClient, type Cliente } from "./client";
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
  const souDono = (await perfilDaSessao())?.papel === "dono";
  return <ClientesClient clientes={todos} buscaInicial={(q ?? "").slice(0, 80)} saldos={saldos} souDono={souDono} />;
}
