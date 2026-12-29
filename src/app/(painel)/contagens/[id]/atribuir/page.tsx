import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { conferir } from "@/lib/supabase/todas";
import { AtribuirClient, type Secao } from "./atribuir-client";

export const metadata = { title: "Quem conta o quê" };

export default async function AtribuirPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const { data: contagem } = await supabase.from("contagens").select("id, descricao, status").eq("id", id).maybeSingle();
  if (!contagem) notFound();
  const [{ data: cats }, { data: pessoas }, { data: atrib }, { data: links }] = await Promise.all([
    supabase.from("categorias").select("id, nome, produtos(count)").eq("produtos.ativo", true).order("nome").then(conferir),
    supabase.from("colaboradores").select("id, nome, whatsapp").eq("ativo", true).order("nome").then(conferir),
    supabase.from("contagem_atribuicoes").select("categoria_id, colaborador_id").eq("contagem_id", id).then(conferir),
    supabase.from("contagem_links").select("colaborador_id, token").eq("contagem_id", id).then(conferir),
  ]);
  const dono = new Map((atrib ?? []).map((a) => [a.categoria_id as string, a.colaborador_id as string | null]));
  const secoes: Secao[] = (cats ?? []).map((c) => ({ id: c.id as string, nome: c.nome as string, produtos: (c.produtos as { count: number }[] | null)?.[0]?.count ?? 0, pessoa: dono.get(c.id as string) ?? null }));
  return <AtribuirClient contagem={{ id, nome: (contagem.descricao as string | null) ?? "Contagem" }} secoes={secoes} pessoas={pessoas ?? []} links={Object.fromEntries((links ?? []).map((l) => [l.colaborador_id as string, l.token as string]))} />;
}
