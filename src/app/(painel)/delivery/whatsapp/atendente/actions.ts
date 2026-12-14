"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { exigirAcesso } from "@/lib/permissoes-server";
import { explicarErro } from "@/lib/erro-amigavel";
import { createAdminClient } from "@/lib/supabase/admin";
import { empresaAtualId } from "@/lib/empresa";
import { pedirHistoricoWpp, type RespostaPedido } from "@/lib/wpp-historico-meta";
import { iniciarEstudo } from "@/lib/wpp-estudo-ia";
import { MAX_JEITO } from "@/lib/wpp-estudo";
import { atendenteConfigurada } from "@/lib/wpp-atendente-ia";
import { whatsappConfigurado } from "@/lib/whatsapp";
import { ASSUNTOS, lerAssuntosLiberados, type ModoIA } from "@/lib/wpp-atendente";

type Resultado = { ok: true } | { ok: false; mensagem: string };

type Sessao = Awaited<ReturnType<typeof createClient>>;

/** Grava na configuração do WhatsApp da empresa (cria a linha se ainda não existe). */
async function gravarConfig(supabase: Sessao, campos: Record<string, unknown>) {
  const row = { ...campos, atualizado_em: new Date().toISOString() };
  const { data: atual } = await supabase.from("wpp_config").select("empresa_id").maybeSingle();
  return atual
    ? await supabase.from("wpp_config").update(row).eq("empresa_id", (atual as { empresa_id: string }).empresa_id)
    : await supabase.from("wpp_config").insert(row);
}

// Guarda "O que a IA sabe" (migration 0358). Ligar e desligar é pelos interruptores (mudarModoIA).
export async function salvarAtendente(formData: FormData) {
  await exigirAcesso("/delivery");
  const supabase = await createClient();
  await gravarConfig(supabase, { ia_conhecimento: String(formData.get("ia_conhecimento") ?? "").replace(/\r\n/g, "\n").trim().slice(0, 12000) || null });
  revalidatePath("/delivery/whatsapp/atendente");
}

// Os interruptores da atendente (migration 0361): desligada, só rascunho
// (silencioso) ou respondendo os clientes sozinha. Vale na rodada seguinte.
export async function mudarModoIA(modo: ModoIA): Promise<Resultado> {
  await exigirAcesso("/delivery");
  if (modo !== "desligado" && modo !== "silencioso" && modo !== "responde") return { ok: false, mensagem: "Modo inválido." };
  if (modo === "responde") {
    if (!atendenteConfigurada()) return { ok: false, mensagem: "Falta a chave da IA neste sistema." };
    const empresaId = await empresaAtualId();
    const { data: conta } = empresaId
      ? await createAdminClient().from("whatsapp_conta").select("phone_id").eq("empresa_id", empresaId).limit(1).maybeSingle()
      : { data: null };
    if (!conta && !whatsappConfigurado()) return { ok: false, mensagem: "O WhatsApp da loja não está conectado. Conecte em Delivery → Configurações." };
  }
  const supabase = await createClient();
  const { error } = await gravarConfig(supabase, { ia_modo: modo });
  if (error) return { ok: false, mensagem: explicarErro(error) };
  revalidatePath("/delivery/whatsapp/atendente");
  return { ok: true };
}

// Libera (ou tira) um assunto da lista em que ela responde sozinha.
export async function liberarAssunto(chave: string, ligado: boolean): Promise<Resultado> {
  await exigirAcesso("/delivery");
  if (!ASSUNTOS.some((a) => a.chave === chave)) return { ok: false, mensagem: "Assunto inválido." };
  const supabase = await createClient();
  const { data: cfg } = await supabase.from("wpp_config").select("ia_assuntos").maybeSingle();
  const atuais = new Set<string>(lerAssuntosLiberados((cfg as { ia_assuntos?: unknown } | null)?.ia_assuntos));
  if (ligado) atuais.add(chave); else atuais.delete(chave);
  const { error } = await gravarConfig(supabase, { ia_assuntos: ASSUNTOS.map((a) => a.chave).filter((c) => atuais.has(c)) });
  if (error) return { ok: false, mensagem: explicarErro(error) };
  revalidatePath("/delivery/whatsapp/atendente");
  return { ok: true };
}

