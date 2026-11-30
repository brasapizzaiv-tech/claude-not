"use client";

import { useRouter } from "next/navigation";
import { BotaoAcao } from "@/components/enviar";
import { confirmar } from "@/components/dialogo";
import { vincularPedido } from "../actions";

export function BotaoConciliar({
  notaId,
  pedidoId,
  vincular,
}: {
  notaId: string;
  pedidoId: string | null;
  vincular: boolean;
}) {
  const router = useRouter();

  return (
    <BotaoAcao
      className="btn-mini"
      aoClicar={async () => {
        if (!vincular && !(await confirmar("Desligar esta nota do pedido? Os pedidos deste fornecedor voltam a aparecer pra você ligar no certo.", { okTexto: "Desligar" }))) return;
        await vincularPedido(notaId, vincular ? pedidoId : null);
        router.refresh();
      }}
    >
      {vincular ? "Ligar" : "Desligar"}
    </BotaoAcao>
  );
}
