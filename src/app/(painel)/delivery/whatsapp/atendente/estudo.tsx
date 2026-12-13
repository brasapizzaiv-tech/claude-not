"use client";

import { useState } from "react";
import { BotaoAcao, Enviar } from "@/components/enviar";
import { avisar, confirmar } from "@/components/dialogo";
import type { SituacaoEstudo } from "@/lib/wpp-estudo-ia";
import { MAX_JEITO } from "@/lib/wpp-estudo";
import { aprovarEstudo, estudarConversas, excluirEstudo, salvarJeito } from "./actions";

const dia = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "numeric" });
const d = (iso: string | null) => (iso ? dia.format(new Date(iso)) : "—");
const milhar = (n: number | null) => (n ?? 0).toLocaleString("pt-BR");
const semPonto = (t: string) => t.trim().replace(/[.\s]+$/, "");
const dolar = (n: number) => `US$ ${n.toFixed(2).replace(".", ",")}`;

/**
 * "Jeito da casa" (0360): a IA estuda as conversas antigas e propõe um resumo
 * de como a equipe responde. O dono lê, corrige e aprova; só então a atendente
 * passa a ler o texto.
 */
export function JeitoCartao({ e }: { e: SituacaoEstudo }) {
  const est = e.estudo;
  const [proposta, setProposta] = useState(est?.proposta ?? "");
  // Sem conversa antiga, sem texto aprovado e sem estudo: não há o que mostrar.
  if (!e.temHistorico && !e.jeito && !est) return null;

  async function estudar() {
    const sim = await confirmar("Estudar as conversas antigas agora?", {
      detalhe: "A IA lê uma amostra das conversas guardadas (o que o cliente perguntou e o que a equipe respondeu), sem as listas de transmissão e com telefone, e-mail e documento escondidos. Leva de 10 a 20 minutos e o custo estimado é de 2 a 3 dólares. Nada muda na atendente até você aprovar o texto.",
      okTexto: "Estudar",
    });
    if (!sim) return;
    const r = await estudarConversas();
    if (!r.ok) void avisar("Não deu pra começar o estudo.", r.mensagem);
  }
  async function aprovar() {
    if (!est) return;
    const r = await aprovarEstudo(est.id, proposta);
    if (!r.ok) void avisar("Não deu pra aprovar.", r.mensagem);
  }
  async function excluir() {
    if (!est) return;
    const sim = await confirmar(est.estado === "erro" ? "Excluir este estudo?" : "Excluir esta proposta?", {
      detalhe: est.estado === "erro" ? "Dá pra começar outro depois." : "O texto proposto some de vez. Dá pra pedir outro estudo depois.",
      perigo: true, okTexto: "Excluir",
    });
    if (!sim) return;
    const r = await excluirEstudo(est.id);
    if (!r.ok) void avisar("Não deu pra excluir.", r.mensagem);
  }

  const podeEstudar = e.temHistorico && e.temChave && est?.estado !== "lendo" && est?.estado !== "pronto";

  return (
    <section aria-labelledby="jeito-titulo" className="cartao mb-5 space-y-3 p-4 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <h2 id="jeito-titulo" className="font-semibold">Jeito da casa</h2>
        {est?.estado === "lendo" && <span className="pilula pilula-info">Estudando · parte {Math.min(est.partesFeitas + 1, est.partes)} de {est.partes}</span>}
        {est?.estado === "pronto" && <span className="pilula">Proposta para você aprovar</span>}
        {est?.estado === "erro" && <span className="pilula pilula-urgente">O estudo parou</span>}
        {!est && e.jeito && <span className="pilula pilula-ok">Em uso desde {d(e.jeitoEm)}</span>}
        {!est && !e.jeito && <span className="pilula pilula-neutra">Ainda não estudado</span>}
      </div>

      {!est && !e.jeito && (
        <p className="text-texto-suave">
          A IA pode ler as conversas antigas do WhatsApp e montar um resumo de como a equipe responde: o jeito de falar, o caminho de cada assunto e as respostas de sempre.
          Você lê, corrige e aprova. Só depois disso ela passa a usar.
        </p>
      )}

      {est?.estado === "lendo" && (
        <p className="text-texto-suave">
          Lendo {milhar(est.trocas)} trocas de pergunta e resposta, de {milhar(est.conversas)} conversas ({d(est.de)} a {d(est.ate)}). A leitura anda sozinha a cada 5 minutos;
          a proposta aparece aqui quando terminar. Pode sair desta tela.
          {est.erro ? <span className="mt-1 block text-urgente-texto">Última tentativa: {semPonto(est.erro)}. Ela tenta de novo sozinha.</span> : null}
        </p>
      )}

      {est?.estado === "erro" && (
        <p className="text-urgente-texto">{est.erro ? `${semPonto(est.erro)}.` : "A IA não conseguiu terminar."} Dá pra estudar de novo.</p>
      )}

      {est?.estado === "pronto" && (
        <>
          <p className="text-texto-suave">
            Tirado de {milhar(est.trocas)} trocas de {milhar(est.conversas)} conversas ({d(est.de)} a {d(est.ate)}). Custou {dolar(est.custo)}.
            Leia, corrija o que estiver errado direto no texto e aprove{e.jeito ? " (substitui o texto que está em uso)" : ""}. A atendente continua em modo silencioso: nada é enviado ao cliente.
          </p>
          <label className="block">
            <span className="mb-1 block font-semibold">O que a IA propõe</span>
            <textarea value={proposta} onChange={(ev) => setProposta(ev.target.value)} rows={18} maxLength={MAX_JEITO} className="campo w-full" />
          </label>
          {est.conferir.length > 0 && (
            <div className="rounded-controle bg-superficie-suave p-3">
              <h3 className="font-semibold">Para você conferir</h3>
              <p className="mb-2 text-xs text-texto-suave">
                Preços, horários e regras que apareceram nas conversas e podem ter mudado. Eles não entram sozinhos: o que estiver certo, escreva em &quot;O que a IA sabe&quot;, nesta tela.
              </p>
              <ul className="space-y-1 text-texto-suave">{est.conferir.map((c) => <li key={c} className="flex gap-2"><span aria-hidden="true">•</span><span className="min-w-0 break-words">{c}</span></li>)}</ul>
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            <BotaoAcao aoClicar={aprovar} className="btn-principal">Aprovar e usar</BotaoAcao>
            <BotaoAcao aoClicar={excluir} className="btn-mini btn-perigo">Excluir proposta</BotaoAcao>
          </div>
        </>
      )}

      {!est && e.jeito && (
        <form action={salvarJeito} className="space-y-3">
          <label className="block">
            <span className="mb-1 block text-xs text-texto-suave">
              É o que a atendente lê sobre como a equipe responde. Pode corrigir à vontade; se apagar tudo e salvar, ela deixa de usar.
            </span>
            <textarea name="ia_jeito" defaultValue={e.jeito} rows={12} maxLength={MAX_JEITO} className="campo w-full" />
          </label>
          <Enviar className="btn-secundario min-h-11 px-4 text-sm">Salvar o texto</Enviar>
        </form>
      )}

      {(podeEstudar || est?.estado === "erro") && (
        <div className="flex flex-wrap gap-2">
          {podeEstudar && <BotaoAcao aoClicar={estudar} className={e.jeito ? "btn-mini" : "btn-secundario min-h-11 px-4 text-sm"}>{e.jeito || est ? "Estudar de novo" : "Estudar as conversas antigas"}</BotaoAcao>}
          {est?.estado === "erro" && <BotaoAcao aoClicar={excluir} className="btn-mini btn-perigo">Excluir estudo</BotaoAcao>}
        </div>
      )}
      {e.temHistorico && !e.temChave && <p className="text-urgente-texto">Falta a chave da IA neste sistema: sem ela não dá pra estudar.</p>}
    </section>
  );
}
