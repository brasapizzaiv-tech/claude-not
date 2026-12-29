import { createClient } from "@/lib/supabase/server";
import { buscarTodasOuErro } from "@/lib/supabase/todas";
import { hojeSP } from "@/lib/etiqueta-vencimentos";
import { quandoCurto, somaDias } from "@/lib/caixa-historico";
import { pixDiagnostico } from "@/lib/pix";
import { PixLista, type PixLinha } from "./pix-lista";

export const metadata = { title: "Pix recebidos · Caixa" };

const DE_ONDE: Record<string, PixLinha["origem"]> = { pdv: "Balcão", delivery: "Delivery" };

// DEL-03: o Pix do app de pedidos também tem linha aqui (origem "delivery"), criada
// junto da cobrança.
export default async function PixRecebidosPage({ searchParams }: { searchParams: Promise<{ dias?: string }> }) {
  const dias = Math.min(90, Math.max(1, Math.round(Number((await searchParams).dias)) || 7));
  const db = await createClient();
  type Cob = { txid: string; valor: number; origem: string; status: string; descricao: string | null; criado_em: string; pago_em: string | null; valor_devolvido: number | null; devolucoes: PixLinha["devolucoes"] | null };
  const cobs = await buscarTodasOuErro<Cob>((a, b) => db.from("pix_cobrancas")
    .select("txid, valor, origem, status, descricao, criado_em, pago_em, valor_devolvido, devolucoes")
    .gte("criado_em", `${somaDias(hojeSP(), 1 - dias)}T00:00:00-03:00`)
    .order("criado_em", { ascending: false }).order("txid").range(a, b));
  const linhas: PixLinha[] = cobs
    .sort((a, b) => (b.pago_em ?? b.criado_em).localeCompare(a.pago_em ?? a.criado_em))
    .map((c) => ({
      txid: c.txid, valor: Number(c.valor), origem: DE_ONDE[c.origem] ?? "Caixa", status: c.status, nome: c.descricao?.trim() || "Sem referência",
      quando: quandoCurto(c.pago_em ?? c.criado_em), devolvido: Number(c.valor_devolvido ?? 0),
      devolucoes: (c.devolucoes ?? []).map((d) => ({ id: d.id, valor: Number(d.valor), motivo: d.motivo, status: d.status, em: quandoCurto(d.em) })),
    }));
  const banco = pixDiagnostico();
  return <PixLista linhas={linhas} dias={dias} banco={banco.banco === "sicoob" ? "Sicoob" : "Sicredi"} teste={banco.ambiente !== "producao"} />;
}
