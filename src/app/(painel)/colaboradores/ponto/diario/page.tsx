import { createClient } from "@/lib/supabase/server";
import { exigirAcesso } from "@/lib/permissoes-server";
import { hojeSP, lerConfig } from "@/lib/assiduidade-server";
import { carregarBasePonto } from "@/lib/ponto-dados";
import { espelho } from "@/lib/ponto-relatorio-core";
import { cicloDoDia, fechamentosDoCiclo } from "@/lib/ponto-espelho";
import type { TipoJustOpcao } from "../dia";
import { DiaDoPonto, type PessoaDoDia } from "./dia-do-ponto";

export const metadata = { title: "Ponto do dia" };
export const dynamic = "force-dynamic";

const DATA = /^\d{4}-\d{2}-\d{2}$/;

// PONTO DO DIA (como o diário do RHiD): todo mundo que bate ponto num dia só, com
// as batidas, horas, faltas, extras e os problemas; ajusta direto daqui.
export default async function PontoDiarioPage({ searchParams }: { searchParams: Promise<{ data?: string; dep?: string; inc?: string }> }) {
  await exigirAcesso("/colaboradores");
  const sp = await searchParams;
  const hoje = hojeSP();
  const dia = DATA.test(sp.data ?? "") ? (sp.data as string) : hoje;
  const supabase = await createClient();
  const [cfg, base, { data: deps }, { data: tiposRows }] = await Promise.all([
    lerConfig(supabase),
    carregarBasePonto(supabase, dia, dia),
    supabase.from("departamentos").select("id, nome").eq("ativo", true).order("nome"),
    supabase.from("justificativa_tipos").select("id, nome, efeito, tira_premio").eq("ativo", true).order("nome"),
  ]);
  const ids = base.pessoas.map((p) => p.id);
  const [{ data: depRows }, fechamentos] = await Promise.all([
    ids.length ? supabase.from("colaboradores").select("id, departamento_id").in("id", ids) : Promise.resolve({ data: [] }),
    fechamentosDoCiclo(supabase, cicloDoDia(dia).de, ids),
  ]);
  const depDe = new Map(((depRows ?? []) as { id: string; departamento_id: string | null }[]).map((c) => [c.id, c.departamento_id]));

  const linhas: PessoaDoDia[] = base.pessoas.map((p) => {
    const { linhas: ls } = espelho({
      dias: [dia], hoje, horarioDoDia: base.horarioDe(p.id), escala: p.escala, entradas: cfg.entradas, saidas: cfg.saidas,
      batidas: base.batidas.get(p.id) ?? new Map(), folgas: base.folgas.get(p.id) ?? new Set(),
      atestados: base.atestados.get(p.id) ?? new Set(), abonos: base.abonos.get(p.id) ?? new Set(), fechados: base.fechados,
      tolerancia: cfg.tolerancia_batida_min, limite: cfg.limite_diario_min, admissao: p.admissao, desligamento: p.desligamento,
      justificativas: base.justificativas.get(p.id), ajustes: base.ajustes.get(p.id),
    });
    return { id: p.id, nome: p.nome, departamento: depDe.get(p.id) ?? null, fechado: fechamentos.has(p.id), l: ls[0] };
  }).filter((x) => x.l.situacao !== "fora" || x.l.batidas.length > 0);

  return (
    <DiaDoPonto dia={dia} feriado={base.fechados.has(dia)} linhas={linhas} regras={cfg.inconsistencias}
      tipos={(tiposRows ?? []) as TipoJustOpcao[]} departamentos={(deps ?? []) as { id: string; nome: string }[]}
      inicial={{ dep: sp.dep ?? "", so: sp.inc === "1" }} />
  );
}
