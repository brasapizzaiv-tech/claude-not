"use client";

// Cobrando: o que está sendo pago, os descontos e o "dividir por pessoas". Fica
// ao lado do cartão de receber (coluna-pagamento), que é o mesmo do caixa.
import { DescontosDaConta } from "@/components/caixa/descontos-da-conta";
import type { ContaPagamento, PagamentoDaConta } from "@/components/caixa/usar-pagamento";
import type { CartLine } from "@/components/delivery-pedido-ui";
import { Icone } from "@/components/icone";
import type { Convenio } from "@/lib/convenios";
import { dinheiroOuZero } from "@/lib/dinheiro";
import { nomeDaLinha, valorDaLinha } from "@/lib/pdv-pedido";

const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

export function ContaDoBalcao({ cart, conta, p, convenios, cliente, parado, aoVoltar, abrirCliente }: {
  cart: CartLine[];
  conta: ContaPagamento;
  p: PagamentoDaConta;
  convenios: Convenio[];
  cliente: string | null;
  /** Por que não dá para mexer agora (pinpad esperando, pagamento lançado). null = dá. */
  parado: string | null;
  aoVoltar: () => void;
  abrirCliente: () => void;
}) {
  const { pessoas, setPessoas, c } = p;
  const por = Math.round(dinheiroOuZero(pessoas));
  return (
    <section aria-label="O que está sendo pago" className="cartao flex min-h-0 flex-1 flex-col p-5 baixa:p-4">
      <div className="flex shrink-0 flex-wrap items-center gap-3">
        <button type="button" onClick={aoVoltar} className="btn-mini max-lg:hidden"><Icone nome="voltar" tamanho={15} /> Voltar ao pedido</button>
        <h2 className="font-numero text-xl font-bold text-texto">Cobrar</h2>
        <span className="text-sm text-texto-suave">{conta.subtitulo}</span>
      </div>
      <div className="-mx-2 mt-3 min-h-0 flex-1 px-2 lg:overflow-y-auto">
        <div className="grid items-start gap-5 xl:grid-cols-2">
          <div>
            <ul className="divide-y divide-borda">
              {cart.map((l) => (
                <li key={l.uid} className="flex items-baseline gap-3 py-2 text-[15px] text-texto">
                  <span className="w-7 shrink-0 font-numero font-bold text-texto-marca">{l.porKg ? "" : `${l.qtd}×`}</span>
                  <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{nomeDaLinha(l).split("\n")[0]}</span>
                  <span className="shrink-0 font-numero font-semibold">{brl(valorDaLinha(l))}</span>
                </li>
              ))}
            </ul>
            <p className="flex items-baseline justify-between border-t border-borda pt-2 text-[15px] font-semibold text-texto"><span>Pedido</span><span className="font-numero">{brl(conta.bruto)}</span></p>
          </div>
          <div className="space-y-3">
            <button type="button" onClick={abrirCliente} className="btn-secundario w-full min-w-0"><Icone nome="pessoa" tamanho={16} /> <span className="min-w-0 truncate">{cliente ?? "Cliente e cashback"}</span></button>
            {parado && <p className="text-sm text-texto-suave">{parado} Desconto e cliente ficam como estão.</p>}
            <fieldset disabled={!!parado} className="space-y-3 disabled:opacity-60"><DescontosDaConta p={p} conta={conta} convenios={convenios} /></fieldset>
            <div className="rounded-controle bg-superficie-suave p-3">
              <p className="text-sm font-semibold text-texto">Quanto dá por pessoa</p>
              <div className="mt-1.5 flex flex-wrap items-center gap-2">
                {[2, 3, 4].map((n) => (
                  <button key={n} type="button" aria-pressed={por === n} onClick={() => setPessoas(por === n ? "" : String(n))} className="filtro !px-4">{n}</button>
                ))}
                <input aria-label="Número de pessoas" inputMode="numeric" value={pessoas} onChange={(e) => setPessoas(e.target.value)} placeholder="nº" className="campo w-16 text-center" />
                {por >= 2 && <span className="font-numero text-lg font-bold text-texto">{brl(Math.round((c.total / por) * 100) / 100)}</span>}
              </div>
              <p className="mt-1.5 text-xs text-texto-suave">Só faz a conta. Para receber de cada um, use Outras → Duas ou mais formas.</p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
