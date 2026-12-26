// Avisa o iFood das etapas que o pedido andou AQUI (painel, tablet da cozinha,
// app do entregador, rotina dos agendados): confirmado, em preparo, pronto,
// saiu. Só no servidor.
//
// O pedido guarda em ifood_status até onde o iFood já sabe. Quem muda a etapa
// chama avisarIfood(); se o iFood estiver fora do ar, a rotina de 1 em 1
// minuto (/api/ifood/processar) tenta de novo, até 10 vezes.
import { after } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { acaoPedido, ErroIfood, ifoodConfigurado, mensagemIfood } from "@/lib/ifood/api";
import { ETAPAS_PEDIDO, passosParaIfood, type ResumoIfood } from "@/lib/ifood/pedido";
import { SEGURA_AVISO_SEG } from "@/lib/cozinha-delivery";
import { registrarErro } from "@/lib/saude";

type Resultado = { ok: true } | { ok: false; mensagem: string };

type Linha = {
  id: string; origem: string; status: string; tipo: string; empresa_id: string | null;
  ifood_pedido_id: string | null; ifood_status: string | null; ifood_tentativas: number | null; ifood: ResumoIfood | null;
};

const CAMPOS = "id, origem, status, tipo, empresa_id, ifood_pedido_id, ifood_status, ifood_tentativas, ifood";

/**
 * Leva o iFood até a etapa `ate` (padrão: a etapa em que o pedido está aqui).
 * Pedido que não é do iFood: não faz nada e devolve ok.
 * `contarFalha`: a rotina conta as tentativas; o painel não (a pessoa vê o erro na hora).
 */
export async function avisarIfood(pedidoId: string, ate?: string, opts?: { contarFalha?: boolean }): Promise<Resultado> {
  const admin = createAdminClient();
  const { data } = await admin.from("delivery_pedidos").select(CAMPOS).eq("id", pedidoId).maybeSingle();
  const p = data as Linha | null;
  if (!p || p.origem !== "ifood" || !p.ifood_pedido_id) return { ok: true };
  const alvo = ate ?? p.status;
  if (!ETAPAS_PEDIDO.includes(alvo) || alvo === "pendente") return { ok: true };
  const passos = passosParaIfood(p.ifood_status, alvo, { tipo: p.tipo, entregaPor: p.ifood?.entregaPor ?? null });
  if (passos.length === 0) return { ok: true };
  if (!ifoodConfigurado()) return { ok: false, mensagem: "O aplicativo do iFood está sem as chaves (IFOOD_CLIENT_ID e IFOOD_CLIENT_SECRET)." };

  for (const passo of passos) {
    // Agendado: o iFood recusa "começou o preparo" antes da hora combinada.
    // Para aqui sem erro; a rotina avisa quando a hora chegar.
    if (passo.acao === "startPreparation" && p.ifood?.preparoAPartirDe && Date.parse(p.ifood.preparoAPartirDe) > Date.now()) {
      // Só o preparo espera: se o alvo é só o preparo, está certo parar.
      if (alvo === "em_preparo") return { ok: true };
      // Alvo mais adiante (pronto, saiu): pula o preparo SEM anotar que o iFood
      // já sabe dele; o "pronto" que vem a seguir é o que vale.
      continue;
    } else if (passo.acao) {
      try {
        await acaoPedido(p.ifood_pedido_id, passo.acao);
      } catch (e) {
        if (opts?.contarFalha) {
          const n = (p.ifood_tentativas ?? 0) + 1;
          await admin.from("delivery_pedidos").update({ ifood_tentativas: n }).eq("id", p.id);
          // Uma linha no "Saúde do sistema" na primeira e na última tentativa, não a cada minuto.
          if (n === 1 || n === 10) {
            await registrarErro("ifood:avisar", e, { pedido: p.id, etapa: passo.etapa, tentativa: n, status: e instanceof ErroIfood ? e.status : null }, p.empresa_id);
          }
        }
        return { ok: false, mensagem: mensagemIfood(e) };
      }
    }
    // Só anda pra frente: um aviso do próprio iFood pode ter chegado no meio.
    const antes = ETAPAS_PEDIDO.slice(0, ETAPAS_PEDIDO.indexOf(passo.etapa));
    await admin.from("delivery_pedidos")
      .update({ ifood_status: passo.etapa, ifood_tentativas: 0 })
      .eq("id", p.id)
      .or(`ifood_status.is.null,ifood_status.in.(${antes.join(",")})`);
  }
  return { ok: true };
}

/**
 * Chamado por quem muda a etapa sem estar no painel (cozinha, entregador,
 * rotinas): avisa o iFood sem travar. Falhou? A rotina tenta de novo.
 */
export async function avisarIfoodDepois(pedidoId: string): Promise<void> {
  const tarefa = async () => {
    try { await avisarIfood(pedidoId, undefined, { contarFalha: true }); } catch { /* a rotina tenta de novo */ }
  };
  // Depois da resposta: o toque da cozinha e o "Saí" do entregador não esperam
  // o iFood (que pode estar lento ou fora do ar).
  try { after(tarefa); } catch { await tarefa(); }
}

/** Rotina: pedidos do iFood em que a etapa daqui está na frente do que o iFood sabe. */
export async function avisarPendentesIfood(): Promise<{ avisados: number; falhas: number }> {
  const admin = createAdminClient();
  const desde = new Date(Date.now() - 3 * 24 * 3600 * 1000).toISOString();
  const { data } = await admin
    .from("delivery_pedidos")
    .select("id, status, ifood_status, pronto_em")
    .eq("origem", "ifood")
    // "entregue" entra: pedido marcado entregue sem passar pelo "saiu" ainda
    // deve o "pronto"/"saiu" ao iFood.
    .in("status", ["aceito", "em_preparo", "pronto", "saiu", "entregue"])
    .lt("ifood_tentativas", 10)
    .gte("criado_em", desde)
    .limit(200);
  const atrasados = ((data as { id: string; status: string; ifood_status: string | null; pronto_em: string | null }[] | null) ?? [])
    // Pronto marcado agora há pouco no tablet: ainda dá pra desfazer (cozinha-avisos.ts).
    .filter((p) => !(p.status === "pronto" && p.pronto_em && Date.now() - Date.parse(p.pronto_em) < SEGURA_AVISO_SEG * 1000))
    .filter((p) => ETAPAS_PEDIDO.indexOf(p.ifood_status ?? "pendente") < ETAPAS_PEDIDO.indexOf(p.status));
  let avisados = 0, falhas = 0;
  for (const p of atrasados) {
    const r = await avisarIfood(p.id, undefined, { contarFalha: true });
    if (r.ok) avisados++; else falhas++;
  }
  return { avisados, falhas };
}