// Quando ela decide chamar uma pessoa: avisa (ou não) o cliente de que a equipe vai continuar.
export async function mudarAvisoEspera(ligado: boolean): Promise<Resultado> {
  await exigirAcesso("/delivery");
  const supabase = await createClient();
  const { error } = await gravarConfig(supabase, { ia_avisa_espera: ligado === true });
  if (error) return { ok: false, mensagem: explicarErro(error) };
  revalidatePath("/delivery/whatsapp/atendente");
  return { ok: true };
}

// Etapa 4 (0362): ela anota pedido pela conversa (resumo com o total e SIM do cliente antes de criar).
export async function mudarPedidosIA(ligado: boolean): Promise<Resultado> {
  await exigirAcesso("/delivery");
  const supabase = await createClient();
  const { error } = await gravarConfig(supabase, { ia_pedidos: ligado === true });
  if (error) return { ok: false, mensagem: explicarErro(error) };
  revalidatePath("/delivery/whatsapp/atendente");
  return { ok: true };
}

// A resposta "meio boa": o dono escreve como devia ter sido. Fica como nota
// "corrigida" e vira exemplo para as próximas respostas da IA.
export async function corrigirRascunho(id: string, texto: string): Promise<Resultado> {
  await exigirAcesso("/delivery");
  const corrigida = String(texto ?? "").replace(/\r\n/g, "\n").trim().slice(0, 2000);
  if (!corrigida) return { ok: false, mensagem: "Escreva a resposta como ela devia ter sido." };
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const { data, error } = await supabase.from("wpp_ia_rascunhos").update({
    avaliacao: "corrigida", resposta_corrigida: corrigida, avaliacao_nota: null, avaliado_em: new Date().toISOString(), avaliado_por: user?.id ?? null,
  }).eq("id", id).select("id").maybeSingle();
  if (error) return { ok: false, mensagem: explicarErro(error) };
  if (!data) return { ok: false, mensagem: "Não achei esse rascunho. Atualize a tela e tente de novo." };
  revalidatePath("/delivery/whatsapp/atendente");
  return { ok: true };
}

// A nota do dono no rascunho: boa, ruim (com o porquê, se quiser) ou sem nota.
export async function avaliarRascunho(id: string, nota: "boa" | "ruim" | null, motivo?: string | null): Promise<Resultado> {
  await exigirAcesso("/delivery");
  if (nota !== "boa" && nota !== "ruim" && nota !== null) return { ok: false, mensagem: "Escolha Boa ou Ruim." };
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const { data, error } = await supabase.from("wpp_ia_rascunhos").update({
    avaliacao: nota,
    resposta_corrigida: null,
    avaliacao_nota: nota === "ruim" ? String(motivo ?? "").trim().slice(0, 500) || null : null,
    avaliado_em: nota ? new Date().toISOString() : null,
    avaliado_por: nota ? user?.id ?? null : null,
  }).eq("id", id).select("id").maybeSingle();
  if (error) return { ok: false, mensagem: explicarErro(error) };
  if (!data) return { ok: false, mensagem: "Não achei esse rascunho. Atualize a tela e tente de novo." };
  revalidatePath("/delivery/whatsapp/atendente");
  return { ok: true };
}

// Pede à Meta as conversas antigas do celular (0359). Só dá nas 24 h depois de
// conectar o número; o "Conectar WhatsApp" já pede sozinho, este botão é pra
// quando a Meta recusou na hora ou a linha history ainda não estava assinada.
// `confirmei` = a pessoa confirmou na tela que a linha está assinada (só vale
// quando o sistema não conseguiu conferir sozinho).
export async function pedirHistorico(confirmei = false): Promise<RespostaPedido> {
  await exigirAcesso("/delivery");
  const empresaId = await empresaAtualId();
  if (!empresaId) return { ok: false, mensagem: "Empresa não encontrada." };
  const r = await pedirHistoricoWpp(createAdminClient(), empresaId, confirmei === true);
  revalidatePath("/delivery/whatsapp/atendente");
  return r;
}

