"use client";

import { useState } from "react";
import { BotaoAcao } from "@/components/enviar";
import { avisar, perguntar } from "@/components/dialogo";
import { Ditado } from "@/components/ditado";
import { MAX_EXPLICACAO, ROTULO_ACAO, rotuloAssunto, type Acao } from "@/lib/wpp-atendente";
import { avaliarRascunho, corrigirRascunho, refazerRascunho } from "./actions";

type Nota = "boa" | "ruim" | "corrigida" | null;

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
  avaliacao: Nota;
  avaliacaoNota: string | null;
  /** A resposta como o dono queria (nota "corrigida"). */
  corrigida: string | null;
  /** Resposta automática: enviada ao cliente (com a hora), falhou, ou null = não enviada. */
  envio: { estado: "enviada" | "falhou" | "enviando"; quando: string | null } | null;
  /** Por que não foi enviada (só aparece quando a resposta automática estava ligada). */
  envioMotivo: string | null;
  /** Pedido pela conversa: resumo mostrado, pedido criado, ou não deu (null = a mensagem não era pedido). */
  pedido?: "resumo" | "criando" | "criado" | "falhou" | null;
  // O que a equipe mandou pelo celular depois (null = o sistema ainda não escuta o celular).
  equipe: { quando: string; texto: string }[] | null;
};

const PILULA_ACAO: Record<Acao, string> = { responder: "pilula-ok", chamar_pessoa: "pilula-info", nao_responder: "pilula-neutra" };
const ROTULO_NOTA = { boa: "Você marcou: boa", ruim: "Você marcou: ruim", corrigida: "Você corrigiu" } as const;
const PILULA_NOTA = { boa: "pilula-ok", ruim: "pilula-urgente", corrigida: "pilula-info" } as const;

