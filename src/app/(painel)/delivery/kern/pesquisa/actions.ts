"use server";

import { revalidatePath } from "next/cache";
import { createAdminClient } from "@/lib/supabase/admin";
import { exigirAcesso } from "@/lib/permissoes-server";
import { empresaAtualId } from "@/lib/empresa";
import { getCfg } from "@/lib/marmitas-cfg";
import { addDias, agoraBR } from "@/lib/marmitas-regras";
import { opcoesDaVotacao } from "@/lib/kern-pesquisa";

// As tabelas da pesquisa só o servidor lê e grava (0371): aqui a permissão é
// conferida antes, e toda consulta leva a empresa.
export type Resposta = { ok: boolean; mensagem: string };

const TELA = "/delivery/kern/pesquisa";
const UUID = /^[0-9a-f-]{36}$/i;
const FALHOU: Resposta = { ok: false, mensagem: "Não gravou. Confira a internet e tente de novo." };

async function base() {
  await exigirAcesso("/delivery");
  const empresaId = await empresaAtualId();
  return empresaId ? { db: createAdminClient(), empresaId } : null;
}

/** Marca o aviso de marmita errada como resolvido, ou volta atrás. */
export async function marcarErrada(id: string, resolvido: boolean): Promise<Resposta> {
  const b = await base();
  if (!b || !UUID.test(id)) return FALHOU;
  const { error } = await b.db.from("mkt_erradas").update({ resolvido_em: resolvido ? new Date().toISOString() : null }).eq("id", id).eq("empresa_id", b.empresaId);
  if (error) return FALHOU;
  revalidatePath(TELA);
  return { ok: true, mensagem: "" };
}

export async function abrirVotacao(_: Resposta | null, fd: FormData): Promise<Resposta> {
  const b = await base();
  if (!b) return FALHOU;
  const hoje = agoraBR().data;
  const ate = String(fd.get("ate") ?? "");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(ate) || ate < hoje || ate > addDias(hoje, 90)) return { ok: false, mensagem: "Escolha até que dia a votação fica aberta: de hoje a 90 dias." };
  const marcados = new Set(fd.getAll("prato").map(String));
  const opcoes = opcoesDaVotacao((await getCfg(b.db)).cardapios.semanas).filter((o) => marcados.has(o.nome));
  if (opcoes.length < 2) return { ok: false, mensagem: "Marque pelo menos dois pratos." };
  // A que passou do prazo sai do caminho: só pode haver uma aberta.
  await b.db.from("mkt_votacoes").update({ encerrada_em: new Date().toISOString() }).eq("empresa_id", b.empresaId).is("encerrada_em", null).lt("ate", hoje);
  const { error } = await b.db.from("mkt_votacoes").insert({ empresa_id: b.empresaId, opcoes, ate });
  if (error) return error.code === "23505" ? { ok: false, mensagem: "Já tem uma votação aberta. Encerre a atual antes." } : FALHOU;
  revalidatePath(TELA);
  return { ok: true, mensagem: "Votação aberta." };
}

/** Encerra antes do prazo, ou reabre a última enquanto o prazo não passou. */
export async function encerrarVotacao(id: string, encerrar: boolean): Promise<Resposta> {
  const b = await base();
  if (!b || !UUID.test(id)) return FALHOU;
  const { error } = await b.db.from("mkt_votacoes").update({ encerrada_em: encerrar ? new Date().toISOString() : null }).eq("id", id).eq("empresa_id", b.empresaId);
  if (error) return error.code === "23505" ? { ok: false, mensagem: "Já tem outra votação aberta." } : FALHOU;
  revalidatePath(TELA);
  return { ok: true, mensagem: "" };
}

export async function salvarAjustes(_: Resposta | null, fd: FormData): Promise<Resposta> {
  const b = await base();
  if (!b) return FALHOU;
  const minutos = Number(fd.get("minutos"));
  if (!Number.isInteger(minutos) || minutos < 0 || minutos > 120) return { ok: false, mensagem: "Escolha quantos minutos antes de fechar." };
  const ids = fd.getAll("avisar").map(String).filter((x) => UUID.test(x));
  // Só gente da equipe desta empresa pode ser avisada.
  const { data: equipe, error: eEquipe } = ids.length ? await b.db.from("colaboradores").select("id").eq("empresa_id", b.empresaId).eq("ativo", true).in("id", ids) : { data: [], error: null };
  if (eEquipe) return FALHOU;
  const { error } = await b.db.from("mkt_config").upsert(
    [
      { chave: "pesquisaLigada", valor: fd.get("pesquisa") === "on" ? "1" : "0" },
      { chave: "erradaLigada", valor: fd.get("errada") === "on" ? "1" : "0" },
      { chave: "avisoFecharMin", valor: String(minutos) },
      { chave: "pesquisaAvisar", valor: JSON.stringify((equipe ?? []).map((c) => c.id)) },
    ].map((l) => ({ ...l, empresa_id: b.empresaId })),
    { onConflict: "empresa_id,chave" },
  );
  if (error) return FALHOU;
  revalidatePath("/delivery/kern", "layout");
  return { ok: true, mensagem: "Salvo." };
}
