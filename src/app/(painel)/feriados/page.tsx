import { createClient } from "@/lib/supabase/server";
import { exigirAcesso } from "@/lib/permissoes-server";
import { somarDias, type Feriado } from "@/lib/feriados";
import type { Evento } from "@/lib/eventos";
import { conferir } from "@/lib/supabase/todas";
import { FeriadosEventos } from "./client";

export const metadata = { title: "Feriados e eventos" };
export const dynamic = "force-dynamic";

// O que já está decidido para uma data: "no dia 12 a gente abre?" e "o que tem
// marcado pro sábado?". Desde dez/2026 os dois lado a lado, sem abas.
// O endereço antigo da aba (?aba=eventos) põe os eventos em cima no celular.
export default async function FeriadosPage({
  searchParams,
}: {
  searchParams: Promise<{ aba?: string }>;
}) {
  await exigirAcesso("/feriados");
  const { aba } = await searchParams;
  const supabase = await createClient();
  const hoje = new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
  const desde = somarDias(hoje, -180);

  const [{ data: dFeriados }, { data: dEventos }] = await Promise.all([
    supabase
      .from("feriados")
      .select("id, data, data_fim, nome, situacao, detalhe")
      // Pelo FIM, não pelo começo: férias coletivas que já começaram ainda estão
      // valendo, e sumir da lista no primeiro dia seria o pior momento.
      .or(`data_fim.gte.${desde},and(data_fim.is.null,data.gte.${desde})`)
      .order("data").then(conferir),
    supabase
      .from("eventos")
      .select("id, data, hora, titulo, pessoas, lugar, contato, telefone, cardapio, observacao, status")
      .gte("data", desde)
      .order("data").then(conferir),
  ]);

  const feriados: Feriado[] = ((dFeriados as Record<string, unknown>[]) ?? []).map((f) => ({
    id: String(f.id),
    data: String(f.data).slice(0, 10),
    dataFim: (f.data_fim as string | null) ?? null,
    nome: String(f.nome ?? ""),
    situacao: String(f.situacao ?? "indefinido") as Feriado["situacao"],
    detalhe: (f.detalhe as string | null) ?? null,
  }));

  const eventos: Evento[] = ((dEventos as Record<string, unknown>[]) ?? []).map((e) => ({
    id: String(e.id),
    data: String(e.data).slice(0, 10),
    hora: (e.hora as string | null) ?? null,
    titulo: String(e.titulo ?? ""),
    pessoas: Number(e.pessoas ?? 0),
    lugar: (e.lugar as string | null) ?? null,
    contato: (e.contato as string | null) ?? null,
    telefone: (e.telefone as string | null) ?? null,
    cardapio: (e.cardapio as string | null) ?? null,
    observacao: (e.observacao as string | null) ?? null,
    status: String(e.status ?? "marcado") as Evento["status"],
  }));

  return <FeriadosEventos feriados={feriados} eventos={eventos} hoje={hoje} eventosPrimeiro={aba === "eventos"} />;
}
