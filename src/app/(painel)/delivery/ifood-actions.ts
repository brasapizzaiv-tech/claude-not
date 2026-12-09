"use server";

// Ações do iFood no painel: cancelar pedido (com os motivos que o iFood
// aceita), responder pedido de cancelamento do cliente e ligar a loja.
import { revalidatePath } from "next/cache";
import { exigirAcesso } from "@/lib/permissoes-server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { empresaAtualId } from "@/lib/empresa";
import {
  ErroIfood, ifoodConfigurado, lojasDoAplicativo, mensagemIfood, motivosCancelamento, pedirCancelamento, responderDisputa, situacaoDaLoja,
  type MotivoCancelamento, type SituacaoLoja,
} from "@/lib/ifood/api";

type Falha = { ok: false; mensagem: string };

async function pedidoIfood(id: string) {
  const supabase = await createClient();
  const { data } = await supabase.from("delivery_pedidos").select("id, origem, status, comanda_id, ifood_pedido_id, ifood").eq("id", id).maybeSingle();
  const p = data as { id: string; origem: string; status: string; comanda_id: string | null; ifood_pedido_id: string | null; ifood: Record<string, unknown> | null } | null;
  return { supabase, p: p && p.origem === "ifood" && p.ifood_pedido_id ? p : null };
}

const ENCERRADO = "O iFood não deixa mais cancelar este pedido: lá ele já foi encerrado (concluído ou cancelado).";

// O iFood respondeu que este pedido não pode mais ser cancelado (lista vazia
// ou recusa do próprio pedido)? Sem resposta / fora do ar = não dá pra saber.
function recusaDoPedido(e: unknown): boolean {
  return e instanceof ErroIfood && [400, 404, 409, 410, 422].includes(e.status);
}

/** Os motivos que o iFood aceita pra cancelar este pedido agora. */
export async function motivosCancelamentoIfood(id: string): Promise<{ ok: true; motivos: MotivoCancelamento[] } | (Falha & { encerrado?: boolean })> {
  await exigirAcesso("/delivery");
  const { p } = await pedidoIfood(id);
  if (!p) return { ok: false, mensagem: "Este pedido não é do iFood." };
  try {
    const motivos = await motivosCancelamento(p.ifood_pedido_id!);
    if (motivos.length === 0) return { ok: false, mensagem: ENCERRADO, encerrado: true };
    return { ok: true, motivos };
  } catch (e) {
    if (recusaDoPedido(e)) return { ok: false, mensagem: ENCERRADO, encerrado: true };
    return { ok: false, mensagem: mensagemIfood(e) };
  }
}

/**
 * Saída de emergência: o pedido ficou no board mas o iFood já encerrou ele lá
 * (o aviso de cancelado/concluído se perdeu). Cancela SÓ aqui — e só depois de
 * o iFood confirmar que não aceita mais cancelamento; enquanto ele aceitar, o
 * caminho é o motivo da lista.
 */
export async function cancelarIfoodSoAqui(id: string): Promise<{ ok: true } | Falha> {
  await exigirAcesso("/delivery");
  const { supabase, p } = await pedidoIfood(id);
  if (!p) return { ok: false, mensagem: "Este pedido não é do iFood." };
  if (p.status === "cancelado") return { ok: true };
  if (p.status === "entregue") return { ok: false, mensagem: "Este pedido já está entregue." };
  let encerrado = false;
  try {
    encerrado = (await motivosCancelamento(p.ifood_pedido_id!)).length === 0;
  } catch (e) {
    if (!recusaDoPedido(e)) return { ok: false, mensagem: mensagemIfood(e) };
    encerrado = true;
  }
  if (!encerrado) return { ok: false, mensagem: "O iFood ainda aceita cancelar este pedido: escolha o motivo da lista." };
  const agora = new Date().toISOString();
  const { data: mudou } = await supabase.from("delivery_pedidos")
    .update({ status: "cancelado", cancelado_em: agora, cancelado_motivo: "Cancelado só aqui: o iFood já tinha encerrado o pedido" })
    .eq("id", id).not("status", "in", "(cancelado,entregue)").select("id");
  if (mudou && mudou.length > 0 && p.comanda_id) {
    await supabase.from("pdv_comandas").update({ status: "fechada", fechada_em: agora }).eq("id", p.comanda_id);
  }
  revalidatePath("/delivery");
  revalidatePath(`/delivery/${id}`);
  return { ok: true };
}

/**
 * Pede o cancelamento ao iFood. O pedido continua no board até o iFood
 * responder: se ele aceitar, o pedido vira cancelado sozinho; se recusar, a
 * tela mostra que foi recusado.
 */