const textoDoJeito = (v: unknown) => String(v ?? "").replace(/\r\n/g, "\n").trim().slice(0, MAX_JEITO);

// Estudo das conversas antigas (0360): começa a leitura; a rotina faz o resto e
// a proposta aparece na tela. Nada muda na atendente até aprovar.
export async function estudarConversas(): Promise<Resultado> {
  await exigirAcesso("/delivery");
  const empresaId = await empresaAtualId();
  if (!empresaId) return { ok: false, mensagem: "Empresa não encontrada." };
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const r = await iniciarEstudo(createAdminClient(), empresaId, user?.id ?? null);
  revalidatePath("/delivery/whatsapp/atendente");
  return r.ok ? { ok: true } : r;
}

// Aprova a proposta (do jeito que o dono deixou o texto): a atendente passa a ler.
export async function aprovarEstudo(id: string, texto: string): Promise<Resultado> {
  await exigirAcesso("/delivery");
  const jeito = textoDoJeito(texto);
  if (jeito.length < 40) return { ok: false, mensagem: "O texto está vazio ou curto demais pra aprovar." };
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const agora = new Date().toISOString();
  const { data: estudo, error } = await supabase.from("wpp_ia_estudos")
    .update({ estado: "aprovado", aprovado_em: agora, aprovado_por: user?.id ?? null }).eq("id", id).eq("estado", "pronto").select("id").maybeSingle();
  if (error) return { ok: false, mensagem: explicarErro(error) };
  if (!estudo) return { ok: false, mensagem: "Não achei essa proposta. Atualize a tela e tente de novo." };
  const row = { ia_jeito: jeito, ia_jeito_em: agora, atualizado_em: agora };
  const { data: atual } = await supabase.from("wpp_config").select("empresa_id").maybeSingle();
  const gravou = atual
    ? await supabase.from("wpp_config").update(row).eq("empresa_id", (atual as { empresa_id: string }).empresa_id)
    : await supabase.from("wpp_config").insert(row);
  if (gravou.error) {
    // Não deixa a proposta marcada como aprovada sem o texto ter sido guardado.
    await supabase.from("wpp_ia_estudos").update({ estado: "pronto", aprovado_em: null, aprovado_por: null }).eq("id", id);
    return { ok: false, mensagem: explicarErro(gravou.error) };
  }
  revalidatePath("/delivery/whatsapp/atendente");
  return { ok: true };
}

// Exclui a proposta (ou o estudo que deu erro). O texto já aprovado não muda.
export async function excluirEstudo(id: string): Promise<Resultado> {
  await exigirAcesso("/delivery");
  const supabase = await createClient();
  const { error } = await supabase.from("wpp_ia_estudos").delete().eq("id", id).in("estado", ["pronto", "erro"]);
  if (error) return { ok: false, mensagem: explicarErro(error) };
  revalidatePath("/delivery/whatsapp/atendente");
  return { ok: true };
}

// O dono corrige o texto aprovado. Vazio = a atendente deixa de usar.
export async function salvarJeito(formData: FormData) {
  await exigirAcesso("/delivery");
  const supabase = await createClient();
  const jeito = textoDoJeito(formData.get("ia_jeito")) || null;
  const agora = new Date().toISOString();
  const { data: atual } = await supabase.from("wpp_config").select("empresa_id").maybeSingle();
  if (atual) await supabase.from("wpp_config").update({ ia_jeito: jeito, ia_jeito_em: jeito ? agora : null, atualizado_em: agora }).eq("empresa_id", (atual as { empresa_id: string }).empresa_id);
  revalidatePath("/delivery/whatsapp/atendente");
}
