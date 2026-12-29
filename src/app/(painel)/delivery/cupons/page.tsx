import { createClient } from "@/lib/supabase/server";
import { conferir } from "@/lib/supabase/todas";
import { hojeSP } from "@/lib/etiqueta-vencimentos";
import type { Cupom } from "@/lib/cupons-tela";
import { CuponsClient } from "./client";

export const metadata = { title: "Cupons · Delivery" };

export default async function CuponsPage() {
  const supabase = await createClient();
  const { data } = await supabase.from("cupons").select("id, codigo, tipo, valor, minimo, validade, max_usos, usos, ativo, uma_vez_por_cliente").order("criado_em", { ascending: false }).then(conferir);
  return <CuponsClient cupons={(data as Cupom[] | null) ?? []} hoje={hojeSP()} />;
}
