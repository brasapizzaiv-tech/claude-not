"use client";

// O pedido no cartão de foco: linhas, comer aqui ou viagem, cliente, total e os
// dois botões. No computador fica na coluna da direita; no celular abre por cima.
import { useState } from "react";
import { BotaoAcao } from "@/components/enviar";
import type { CartLine } from "@/components/delivery-pedido-ui";
import { Icone } from "@/components/icone";
import { contarItens } from "@/lib/garcom-rascunho";
import { nomeDaLinha, totalDoPedido, valorDaLinha } from "@/lib/pdv-pedido";

const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

function Linha({ l, travado, mudarQtd, mudarObs }: { l: CartLine; travado: boolean; mudarQtd: (qtd: number) => void; mudarObs: (texto: string) => void }) {
  const [abriu, setAbriu] = useState(false);
  const obs = l.payload.obs ?? "";
  const [nome, ...detalhe] = nomeDaLinha(l).split("\n");
  const passo = "flex h-11 w-11 items-center justify-center text-xl disabled:opacity-40";
  return (
    <li className="border-b border-painel-foco-linha py-3 last:border-0 baixa:py-2">
      <div className="flex items-baseline justify-between gap-3">
        <p className="min-w-0 text-[15.5px] font-semibold leading-snug [overflow-wrap:anywhere]">{nome}</p>
        <span className="shrink-0 font-numero text-base font-bold">{brl(valorDaLinha(l))}</span>
      </div>
      {detalhe.length > 0 && <p className="whitespace-pre-line text-sm leading-snug text-painel-foco-suave">{detalhe.join("\n")}</p>}
      <div className="mt-1 flex items-center justify-between gap-2">
        {abriu ? (
          <input
            autoFocus
            aria-label={`Observação de ${nome}`}
            defaultValue={obs}
            maxLength={200}
            placeholder="ex.: sem cebola"
            onBlur={(e) => { mudarObs(e.target.value); setAbriu(false); }}
            onKeyDown={(e) => { if (e.key === "Enter" || e.key === "Escape") { e.preventDefault(); e.stopPropagation(); e.currentTarget.blur(); } }}
            className="campo min-w-0 flex-1"
          />
        ) : (
          <button type="button" disabled={travado} onClick={() => setAbriu(true)} className="-ml-2 inline-flex min-h-11 min-w-0 items-center gap-1.5 rounded-controle px-2 text-left text-sm font-semibold text-painel-foco-rotulo hover:bg-painel-foco-texto/10">
            {obs ? <span className="min-w-0 [overflow-wrap:anywhere]">Obs.: {obs}</span> : <>+ observação</>}
          </button>
        )}
        <div className="flex shrink-0 items-center rounded-controle bg-painel-foco-texto/10">
          <button type="button" disabled={travado} aria-label={l.porKg || l.qtd === 1 ? `Tirar ${nome}` : `Tirar um: ${nome}`} onClick={() => mudarQtd(l.porKg ? 0 : l.qtd - 1)} className={passo}>
            {l.porKg || l.qtd === 1 ? <Icone nome="lixeira" tamanho={16} /> : "−"}
          </button>
          {!l.porKg && <>
            <span className="min-w-6 text-center font-numero text-base font-bold">{l.qtd}</span>
            <button type="button" disabled={travado} aria-label={`Mais um: ${nome}`} onClick={() => mudarQtd(l.qtd + 1)} className={passo}>+</button>
          </>}
        </div>
      </div>
    </li>
  );
}

