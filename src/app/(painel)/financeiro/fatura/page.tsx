import { conferir } from "@/lib/supabase/todas";
import { createClient } from "@/lib/supabase/server";
import { BANCOS } from "@/lib/financeiro";
import { FaturaClient } from "./fatura-client";

export const metadata = { title: "Fatura do cartão" };

export default async function FaturaPage() {
  const supabase = await createClient();
  const [{ data: cats }, { data: trans }] = await Promise.all([
    supabase.from("dre_categorias").select("id, nome, grupo").eq("ativo", true).neq("tipo", "receita").order("grupo").order("ordem").then(conferir),
    // Débitos ainda não conciliados: a fatura costuma ser um deles.
    supabase.from("transacoes_banco").select("id, data, valor, descricao").is("lancamento_id", null).lt("valor", 0).order("data", { ascending: false }).limit(120).then(conferir),
  ]);
  return (
    <FaturaClient
      categorias={(cats as { id: string; nome: string; grupo: string }[]) ?? []}
      bancos={BANCOS}
      transacoes={((trans as { id: string; data: string; valor: number; descricao: string | null }[]) ?? []).map((t) => ({ ...t, valor: Number(t.valor) }))}
    />
  );
}
