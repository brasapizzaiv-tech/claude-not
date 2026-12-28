"use server";
import { exigirAcesso } from "@/lib/permissoes-server";

import { revalidatePath } from "next/cache";
import { empresaAtualId } from "@/lib/empresa";
import { explicarErro } from "@/lib/erro-amigavel";
import { TURNOS_RESERVA } from "@/lib/reservas-turnos";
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
/** Toda ação daqui responde se gravou; quem chama usa gravar(), que mostra o motivo. */
type Resposta = { ok: true } | { ok: false; erro: string };

const limpo = (s: string | null | undefined) => (s ?? "").trim() || null;
const ehData = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s);
const inteiro = (n: number) => Math.max(0, Math.trunc(Number(n) || 0));
const STATUS = ["nova", "aguardando", "confirmada", "cancelada"];
const erro = (texto: string): Resposta => ({ ok: false, erro: texto });

function atualizou(): Resposta {
  revalidatePath("/reservas");
  revalidatePath("/reservas/hoje");
  return { ok: true };
}

function conferirDados(d: DadosReserva): string | null {
  if (!d.nome?.trim() || !d.telefone?.trim() || !ehData(d.data)) return "Precisa de nome, telefone e dia.";
  if (!TURNOS_RESERVA.includes(d.turno)) return "Escolha o turno da reserva.";
  if (inteiro(d.adultos) + inteiro(d.criancas) < 1) return "Quantas pessoas vão?";
  if (d.status && !STATUS.includes(d.status)) return "Situação inválida.";
  return null;
}
const camposDe = (d: DadosReserva) => ({
  nome: d.nome.trim(),
  telefone: d.telefone.trim(),
  data: d.data,
  turno: d.turno,
  chegada: limpo(d.chegada),
  pessoas: inteiro(d.adultos) + inteiro(d.criancas),
  adultos: inteiro(d.adultos),
  criancas: inteiro(d.criancas),
  lugar: limpo(d.lugar),
  ocasiao: limpo(d.ocasiao),
  observacao: limpo(d.observacao),
});

/** Muda uma reserva e confere que ela ainda existia. */
async function mudar(id: string, campos: Record<string, unknown>): Promise<Resposta> {
  const supabase = await createClient();
  const { data, error } = await supabase.from("reservas").update(campos).eq("id", id).select("id");
  if (error) return erro(explicarErro(error));
  if (!data?.length) return erro("Esta reserva não existe mais. Atualize a tela.");
  return atualizou();
}

export async function criarReserva(d: DadosReserva): Promise<Resposta> {
  await exigirAcesso("/reservas");
  const falta = conferirDados(d);
  if (falta) return erro(falta);
  const supabase = await createClient();
  const { error } = await supabase.from("reservas").insert({ ...camposDe(d), status: d.status ?? "confirmada", origem: "interno" });
  if (error) return erro(explicarErro(error));
  return atualizou();
}

export async function salvarReserva(id: string, d: DadosReserva): Promise<Resposta> {
  await exigirAcesso("/reservas");
  const falta = conferirDados(d);
  if (falta) return erro(falta);

  // Mudou de dia ou de turno: a mesa era do dia antigo. Se ninguém escreveu
  // outra, sai, pra recepção não sentar o grupo na mesa errada.
  const supabase = await createClient();
  const { data: antes, error } = await supabase.from("reservas").select("data, turno, mesa").eq("id", id).maybeSingle();
  if (error) return erro(explicarErro(error));
  const mudouDeDia = !!antes && (antes.data !== d.data || antes.turno !== d.turno);
  const mesa = mudouDeDia && limpo(d.mesa) === limpo(antes.mesa) ? null : limpo(d.mesa);

  return mudar(id, { ...camposDe(d), mesa, ...(d.status ? { status: d.status } : {}) });
}

// Confirmar, cancelar ou voltar para "nova".
export async function definirStatus(id: string, status: string): Promise<Resposta> {
  await exigirAcesso("/reservas");
  if (!STATUS.includes(status)) return erro("Situação inválida.");
  return mudar(id, { status });
}

// Marca que a mesa chegou (ou desfaz).
export async function marcarChegou(id: string, chegou: boolean): Promise<Resposta> {
  await exigirAcesso(["/reservas", "/reservas/hoje"]);
  return mudar(id, { chegou_em: chegou ? new Date().toISOString() : null });
}

// Atribui/limpa a mesa de uma reserva (lista, painel da reserva e recepção).
export async function atribuirMesa(id: string, mesa: string): Promise<Resposta> {
  await exigirAcesso(["/reservas", "/reservas/hoje"]);
  return mudar(id, { mesa: limpo(mesa) });
}

export async function apagarReserva(id: string): Promise<Resposta> {
  await exigirAcesso("/reservas");
  const supabase = await createClient();
  const { error } = await supabase.from("reservas").delete().eq("id", id);
  if (error) return erro(explicarErro(error));
  return atualizou();
}

export async function bloquearData(data: string, turno: string, motivo: string | null): Promise<Resposta> {
  await exigirAcesso("/reservas");
  if (!ehData(data)) return erro("Escolha o dia.");
  if (!["Dia todo", ...TURNOS_RESERVA].includes(turno)) return erro("Escolha o turno.");
  const supabase = await createClient();
  const { data: ja, error: e1 } = await supabase.from("reservas_bloqueios").select("turno").eq("data", data).in("turno", ["Dia todo", turno]);
  if (e1) return erro(explicarErro(e1));
  if (ja?.length) return erro("Esse dia já está fechado no site.");
  const { error } = await supabase.from("reservas_bloqueios").insert({ data, turno, motivo: limpo(motivo) });
  if (error) return erro(explicarErro(error));
  return atualizou();
}

export async function liberarBloqueio(id: string): Promise<Resposta> {
  await exigirAcesso("/reservas");
  const supabase = await createClient();
  const { error } = await supabase.from("reservas_bloqueios").delete().eq("id", id);
  if (error) return erro(explicarErro(error));
  return atualizou();
}

export async function salvarAjustes(
  limites: { turno: string; max_reservas: number; max_pessoas: number; grupo_grande: number }[],
  msgs: { chave: string; valor: string }[],
): Promise<Resposta> {
  await exigirAcesso("/reservas");
  // Zero fecharia o site sem ninguém perceber: para fechar existe "Datas fechadas".
  if (limites.some((l) => !TURNOS_RESERVA.includes(l.turno) || inteiro(l.max_reservas) < 1 || inteiro(l.max_pessoas) < 1 || inteiro(l.grupo_grande) < 2))
    return erro("Confira os números: reservas e pessoas a partir de 1, grupo grande a partir de 2.");
  const supabase = await createClient();
  const empresa_id = await empresaAtualId();
  const { error } = await supabase.from("reservas_limites").upsert(
    limites.map((l) => ({ turno: l.turno, max_reservas: inteiro(l.max_reservas), max_pessoas: inteiro(l.max_pessoas), grupo_grande: inteiro(l.grupo_grande), empresa_id })),
    { onConflict: "empresa_id,turno" },
  );
  if (error) return erro(explicarErro(error));
  const { error: e2 } = await supabase.from("reservas_config").upsert(msgs.map((m) => ({ chave: m.chave, valor: m.valor, empresa_id })), { onConflict: "empresa_id,chave" });
  if (e2) return erro(`Os lugares foram salvos, mas as mensagens não. ${explicarErro(e2)}`);
  return atualizou();
}
