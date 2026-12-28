import { createClient } from "@/lib/supabase/server";
import { exigirAcesso } from "@/lib/permissoes-server";
import { mesesDoTrimestre, periodoMes, trimestreDe } from "@/lib/assiduidade-core";
import { apurarAssiduidade, hojeSP, lerConfig } from "@/lib/assiduidade-server";
import { aReceber, estadoDoMes, type PagoTrimestre } from "@/lib/assiduidade-tela";
import { TelaAssiduidade, type Atestado, type LinhaPremio } from "./client";

export const metadata = { title: "Assiduidade" };
export const dynamic = "force-dynamic";

// PRÊMIO ASSIDUIDADE (migration 0222) — pra quem bate ponto no relógio.
// R$ 100 por mês sem falta, sem folga pedida, sem atestado e com até 15 min
// de atraso somados; paga a cada 3 meses no acerto da semana.
export default async function AssiduidadePage({ searchParams }: { searchParams: Promise<{ mes?: string }> }) {
  await exigirAcesso("/colaboradores");
  const { mes: mesParam } = await searchParams;
  const hoje = hojeSP();
  const mes = /^\d{4}-(0[1-9]|1[0-2])$/.test(mesParam ?? "") ? (mesParam as string) : hoje.slice(0, 7);
  const supabase = await createClient();
  const cfg = await lerConfig(supabase);
  const tri = trimestreDe(mes);
  const mesesTri = mesesDoTrimestre(tri);

  const [doTri, { data: ats }, { data: pagos }, { data: todosCols }] = await Promise.all([
    Promise.all(mesesTri.map((m) => apurarAssiduidade(supabase, m, cfg))),
    supabase.from("atestados").select("id, inicio, fim, motivo, colaboradores(nome)").order("inicio", { ascending: false }).limit(30),
    supabase.from("assiduidade_pagamentos").select("colaborador_id, meses, valor, segunda").eq("trimestre", tri),
    supabase.from("colaboradores").select("id, nome").eq("ativo", true).order("nome"),
  ]);
  const doMes = doTri[mesesTri.indexOf(mes)];
  const acabou = (m: string) => hoje > periodoMes(m, cfg.dia_inicio_mes).ate;
  const pagoDe = new Map(((pagos ?? []) as PagoTrimestre[]).map((p) => [p.colaborador_id, p]));

  const linhas: LinhaPremio[] = doMes.pessoas.map((p) => {
    const meses = doTri.map((a, i) => estadoDoMes(a.pessoas.find((x) => x.id === p.id)?.resultado.ganhou ?? null, acabou(mesesTri[i])));
    return { id: p.id, nome: p.nome, escala: p.escala, resultado: p.resultado, meses, receber: aReceber(meses, cfg.valor_mes), pago: pagoDe.get(p.id) ?? null };
  });
  const atestados: Atestado[] = ((ats ?? []) as { id: string; inicio: string; fim: string; motivo: string | null; colaboradores: { nome: string } | { nome: string }[] | null }[])
    .map((a) => ({ id: a.id, inicio: a.inicio, fim: a.fim, motivo: a.motivo, nome: (Array.isArray(a.colaboradores) ? a.colaboradores[0] : a.colaboradores)?.nome ?? "—" }));

  return (
    <TelaAssiduidade
      mes={mes} hoje={hoje} periodo={{ de: doMes.de, ate: doMes.ate }} cfg={cfg} linhas={linhas} atestados={atestados}
      trimestre={{ chave: tri, meses: mesesTri, fim: periodoMes(mesesTri[2], cfg.dia_inicio_mes).ate, abertos: mesesTri.filter((m) => !acabou(m)), pagos: [...pagoDe.values()] }}
      pessoas={(todosCols ?? []) as { id: string; nome: string }[]}
    />
  );
}
