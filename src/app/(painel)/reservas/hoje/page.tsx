import { createClient } from "@/lib/supabase/server";
import { ReservasHoje, type ResMobile } from "./mobile";

export const metadata = { title: "Reservas de hoje" };

const hojeBR = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });

export default async function ReservasHojePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string>>;
}) {
  const sp = await searchParams;
  const hoje = hojeBR();
  const dia = /^\d{4}-\d{2}-\d{2}$/.test(sp.dia ?? "") ? sp.dia : hoje;

  const supabase = await createClient();
  const [{ data, error }, { count: mapas }] = await Promise.all([
    supabase
      .from("reservas")
      .select("id, nome, telefone, turno, chegada, pessoas, adultos, criancas, mesa, ocasiao, observacao, status, chegou_em")
      .eq("data", dia)
      .neq("status", "cancelada")
      .order("turno")
      .order("criado_em"),
    supabase.from("salao_montagens").select("turno", { count: "exact", head: true }).eq("data", dia),
  ]);

  if (error) throw new Error(error.message);
  const reservas = (data as ResMobile[]) ?? [];
  return <ReservasHoje dia={dia} hoje={hoje} reservas={reservas} temMapa={!!mapas} />;
}
