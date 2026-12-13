"use client";

import { useState } from "react";
import { BotaoAcao } from "@/components/enviar";
import { testarConversa } from "../actions";

export type NumerosBotao = { tocaram: number; respostas: number; lembretes: number; compraram: number; entregues: number };

/**
 * "Botão da campanha" (0357): o que o sistema responde quando o cliente toca no
 * botão do modelo, quantos tocaram, e o teste no próprio WhatsApp.
 */
export function ConversaCampanha({ id, resposta, lembrete, horas, n, podeTestar }: {
  id: string; resposta: string | null; lembrete: string | null; horas: number; n: NumerosBotao; podeTestar: boolean;
}) {
  const [tel, setTel] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; texto: string } | null>(null);
  const bloco = "rounded-cartao bg-painel-fundo p-3";
  const pct = (a: number, b: number) => (b > 0 ? <span className="ml-1 text-sm text-texto-suave">{Math.round((a / b) * 100)}%</span> : null);
  async function testar() {
    setMsg(null);
    const r = await testarConversa(id, tel);
    setMsg(r.ok ? { ok: true, texto: "Mensagem enviada. Abra o seu WhatsApp e toque no botão: a resposta chega em seguida." } : { ok: false, texto: r.mensagem });
  }
  return (
    <div className="mb-4 rounded-cartao bg-painel-cartao p-4 text-sm">
      <p className="font-semibold">Botão da campanha</p>
      <p className="mb-3 text-texto-suave">Quem toca no botão da mensagem abre 24 horas de conversa: o sistema responde na hora{lembrete ? ` e, se a pessoa não pedir, manda um lembrete ${horas} horas depois` : ""}.</p>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-cartao bg-destaque p-3"><div className="rotulo">Tocaram no botão</div><div className="font-numero text-xl font-semibold">{n.tocaram}{pct(n.tocaram, n.entregues)}</div><div className="text-xs text-texto-suave">de {n.entregues} que receberam</div></div>
        <div className={bloco}><div className="rotulo">Respostas enviadas</div><div className="font-numero text-xl font-semibold">{n.respostas}</div></div>
        <div className={bloco}><div className="rotulo">Lembretes enviados</div><div className="font-numero text-xl font-semibold">{n.lembretes}</div></div>
        <div className={bloco}><div className="rotulo">Tocaram e compraram</div><div className="font-numero text-xl font-semibold">{n.compraram}{pct(n.compraram, n.tocaram)}</div></div>
      </div>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <div><div className="rotulo mb-1">Resposta na hora</div><p className="whitespace-pre-wrap text-texto-suave">{resposta ?? "Não responde."}</p></div>
        <div><div className="rotulo mb-1">Lembrete</div><p className="whitespace-pre-wrap text-texto-suave">{lembrete ?? "Sem lembrete."}</p></div>
      </div>
      {podeTestar && (
        <div className="mt-3 border-t border-borda pt-3">
          <p className="mb-2 text-texto-suave">Teste antes de lançar: a mensagem vai pro seu número; toque no botão e veja a resposta chegar. Custa uma mensagem e não entra nos números da campanha.</p>
          <div className="flex flex-wrap items-center gap-2">
            <input aria-label="Seu WhatsApp pra teste" value={tel} onChange={(e) => setTel(e.target.value)} inputMode="tel" placeholder="Seu WhatsApp com DDD" className="campo w-52" />
            <BotaoAcao aoClicar={testar} disabled={tel.replace(/\D/g, "").length < 10} className="btn-secundario min-h-11 px-4 text-sm">Testar no meu WhatsApp</BotaoAcao>
          </div>
          {msg && <p role="status" className={`mt-2 ${msg.ok ? "text-ok-texto" : "text-urgente-texto"}`}>{msg.texto}</p>}
        </div>
      )}
    </div>
  );
}
