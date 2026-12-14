"use client";

import { useState, useTransition } from "react";
import { avisar, confirmar } from "@/components/dialogo";
import { ASSUNTOS, type ModoIA } from "@/lib/wpp-atendente";
import { liberarAssunto, mudarAvisoEspera, mudarModoIA, mudarPedidosIA } from "./actions";

type Resultado = { ok: true } | { ok: false; mensagem: string };

// Um botão com cara de interruptor e o nome escrito do lado (o mesmo do Cardápio):
// verde = ligado. Muda na hora e volta atrás se o servidor recusar.
function Chave({ ligado, rotulo, detalhe, forte, aoMudar }: { ligado: boolean; rotulo: string; detalhe?: string; forte?: boolean; aoMudar: (novo: boolean) => Promise<Resultado | null> }) {
  const [pend, start] = useTransition();
  const [otimista, setOtimista] = useState<boolean | null>(null);
  const on = otimista ?? ligado;
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      disabled={pend}
      onClick={() => {
        const novo = !on;
        start(async () => {
          setOtimista(novo);
          try {
            const r = await aoMudar(novo);
            if (r && !r.ok) void avisar("Não deu pra mudar.", r.mensagem);
          } finally {
            setOtimista(null);
          }
        });
      }}
      className="flex min-h-11 w-full items-center gap-3 rounded-controle px-1.5 py-1 text-left hover:bg-superficie-suave disabled:cursor-wait"
    >
      <span className={`relative inline-block h-6 w-11 shrink-0 rounded-full transition-colors ${on ? "bg-ok-texto" : "bg-borda-forte"}`}>
        <span className={`absolute top-0.5 size-5 rounded-full bg-white shadow-sm transition-all ${on ? "left-[22px]" : "left-0.5"}`} />
      </span>
      <span className="min-w-0">
        <span className={`block ${forte ? "font-semibold" : ""} ${on ? "text-texto" : "text-texto-suave"}`}>{rotulo}</span>
        {detalhe && <span className="block text-xs text-texto-suave">{detalhe}</span>}
      </span>
    </button>
  );
}

/** Os interruptores da atendente: ler e escrever rascunhos, responder sozinha, e em quais assuntos. */
export function Interruptores({ modo, assuntos, avisaEspera, pedidos, temChave }: { modo: ModoIA; assuntos: string[]; avisaEspera: boolean; pedidos: boolean; temChave: boolean }) {
  const responde = modo === "responde";

  async function mudarLeitura(novo: boolean) {
    if (!novo && responde && !(await confirmar("Desligar a atendente?", { detalhe: "Ela para de responder os clientes e também de escrever os rascunhos.", okTexto: "Desligar" }))) return null;
    return mudarModoIA(novo ? "silencioso" : "desligado");
  }

  async function mudarResposta(novo: boolean) {
    if (!novo) return mudarModoIA("silencioso"); // desligar é na hora, sem pergunta
    const ok = await confirmar("Ligar a resposta automática?", {
      detalhe: "A partir de agora a IA envia a resposta ao cliente pelo WhatsApp da loja, sem ninguém conferir antes, nos assuntos marcados abaixo. "
        + "Ela só responde mensagem que chegar depois de ligar, e fica quieta quando alguém da equipe está na conversa. Dá pra desligar aqui a qualquer momento.",
      okTexto: "Ligar",
    });
    return ok ? mudarModoIA("responde") : null;
  }

  async function mudarPedidos(novo: boolean) {
    if (!novo) return mudarPedidosIA(false); // desligar é na hora, sem pergunta
    const ok = await confirmar("Ligar o pedido pela conversa?", {
      detalhe: "Ela passa a anotar as marmitas do cardápio do dia e os itens sem escolha (bebida, doce, porção). Antes de criar, manda o resumo com o total e espera o cliente responder SIM. "
        + "O pedido entra no Delivery como os do link: com o aceite automático ligado, já vai para a cozinha. "
        + "Pedido de verdade só nasce com \"Responder os clientes sozinha\" ligado; sem isso, você vê nos rascunhos o resumo que ela mandaria.",
      okTexto: "Ligar",
    });
    return ok ? mudarPedidosIA(true) : null;
  }

  return (
    <div className="cartao space-y-3 p-4 text-sm">
      <h2 className="font-semibold">Como ela está</h2>
      <div className="space-y-1">
        <Chave ligado={modo !== "desligado"} rotulo="Ler as mensagens e escrever rascunhos" detalhe="Aparecem nesta tela. Nada é enviado." aoMudar={mudarLeitura} />
        <Chave
          forte ligado={responde} rotulo="Responder os clientes sozinha"
          detalhe={responde ? "Ligada: ela está enviando as respostas." : temChave ? "Desligada: ela só escreve o rascunho." : "Falta a chave da IA neste sistema."}
          aoMudar={mudarResposta}
        />
        <Chave
          ligado={pedidos} rotulo="Anotar pedido pela conversa"
          detalhe={pedidos
            ? !responde ? "Ligado só no rascunho: ela mostra aqui o resumo que mandaria, sem criar pedido."
              : assuntos.includes("fazer_pedido") ? "Ligado: ela monta o pedido, manda o resumo e cria depois do SIM do cliente."
              : "Ligado, mas o assunto \"Quer fazer um pedido\" está desligado aqui embaixo: sem ele o resumo não é enviado."
            : "Desligado: quem quer pedir recebe o link."}
          aoMudar={mudarPedidos}
        />
      </div>

      <div className="border-t border-borda pt-3">
        <h3 className="font-semibold">Assuntos em que ela responde sozinha</h3>
        <p className="mb-1 text-xs text-texto-suave">
          {responde ? "Nos outros ela só escreve o rascunho e a conversa fica para a equipe." : "Só valem com a resposta automática ligada."}
        </p>
        <div className="grid gap-x-3 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
          {ASSUNTOS.map((a) => (
            <Chave key={a.chave} ligado={assuntos.includes(a.chave)} rotulo={a.rotulo} aoMudar={(novo) => liberarAssunto(a.chave, novo)} />
          ))}
        </div>
      </div>

      <div className="border-t border-borda pt-3">
        <Chave
          ligado={avisaEspera} rotulo="Avisar o cliente quando for assunto para a equipe"
          detalhe="Ela manda um recado curto dizendo que alguém da equipe continua o atendimento. Desligado, ela fica quieta e a equipe responde."
          aoMudar={(novo) => mudarAvisoEspera(novo)}
        />
      </div>
    </div>
  );
}
