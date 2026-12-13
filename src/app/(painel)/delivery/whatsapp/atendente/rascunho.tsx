"use client";

import { useState } from "react";
import { BotaoAcao } from "@/components/enviar";
import { avisar, perguntar } from "@/components/dialogo";
import { ROTULO_ACAO, rotuloAssunto, type Acao } from "@/lib/wpp-atendente";
import { avaliarRascunho } from "./actions";

export type RascunhoTela = {
  id: string;
  quem: string;                 // primeiro nome + final do telefone
  quando: string;               // "13/12 19:02"
  pergunta: string;
  assunto: string | null;
  acao: string | null;
  resposta: string | null;
  faltou: string | null;
  erro: string | null;
  avaliacao: "boa" | "ruim" | null;
  avaliacaoNota: string | null;
  // O que a equipe mandou pelo celular depois (null = o sistema ainda não escuta o celular).
  equipe: { quando: string; texto: string }[] | null;
};

const PILULA_ACAO: Record<Acao, string> = { responder: "pilula-ok", chamar_pessoa: "pilula-info", nao_responder: "pilula-neutra" };

/** Um rascunho do modo silencioso: o que o cliente escreveu, o que a IA mandaria e a nota do dono. */
export function RascunhoCartao({ r }: { r: RascunhoTela }) {
  const [nota, setNota] = useState(r.avaliacao);
  const [motivo, setMotivo] = useState(r.avaliacaoNota);
  const acao = (r.acao as Acao | null) ?? null;

  async function avaliar(nova: "boa" | "ruim" | null) {
    let porque: string | null = null;
    if (nova === "ruim") {
      const t = await perguntar("O que estava errado? (pode deixar em branco)", "", { okTexto: "Marcar como ruim" });
      if (t === null) return;
      porque = t.trim() || null;
    }
    const antes = { nota, motivo };
    setNota(nova); setMotivo(porque);
    const res = await avaliarRascunho(r.id, nova, porque);
    if (!res.ok) { setNota(antes.nota); setMotivo(antes.motivo); void avisar("Não deu pra guardar a nota.", res.mensagem); }
  }

  return (
    <div className="cartao p-4 text-sm">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <span className="font-semibold">{r.quem}</span>
        <span className="text-texto-fraco">{r.quando}</span>
        <span className="ml-auto flex flex-wrap items-center gap-2">
          {r.erro
            ? <span className="pilula pilula-urgente">Não conseguiu</span>
            : <>
                <span className="pilula">{rotuloAssunto(r.assunto)}</span>
                {acao && <span className={`pilula ${PILULA_ACAO[acao]}`}>{ROTULO_ACAO[acao]}</span>}
              </>}
        </span>
      </div>

      <div className="grid gap-3 md:grid-cols-3 lg:grid-cols-1 xl:grid-cols-3">
        <div className="min-w-0">
          <div className="rotulo mb-1">O cliente escreveu</div>
          <p className="whitespace-pre-wrap break-words rounded-controle bg-superficie-suave p-3">{r.pergunta}</p>
        </div>
        <div className="min-w-0">
          <div className="rotulo mb-1">A IA mandaria</div>
          {r.erro
            ? <p className="rounded-controle bg-superficie-suave p-3 text-urgente-texto">{r.erro}</p>
            : r.resposta
              ? <p className="whitespace-pre-wrap break-words rounded-controle bg-destaque p-3">{r.resposta}</p>
              : <p className="rounded-controle bg-superficie-suave p-3 text-texto-suave">Nada: ela achou que essa mensagem não pedia resposta.</p>}
          {r.faltou && <p className="mt-2 text-texto-suave"><b className="text-texto">Faltou saber:</b> {r.faltou}</p>}
        </div>
        <div className="min-w-0">
          <div className="rotulo mb-1">A equipe respondeu pelo celular</div>
          {r.equipe === null
            ? <p className="rounded-controle bg-superficie-suave p-3 text-texto-suave">Ainda não chega aqui. Veja ao lado como ligar.</p>
            : r.equipe.length === 0
              ? <p className="rounded-controle bg-superficie-suave p-3 text-texto-suave">Nada antes de o cliente escrever de novo (ou ainda sem resposta).</p>
              : <div className="space-y-2">{r.equipe.map((e, i) => (
                  <p key={i} className="whitespace-pre-wrap break-words rounded-controle bg-painel-fundo p-3"><span className="text-texto-fraco">{e.quando} · </span>{e.texto}</p>
                ))}</div>}
        </div>
      </div>

      {!r.erro && (
        <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-borda pt-3">
          {nota === null ? (
            <>
              <span className="text-texto-suave">A resposta da IA foi:</span>
              <BotaoAcao aoClicar={() => avaliar("boa")} className="btn-mini">Boa</BotaoAcao>
              <BotaoAcao aoClicar={() => avaliar("ruim")} className="btn-mini">Ruim</BotaoAcao>
            </>
          ) : (
            <>
              <span className={`pilula ${nota === "boa" ? "pilula-ok" : "pilula-urgente"}`}>{nota === "boa" ? "Você marcou: boa" : "Você marcou: ruim"}</span>
              {motivo && <span className="min-w-0 break-words text-texto-suave">{motivo}</span>}
              <BotaoAcao aoClicar={() => avaliar(null)} className="btn-mini ml-auto">Tirar a nota</BotaoAcao>
            </>
          )}
        </div>
      )}
    </div>
  );
}
