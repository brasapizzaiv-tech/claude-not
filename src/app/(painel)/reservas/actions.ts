"use server";
import { exigirAcesso } from "@/lib/permissoes-server";

import { revalidatePath } from "next/cache";
import { empresaAtualId } from "@/lib/empresa";
import { createClient } from "@/lib/supabase/server";

export type DadosReserva = {
  nome: string;
  telefone: string;
  data: string;
  turno: string;
  chegada: string | null;
  adultos: number;
  criancas: number;
  lugar: string | null;
  mesa: string | null;
  ocasiao: string | null;
  observacao: string | null;
  status?: string;
};

const limpo = (s: string | null | undefined) => (s ?? "").trim() || null;

export async function criarReserva(d: DadosReserva) {
  await exigirAcesso("/reservas");
  const supabase = await createClient();
  const pessoas = Math.max(0, d.adultos) + Math.max(0, d.criancas);
  if (!d.nome.trim() || !d.telefone.trim() || !d.data)
    return { ok: false, erro: "Precisa de nome, telefone e dia." };
  if (pessoas < 1) return { ok: false, erro: "Quantas pessoas vão?" };

  const { error } = await supabase.from("reservas").insert({
    nome: d.nome.trim(),
    telefone: d.telefone.trim(),
    data: d.data,
    turno: d.turno,
    chegada: limpo(d.chegada),
    pessoas,
    adultos: d.adultos,
    criancas: d.criancas,
    lugar: limpo(d.lugar),
    ocasiao: limpo(d.ocasiao),
    observacao: limpo(d.observacao),
    status: d.status ?? "confirmada",
    origem: "interno",
  });
  if (error) return { ok: false, erro: "Não consegui salvar." };
  revalidatePath("/reservas");
  return { ok: true };
}

export async function salvarReserva(id: string, d: DadosReserva) {
  await exigirAcesso("/reservas");
  const supabase = await createClient();
  const pessoas = Math.max(0, d.adultos) + Math.max(0, d.criancas);
  if (pessoas < 1) return { ok: false, erro: "Precisa de pelo menos uma pessoa." };

  // Mudou de dia ou de turno: a mesa era do dia antigo. Se ninguém escreveu
  // outra, sai, pra recepção não sentar o grupo na mesa errada.
  const { data: antes } = await supabase.from("reservas").select("data, turno, mesa").eq("id", id).maybeSingle();
  const mudouDeDia = !!antes && (antes.data !== d.data || antes.turno !== d.turno);
  const mesa = mudouDeDia && limpo(d.mesa) === limpo(antes.mesa) ? null : limpo(d.mesa);

  const { error } = await supabase
    .from("reservas")
    .update({
      nome: d.nome.trim(),
      telefone: d.telefone.trim(),
      data: d.data,
      turno: d.turno,
      chegada: limpo(d.chegada),
      pessoas,
      adultos: d.adultos,
      criancas: d.criancas,
      lugar: limpo(d.lugar),
      mesa,
      ocasiao: limpo(d.ocasiao),
      observacao: limpo(d.observacao),
      ...(d.status ? { status: d.status } : {}),
    })
    .eq("id", id);
  if (error) return { ok: false, erro: "Não consegui salvar." };
  revalidatePath("/reservas");
  return { ok: true };
}

// Confirmar, cancelar ou voltar para "nova".
export async function definirStatus(id: string, status: string) {
  await exigirAcesso("/reservas");
  const supabase = await createClient();
  await supabase.from("reservas").update({ status }).eq("id", id);
  revalidatePath("/reservas");
  return { ok: true };
}

// Marca que a mesa chegou (ou desfaz).
export async function marcarChegou(id: string, chegou: boolean) {
  await exigirAcesso(["/reservas", "/reservas/hoje"]);
  const supabase = await createClient();
  await supabase
    .from("reservas")
    .update({ chegou_em: chegou ? new Date().toISOString() : null })
    .eq("id", id);
  revalidatePath("/reservas");
  return { ok: true };
}

export async function apagarReserva(id: string) {
  await exigirAcesso("/reservas");
  const supabase = await createClient();
  await supabase.from("reservas").delete().eq("id", id);
  revalidatePath("/reservas");
  return { ok: true };
}

export async function bloquearData(
  data: string,
  turno: string,
  motivo: string | null,
) {
  await exigirAcesso("/reservas");
  const supabase = await createClient();
  if (!data) return { ok: false, erro: "Escolha o dia." };
  await supabase
    .from("reservas_bloqueios")
    .insert({ data, turno, motivo: limpo(motivo) });
  revalidatePath("/reservas");
  return { ok: true };
}

export async function liberarBloqueio(id: string) {
  await exigirAcesso("/reservas");
  const supabase = await createClient();
  await supabase.from("reservas_bloqueios").delete().eq("id", id);
  revalidatePath("/reservas");
  return { ok: true };
}

export async function salvarLimites(
  linhas: { turno: string; max_reservas: number; max_pessoas: number; grupo_grande: number }[],
) {
  await exigirAcesso("/reservas");
  const supabase = await createClient();
  const empresaId = await empresaAtualId();
  await supabase
    .from("reservas_limites")
    .upsert(
      linhas.map((l) => ({ ...l, empresa_id: empresaId })),
      { onConflict: "empresa_id,turno" },
    );
  revalidatePath("/reservas");
  return { ok: true };
}

export async function salvarMensagens(msgs: { chave: string; valor: string }[]) {
  await exigirAcesso("/reservas");
  const supabase = await createClient();
  const empresaId = await empresaAtualId();
  await supabase
    .from("reservas_config")
    .upsert(
      msgs.map((m) => ({ ...m, empresa_id: empresaId })),
      { onConflict: "empresa_id,chave" },
    );
  revalidatePath("/reservas");
  return { ok: true };
}

// Atribui/limpa a mesa de uma reserva (usado na tela de celular da recepção).
export async function atribuirMesa(id: string, mesa: string) {
  await exigirAcesso(["/reservas", "/reservas/hoje"]);
  const supabase = await createClient();
  await supabase
    .from("reservas")
    .update({ mesa: mesa.trim() || null })
    .eq("id", id);
  revalidatePath("/reservas");
  revalidatePath("/reservas/hoje");
  return { ok: true };
}
