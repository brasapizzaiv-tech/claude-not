// Quais pedidos de delivery impedem o Fechamento Z. Sem import nenhum: a regra
// é testada em scripts/fechamento-delivery.test.mjs.
//
// Encomenda da noite (17/12/2026): pedido lançado de manhã, marcado para as
// 20:00, trancava o caixa do almoço. Ele é recebido na entrega, então é do
// caixa da noite: não impede o do almoço e continua impedindo o da noite.

const SP_MS = 3 * 3600 * 1000; // America/Sao_Paulo, sem horário de verão
// Divisa dos turnos (a mesma de delivery_turnos): antes das 16h é almoço.
const DIVISA_HORA = 16;
// Encomenda que passou de um caixa e ninguém recebeu: os próximos ainda cobram.
export const DIAS_PRA_TRAS = 7;

const local = (ms: number) => new Date(ms - SP_MS);
const diaDe = (ms: number) => local(ms).toISOString().slice(0, 10);
const ehNoite = (ms: number) => local(ms).getUTCHours() >= DIVISA_HORA;

export type PedidoDoFechamento = { status: string; agendado_para: string | null };

/** "trava" = receber antes de fechar · "depois" = encomenda do turno seguinte,
 *  de hoje · "outro_dia" = agendado para outro dia, nem aparece. */
export function situacaoNoFechamento(p: PedidoDoFechamento, caixaAbertoEm: string, agora = Date.now()): "trava" | "depois" | "outro_dia" {
  if (!p.agendado_para) return "trava";
  const abriu = Date.parse(caixaAbertoEm);
  const hora = Date.parse(p.agendado_para);
  if (diaDe(hora) > diaDe(abriu)) return "outro_dia";
  // Já entregue: o dinheiro já devia ter entrado, seja a hora que for.
  if (p.status === "entregue" || p.status === "saiu") return "trava";
  const doOutroTurno = diaDe(hora) === diaDe(abriu) && !ehNoite(abriu) && ehNoite(hora);
  return doOutroTurno && hora > agora ? "depois" : "trava";
}
