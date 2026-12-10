"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { BotaoAcao } from "@/components/enviar";
import { avisar, confirmar } from "@/components/dialogo";
import { definirAceiteIfood, definirLojaIfoodAtiva, ligarLojaIfood, type LojaLigada } from "../ifood-actions";
import { LojaNoIfood } from "./loja-no-ifood";

// Interruptor com o nome escrito (o mesmo do Cardápio): verde = ligado.
function Chave({ ligado, rotulo, aoMudar }: { ligado: boolean; rotulo: string; aoMudar: (novo: boolean) => Promise<unknown> }) {
  const [pend, start] = useTransition();
  const [otimista, setOtimista] = useState<boolean | null>(null);
  const on = otimista ?? ligado;
  return (
    <button
      type="button" role="switch" aria-checked={on} disabled={pend}
      onClick={() => { const novo = !on; setOtimista(novo); start(async () => { try { await aoMudar(novo); } finally { setOtimista(null); } }); }}
      className="inline-flex min-h-11 items-center gap-1.5 rounded-controle px-1.5 text-sm font-semibold text-texto-suave hover:bg-superficie-suave disabled:cursor-wait"
    >
      <span className={`relative inline-block h-5 w-9 shrink-0 rounded-full transition-colors ${on ? "bg-ok-texto" : "bg-borda-forte"}`}>
        <span className={`absolute top-0.5 size-4 rounded-full bg-white shadow-sm transition-all ${on ? "left-[18px]" : "left-0.5"}`} />
      </span>
      <span className={on ? "text-texto" : ""}>{rotulo}</span>
    </button>
  );
}

export function LojasIfood({ lojas, configurado }: { lojas: LojaLigada[]; configurado: boolean }) {
  const router = useRouter();
  const [id, setId] = useState("");
  const [erro, setErro] = useState<string | null>(null);

  async function ligar() {
    setErro(null);
    const r = await ligarLojaIfood(id);
    if (!r.ok) { setErro(r.mensagem); return; }
    setId("");
    void avisar(`Loja "${r.nome}" ligada. Os pedidos dela no iFood passam a entrar aqui.`);
    router.refresh();
  }
  const mudar = async (fn: () => Promise<{ ok: boolean; mensagem?: string }>) => {
    const r = await fn();
    if (!r.ok && r.mensagem) void avisar(r.mensagem);
    router.refresh();
  };

  return (
    <div className="cartao p-5">
      <h2 className="mb-3 font-bold">Lojas do iFood ligadas</h2>
      {lojas.length === 0 && <p className="mb-3 text-sm text-texto-suave">Nenhuma loja ligada ainda. Cole abaixo o ID da loja e toque em Ligar loja.</p>}
      <ul className="space-y-3">
        {lojas.map((l) => (
          <li key={l.id} className="rounded-controle bg-superficie-suave p-3">
            <div className="flex flex-wrap items-center gap-2">
              <b>{l.nome ?? "Loja"}</b>
              {!l.ativo ? <span className="pilula pilula-neutra">desligada aqui</span>
                : l.situacao ? <span className={`pilula ${l.situacao.aberta ? "pilula-ok" : l.situacao.estado === "CLOSED" ? "pilula-neutra" : "pilula-urgente"}`}>{l.situacao.aberta ? "aberta no iFood" : "fechada no iFood"}</span>
                : null}
            </div>
            <div className="font-numero text-xs text-texto-fraco select-all">{l.merchantId}</div>
            {l.ativo && l.situacao && !l.situacao.aberta && (
              <p className={`mt-1 text-sm ${l.situacao.estado === "CLOSED" ? "text-texto-suave" : "text-urgente-texto"}`}>{l.situacao.titulo}</p>
            )}
            {l.ativo && l.semSituacao && (
              <p className="mt-1 text-sm text-texto-suave">O iFood ainda não mostra pra este aplicativo se a loja está aberta ou fechada. Os pedidos entram aqui normalmente; pra ver se a loja está aberta, olhe no Portal do Parceiro do iFood.</p>
            )}
            {l.erro && <p className="mt-1 text-sm text-urgente-texto">{l.erro}</p>}
            <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1">
              <Chave ligado={l.aceitarSozinho} rotulo="Aceitar pedido sozinho" aoMudar={(novo) => mudar(() => definirAceiteIfood(l.id, novo))} />
              <Chave
                ligado={l.ativo}
                rotulo="Receber pedidos aqui"
                aoMudar={async (novo) => {
                  if (!novo && !(await confirmar("Parar de receber aqui os pedidos desta loja?", { detalhe: "A loja continua aberta no app do iFood. Pedido que ninguém confirmar em 8 minutos o iFood cancela: pause a loja no iFood antes.", okTexto: "Parar de receber" }))) return;
                  await mudar(() => definirLojaIfoodAtiva(l.id, novo));
                }}
              />
            </div>
            <p className="mt-1 text-xs text-texto-suave">{l.aceitarSozinho ? "Pedido novo já entra aceito e imprime na cozinha." : "Pedido novo entra como pendente: alguém aceita no board em até 8 minutos, senão o iFood cancela."}</p>
            {l.ativo && l.situacao && <LojaNoIfood loja={l} />}
          </li>
        ))}
      </ul>

      <div className="mt-4 border-t border-borda pt-4">
        <label htmlFor="ifood-loja" className="rotulo mb-1 block">ID da loja no iFood</label>
        <div className="flex flex-wrap gap-2">
          <input
            id="ifood-loja" value={id} onChange={(e) => { setId(e.target.value); setErro(null); }}
            placeholder="00000000-0000-0000-0000-000000000000" autoComplete="off" spellCheck={false}
            className="campo min-w-0 flex-1 font-numero"
          />
          <BotaoAcao aoClicar={ligar} disabled={!configurado || !id.trim()} className="btn-principal">Ligar loja</BotaoAcao>
        </div>
        {erro && <p role="alert" className="mt-2 text-sm text-urgente-texto">{erro}</p>}
        <p className="mt-2 text-xs text-texto-suave">O ID fica no Portal do Parceiro do iFood, nos dados da loja. Antes de ligar, a loja precisa autorizar o aplicativo por lá.</p>
      </div>
    </div>
  );
}
