"use server";

// Ações do iFood no painel: cancelar pedido (com os motivos que o iFood
// aceita), responder pedido de cancelamento do cliente, ligar a loja e cuidar
// dela no iFood (situação, pausar/reabrir e horário de funcionamento).
import { revalidatePath } from "next/cache";
import { exigirAcesso } from "@/lib/permissoes-server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { empresaAtualId } from "@/lib/empresa";
import {
  avaliacoesDaLoja, criarPausa, detalheAvaliacao, detalheDaLoja, DIAS_IFOOD, ErroIfood, horariosDaLoja, ifoodConfigurado, lojasDoAplicativo, mensagemIfood, motivosCancelamento,
  pausasDaLoja, pedirCancelamento, removerPausa, responderAvaliacao, responderDisputa, RESPOSTA_MAX, RESPOSTA_MIN, resumoAvaliacoes, salvarHorariosDaLoja, situacaoDaLoja,
  type Avaliacao, type DetalheLoja, type DiaIfood, type MotivoCancelamento, type PausaLoja, type ResumoAvaliacoes, type SituacaoLoja, type TurnoLoja,
} from "@/lib/ifood/api";
import { pedeCodigoEntrega, temCodigoEntrega } from "@/lib/ifood/pedido";
import { conferirCodigoEntrega } from "@/lib/ifood/entrega";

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

/**
 * Entrega da casa: a loja confere com o iFood o código de entrega do cliente
 * (o entregador não usa o app, ou entregou "sem código" e passou o código
 * depois). Conferido, o iFood conclui o pedido e o aviso dele fecha aqui.
 */
export async function conferirCodigoEntregaIfood(id: string, codigo: string): Promise<{ ok: true } | Falha> {
  await exigirAcesso("/delivery");
  const { supabase, p } = await pedidoIfood(id);
  if (!p || !temCodigoEntrega(p)) return { ok: false, mensagem: "Este pedido não tem código de entrega do iFood (só os que a casa entrega têm)." };
  if (p.status === "cancelado") return { ok: false, mensagem: "Este pedido foi cancelado." };
  if (!pedeCodigoEntrega(p)) return { ok: true }; // já conferido
  const r = await conferirCodigoEntrega(supabase, { id: p.id, ifood_pedido_id: p.ifood_pedido_id, ifood: p.ifood, empresa_id: await empresaAtualId() }, codigo, "loja");
  revalidatePath(`/delivery/${id}`);
  if (r.ok) return { ok: true };
  return {
    ok: false,
    mensagem: r.motivo === "ifood"
      ? "Não consegui conferir o código com o iFood agora. Tente de novo em um minuto. Se o pedido foi entregue há mais de 4 horas, o iFood já encerrou e não confere mais."
      : r.mensagem,
  };
}

// ---------- ligar a loja ----------

export type LojaLigada = {
  id: string; merchantId: string; nome: string | null; ativo: boolean; aceitarSozinho: boolean;
  situacao: SituacaoLoja | null; semSituacao: boolean; erro: string | null;
  /** Como a loja está cadastrada no iFood (null = o iFood não informou). */
  detalhe: DetalheLoja | null;
  /** Pausas em andamento e marcadas (null = não deu pra ler agora). */
  pausas: PausaLoja[] | null;
  /** Horário de funcionamento no app do iFood (null = não deu pra ler agora). */
  turnos: TurnoLoja[] | null;
};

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
    let detalhe: DetalheLoja | null = null;
    let pausas: PausaLoja[] | null = null;
    let turnos: TurnoLoja[] | null = null;
    if (configurado && l.ativo) {
      // As quatro consultas de uma vez; a situação decide o que a tela mostra.
      const [st, de, pa, tu] = await Promise.allSettled([
        situacaoDaLoja(l.merchant_id), detalheDaLoja(l.merchant_id), pausasDaLoja(l.merchant_id), horariosDaLoja(l.merchant_id),
      ]);
      if (st.status === "fulfilled") situacao = st.value;
      else {
        const e = st.reason;
        // As chaves valem, mas o iFood não deixa este aplicativo consultar a
        // loja: é o módulo "Loja" (Merchant), que o iFood libera à parte dos
        // pedidos. Não é defeito: os pedidos entram do mesmo jeito.
        if (e instanceof ErroIfood && (e.status === 401 || e.status === 403) && !e.naChave) semSituacao = true;
        else erro = mensagemIfood(e);
      }
      if (de.status === "fulfilled") detalhe = de.value;
      if (pa.status === "fulfilled") pausas = pa.value;
      if (tu.status === "fulfilled") turnos = tu.value;
    }
    return { id: l.id, merchantId: l.merchant_id, nome: l.nome, ativo: l.ativo, aceitarSozinho: l.aceitar_sozinho, situacao, semSituacao, erro, detalhe, pausas, turnos };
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

