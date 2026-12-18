import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { empresaAtual } from "@/lib/empresa";
import { limparMontagem, plantaDaEmpresa } from "@/lib/montar-salao";
import { VerMapaSalao, type ReservaMapa } from "@/components/salao-mapa-ver";

const hojeBR = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });

// Mapa do salão pra recepção (só ver). Mesma permissão de /reservas/hoje.
export default async function MapaHojePage({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const sp = await searchParams;
  const dia = /^\d{4}-\d{2}-\d{2}$/.test(sp.dia ?? "") ? sp.dia : hojeBR();
  const voltar = `/reservas/hoje?dia=${dia}`;
  const planta = plantaDaEmpresa((await empresaAtual())?.slug);
  const supabase = await createClient();
  const { data: ms } = await supabase.from("salao_montagens").select("turno, dados").eq("data", dia).order("turno");
  const m = ms?.find((x) => x.turno === sp.turno) ?? ms?.at(-1);

  if (!planta || !m) {
    return (
      <div className="pagina">
        <h1 className="titulo-pagina">Mapa do salão</h1>
        <div className="cartao mt-4 p-6">
          <p className="text-texto-suave">O salão deste dia ainda não foi montado. Quem monta é quem cuida das Reservas, em &quot;Montar o salão&quot;.</p>
          <Link href={voltar} className="btn-mini mt-4">← Voltar</Link>
        </div>
      </div>
    );
  }
  const { data: rs } = await supabase
    .from("reservas").select("id, nome, pessoas, chegada, chegou_em")
    .eq("data", dia).eq("turno", m.turno).neq("status", "cancelada").order("criado_em").order("id");
  return (
    <VerMapaSalao
      key={m.turno} planta={planta} montagem={limparMontagem(planta, m.dados)} reservas={(rs as ReservaMapa[] | null) ?? []}
      dia={dia} turno={m.turno} turnos={(ms ?? []).map((x) => x.turno as string)} base="/reservas/hoje/mapa" voltar={voltar}
    />
  );
}