/** Um rascunho da atendente: o que o cliente escreveu, o que a IA mandaria (ou mandou) e a nota do dono. */
export function RascunhoCartao({ r }: { r: RascunhoTela }) {
  const [nota, setNota] = useState<Nota>(r.avaliacao);
  const [motivo, setMotivo] = useState(r.avaliacaoNota);
  const [corrigida, setCorrigida] = useState(r.corrigida);
  // Corrigindo: o texto que o dono está escrevendo (null = fechado).
  const [edicao, setEdicao] = useState<string | null>(null);
  // O que o dono explica que estava errado (escrito ou falado): a IA refaz a resposta com isso.
  const [explicacao, setExplicacao] = useState("");
  // A IA acabou de refazer: o texto novo está no campo, esperando o dono conferir.
  const [refeita, setRefeita] = useState<{ faltou: string } | null>(null);
  const acao = (r.acao as Acao | null) ?? null;
  const enviada = r.envio?.estado === "enviada";

  async function avaliar(nova: "boa" | "ruim" | null) {
    let porque: string | null = null;
    if (nova === "ruim") {
      const t = await perguntar("O que estava errado? (pode deixar em branco)", "", { okTexto: "Marcar como ruim" });
      if (t === null) return;
      porque = t.trim() || null;
    }
    const antes = { nota, motivo, corrigida };
    setNota(nova); setMotivo(porque); setCorrigida(null);
    const res = await avaliarRascunho(r.id, nova, porque);
    if (!res.ok) { setNota(antes.nota); setMotivo(antes.motivo); setCorrigida(antes.corrigida); void avisar("Não deu pra guardar a nota.", res.mensagem); }
  }

  function abrirCorrecao(texto: string) { setEdicao(texto); setExplicacao(nota === "corrigida" ? motivo ?? "" : ""); setRefeita(null); }

  async function refazer() {
    const porque = explicacao.trim();
    if (porque.length < 5) { void avisar("Escreva ou fale o que estava errado, ou o que você queria na resposta."); return; }
    const res = await refazerRascunho(r.id, porque, (r.equipe ?? []).map((e) => e.texto));
    if (!res.ok) { void avisar("A IA não refez a resposta.", res.mensagem); return; }
    setEdicao(res.texto); setRefeita({ faltou: res.faltou });
  }

  async function salvarCorrecao() {
    const texto = (edicao ?? "").trim();
    if (!texto) { void avisar("Escreva a resposta como ela devia ter sido."); return; }
    const porque = explicacao.trim() || null;
    const res = await corrigirRascunho(r.id, texto, porque);
    if (!res.ok) { void avisar("Não deu pra guardar a correção.", res.mensagem); return; }
    setNota("corrigida"); setMotivo(porque); setCorrigida(texto); setEdicao(null); setRefeita(null);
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
                {enviada && <span className="pilula pilula-grafite">Enviada ao cliente{r.envio?.quando ? ` às ${r.envio.quando}` : ""}</span>}
                {r.envio?.estado === "falhou" && <span className="pilula pilula-urgente">Envio falhou</span>}
                {r.envio?.estado === "enviando" && <span className="pilula pilula-neutra">Envio não confirmado</span>}
                {r.pedido === "resumo" && <span className="pilula pilula-info">Resumo do pedido</span>}
                {r.pedido === "criado" && <span className="pilula pilula-ok">Pedido criado</span>}
                {(r.pedido === "falhou" || r.pedido === "criando") && <span className="pilula pilula-urgente">Pedido não confirmado</span>}
              </>}
        </span>
      </div>

      <div className="grid gap-3 md:grid-cols-3 lg:grid-cols-1 xl:grid-cols-3">
        <div className="min-w-0">
          <div className="rotulo mb-1">O cliente escreveu</div>
          <p className="whitespace-pre-wrap break-words rounded-controle bg-superficie-suave p-3">{r.pergunta}</p>
        </div>
        <div className="min-w-0">
          <div className="rotulo mb-1">{enviada ? "A IA mandou" : "A IA mandaria"}</div>
          {r.erro
            ? <p className="rounded-controle bg-superficie-suave p-3 text-urgente-texto">{r.erro}</p>
            : r.resposta
              ? <p className="whitespace-pre-wrap break-words rounded-controle bg-destaque p-3">{r.resposta}</p>
              : <p className="rounded-controle bg-superficie-suave p-3 text-texto-suave">Nada: ela achou que essa mensagem não pedia resposta.</p>}
          {!enviada && r.envioMotivo && <p className="mt-2 text-texto-suave"><b className="text-texto">Não enviou:</b> {r.envioMotivo}</p>}
          {r.faltou && <p className="mt-2 text-texto-suave"><b className="text-texto">Faltou saber:</b> {r.faltou}</p>}
          {corrigida && edicao === null && (
            <div className="mt-2">
              <div className="rotulo mb-1">Como você corrigiu</div>
              <p className="whitespace-pre-wrap break-words rounded-controle border border-borda bg-painel-cartao p-3">{corrigida}</p>
            </div>
          )}
        </div>
        <div className="min-w-0">
          <div className="rotulo mb-1">A equipe respondeu pelo celular</div>
          {r.equipe === null
            ? <p className="rounded-controle bg-superficie-suave p-3 text-texto-suave">Ainda não chega aqui. Veja nesta tela como ligar.</p>
            : r.equipe.length === 0
              ? <p className="rounded-controle bg-superficie-suave p-3 text-texto-suave">Nada antes de o cliente escrever de novo (ou ainda sem resposta).</p>
              : <div className="space-y-2">{r.equipe.map((e, i) => (
                  <p key={i} className="whitespace-pre-wrap break-words rounded-controle bg-painel-fundo p-3"><span className="text-texto-fraco">{e.quando} · </span>{e.texto}</p>
                ))}</div>}
        </div>
      </div>

      {!r.erro && edicao !== null && (
        <div className="mt-3 grid gap-4 border-t border-borda pt-3 xl:grid-cols-2">
          <div className="min-w-0">
            <label className="block">
              <span className="mb-1 block font-semibold">O que ela errou, ou o que você queria</span>
              <span className="mb-2 block text-xs text-texto-suave">Escreva ou fale do seu jeito. A IA refaz a resposta com isso e você confere antes de salvar. Nada vai para o cliente.</span>
              <textarea value={explicacao} onChange={(e) => setExplicacao(e.target.value)} rows={3} maxLength={MAX_EXPLICACAO} placeholder="Ex.: ele queria saber do rodízio, não da pizza para entrega" className="campo w-full" />
            </label>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <Ditado aoFalar={(t) => setExplicacao((antes) => `${antes.trimEnd()}${antes.trim() ? " " : ""}${t}`.slice(0, MAX_EXPLICACAO))} />
              <BotaoAcao aoClicar={refazer} className="btn-secundario">Refazer com a IA</BotaoAcao>
            </div>
          </div>
          <div className="min-w-0">
            <label className="block">
              <span className="mb-1 block font-semibold">Como a resposta devia ter sido</span>
              <span className="mb-2 block text-xs text-texto-suave">
                {refeita
                  ? "A IA refez com a sua explicação. Confira, mude o que quiser e salve."
                  : "Mude só o pedaço errado, ou explique o que ela errou e deixe a IA refazer. A IA passa a usar as suas correções como exemplo nas próximas respostas."}
              </span>
              <textarea value={edicao} onChange={(e) => setEdicao(e.target.value)} rows={Math.min(12, Math.max(4, Math.ceil(edicao.length / 70) + 1))} maxLength={2000} className="campo w-full" />
            </label>
            {refeita?.faltou && <p className="mt-2 text-texto-suave"><b className="text-texto">Ainda faltou saber:</b> {refeita.faltou}</p>}
            <div className="mt-2 flex flex-wrap gap-2">
              <BotaoAcao aoClicar={salvarCorrecao} className="btn-principal">Salvar correção</BotaoAcao>
              <button type="button" onClick={() => { setEdicao(null); setRefeita(null); }} className="btn-mini">Cancelar</button>
            </div>
          </div>
        </div>
      )}

      {!r.erro && edicao === null && (
        <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-borda pt-3">
          {nota === null ? (
            <>
              <span className="text-texto-suave">A resposta da IA foi:</span>
              <BotaoAcao aoClicar={() => avaliar("boa")} className="btn-mini">Boa</BotaoAcao>
              <button type="button" onClick={() => abrirCorrecao(r.resposta ?? "")} className="btn-mini">Corrigir</button>
              <BotaoAcao aoClicar={() => avaliar("ruim")} className="btn-mini">Ruim</BotaoAcao>
            </>
          ) : (
            <>
              <span className={`pilula ${PILULA_NOTA[nota]}`}>{ROTULO_NOTA[nota]}</span>
              {motivo && <span className="min-w-0 break-words text-texto-suave">{motivo}</span>}
              <span className="ml-auto flex flex-wrap gap-2">
                {nota === "corrigida" && <button type="button" onClick={() => abrirCorrecao(corrigida ?? r.resposta ?? "")} className="btn-mini">Corrigir de novo</button>}
                <BotaoAcao aoClicar={() => avaliar(null)} className="btn-mini">Tirar a nota</BotaoAcao>
              </span>
            </>
          )}
        </div>
      )}
    </div>
  );
}