// ---------- a loja no iFood: pausar, reabrir e horário ----------

// A loja do iFood desta empresa (nunca a de outro restaurante).
async function merchantDaLoja(lojaId: string): Promise<string | null> {
  const empresaId = await empresaAtualId();
  if (!empresaId || !/^[0-9a-f-]{36}$/i.test(String(lojaId ?? ""))) return null;
  const { data } = await createAdminClient().from("ifood_lojas").select("merchant_id").eq("id", lojaId).eq("empresa_id", empresaId).eq("ativo", true).maybeSingle();
  return (data as { merchant_id: string } | null)?.merchant_id ?? null;
}

const SEM_LOJA = "Não achei esta loja entre as ligadas. Atualize a tela e tente de novo.";
const SETE_DIAS = 7 * 24 * 60 * 60 * 1000;

// O iFood respondeu que este aplicativo não pode mexer na loja (módulo Loja).
function semModuloLoja(e: unknown): boolean {
  return e instanceof ErroIfood && (e.status === 401 || e.status === 403) && !e.naChave;
}
const SEM_MODULO = "O iFood ainda não deixa este aplicativo mexer na loja. Faça pelo Portal do Parceiro do iFood.";
const JA_TEM_PAUSA = "Já existe uma pausa da loja nesse período. Tire a pausa antiga ou escolha outro período.";

/**
 * Fecha a loja no app do iFood por um período. `inicio` vazio = agora.
 * Enquanto a pausa vale ninguém consegue pedir; pedido que já entrou continua.
 */
export async function pausarLojaIfood(lojaId: string, inicio: string | null, fim: string, motivo: string): Promise<{ ok: true; pausa: PausaLoja } | Falha> {
  await exigirAcesso("/delivery");
  const merchantId = await merchantDaLoja(lojaId);
  if (!merchantId) return { ok: false, mensagem: SEM_LOJA };
  const agora = Date.now();
  const de = inicio ? Date.parse(inicio) : agora;
  const ate = Date.parse(fim);
  if (!Number.isFinite(de) || !Number.isFinite(ate)) return { ok: false, mensagem: "Escolha o começo e o fim da pausa." };
  if (ate <= agora) return { ok: false, mensagem: "O fim da pausa já passou. Escolha uma hora mais pra frente." };
  if (ate - de < 60_000) return { ok: false, mensagem: "O fim da pausa precisa ser depois do começo (pelo menos 1 minuto)." };
  if (ate - de > SETE_DIAS) return { ok: false, mensagem: "O iFood aceita pausa de no máximo 7 dias. Pra fechar por mais tempo, tire o dia do horário de funcionamento." };
  const texto = String(motivo ?? "").trim().slice(0, 255) || "Pausa pelo sistema";
  // A pausa criada volta pra tela: a lista do iFood leva até uns dois minutos pra mostrar a pausa nova.
  let pausa: PausaLoja;
  try {
    // Pausa em cima de pausa: o iFood recusa (409), mas nem sempre; aqui recusa sempre.
    const ja = await pausasDaLoja(merchantId);
    if (ja.some((p) => Date.parse(p.inicio) < ate && Date.parse(p.fim) > de)) return { ok: false, mensagem: JA_TEM_PAUSA };
    pausa = await criarPausa(merchantId, texto, new Date(de), new Date(ate));
  } catch (e) {
    return { ok: false, mensagem: semModuloLoja(e) ? SEM_MODULO : mensagemIfood(e) };
  }
  revalidatePath("/delivery/ifood");
  return { ok: true, pausa };
}