export function Pedido({ cart, obs, local, cliente, cashback, enviando, aoFechar, mudarQtd, mudarObsDaLinha, mudarObs, mudarLocal, abrirCliente, esvaziar, cobrar, soEnviar }: {
  cart: CartLine[];
  /** Nome do cliente ou recado: sai no alto da comanda da cozinha. */
  obs: string;
  local: "aqui" | "viagem";
  cliente: string | null;
  /** Quanto de cashback vai ser usado (0 = nada). */
  cashback: number;
  enviando: boolean;
  /** No celular: volta para os produtos. */
  aoFechar?: () => void;
  mudarQtd: (uid: string, qtd: number) => void;
  mudarObsDaLinha: (uid: string, texto: string) => void;
  mudarObs: (texto: string) => void;
  mudarLocal: (l: "aqui" | "viagem") => void;
  abrirCliente: () => void;
  esvaziar: () => void;
  cobrar: () => void;
  soEnviar: () => Promise<void>;
}) {
  const n = contarItens(cart);
  const [verObs, setVerObs] = useState(false);
  const escolha = (ativo: boolean) => `flex min-h-12 items-center justify-center gap-2 rounded-controle text-[15px] font-semibold disabled:opacity-45 ${ativo ? "bg-painel-foco-texto text-painel-foco-fundo" : "border border-painel-foco-linha hover:bg-painel-foco-texto/10"}`;
  return (
    <div className="flex min-h-0 flex-1 flex-col" style={{ "--foco": "var(--painel-foco-texto)" } as React.CSSProperties}>
      <div className="flex shrink-0 items-center gap-3">
        {aoFechar && <button type="button" data-fechar aria-label="Voltar aos produtos" onClick={aoFechar} className="btn-foco !min-h-12 !px-3"><Icone nome="voltar" tamanho={18} /></button>}
        <h2 className="font-numero text-xl font-bold">Pedido</h2>
        <span className="text-sm text-painel-foco-suave">{n} {n === 1 ? "item" : "itens"}</span>
        <button type="button" onClick={esvaziar} disabled={enviando} className="btn-foco ml-auto !px-3 text-sm">Esvaziar</button>
      </div>
      <ul className="-mx-1 mt-1 min-h-0 flex-1 overflow-y-auto px-1">
        {cart.map((l) => <Linha key={l.uid} l={l} travado={enviando} mudarQtd={(q) => mudarQtd(l.uid, q)} mudarObs={(t) => mudarObsDaLinha(l.uid, t)} />)}
      </ul>
      <div className="shrink-0 space-y-2 border-t border-painel-foco-linha pt-3">
        <div role="group" aria-label="Comer aqui ou viagem" className="grid grid-cols-2 gap-2">
          <button type="button" aria-pressed={local === "aqui"} onClick={() => mudarLocal("aqui")} disabled={enviando} className={escolha(local === "aqui")}>Comer aqui</button>
          <button type="button" aria-pressed={local === "viagem"} onClick={() => mudarLocal("viagem")} disabled={enviando} className={escolha(local === "viagem")}>Viagem</button>
        </div>
        <div className={`grid gap-2 ${verObs || obs ? "" : "grid-cols-2"}`}>
          <button type="button" onClick={abrirCliente} disabled={enviando} className="btn-foco !min-h-12 min-w-0 !px-3 text-sm">
            <span className="min-w-0 text-left leading-tight">
              <span className="block truncate">{cliente ?? "Cliente e cashback"}</span>
              {cliente && cashback > 0 && <span className="block truncate text-[13px] font-medium">cashback {brl(cashback)}</span>}
            </span>
          </button>
          {verObs || obs ? (
            <input aria-label="Nome ou recado para a cozinha" autoFocus={verObs} value={obs} onChange={(e) => mudarObs(e.target.value)} onBlur={() => setVerObs(false)} disabled={enviando} maxLength={200} placeholder="Nome ou recado para a cozinha" className="campo w-full" />
          ) : (
            <button type="button" onClick={() => setVerObs(true)} disabled={enviando} className="btn-foco !min-h-12 !px-3 text-sm">Nome ou recado</button>
          )}
        </div>
        <p className="flex items-baseline justify-between gap-3 pt-1"><span className="text-base">Total</span><span className="numero-grande text-[38px] baixa:text-[30px]">{brl(totalDoPedido(cart))}</span></p>
        <button type="button" onClick={cobrar} disabled={enviando || n === 0} className="btn-principal w-full !min-h-16 text-lg baixa:!min-h-[52px]">Cobrar</button>
        <BotaoAcao aoClicar={soEnviar} disabled={enviando || n === 0} className="btn-foco w-full text-sm">Só mandar para a cozinha e pagar no caixa</BotaoAcao>
      </div>
    </div>
  );
}
