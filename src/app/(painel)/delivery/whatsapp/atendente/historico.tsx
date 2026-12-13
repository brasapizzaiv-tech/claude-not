"use client";

import { BotaoAcao } from "@/components/enviar";
import { avisar, confirmar } from "@/components/dialogo";
import type { SituacaoHistorico } from "@/lib/wpp-historico-meta";
import { pedirHistorico } from "./actions";

const dia = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "numeric" });
const diaHora = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
const d = (iso: string | null) => (iso ? dia.format(new Date(iso)) : "—");
const milhar = (n: number) => n.toLocaleString("pt-BR");

const ROTULO: Record<string, { texto: string; classe: string }> = {
  pedido: { texto: "Pedido à Meta", classe: "pilula-info" },
  recebendo: { texto: "Chegando", classe: "pilula-info" },
  completo: { texto: "Completo", classe: "pilula-ok" },
  recusado: { texto: "Recusado no celular", classe: "pilula-urgente" },
  erro: { texto: "A Meta não aceitou", classe: "pilula-urgente" },
};

/**
 * "Conversas antigas do celular" (0359): em que pé está o histórico que a Meta
 * entrega depois de conectar o número, e como puxar quando ainda não veio.
 */
export function HistoricoCartao({ h }: { h: SituacaoHistorico }) {
  async function pedir() {
    let r = await pedirHistorico();
    // O sistema não conseguiu conferir a linha "history" na Meta: a pessoa confirma.
    if (!r.ok && r.confirmar) {
      const sim = await confirmar("A linha history está assinada na Meta?", {
        detalhe: `${r.mensagem} O pedido só pode ser feito uma vez por conexão: se a linha não estiver assinada, as conversas não chegam e a chance se perde.`,
        okTexto: "Está assinada, pedir",
      });
      if (!sim) return;
      r = await pedirHistorico(true);
    }
    if (!r.ok) void avisar("Não deu pra pedir o histórico.", r.mensagem);
  }
  const rotulo = h.estado ? ROTULO[h.estado] : null;

  return (
    <div className="cartao space-y-2 p-4 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="font-semibold">Conversas antigas do celular</h2>
        {rotulo ? <span className={`pilula ${rotulo.classe}`}>{rotulo.texto}{h.estado === "recebendo" && h.progresso != null ? ` · ${h.progresso}%` : ""}</span> : <span className="pilula pilula-neutra">Ainda não puxadas</span>}
      </div>

      {h.mensagens > 0 && (
        <p>
          <b className="font-numero">{milhar(h.mensagens)}</b> mensagens guardadas, <b className="font-numero">{milhar(h.daEquipe)}</b> delas mandadas pela loja (respostas da equipe e listas de transmissão),
          de {d(h.de)} a {d(h.ate)}.
        </p>
      )}
      {h.naFila > 0 && <p className="text-texto-suave">{h.naFila} pacote{h.naFila === 1 ? "" : "s"} da Meta esperando organizar (leva até 5 minutos).</p>}

      {h.estado === "pedido" && (
        <p className="text-texto-suave">
          Pedido em {h.pedidoEm ? diaHora.format(new Date(h.pedidoEm)).replace(",", "") : "—"}. As conversas chegam aos poucos. Se não chegar nada em uma hora, confira se a
          linha <b className="text-texto">history</b> está assinada nos Webhooks do app na Meta e se o compartilhamento do histórico foi aceito no celular.
        </p>
      )}
      {h.estado === "recebendo" && <p className="text-texto-suave">A Meta manda em três partes, começando pelas conversas mais recentes. Não precisa fazer nada.</p>}
      {h.estado === "completo" && <p className="text-texto-suave">A Meta terminou de mandar. São os últimos 6 meses de conversa, sem grupos e sem os arquivos de foto e áudio.</p>}
      {h.estado === "recusado" && (
        <p className="text-texto-suave">O compartilhamento do histórico foi recusado no WhatsApp Business do celular. Pra tentar de novo é preciso desconectar e conectar outra vez, aceitando compartilhar.</p>
      )}
      {h.estado === "erro" && <p className="text-urgente-texto">{h.aviso ?? "A Meta não aceitou o pedido."}</p>}

      {h.podePedir && (
        <div>
          <p className="mb-2 text-texto-suave">O número foi conectado há menos de 24 horas: ainda dá pra pedir.</p>
          <BotaoAcao aoClicar={pedir} className="btn-secundario min-h-11 px-4 text-sm">{h.estado === "erro" ? "Tentar de novo" : "Pedir o histórico agora"}</BotaoAcao>
        </div>
      )}

      {!h.podePedir && (h.estado === null || h.estado === "erro" || h.estado === "recusado") && (
        <>
          {h.estado === null && (
            <p className="text-texto-suave">
              A Meta entrega as conversas dos últimos 6 meses (com o que a equipe respondeu), mas só nas 24 horas depois de conectar o número.
              Este foi conectado em {d(h.conectadoEm)}, então o prazo passou.
            </p>
          )}
          <details>
            <summary className="flex min-h-11 cursor-pointer items-center font-semibold">Como puxar</summary>
            <ol className="ml-5 list-decimal space-y-1 text-texto-suave">
              <li>Na Meta, na tabela &quot;Campos do webhook&quot; do app, assine a linha <b className="text-texto">history</b>.</li>
              <li>
                Numa hora sem movimento, no celular da loja: WhatsApp Business → Configurações → Conta → Plataforma empresarial (&quot;Business Platform&quot;) → Desconectar conta.
                Enquanto estiver desconectado, os avisos de pedido e as campanhas não saem.
              </li>
              <li>Em Delivery → Configurações, toque em &quot;Conectar de novo&quot; e, no celular, aceite compartilhar o histórico de conversas.</li>
              <li>O sistema pede o histórico sozinho e as conversas aparecem aqui.</li>
            </ol>
          </details>
        </>
      )}
    </div>
  );
}