/** Tira uma pausa: se a loja estiver no horário, volta a receber pedido na hora. */
export async function tirarPausaIfood(lojaId: string, pausaId: string): Promise<{ ok: true } | Falha> {
  await exigirAcesso("/delivery");
  const merchantId = await merchantDaLoja(lojaId);
  const id = String(pausaId ?? "").trim();
  if (!merchantId || !id || id.length > 80) return { ok: false, mensagem: SEM_LOJA };
  try {
    await removerPausa(merchantId, id);
  } catch (e) {
    // Já não existe mais (venceu ou alguém tirou): o que se queria já aconteceu.
    if (!(e instanceof ErroIfood && e.status === 404)) return { ok: false, mensagem: semModuloLoja(e) ? SEM_MODULO : mensagemIfood(e) };
  }
  revalidatePath("/delivery/ifood");
  return { ok: true };
}

export type TurnoTela = { dia: DiaIfood; abre: string; fecha: string };

const minutosDe = (hhmm: string) => { const [h, m] = hhmm.split(":").map(Number); return h * 60 + m; };

/**
 * Troca o horário de funcionamento da loja no app do iFood (o horário inteiro:
 * dia sem turno fica fechado). Turno é "abre às / fecha às" no mesmo dia.
 */
export async function salvarHorariosIfood(lojaId: string, turnos: TurnoTela[]): Promise<{ ok: true } | Falha> {
  await exigirAcesso("/delivery");
  const merchantId = await merchantDaLoja(lojaId);
  if (!merchantId) return { ok: false, mensagem: SEM_LOJA };
  const NOME: Record<DiaIfood, string> = { MONDAY: "segunda", TUESDAY: "terça", WEDNESDAY: "quarta", THURSDAY: "quinta", FRIDAY: "sexta", SATURDAY: "sábado", SUNDAY: "domingo" };
  const limpos: TurnoLoja[] = [];
  for (const t of Array.isArray(turnos) ? turnos.slice(0, 40) : []) {
    const dia = t?.dia;
    if (!(DIAS_IFOOD as readonly string[]).includes(dia)) return { ok: false, mensagem: "Horário inválido. Atualize a tela e tente de novo." };
    const hora = /^([01]\d|2[0-3]):[0-5]\d$/;
    if (!hora.test(String(t.abre)) || !hora.test(String(t.fecha))) return { ok: false, mensagem: `Preencha a hora de abrir e de fechar de ${NOME[dia]}.` };
    const ini = minutosDe(t.abre), fim = minutosDe(t.fecha);
    if (fim <= ini) return { ok: false, mensagem: `Em ${NOME[dia]} a hora de fechar (${t.fecha}) precisa ser depois da de abrir (${t.abre}). Pra passar da meia-noite, feche às 23:59 e abra outro turno no dia seguinte.` };
    limpos.push({ dia, inicio: t.abre, minutos: fim - ini });
  }
  if (limpos.length === 0) return { ok: false, mensagem: "O iFood não aceita horário sem nenhum dia aberto. Pra fechar a loja por uns dias, use Pausar loja." };
  for (const dia of DIAS_IFOOD) {
    const doDia = limpos.filter((t) => t.dia === dia).sort((a, b) => a.inicio.localeCompare(b.inicio));
    for (let i = 1; i < doDia.length; i++) {
      if (minutosDe(doDia[i].inicio) < minutosDe(doDia[i - 1].inicio) + doDia[i - 1].minutos) return { ok: false, mensagem: `Dois turnos de ${NOME[dia]} se cruzam. Acerte as horas e salve de novo.` };
    }
  }
  try {
    await salvarHorariosDaLoja(merchantId, limpos);
  } catch (e) {
    return { ok: false, mensagem: semModuloLoja(e) ? SEM_MODULO : mensagemIfood(e) };
  }
  revalidatePath("/delivery/ifood");
  return { ok: true };
}

// ---------- avaliações dos clientes ----------

export type TelaAvaliacoes = {
  configurado: boolean;
  /** As lojas ligadas (e ativas) desta empresa. */
  lojas: { id: string; nome: string }[];
  lojaId: string | null;
  /** O iFood ainda não liberou as avaliações pra este aplicativo (módulo à parte). */
  semModulo: boolean;
  erro: string | null;
  avaliacoes: Avaliacao[];
  pagina: number;
  paginas: number;
  total: number;
  resumo: ResumoAvaliacoes | null;
};

