"use client";

import { TelaCheia } from "@/components/janela";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { BotaoAcao } from "@/components/enviar";
import { dataBR } from "@/lib/format";
import { adiarEntregasColab, responderEntregaColab } from "./actions";
import { PedidoCard, type PedidoColab } from "./pedidos";
import { BLOCO, TextoBloco } from "./pecas";

// ENTREGAS ESPERADAS — UMA TELA SÓ (migration 0336, 01/12/2026)
//
// Substitui a pergunta pedido por pedido do 0228. Agora é uma lista: a pessoa
// toca em quem chegou e confere, ou marca "Não veio". Durante o dia é só um
// cartão na tela inicial (abre quando quiser). Depois das 15 h, se tem pedido
// previsto até hoje sem resposta, a lista abre sozinha UMA vez, com o botão
// "Os outros ainda não chegaram" que pergunta de novo amanhã.
//
// O que já foi avisado como "não veio" continua na lista ("Chegou depois?")
// pra dar pra conferir quando aparecer (caso Petry Doces, 01/12).
//
// O servidor (page.tsx) manda só o que está esperando entrega e diz quais
// estão na hora de cobrar (`cobrarIds`) e se é a hora da tela obrigatória.
export function EntregasDoDia({
  token,
  pedidos,
  produtos,
  hoje,
  cobrarIds,
  obrigar,
  forma,
}: {
  token: string;
  pedidos: PedidoColab[];
  produtos: { id: string; nome: string }[];
  hoje: string;
  cobrarIds: string[];
  obrigar: boolean;
  /** "tarefa" = cartão em "Para fazer agora" (tem entrega pra hoje);
   *  "bloco" = quadradinho em "Trabalho" (só tem coisa a caminho). */
  forma: "tarefa" | "bloco";
}) {
  const router = useRouter();
  const [aberto, setAberto] = useState(false);
  const [feitos, setFeitos] = useState<Set<string>>(new Set());
  const [adiados, setAdiados] = useState<Set<string>>(new Set());
  const [conferindo, setConferindo] = useState<string | null>(null);
  const [naoVeio, setNaoVeio] = useState<string | null>(null);
  const [obs, setObs] = useState("");
  const [erro, setErro] = useState<string | null>(null);

  const pend = pedidos.filter((p) => !feitos.has(p.id));
  const aCobrar = pend.filter((p) => cobrarIds.includes(p.id) && !adiados.has(p.id));
  const obrigatoria = obrigar && aCobrar.length > 0;
  if (pend.length === 0) return null;

  const paraHoje = pend.filter((p) => !p.nao_veio_em && !!p.entrega && p.entrega <= hoje);
  const aCaminho = pend.filter((p) => !p.nao_veio_em && (!p.entrega || p.entrega > hoje));
  const avisados = pend.filter((p) => !!p.nao_veio_em);
  const atrasados = paraHoje.filter((p) => (p.entrega ?? "") < hoje).length;

  function marcarFeito(id: string) {
    setFeitos((s) => new Set(s).add(id));
    setConferindo(null);
    setNaoVeio(null);
    setObs("");
    setErro(null);
    router.refresh();
  }

  // Na tela inicial (fora da hora de cobrar, ou nada pra cobrar).
  if (!obrigatoria && !aberto) {
    const naoVieram = avisados.length > 0 ? ` · ${avisados.length} não ${avisados.length === 1 ? "veio" : "vieram"}` : "";
    if (forma === "bloco") {
      return (
        <button type="button" onClick={() => setAberto(true)} className={BLOCO}>
          <TextoBloco titulo="Entregas" texto={`${aCaminho.length} a caminho${naoVieram}`} />
        </button>
      );
    }
    return (
      <div className="cartao flex items-center gap-3 p-4">
        <div className="min-w-0 flex-1">
          <p className="text-base font-bold leading-snug text-texto">{paraHoje.length === 1 ? "Entrega para conferir" : "Entregas para conferir"}</p>
          <p className={`mt-0.5 text-sm ${atrasados > 0 ? "font-semibold text-urgente-texto" : "text-texto-suave"}`}>
            {paraHoje.length - atrasados > 0 ? `${paraHoje.length - atrasados} para hoje` : ""}
            {atrasados > 0 ? `${paraHoje.length > atrasados ? " · " : ""}${atrasados} ${atrasados === 1 ? "atrasada" : "atrasadas"}` : ""}
          </p>
        </div>
        <button type="button" onClick={() => setAberto(true)} className="btn-principal shrink-0">Conferir</button>
      </div>
    );
  }

  const pedidoConf = conferindo ? pend.find((p) => p.id === conferindo) : null;

  function quando(p: PedidoColab) {
    if (p.nao_veio_em) return `avisado que não veio${p.nao_veio_por ? ` (${p.nao_veio_por})` : ""} · chegou depois? confira`;
    if (!p.entrega) return `pedido de ${dataBR(p.data)}`;
    if (p.entrega === hoje) return "previsto pra hoje";
    if (p.entrega < hoje) return `previsto ${dataBR(p.entrega)} · atrasado`;
    const dia = new Date(`${p.entrega}T12:00:00`).toLocaleDateString("pt-BR", { weekday: "short" }).replace(".", "");
    return `previsto ${dia} ${dataBR(p.entrega)}`;
  }

  // Função (não componente): assim o campo de observação não perde o foco a cada letra.
  function linha(p: PedidoColab) {
    const atrasado = !p.nao_veio_em && !!p.entrega && p.entrega < hoje;
    return (
      <li key={p.id} className="cartao p-3">
        <p className="font-semibold text-texto">{p.fornecedor || "Fornecedor"}</p>
        <p className={`mt-0.5 text-xs ${p.nao_veio_em || atrasado ? "font-medium text-urgente-texto" : "text-texto-fraco"}`}>
          {quando(p)} · {p.itens.length} {p.itens.length === 1 ? "item" : "itens"}
        </p>
        {naoVeio === p.id ? (
          <div className="mt-3">
            <label htmlFor={`obs-${p.id}`} className="rotulo">Observação (opcional)</label>
            <textarea
              id={`obs-${p.id}`}
              value={obs}
              onChange={(e) => setObs(e.target.value)}
              rows={2}
              maxLength={300}
              placeholder="Ex.: ligaram dizendo que chega amanhã"
              className="campo mt-1 w-full"
            />
            <div className="mt-2 grid grid-cols-2 gap-2">
              <button type="button" onClick={() => { setNaoVeio(null); setObs(""); }} className="btn-mini">Voltar</button>
              <BotaoAcao
                className="btn-secundario"
                aoClicar={async () => {
                  setErro(null);
                  const r = await responderEntregaColab(token, p.id, "nao_veio", obs);
                  if (r.ok) marcarFeito(p.id);
                  else setErro("Não foi possível salvar. Confira a internet e tente de novo.");
                }}
              >
                Confirmar: não veio
              </BotaoAcao>
            </div>
          </div>
        ) : (
          <div className={`mt-3 grid gap-2 ${p.nao_veio_em ? "grid-cols-1" : "grid-cols-2"}`}>
            <button type="button" onClick={() => { setConferindo(p.id); setNaoVeio(null); }} className="btn-principal !min-h-[44px] text-sm">
              {p.nao_veio_em ? "Chegou agora — conferir" : "Chegou — conferir"}
            </button>
            {!p.nao_veio_em && (
              <button type="button" onClick={() => { setNaoVeio(p.id); setObs(""); }} className="btn-mini">
                Não veio
              </button>
            )}
          </div>
        )}
      </li>
    );
  }

  const grupo = (titulo: string, lista: PedidoColab[]) =>
    lista.length > 0 && (
      <section className="mt-5">
        <h3 className="rotulo mb-2">{titulo} ({lista.length})</h3>
        <ul className="space-y-2">
          {lista.map(linha)}
        </ul>
      </section>
    );

  return (
    // Obrigatória: o Esc não pula a conferência; com um pedido aberto, volta pra lista.
    <TelaCheia
      rotuladaPor="entregas-titulo"
      onFechar={() => { if (pedidoConf) setConferindo(null); else if (!obrigatoria) setAberto(false); }}
      className="z-50 overflow-y-auto bg-painel-fundo"
      style={{ paddingTop: "env(safe-area-inset-top, 0px)", paddingBottom: "env(safe-area-inset-bottom, 0px)" }}
    >
      <div className="mx-auto max-w-md p-4 pb-10">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="rotulo">Entregas de fornecedor</p>
            <h2 id="entregas-titulo" className="mt-1 text-2xl font-bold text-texto">
              {obrigatoria ? "O que chegou hoje?" : "Entregas esperadas"}
            </h2>
          </div>
          {!obrigatoria && !pedidoConf && (
            <button type="button" onClick={() => setAberto(false)} className="btn-mini shrink-0">Fechar</button>
          )}
        </div>

        {pedidoConf ? (
          <div className="mt-4">
            <p className="mb-2 text-sm text-texto-suave">Confira quanto chegou de cada item e confirme.</p>
            <PedidoCard token={token} pedido={pedidoConf} produtos={produtos} abertoInicial onConfirmado={() => marcarFeito(pedidoConf.id)} />
            <button type="button" onClick={() => setConferindo(null)} className="btn-mini mt-3 w-full">← Voltar pra lista</button>
          </div>
        ) : (
          <>
            <p className="mt-2 text-sm text-texto-suave">
              {obrigatoria
                ? "Toque em quem chegou e confira. O que ainda não chegou, deixe: lá embaixo tem o botão pra perguntar amanhã."
                : "Toque em quem chegou e confira."}
            </p>
            {grupo("Pra hoje", paraHoje)}
            {grupo("Avisados que não veio", avisados)}
            {grupo("Ainda a caminho", aCaminho)}
            {obrigatoria && (
              <div className="mt-6">
                <BotaoAcao
                  className="btn-secundario w-full"
                  aoClicar={async () => {
                    setErro(null);
                    const ids = aCobrar.map((p) => p.id);
                    const r = await adiarEntregasColab(token, ids);
                    if (r.ok) {
                      setAdiados((s) => new Set([...s, ...ids]));
                      router.refresh();
                    } else setErro("Não foi possível salvar. Confira a internet e tente de novo.");
                  }}
                >
                  {aCobrar.length === paraHoje.length ? "Ainda não chegaram — perguntar amanhã" : "Os outros ainda não chegaram — perguntar amanhã"}
                </BotaoAcao>
              </div>
            )}
          </>
        )}

        {erro && <p role="alert" className="mt-3 rounded-controle bg-urgente-fundo px-3 py-2 text-sm text-urgente-texto">{erro}</p>}
      </div>
    </TelaCheia>
  );
}
