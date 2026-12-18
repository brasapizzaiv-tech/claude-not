import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { empresaAtual } from "@/lib/empresa";
import { limparMontagem, plantaDaEmpresa } from "@/lib/montar-salao";
import { TURNOS_RESERVA } from "@/lib/reservas-turnos";
import { MontarSalao, type ReservaSalao } from "./montar";

const hojeBR = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });

// Montar o salão (18/12/2026): arrasta as mesas na planta, junta e põe cada
// reserva no lugar. Uma montagem por dia e turno (migration 0368).
export default async function MontarSalaoPage({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const sp = await searchParams;
  const hoje = hojeBR();
  const dia = /^\d{4}-\d{2}-\d{2}$/.test(sp.dia ?? "") ? sp.dia : hoje;
  const planta = plantaDaEmpresa((await empresaAtual())?.slug);

  if (!planta) {
    return (
      <div className="pagina">
        <h1 className="titulo-pagina">Montar o salão</h1>
        <div className="cartao mt-4 p-6">
          <p className="text-texto-suave">A planta do salão ainda não foi desenhada para esta empresa. Peça ao suporte, mandando a foto ou o desenho das mesas.</p>
          <Link href={`/reservas?dia=${dia}`} className="btn-mini mt-4">← Voltar para as reservas</Link>
        </div>
      </div>
    );
  }

  const supabase = await createClient();
  const { data: rs, error } = await supabase
    .from("reservas")
    .select("id, nome, turno, chegada, pessoas, criancas, lugar, observacao, status")
    .eq("data", dia).neq("status", "cancelada").order("criado_em").order("id");
  const todas = (rs as (ReservaSalao & { turno: string })[] | null) ?? [];
  // Sem turno no endereço: o que tem mais gente no dia (empate, o rodízio).
  const gente = (t: string) => todas.filter((r) => r.turno === t).reduce((s, r) => s + r.pessoas, 0);
  const turno = TURNOS_RESERVA.includes(sp.turno ?? "") ? sp.turno : gente("Almoço") > gente("Rodízio") ? "Almoço" : "Rodízio";
  const { data: m, error: e2 } = await supabase.from("salao_montagens").select("dados, versao").eq("data", dia).eq("turno", turno).maybeSingle();

  if (error || e2) {
    // Nunca abrir vazio por falha: a pessoa montaria por cima do que já existe.
    return (
      <div className="pagina">
        <h1 className="titulo-pagina">Montar o salão</h1>
        <p role="alert" className="cartao mt-4 p-6 text-texto-suave">Não consegui abrir a montagem deste dia. Confira a internet e abra a tela de novo.</p>
      </div>
    );
  }

  return (
    <MontarSalao
      key={`${dia}|${turno}`}
      planta={planta}
      inicial={limparMontagem(planta, m?.dados)}
      versaoInicial={(m?.versao as number | undefined) ?? 0}
      reservas={todas.filter((r) => r.turno === turno)}
      dia={dia}
      hoje={hoje}
      turno={turno}
      contagem={Object.fromEntries(TURNOS_RESERVA.map((t) => [t, gente(t)]))}
    />
  );
}
