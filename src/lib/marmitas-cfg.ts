import type { createAdminClient } from "@/lib/supabase/admin";
import { diasFechados } from "@/lib/feriados-fechados";
import { empresaAtualId } from "@/lib/empresa";
import { addDias, agoraBR, limpaLista, parseLista, parseObj, semanasVazias, type Cfg } from "@/lib/marmitas-regras";

// Configuração do app das marmitas (mkt_config + trocas de um dia + feriados).
type Db = ReturnType<typeof createAdminClient>;

export async function getCfg(db: Db): Promise<Cfg> {
  const hoje = agoraBR().data;
  const [{ data }, { data: excRows }, fechados] = await Promise.all([
    db.from("mkt_config").select("chave, valor"),
    // MAR-08: o histórico (relatório, reimpressão) olha dias antigos — com só
    // hoje−2, a exceção sumia e o dia mostrava o cardápio da rotação. São poucas
    // (2 em 11/11/2026): carrega todas.
    db.from("marmitas_dia_excecao").select("data, pratos, proteinas, salada").order("data", { ascending: false }).limit(1000),
    diasFechados(db as Parameters<typeof diasFechados>[0], await empresaAtualId().catch(() => null), addDias(hoje, -7), addDias(hoje, 120)),
  ]);
  const excecoes: Cfg["excecoes"] = {};
  for (const e of (excRows as { data: string; pratos: unknown; proteinas: unknown; salada: string | null }[]) ?? []) {
    excecoes[e.data] = { pratos: limpaLista(e.pratos, 0), proteinas: limpaLista(e.proteinas, 0), salada: String(e.salada ?? "").trim() };
  }
  const m: Record<string, string> = {};
  for (const row of data || []) m[row.chave] = row.valor;
  const cardapios = parseObj<Cfg["cardapios"]>(m.cardapios, { semanas: semanasVazias(), ativo: null });
  if (!Array.isArray(cardapios.semanas) || cardapios.semanas.length !== 4) cardapios.semanas = semanasVazias();
  return {
    nomeConvenio: m.nomeConvenio ?? "Kern",
    horaLimite: m.horaLimite ?? "08:30",
    horaAbertura: m.horaAbertura ?? "14:00",
    horaEntrega: m.horaEntrega ?? "12:00",
    bloquearAposLimite: (m.bloquearAposLimite ?? "1") === "1",
    filiais: parseLista(m.filiais).length ? parseLista(m.filiais) : ["Filial 1", "Filial 2", "Filial 3"],
    usuarios: parseLista(m.usuarios) as unknown as Cfg["usuarios"],
    colaboradores: parseLista(m.colaboradores) as unknown as Cfg["colaboradores"],
    bloqueios: (parseLista(m.bloqueios) as unknown as { data?: string; motivo?: string }[])
      .filter((b) => b && typeof b.data === "string" && /^\d{4}-\d{2}-\d{2}$/.test(b.data))
      .map((b) => ({ data: b.data as string, motivo: String(b.motivo || "").trim() })),
    feriados: [...fechados].map(([d, nome]) => ({ data: d, motivo: `Feriado (${nome})` })),
    cardapios,
    excecoes,
  };
}
