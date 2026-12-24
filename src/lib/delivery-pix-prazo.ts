// Prazo do Pix do app (02/12/2026, pedido do Rafael): o pedido #20 ficou 1h30
// "esperando o Pix" e a cliente fez outro. Agora:
//   - 5 min sem Pix: o cartão do painel fica vermelho ("Pix não feito há X min");
//   - 15 min sem Pix: a rotina cancela o pedido sozinha (e o QR vence no banco
//     no mesmo prazo, então não dá pra pagar um pedido já cancelado).
// Até o Pix cair o pedido não imprime — só "Aceitar sem o Pix" manda pra cozinha.
// Sem nada de servidor aqui: o painel (tela) também usa.
export const PIX_AVISO_MIN = 5;
export const PIX_PRAZO_MIN = 15;

/** Pedido novo do app cujo Pix ainda não caiu: entra sozinho quando cair. */
export const esperandoPix = (status: string | null | undefined, forma: string | null | undefined, pago: boolean | null | undefined) =>
  status === "pendente" && forma === "Pix online" && !pago;