// "2026-12-01" (dia escolhido na tela, no horário de Brasília) → o momento exato.
function diaDeBrasilia(dia: string, fim: boolean): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dia)) return null;
  const d = new Date(`${dia}T${fim ? "23:59:59" : "00:00:00"}-03:00`);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** O que a tela "Avaliações do iFood" mostra: nota da loja e a lista, por página e período. */
export async function avaliacoesIfood(lojaId: string | null, pagina: number, de: string, ate: string): Promise<TelaAvaliacoes> {
  await exigirAcesso("/delivery");
  const supabase = await createClient();
  const { data } = await supabase.from("ifood_lojas").select("id, nome").eq("ativo", true).order("criado_em");
  const lojas = ((data as { id: string; nome: string | null }[] | null) ?? []).map((l) => ({ id: l.id, nome: l.nome ?? "Loja do iFood" }));
  const escolhida = lojas.find((l) => l.id === lojaId) ?? lojas[0] ?? null;
  const vazio: TelaAvaliacoes = { configurado: ifoodConfigurado(), lojas, lojaId: escolhida?.id ?? null, semModulo: false, erro: null, avaliacoes: [], pagina: 1, paginas: 1, total: 0, resumo: null };
  if (!vazio.configurado || !escolhida) return vazio;
  const merchant = await merchantDaLoja(escolhida.id);
  if (!merchant) return vazio;
  const [lista, resumo] = await Promise.allSettled([
    avaliacoesDaLoja(merchant, { pagina: Number.isFinite(pagina) ? pagina : 1, de: diaDeBrasilia(de, false), ate: diaDeBrasilia(ate, true) }),
    resumoAvaliacoes(merchant),
  ]);
  if (lista.status === "rejected") {
    if (semModuloLoja(lista.reason)) return { ...vazio, semModulo: true };
    return { ...vazio, erro: mensagemIfood(lista.reason) };
  }
  return { ...vazio, ...lista.value, resumo: resumo.status === "fulfilled" ? resumo.value : null };
}

/**
 * Responde uma avaliação. O iFood só aceita resposta em avaliação que está
 * esperando por ela (nota abaixo de 5 com comentário), com 10 a 300 letras.
 */
export async function responderAvaliacaoIfood(lojaId: string, avaliacaoId: string, texto: string): Promise<{ ok: true } | Falha> {
  await exigirAcesso("/delivery");
  const merchant = await merchantDaLoja(lojaId);
  if (!merchant) return { ok: false, mensagem: SEM_LOJA };
  const limpo = String(texto ?? "").trim();
  if (limpo.length < RESPOSTA_MIN) return { ok: false, mensagem: `A resposta precisa ter pelo menos ${RESPOSTA_MIN} letras.` };
  if (limpo.length > RESPOSTA_MAX) return { ok: false, mensagem: `A resposta passa de ${RESPOSTA_MAX} letras. Encurte o texto.` };
  const JA_FOI = "Esta avaliação não aceita mais resposta: ela já foi respondida ou o iFood já publicou. Atualize a tela.";
  try {
    // Confere antes como ela está no iFood: evita mandar resposta pra avaliação que não espera por uma.
    const atual = await detalheAvaliacao(merchant, String(avaliacaoId ?? ""));
    if (!atual) return { ok: false, mensagem: "O iFood não achou esta avaliação. Atualize a tela." };
    if (atual.status !== "NOT_REPLIED") return { ok: false, mensagem: JA_FOI };
    await responderAvaliacao(merchant, atual.id, limpo);
  } catch (e) {
    if (e instanceof ErroIfood && e.status === 409) return { ok: false, mensagem: JA_FOI };
    if (e instanceof ErroIfood && e.status === 404) return { ok: false, mensagem: "O iFood não achou esta avaliação. Atualize a tela." };
    if (e instanceof ErroIfood && e.status === 422 && !e.codigo) return { ok: false, mensagem: "O iFood não aceitou o texto da resposta. Tire xingamento, dado do cliente (nome, telefone, endereço) ou link e tente de novo." };
    if (semModuloLoja(e)) return { ok: false, mensagem: "O iFood ainda não deixa este aplicativo responder avaliações. Responda pelo Portal do Parceiro do iFood." };
    return { ok: false, mensagem: mensagemIfood(e) };
  }
  revalidatePath("/delivery/ifood/avaliacoes");
  return { ok: true };
}
