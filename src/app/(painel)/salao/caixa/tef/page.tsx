import { createClient } from "@/lib/supabase/server";
import { buscarTodasOuErro } from "@/lib/supabase/todas";
import { hojeSP } from "@/lib/etiqueta-vencimentos";
import { diaValido, somaDias } from "@/lib/caixa-historico";
import { TefLista, type TefLinha } from "./tef-lista";

// Cartões passados no pinpad (TEF): reimprimir a via, cancelar uma venda e abrir o menu
// administrativo do gerenciador. Fica fora da tela de receber. Histórico inteiro por
// período, inclusive as recusas, com a mensagem para mostrar à assistência.
export const metadata = { title: "Cartões TEF" };
export const dynamic = "force-dynamic";

export default async function TefPage({ searchParams }: { searchParams: Promise<{ de?: string; ate?: string; q?: string }> }) {
  const sp = await searchParams, hoje = hojeSP();
  const de = diaValido(sp.de) ? sp.de : somaDias(hoje, -6), ate = diaValido(sp.ate) ? sp.ate : hoje;
  const db = await createClient();
  const linhas = await buscarTodasOuErro<TefLinha>((a, b) => db.from("tef_transacoes")
    .select("id, tipo, valor, parcelas, rede, bandeira, nsu, autorizacao, status, mensagem, pan_mascarado, criado_em, mov_id")
    .gte("criado_em", `${de}T00:00:00-03:00`).lte("criado_em", `${ate}T23:59:59.999-03:00`)
    .order("criado_em", { ascending: false }).order("id").range(a, b));
  return <TefLista linhas={linhas} de={de} ate={ate} hoje={hoje} buscaInicial={(sp.q ?? "").trim()} />;
}
