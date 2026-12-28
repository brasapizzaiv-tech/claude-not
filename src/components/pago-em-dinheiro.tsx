"use client";

// Compra conferida que já foi paga em dinheiro (migration 0364). A mesma peça
// no Contas a Pagar (abre na linha da conta) e na tela de Conferência: mostra
// os pagamentos em dinheiro já lançados (cofre ou caixa) que podem ser o deste
// pedido, liga e desfaz. A busca é sempre no banco.
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { BotaoAcao } from "@/components/enviar";
import { avisar, confirmar } from "@/components/dialogo";
import { dataBR } from "@/lib/format";
import { deOndeSaiu, type PagamentoSugerido } from "@/lib/pedido-pagamento";
import type { SituacaoPagamento } from "@/lib/pedido-pagamento-core";
import { desligarPagamentoDoPedido, ligarPagamentoAoPedido, verPagamentoDoPedido } from "@/app/(painel)/financeiro/pago-em-dinheiro-actions";

const moeda = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const diaHora = (iso: string) => new Date(iso).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit" });

function Diferenca({ p }: { p: PagamentoSugerido }) {
  if (p.igual) return <span className="pilula pilula-ok">Mesmo valor</span>;
  return <span className="pilula pilula-neutra">{moeda(Math.abs(p.diferenca))} {p.diferenca > 0 ? "a mais" : "a menos"}</span>;
}

