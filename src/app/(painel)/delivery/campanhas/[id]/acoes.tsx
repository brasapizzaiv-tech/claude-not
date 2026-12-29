"use client";

import { confirmar } from "@/components/dialogo";
import { BotaoAcao } from "@/components/enviar";
import { gravar } from "@/components/gravar";
import { mudarCampanha } from "../actions";

type Acao = "lancar" | "pausar" | "retomar" | "cancelar";

/** Os botões seguem a situação: rascunho lança; agendada ou enviando pausa; pausada retoma. */
export function AcoesCampanha({ id, status }: { id: string; status: string }) {
  const agir = (acao: Acao, pergunta?: [string, string, string]) => async () => {
    if (pergunta && !(await confirmar(pergunta[0], { detalhe: pergunta[1], okTexto: pergunta[2] }))) return;
    await gravar(() => mudarCampanha(id, acao));
  };
  return (
    <div className="flex flex-wrap items-center gap-2 max-sm:w-full">
      {!["concluida", "cancelada"].includes(status) && <BotaoAcao aoClicar={agir("cancelar", ["Cancelar a campanha?", "Quem ainda está na fila não recebe a mensagem.", "Cancelar a campanha"])} className="btn-mini">Cancelar campanha</BotaoAcao>}
      {["agendada", "enviando"].includes(status) && <BotaoAcao aoClicar={agir("pausar")} className="btn-secundario">Pausar</BotaoAcao>}
      {status === "pausada" && <BotaoAcao aoClicar={agir("retomar")} className="btn-principal">Retomar</BotaoAcao>}
      {status === "rascunho" && <BotaoAcao aoClicar={agir("lancar", ["Lançar a campanha?", "As mensagens começam a sair no próximo horário marcado.", "Lançar"])} className="btn-principal">Lançar</BotaoAcao>}
    </div>
  );
}
