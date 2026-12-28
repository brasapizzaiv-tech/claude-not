import { empresaAtualId, modulosDaSessao } from "@/lib/empresa";
import { somarDias } from "@/lib/feriados";
import { diasFechados } from "@/lib/feriados-fechados";
import { podeAcessar } from "@/lib/permissoes";
import { DIAS_NA_FAIXA, inicioDaFaixa, type Bloqueio, type Limite, type Ocupacao, type Reserva } from "@/lib/reservas-tela";
import { perfilDaSessao } from "@/lib/sessao";
import { createClient } from "@/lib/supabase/server";
import { buscarTodasOuErro, conferir } from "@/lib/supabase/todas";
import { AgendaReservas } from "./agenda";

export const metadata = { title: "Reservas" };

const hojeBR = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });

// Agenda de reservas do salão. O site público grava por /api/reservas; aqui a
// equipe confirma, remarca, bloqueia datas e lança reserva de quem ligou.
export default async function ReservasPage({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const sp = await searchParams;
  const hoje = hojeBR();
  const dia = /^\d{4}-\d{2}-\d{2}$/.test(sp.dia ?? "") && !Number.isNaN(Date.parse(sp.dia)) ? sp.dia : hoje;
  const inicio = inicioDaFaixa(hoje, dia);
  const desde = inicio < hoje ? inicio : hoje;
  const fimFaixa = somarDias(inicio, DIAS_NA_FAIXA - 1), longe = somarDias(hoje, 180);

  const [supabase, perfil, modulos, empresaId] = await Promise.all([createClient(), perfilDaSessao(), modulosDaSessao(), empresaAtualId()]);
  const [doDia, ocupacao, bloqs, lims, cfg, pend, maps, feriados] = await Promise.all([
    supabase.from("reservas").select("*").eq("data", dia).order("criado_em").then(conferir),
    // De hoje em diante (e da faixa, se for de dias passados): a faixa, os lugares e
    // o "cabe?" de quem espera resposta e da reserva nova saem todos daqui.
    buscarTodasOuErro<Ocupacao>((de, ate) =>
      supabase.from("reservas").select("data, turno, pessoas").gte("data", desde).neq("status", "cancelada").order("data").order("id").range(de, ate)),
    supabase.from("reservas_bloqueios").select("id, data, turno, motivo").gte("data", desde).order("data").then(conferir),
    supabase.from("reservas_limites").select("turno, max_reservas, max_pessoas, grupo_grande").then(conferir),
    supabase.from("reservas_config").select("chave, valor").then(conferir),
    // Esperando resposta, de QUALQUER dia (02/12/2026): o aviso do menu
    // levava pra cá e era preciso caçar o dia da reserva. As mais novas em cima.
    supabase.from("reservas").select("*").gte("data", hoje).in("status", ["nova", "aguardando"]).order("criado_em", { ascending: false }).limit(60).then(conferir),
    // Dias que já têm o mapa do salão montado. Falhou, só não mostra o aviso.
    supabase.from("salao_montagens").select("data, turno").gte("data", dia < hoje ? dia : hoje),
    diasFechados(supabase, empresaId, desde, fimFaixa > longe ? fimFaixa : longe),
  ]);

  return (
    <AgendaReservas
      dia={dia}
      hoje={hoje}
      inicio={inicio}
      reservas={(doDia.data as Reserva[]) ?? []}
      pendentes={(pend.data as Reserva[]) ?? []}
      ocupacao={ocupacao}
      bloqueios={(bloqs.data as Bloqueio[]) ?? []}
      feriados={Object.fromEntries(feriados)}
      limites={(lims.data as Limite[]) ?? []}
      mensagens={Object.fromEntries(((cfg.data as { chave: string; valor: string | null }[]) ?? []).map((c) => [c.chave, c.valor ?? ""]))}
      montados={((maps.data as { data: string; turno: string }[] | null) ?? []).map((m) => `${m.data}|${m.turno}`)}
      abreRecepcao={podeAcessar("/reservas/hoje", perfil?.papel === "dono", (perfil?.permissoes as string[] | null) ?? [], modulos)}
    />
  );
}