export function PagoEmDinheiro({
  pedidoId, inicial, aoMudar, aoFechar,
}: {
  pedidoId: string;
  /** O que o servidor já leu (tela de Conferência). Sem isso, a peça busca ao abrir. */
  inicial?: SituacaoPagamento | null;
  /** Depois de ligar ou desfazer (a tela de quem chamou se atualiza). */
  aoMudar?: () => void;
  /** Mostra o botão "Fechar" (Contas a Pagar). */
  aoFechar?: () => void;
}) {
  const router = useRouter();
  const [sit, setSit] = useState<SituacaoPagamento | null>(inicial ?? null);
  const [carregando, setCarregando] = useState(inicial === undefined);
  const [falhou, setFalhou] = useState(false);
  const [q, setQ] = useState("");
  const [buscando, setBuscando] = useState(false);

  // O servidor mandou outra leitura (a tela foi atualizada): vale a nova.
  const [vista, setVista] = useState(inicial);
  if (inicial !== undefined && inicial !== vista) { setVista(inicial); setSit(inicial); }

  // Primeira leitura (quando o servidor não mandou) e a busca, com uma pausa pra não buscar a cada letra.
  useEffect(() => {
    const termo = q.trim();
    if (inicial !== undefined && termo.length === 0 && sit === inicial) return;
    if (termo.length === 1) return;
    let vivo = true;
    const t = setTimeout(async () => {
      setBuscando(true);
      const r = await verPagamentoDoPedido(pedidoId, termo).catch(() => undefined);
      if (!vivo) return;
      if (r === undefined) setFalhou(true);
      else { setFalhou(false); setSit(r); }
      setBuscando(false);
      setCarregando(false);
    }, termo ? 300 : 0);
    return () => { vivo = false; clearTimeout(t); };
    // `sit` fica de fora de propósito: a busca não pode disparar outra busca.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q, pedidoId]);

  const depois = () => { aoMudar?.(); router.refresh(); };
  const fechar = aoFechar && <button type="button" className="btn-mini" onClick={aoFechar}>Fechar</button>;

  if (carregando) return <p className="text-sm text-texto-suave">Procurando os pagamentos em dinheiro…</p>;
  if (falhou && !sit) return <div className="flex flex-wrap items-center gap-2"><p className="text-sm text-texto-suave">Não consegui buscar os pagamentos. Confira a internet e tente de novo.</p>{fechar}</div>;
  if (!sit) return <div className="flex flex-wrap items-center gap-2"><p className="text-sm text-texto-suave">Pedido não encontrado. Atualize a tela.</p>{fechar}</div>;

  if (sit.estado === "nota") {
    return <div className="flex flex-wrap items-center gap-2"><p className="text-sm text-texto-suave">Esse pedido tem nota ligada: a conta a pagar é a da nota. Dê baixa nela no Contas a Pagar.</p>{fechar}</div>;
  }

  if (sit.estado === "ligado") {
    const p = sit.pagamento;
    return (
      <div>
        <h2 className="font-numero text-lg font-bold text-texto">Pago em dinheiro</h2>
        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-2">
          <span className="pilula pilula-ok">Já pago</span>
          {p ? (
            <span className="text-sm text-texto">
              <strong className="font-numero">{moeda(Number(p.valor))}</strong>, saiu do {deOndeSaiu(p.origem)} em {dataBR(p.data)}
              {p.descricao ? <span className="block text-texto-suave">{p.descricao}</span> : null}
            </span>
          ) : (
            <span className="text-sm text-texto-suave">O pagamento não está mais no financeiro.</span>
          )}
          <BotaoAcao
            className="btn-mini"
            aoClicar={async () => {
              const ok = await confirmar("Desfazer a ligação com esse pagamento?", {
                detalhe: "A conta do pedido volta a ficar em aberto no Contas a Pagar. O pagamento continua lançado, como estava antes.",
                okTexto: "Desfazer",
              });
              if (!ok) return;
              const r = await desligarPagamentoDoPedido(pedidoId);
              if (!r.ok) return avisar(r.mensagem);
              setSit(await verPagamentoDoPedido(pedidoId).catch(() => null));
              depois();
            }}
          >
            Desfazer ligação
          </BotaoAcao>
          {fechar}
        </div>
        {(sit.por || sit.quando) && (
          <p className="mt-1 text-[13.5px] text-texto-suave">
            Ligado{sit.por ? ` por ${sit.por}` : ""}{sit.quando ? ` em ${diaHora(sit.quando)}` : ""}. O pedido soma {moeda(sit.total)}; vale o que saiu de verdade.
          </p>
        )}
      </div>
    );
  }

  const total = sit.total;
  return (
    <div>
      <h2 className="font-numero text-lg font-bold text-texto">Já foi pago em dinheiro?</h2>
      <p className="mt-1 text-sm text-texto-suave">
        O pedido soma <strong className="font-numero text-texto">{moeda(total)}</strong>. Se ele já saiu do cofre ou do caixa, ligue aqui: a conta em aberto some e o pagamento passa a ser a despesa do pedido.
      </p>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Descrição ou valor"
          aria-label="Buscar pagamento pela descrição ou pelo valor"
          className="campo w-full sm:w-80"
        />
        {fechar}
        {buscando && <span className="text-sm text-texto-fraco">buscando…</span>}
      </div>
      {sit.sugestoes.length === 0 ? (
        <p className="mt-2 text-sm text-texto-suave">
          {q.trim()
            ? "Nenhum pagamento em dinheiro com essa busca perto da data do pedido."
            : "Nenhum pagamento em dinheiro de valor parecido perto da data do pedido. Busque pela descrição ou pelo valor que saiu."}
        </p>
      ) : (
        <ul className="mt-2 divide-y divide-borda">
          {sit.sugestoes.map((p) => (
            <li key={p.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
              {/* No celular a descrição ocupa a linha toda; valor e "Ligar" ficam embaixo. */}
              <div className="min-w-0 basis-full sm:flex-1 sm:basis-0">
                <div className="text-sm font-medium text-texto">{p.descricao ?? "Pagamento em dinheiro"}</div>
                <div className="text-xs text-texto-suave">saiu do {deOndeSaiu(p.origem)} em {dataBR(p.data)}</div>
              </div>
              <Diferenca p={p} />
              <span className="font-numero text-sm font-semibold text-texto">{moeda(Number(p.valor))}</span>
              <BotaoAcao
                className="btn-grafite ml-auto sm:ml-0"
                aoClicar={async () => {
                  const ok = await confirmar("Ligar o pedido a esse pagamento?", {
                    detalhe:
                      `A conta em aberto de ${moeda(total)} some do Contas a Pagar e o pagamento de ${moeda(Number(p.valor))} passa a ser a despesa do pedido.` +
                      (p.igual ? "" : " Os valores são diferentes: vale o que saiu de verdade.") +
                      " Dá para desfazer depois.",
                    okTexto: "Ligar",
                  });
                  if (!ok) return;
                  const r = await ligarPagamentoAoPedido(pedidoId, p.id);
                  if (!r.ok) return avisar(r.mensagem);
                  setQ("");
                  setSit(await verPagamentoDoPedido(pedidoId).catch(() => null));
                  depois();
                }}
              >
                Ligar
              </BotaoAcao>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
