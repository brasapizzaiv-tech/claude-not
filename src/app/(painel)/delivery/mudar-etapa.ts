// Mudar a etapa de um pedido, com as perguntas que o servidor pede antes: Pix que
// ainda não caiu e cancelar pedido já recebido. Cards, lista e detalhe usam esta
// mesma função; quando cada um tinha a sua, só os cards avisavam do Pix.
import { confirmar } from "@/components/dialogo";
import { definirStatusDelivery } from "./actions";

type Extra = NonNullable<Parameters<typeof definirStatusDelivery>[2]>;

/** `null` = a pessoa desistiu na pergunta: nada mudou. */
export async function mudarEtapa(id: string, status: string, extra?: Extra) {
  const r = await definirStatusDelivery(id, status, extra);
  if (r.ok || !("precisaConfirmar" in r) || !r.precisaConfirmar) return r;
  if ("semPix" in r) {
    const sim = await confirmar(r.mensagem, {
      detalhe: "Use quando o cliente vai pagar de outro jeito (ex.: parte no Juntos e o resto no Pix). O QR do Pix é cancelado no banco (o cliente não consegue mais pagar por ele) e o pedido segue; na hora de receber, escolha as formas no pedido.",
      okTexto: "Aceitar sem o Pix",
    });
    return sim ? definirStatusDelivery(id, status, { ...extra, aceitarSemPix: true }) : null;
  }
  // DEL-06: pedido já pago pede confirmação antes de cancelar.
  const sim = await confirmar(r.mensagem, { perigo: true, okTexto: "Cancelar mesmo assim" });
  return sim ? definirStatusDelivery(id, status, { ...extra, cancelarPago: true }) : null;
}
