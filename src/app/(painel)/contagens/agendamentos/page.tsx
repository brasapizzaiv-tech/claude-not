import type { Agendamento } from "@/lib/contagens-tela";
import { createClient } from "@/lib/supabase/server";
import { conferir } from "@/lib/supabase/todas";
import { AgendamentosClient } from "./client";

export const metadata = { title: "Agendamentos de contagem" };

export default async function AgendamentosPage() {
  const supabase = await createClient();
  const [{ data }, { data: cats }, { data: colabs }] = await Promise.all([
    supabase.from("contagem_agendamentos").select("*").order("criado_em").then(conferir),
    supabase.from("categorias").select("id, nome").order("nome").then(conferir),
    supabase.from("colaboradores").select("id, nome").eq("ativo", true).order("nome").then(conferir),
  ]);
  return <AgendamentosClient agendamentos={(data ?? []) as Agendamento[]} categorias={cats ?? []} pessoas={colabs ?? []} />;
}