export async function cancelarPedidoIfood(id: string, codigo: string, descricao: string): Promise<{ ok: true; aviso: string } | Falha> {
  await exigirAcesso("/delivery");
  const { supabase, p } = await pedidoIfood(id);
  if (!p) return { ok: false, mensagem: "Este pedido não é do iFood." };
  if (p.status === "cancelado") return { ok: false, mensagem: "Este pedido já está cancelado." };
  const cod = String(codigo ?? "").trim().slice(0, 10);
  const motivo = String(descricao ?? "").trim().slice(0, 200);
  if (!cod || !motivo) return { ok: false, mensagem: "Escolha o motivo do cancelamento." };
  // Anota ANTES de pedir: a resposta do iFood ("recusado") pode chegar em menos
  // de um segundo e não pode ser apagada por uma gravação atrasada daqui.
  const anterior = (p.ifood ?? {}).cancelamento;
  await supabase.from("delivery_pedidos").update({
    ifood: { ...(p.ifood ?? {}), cancelamento: { codigo: cod, motivo, pedidoEm: new Date().toISOString() } },
  }).eq("id", id);
  try {
    await pedirCancelamento(p.ifood_pedido_id!, cod, motivo);
  } catch (e) {
    const { p: agora } = await pedidoIfood(id);
    const resto = { ...(agora?.ifood ?? p.ifood ?? {}) };
    if (anterior === undefined) delete resto.cancelamento; else resto.cancelamento = anterior;
    await supabase.from("delivery_pedidos").update({ ifood: resto }).eq("id", id);
    return { ok: false, mensagem: mensagemIfood(e) };
  }
  revalidatePath("/delivery");
  revalidatePath(`/delivery/${id}`);
  return { ok: true, aviso: "Cancelamento pedido ao iFood. O pedido sai do board assim que o iFood confirmar (costuma levar alguns segundos)." };
}

/** Responde ao cliente que pediu pra cancelar (ou negociar) pelo iFood. */
export async function responderDisputaIfood(id: string, aceitar: boolean, motivo: string): Promise<{ ok: true } | Falha> {
  await exigirAcesso("/delivery");
  const { supabase, p } = await pedidoIfood(id);
  const disputa = (p?.ifood?.disputa ?? null) as { id?: string; aberta?: boolean } | null;
  if (!p || !disputa?.id || disputa.aberta === false) return { ok: false, mensagem: "Não há pedido do cliente esperando resposta." };
  const texto = String(motivo ?? "").trim().slice(0, 250);
  if (!aceitar && !texto) return { ok: false, mensagem: "Escreva o motivo da recusa (o iFood exige)." };
  try {
    await responderDisputa(disputa.id, aceitar ? "accept" : "reject", aceitar ? (texto ? { reason: texto } : undefined) : { reason: texto });
  } catch (e) {
    return { ok: false, mensagem: mensagemIfood(e) };
  }
  // Lê de novo: o aviso do iFood com o desfecho pode ter chegado no meio.
  const { p: agora } = await pedidoIfood(id);
  const base = agora?.ifood ?? p.ifood ?? {};
  const disputaAgora = (base.disputa ?? disputa) as Record<string, unknown>;
  await supabase.from("delivery_pedidos").update({
    ifood: { ...base, disputa: { ...disputaAgora, aberta: false, resultado: disputaAgora.resultado ?? (aceitar ? "aceito aqui" : "recusado aqui"), fechouEm: disputaAgora.fechouEm ?? new Date().toISOString() } },
  }).eq("id", id);
  revalidatePath(`/delivery/${id}`);
  return { ok: true };
}

// ---------- ligar a loja ----------

export type LojaLigada = { id: string; merchantId: string; nome: string | null; ativo: boolean; aceitarSozinho: boolean; situacao: SituacaoLoja | null; semSituacao: boolean; erro: string | null };

/** O que a tela "iFood" mostra: chaves no lugar? lojas ligadas e se estão abertas no iFood. */
export async function dadosIfood(): Promise<{ configurado: boolean; lojas: LojaLigada[]; presencaEm: string | null }> {
  await exigirAcesso("/delivery");
  const supabase = await createClient();
  const { data } = await supabase.from("ifood_lojas").select("id, merchant_id, nome, ativo, aceitar_sozinho").order("criado_em");
  const linhas = (data as { id: string; merchant_id: string; nome: string | null; ativo: boolean; aceitar_sozinho: boolean }[] | null) ?? [];
  const configurado = ifoodConfigurado();
  const lojas: LojaLigada[] = await Promise.all(linhas.map(async (l) => {
    let situacao: SituacaoLoja | null = null;
    let erro: string | null = null;
    let semSituacao = false;
    if (configurado && l.ativo) {
      try { situacao = await situacaoDaLoja(l.merchant_id); } catch (e) {
        // As chaves valem, mas o iFood não deixa este aplicativo consultar a
        // loja: é o módulo "Loja" (Merchant), que o iFood libera à parte dos
        // pedidos. Não é defeito: os pedidos entram do mesmo jeito.
        if (e instanceof ErroIfood && (e.status === 401 || e.status === 403) && !e.naChave) semSituacao = true;
        else erro = mensagemIfood(e);
      }
    }
    return { id: l.id, merchantId: l.merchant_id, nome: l.nome, ativo: l.ativo, aceitarSozinho: l.aceitar_sozinho, situacao, semSituacao, erro };
  }));
  const { data: sinal } = await createAdminClient().from("saude_sinais").select("ultima_ok_em").eq("chave", "ifood:presenca").maybeSingle();
  return { configurado, lojas, presencaEm: (sinal as { ultima_ok_em: string | null } | null)?.ultima_ok_em ?? null };
}

