"use client";

// "Ver pedido": o que vai ser lançado, em qual comanda, e o botão de lançar.
import type { CartLine } from "@/components/delivery-pedido-ui";
import { Icone } from "@/components/icone";
import { TelaCheia } from "@/components/janela";
import { contarItens, totalDe } from "@/lib/garcom-rascunho";
import { brl, type Destino } from "./garcom-pedido";

export function VerPedido({ mesa, cart, obs, destino, temOutra, foraDoCardapio, lancando, fechar, trocarDestino, mudarQtd, mudarObs, descartar, lancar }: {
  mesa: string;
  cart: CartLine[];
  obs: string;
  destino: Destino;
  /** A mesa tem comanda aberta: dá para escolher entre ela e uma nova. */
  temOutra: boolean;
  foraDoCardapio: (l: CartLine) => boolean;
  lancando: boolean;
  fechar: () => void;
  trocarDestino: () => void;
  mudarQtd: (uid: string, qtd: number) => void;
  mudarObs: (texto: string) => void;
  descartar: () => void;
  lancar: () => void;
}) {
  const n = contarItens(cart);
  return (
    <TelaCheia rotulo="Pedido" onFechar={fechar} className="area-segura z-50 flex flex-col bg-painel-fundo text-texto">
      <div className="mx-auto flex min-h-0 w-full max-w-3xl flex-1 flex-col">
        <div className="flex items-center gap-2.5 p-4 pb-3">
          <button type="button" aria-label="Fechar" onClick={fechar} className="flex h-12 w-12 shrink-0 items-center justify-center rounded-controle bg-superficie-suave text-2xl">‹</button>
          <div className="min-w-0 flex-1">
            <h2 className="font-numero text-[22px] font-bold leading-tight">Pedido</h2>
            <p className="text-sm text-texto-suave">{mesa} · {n} {n === 1 ? "item" : "itens"}</p>
          </div>
          <button type="button" onClick={descartar} disabled={lancando} className="btn-mini btn-perigo shrink-0">Descartar</button>
        </div>
        <ul className="min-h-0 flex-1 space-y-2 overflow-y-auto px-4 pb-3">
          {cart.map((l) => {
            const nome = l.descricao.split("\n")[0];
            return (
              <li key={l.uid} className="flex min-h-[72px] items-center gap-2.5 rounded-[16px] bg-painel-cartao py-2 pl-4 pr-2">
                <div className="min-w-0 flex-1">
                  <p className="whitespace-pre-line text-base font-semibold leading-snug [overflow-wrap:anywhere]">{l.descricao}</p>
                  <p className="mt-0.5 font-numero text-[15px] font-bold text-texto-suave">{brl(l.preco * l.qtd)}</p>
                  {foraDoCardapio(l) && <p className="mt-0.5 text-[13px] font-semibold text-urgente-texto">Esgotado ou fora do cardápio</p>}
                </div>
                <div className="flex shrink-0 items-center rounded-controle bg-superficie-suave">
                  <button type="button" disabled={lancando} aria-label={l.porKg || l.qtd === 1 ? `Tirar ${nome}` : `Tirar um: ${nome}`} onClick={() => mudarQtd(l.uid, l.porKg ? 0 : l.qtd - 1)} className="flex h-12 w-12 items-center justify-center text-[22px] disabled:opacity-40">
                    {l.porKg || l.qtd === 1 ? <Icone nome="lixeira" tamanho={18} /> : "−"}
                  </button>
                  {!l.porKg && (
                    <>
                      <span className="min-w-6 text-center font-numero text-[17px] font-bold">{l.qtd}</span>
                      <button type="button" disabled={lancando} aria-label={`Mais um: ${nome}`} onClick={() => mudarQtd(l.uid, l.qtd + 1)} className="flex h-12 w-12 items-center justify-center text-[22px] disabled:opacity-40">+</button>
                    </>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
        <div className="shrink-0 space-y-2.5 border-t border-borda p-4">
          <div className={`flex min-h-14 items-center justify-between gap-3 rounded-controle py-1.5 pl-4 pr-1.5 ${destino ? "bg-superficie-suave" : "bg-urgente-fundo"}`}>
            <p className="min-w-0 text-sm text-texto-suave">Vai para<br /><strong className={`text-[17px] ${destino ? "text-texto" : "text-urgente-texto"}`}>{destino?.texto ?? "escolha a comanda"}</strong></p>
            {temOutra && <button type="button" onClick={trocarDestino} disabled={lancando} className="btn-mini shrink-0">{destino ? "Trocar" : "Escolher"}</button>}
          </div>
          <textarea
            aria-label="Observação do pedido (opcional)"
            value={obs}
            onChange={(e) => mudarObs(e.target.value)}
            disabled={lancando}
            placeholder="Observação do pedido (opcional)"
            rows={2}
            className="campo w-full !text-base"
          />
          <button type="button" onClick={lancar} disabled={lancando || cart.length === 0} className="btn-principal !min-h-[62px] w-full !justify-between !rounded-[16px] !text-[17px]">
            <span>{lancando ? "Lançando…" : "Lançar pedido"}</span><span className="font-numero">{brl(totalDe(cart))}</span>
          </button>
        </div>
      </div>
    </TelaCheia>
  );
}
