import { hojeSP } from "@/lib/etiqueta-vencimentos";
import { createClient } from "@/lib/supabase/server";
import { buscarTodasOuErro } from "@/lib/supabase/todas";
import { NovoPedidoClient, type Forn, type Prod } from "./novo-client";

export const metadata = { title: "Pedido manual" };

export default async function NovoPedidoManualPage() {
  const supabase = await createClient();
  const [fornecedores, produtos] = await Promise.all([
    buscarTodasOuErro<Forn>((de, ate) => supabase.from("fornecedores").select("id, nome, whatsapp").eq("ativo", true).order("nome").order("id").range(de, ate)),
    buscarTodasOuErro<Prod>((de, ate) => supabase.from("produtos").select("id, nome, unidade, preco_referencia").eq("ativo", true).order("nome").order("id").range(de, ate)),
  ]);
  return <NovoPedidoClient hoje={hojeSP()} fornecedores={fornecedores} produtos={produtos} />;
}
