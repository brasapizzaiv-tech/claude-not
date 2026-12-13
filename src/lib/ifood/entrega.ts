// Código de entrega do iFood na entrega da casa: o cliente fala o código na
// porta, o entregador digita no app (ou a loja, no painel) e o iFood diz se
// confere. Só no servidor. As regras puras estão em pedido.ts (com teste).
//
// O que aconteceu fica em delivery_pedidos.ifood.entrega (EntregaIfood), pro
// painel mostrar se a entrega foi confirmada com código ou não.
import { ErroIfood, ifoodConfigurado, verificarCodigoEntrega } from "@/lib/ifood/api";
import { limparCodigoEntrega, type EntregaIfood } from "@/lib/ifood/pedido";
import { registrarErro } from "@/lib/saude";
// Quem chama passa o cliente do banco que já está preso à empresa certa (o app
// do entregador: adminDaEmpresa; o painel: o cliente de quem está logado).
import type { Db } from "@/lib/delivery-core";

export type PedidoDoCodigo = { id: string; ifood_pedido_id: string | null; ifood: Record<string, unknown> | null; empresa_id?: string | null };

export const CODIGO_ERRADO = "Código não confere. Peça de novo ao cliente.";
export const CODIGO_FORMATO = "Digite os números do código de entrega que o cliente falou (aparece no app do iFood dele).";
export const CODIGO_SEM_IFOOD = "Não consegui conferir o código com o iFood agora. Tente de novo.";

export type ResultadoCodigo =
  | { ok: true }
  /** errado = o iFood recusou o código; ifood = não deu pra conferir (fora do ar, sem resposta). */
  | { ok: false; motivo: "errado" | "ifood"; mensagem: string };

// Junta em ifood.entrega lendo de novo antes: os avisos do iFood e o painel
// gravam no mesmo campo e não podem ser atropelados por uma leitura velha.
async function anotar(db: Db, p: PedidoDoCodigo, muda: (atual: EntregaIfood) => EntregaIfood): Promise<void> {
  const { data } = await db.from("delivery_pedidos").select("ifood").eq("id", p.id).maybeSingle();
  const resumo = ((data as { ifood: Record<string, unknown> | null } | null)?.ifood ?? p.ifood ?? {}) as Record<string, unknown>;
  const novo = { ...resumo, entrega: muda((resumo.entrega ?? {}) as EntregaIfood) };
  await db.from("delivery_pedidos").update({ ifood: novo }).eq("id", p.id);
  p.ifood = novo;
}

/** Confere o código com o iFood e anota no pedido o que deu. */
export async function conferirCodigoEntrega(db: Db, p: PedidoDoCodigo, digitado: string, por: "entregador" | "loja"): Promise<ResultadoCodigo> {
  const codigo = limparCodigoEntrega(digitado);
  if (!codigo) return { ok: false, motivo: "errado", mensagem: CODIGO_FORMATO };
  // Não deu pra conferir: conta como tentativa (é ela que libera o "entregar
  // sem código" no app do entregador, pra ele não ficar preso na porta).
  const semResposta = async (): Promise<ResultadoCodigo> => {
    try { await anotar(db, p, (a) => ({ ...a, semResposta: (Number(a.semResposta) || 0) + 1 })); } catch { /* a tela libera pelo motivo */ }
    return { ok: false, motivo: "ifood", mensagem: CODIGO_SEM_IFOOD };
  };
  if (!p.ifood_pedido_id || !ifoodConfigurado()) return semResposta();
  let confere: boolean;
  try {
    confere = await verificarCodigoEntrega(p.ifood_pedido_id, codigo);
  } catch (e) {
    // 400/422: o iFood recusou o que foi digitado. O resto é o iFood sem
    // responder, fora do ar ou sem achar o pedido: não é culpa do código.
    const recusou = e instanceof ErroIfood && (e.status === 400 || e.status === 422);
    if (!recusou) {
      await registrarErro("ifood:codigo-entrega", e, { pedido: p.id, por, status: e instanceof ErroIfood ? e.status : null }, p.empresa_id ?? null);
      return semResposta();
    }
    confere = false;
  }
  if (!confere) {
    await anotar(db, p, (a) => ({ ...a, erradas: (Number(a.erradas) || 0) + 1 }));
    return { ok: false, motivo: "errado", mensagem: CODIGO_ERRADO };
  }
  await anotar(db, p, (a) => ({ ...a, conferidoEm: new Date().toISOString(), conferidoPor: por }));
  return { ok: true };
}

/** Entregue sem conferir: fica anotado pra loja ver (e conferir depois, se conseguir o código). */
export async function anotarEntregaSemCodigo(db: Db, p: PedidoDoCodigo, motivo: NonNullable<EntregaIfood["semCodigo"]>): Promise<void> {
  await anotar(db, p, (a) => ({ ...a, semCodigo: motivo, semCodigoEm: new Date().toISOString() }));
}
