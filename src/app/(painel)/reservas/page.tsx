import { createClient } from "@/lib/supabase/server";
import { modulosDaSessao } from "@/lib/empresa";
import { podeAcessar } from "@/lib/permissoes";
import { perfilDaSessao } from "@/lib/sessao";
import { AgendaReservas, type Reserva, type Bloqueio, type Limite } from "./agenda";

// Hoje no fuso de Brasília (UTC−3, sem horário de verão).
function hojeBR() {
  return new Date(Date.now() - 3 * 3600 * 1000).toISOString().slice(0, 10);
}

// Agenda de reservas do salão. O site público grava por /api/reservas; aqui a
// equipe confirma, remarca, bloqueia datas e lança reserva de quem ligou.
export default async function ReservasPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string>>;
}) {
  const sp = await searchParams;
  const hoje = hojeBR();
  const dia = /^\d{4}-\d{2}-\d{2}$/.test(sp.dia ?? "") ? sp.dia : hoje;
  const daqui15 = new Date(new Date(hoje).getTime() + 15 * 864e5)
    .toISOString()
    .slice(0, 10);

  const supabase = await createClient();
  const perfil = await perfilDaSessao();
  const [{ data: doDia }, { data: proximas }, { data: bloqs }, { data: lims }, { data: cfg }, { data: pend }] =
    await Promise.all([
      supabase
        .from("reservas")
        .select("*")
        .eq("data", dia)
        .order("turno")
        .order("criado_em"),
      supabase
        .from("reservas")
        .select("data, turno, pessoas, status")
        .gte("data", hoje)
        .lte("data", daqui15)
        .neq("status", "cancelada"),
      supabase
        .from("reservas_bloqueios")
        .select("*")
        .gte("data", hoje)
        .order("data"),
      supabase.from("reservas_limites").select("*"),
      supabase.from("reservas_config").select("*"),
      // Esperando resposta, de QUALQUER dia (02/12/2026): o aviso do menu
      // levava pra cá e era preciso caçar o dia da reserva. As mais novas em cima.
      supabase
        .from("reservas")
        .select("*")
        .gte("data", hoje)
        .in("status", ["nova", "aguardando"])
        .order("criado_em", { ascending: false })
        .limit(60),
    ]);

  const mensagens = Object.fromEntries(
    ((cfg as { chave: string; valor: string | null }[]) ?? []).map((c) => [
      c.chave,
      c.valor ?? "",
    ]),
  );

  return (
    <AgendaReservas
      dia={dia}
      hoje={hoje}
      reservas={(doDia as Reserva[]) ?? []}
      pendentes={(pend as Reserva[]) ?? []}
      proximas={
        (proximas as { data: string; turno: string; pessoas: number }[]) ?? []
      }
      bloqueios={(bloqs as Bloqueio[]) ?? []}
      limites={(lims as Limite[]) ?? []}
      mensagens={mensagens}
      abreNoCelular={podeAcessar("/reservas/hoje", perfil?.papel === "dono", (perfil?.permissoes as string[] | null) ?? [], await modulosDaSessao())}
    />
  );
}
