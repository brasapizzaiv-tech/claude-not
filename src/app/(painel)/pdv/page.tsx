import { createClient } from "@/lib/supabase/server";
import { PdvClient, type ItemMenu } from "./pdv-client";
import { pixConfigurado } from "@/lib/pix";
import { listarFormas } from "@/lib/formas-pagamento-server";
import { FORMAS_FIXAS_VENDA } from "@/lib/formas-pagamento";
import { lerNfceAuto } from "../salao/fiscal-actions";

export const metadata = { title: "PDV" };

export default async function PdvPage() {
  const supabase = await createClient();
  // Combo fica fora: é só do delivery e do app (o PDV não monta etapas e venderia a R$ 0).
  const [{ data: itensRows }, { data: catRows }] = await Promise.all([
    supabase.from("pdv_itens").select("id, nome, categoria, preco, promo_preco, por_kg").eq("ativo", true).eq("canal_pdv", true).eq("disponivel", true).eq("combo", false).order("ordem", { nullsFirst: false }).order("nome"),
    supabase.from("pdv_categorias").select("nome, ordem, disponivel, canal_pdv").order("ordem"),
  ]);

  // Categoria desligada pro canal PDV esconde os produtos dela.
  const catBloqueada = new Set(
    (((catRows as { nome: string; canal_pdv?: boolean; disponivel?: boolean }[]) ?? [])).filter((c) => c.canal_pdv === false || c.disponivel === false).map((c) => c.nome),
  );
  const itens: ItemMenu[] = ((itensRows as { id: string; nome: string; categoria: string | null; preco: number; promo_preco?: number | null; por_kg?: boolean }[]) ?? [])
    .filter((i) => !catBloqueada.has(i.categoria || "Outros"))
    .map((i) => ({
      id: i.id,
      nome: i.nome,
      categoria: i.categoria || "Outros",
      preco: Number(i.promo_preco ?? 0) > 0 ? Number(i.promo_preco) : Number(i.preco) || 0,
      porKg: !!i.por_kg,
    }));

  const comItens = new Set(itens.map((i) => i.categoria));
  const ordenadas = ((catRows as { nome: string }[]) ?? []).map((c) => c.nome).filter((c) => comItens.has(c));
  const categorias = [...ordenadas, ...[...comItens].filter((c) => !ordenadas.includes(c)).sort()];

  const nfce = await lerNfceAuto();
  // Funcionários pro "Compra da equipe"; Saldo cliente e Compra da equipe são fixos.
  const { data: colabRows } = await supabase.from("colaboradores").select("id, nome").eq("ativo", true).order("nome");
  const formas = [...(await listarFormas("pdv")), ...FORMAS_FIXAS_VENDA];
  return <PdvClient itens={itens} categorias={categorias} pixAtivo={pixConfigurado()} nfce={nfce} formas={formas} colaboradores={((colabRows ?? []) as { id: string; nome: string }[])} />;
}