/**
 * Liga uma loja do iFood a esta empresa pelo ID da loja (o que aparece no
 * Portal do Parceiro). Só entra loja que já autorizou o aplicativo — e a lista
 * das lojas do aplicativo nunca vai pra tela (ela tem loja de outros clientes).
 */
export async function ligarLojaIfood(merchantId: string): Promise<{ ok: true; nome: string } | Falha> {
  await exigirAcesso("/delivery");
  const id = String(merchantId ?? "").trim().toLowerCase();
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(id)) {
    return { ok: false, mensagem: "O ID da loja tem este formato: 8 letras/números, traço, 4, traço, 4, traço, 4, traço, 12. Copie do Portal do Parceiro do iFood." };
  }
  if (!ifoodConfigurado()) return { ok: false, mensagem: "O sistema ainda está sem as chaves do aplicativo do iFood." };
  const empresaId = await empresaAtualId();
  if (!empresaId) return { ok: false, mensagem: "Faça login de novo." };
  let nome: string;
  try {
    const lojas = await lojasDoAplicativo();
    const achada = lojas.find((l) => l.id.toLowerCase() === id);
    if (!achada) return { ok: false, mensagem: "O iFood não mostrou esta loja entre as que autorizaram o aplicativo. Se ela ainda não autorizou, autorize no Portal do Parceiro do iFood e tente de novo. Se já autorizou, chame o suporte do sistema pra ligar a loja." };
    nome = achada.nome;
  } catch (e) {
    return { ok: false, mensagem: mensagemIfood(e) };
  }
  const admin = createAdminClient();
  const { data: ja } = await admin.from("ifood_lojas").select("id, empresa_id").eq("merchant_id", id).maybeSingle();
  const existente = ja as { id: string; empresa_id: string } | null;
  if (existente && existente.empresa_id !== empresaId) return { ok: false, mensagem: "Esta loja do iFood já está ligada a outro restaurante." };
  if (existente) await admin.from("ifood_lojas").update({ ativo: true, nome }).eq("id", existente.id);
  else {
    const { error } = await admin.from("ifood_lojas").insert({ empresa_id: empresaId, merchant_id: id, nome });
    if (error) return { ok: false, mensagem: "Não consegui ligar a loja. Confira a internet e tente de novo." };
  }
  revalidatePath("/delivery/ifood");
  return { ok: true, nome };
}

// As chaves da loja: pelo servidor, sempre presas à empresa de quem está
// logado (a sessão do painel só lê ifood_lojas; ver a migration 0350).
async function mudarLoja(lojaId: string, campos: { aceitar_sozinho?: boolean; ativo?: boolean }): Promise<boolean> {
  const empresaId = await empresaAtualId();
  if (!empresaId || !/^[0-9a-f-]{36}$/i.test(String(lojaId ?? ""))) return false;
  const { data, error } = await createAdminClient().from("ifood_lojas").update(campos).eq("id", lojaId).eq("empresa_id", empresaId).select("id");
  return !error && !!data && data.length > 0;
}

export async function definirAceiteIfood(lojaId: string, ligar: boolean): Promise<{ ok: true } | Falha> {
  await exigirAcesso("/delivery");
  if (!(await mudarLoja(lojaId, { aceitar_sozinho: !!ligar }))) return { ok: false, mensagem: "Não consegui salvar. Confira a internet e tente de novo." };
  revalidatePath("/delivery/ifood");
  return { ok: true };
}

/** Desliga (os pedidos do iFood param de entrar aqui) ou liga de novo. */
export async function definirLojaIfoodAtiva(lojaId: string, ativo: boolean): Promise<{ ok: true } | Falha> {
  await exigirAcesso("/delivery");
  if (!(await mudarLoja(lojaId, { ativo: !!ativo }))) return { ok: false, mensagem: "Não consegui salvar. Confira a internet e tente de novo." };
  revalidatePath("/delivery/ifood");
  return { ok: true };
}
