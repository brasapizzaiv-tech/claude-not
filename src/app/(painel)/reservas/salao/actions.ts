"use server";

// Grava a montagem do salão de um dia e turno (migration 0368). A tela manda o
// desenho; aqui ele é conferido contra a planta e as mesas de cada reserva são
// calculadas de novo, com as reservas que existem AGORA no banco.
import { exigirAcesso } from "@/lib/permissoes-server";
import { createClient } from "@/lib/supabase/server";
import { empresaAtual } from "@/lib/empresa";
import { calcular, limparMontagem, mesasDoGrupo, plantaDaEmpresa, textoMesas, type Montagem } from "@/lib/montar-salao";
import { TURNOS_RESERVA } from "@/lib/reservas-turnos";

export type RespostaMontagem = { ok: true; versao: number } | { ok: false; conflito?: true; erro: string };

export async function salvarMontagem(e: { data: string; turno: string; versao: number; dados: Montagem }): Promise<RespostaMontagem> {
  await exigirAcesso("/reservas");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(e.data) || !TURNOS_RESERVA.includes(e.turno) || !Number.isInteger(e.versao))
    return { ok: false, erro: "Dia ou turno inválido. Abra a tela de novo." };
  const planta = plantaDaEmpresa((await empresaAtual())?.slug);
  if (!planta) return { ok: false, erro: "Esta empresa ainda não tem a planta do salão desenhada." };

  const supabase = await createClient();
  const { data: rs, error: e1 } = await supabase
    .from("reservas").select("id").eq("data", e.data).eq("turno", e.turno).neq("status", "cancelada").order("criado_em").order("id");
  if (e1) return { ok: false, erro: "Não consegui salvar. Confira a internet e tente de novo." };

  const dados = limparMontagem(planta, e.dados);
  const ids = (rs ?? []).map((r) => r.id as string);
  const conta = calcular(planta, dados, [...ids, ...dados.avulsos.map((a) => a.id)]);
  const textos: Record<string, string> = {};
  for (const id of ids) {
    const t = textoMesas(mesasDoGrupo(conta, id));
    if (t) textos[id] = t;
  }
  const { data, error } = await supabase.rpc("salvar_montagem_salao", {
    p_data: e.data, p_turno: e.turno, p_versao: e.versao, p_dados: dados, p_textos: textos,
  });
  if (error || typeof data !== "number") return { ok: false, erro: "Não consegui salvar. Confira a internet e tente de novo." };
  if (data < 0) return { ok: false, conflito: true, erro: "Outra pessoa mexeu nesta montagem." };
  return { ok: true, versao: data };
}
