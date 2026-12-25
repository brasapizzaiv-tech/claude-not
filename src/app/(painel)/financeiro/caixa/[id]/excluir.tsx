"use client";

import { Enviar } from "@/components/enviar";
import { confirmar, enviarSeConfirmar } from "@/components/dialogo";
import { excluirFechamento } from "../actions";

// Excluir o fechamento apaga o registro de vez: pergunta antes (ACE-02).
export function ExcluirFechamento({ id, titulo }: { id: string; titulo: string }) {
  return (
    <form
      action={excluirFechamento}
      onSubmit={enviarSeConfirmar(() =>
        confirmar(`Excluir o fechamento ${titulo}?`, {
          detalhe: "O registro some de vez e não dá pra desfazer.",
          perigo: true,
          okTexto: "Excluir o fechamento",
        }),
      )}
    >
      <input type="hidden" name="id" value={id} />
      <Enviar className="btn-mini btn-perigo">
        Excluir
      </Enviar>
    </form>
  );
}
