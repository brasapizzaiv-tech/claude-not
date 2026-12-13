"use client";

import { sugestaoLembrete, sugestaoResposta, textoDoBotao, usaCupomSemCupom } from "@/lib/wpp-botao";

// O que a campanha faz quando o cliente toca no botão do modelo (0357).
// Texto null = ainda o texto sugerido (acompanha a troca do cupom).
export type ConversaBotao = { responder: boolean; resposta: string | null; lembrar: boolean; lembrete: string | null; horas: string };
export const CONVERSA_PADRAO: ConversaBotao = { responder: true, resposta: null, lembrar: true, lembrete: null, horas: "20" };

export const textoResposta = (v: ConversaBotao, cupom: string | null) => v.resposta ?? sugestaoResposta(!!cupom);
export const textoLembrete = (v: ConversaBotao, cupom: string | null) => v.lembrete ?? sugestaoLembrete(!!cupom);

const EXEMPLO_LINK = "brasarestaurante.com.br/pedir";
const balao = "whitespace-pre-wrap rounded-cartao bg-[#e7f5df] p-3 text-sm text-zinc-900 dark:bg-[#1f3a2a] dark:text-zinc-100";

export function BotaoResposta({ botoes, cupom, valor, onChange }: {
  botoes: string[]; cupom: string | null; valor: ConversaBotao; onChange: (v: ConversaBotao) => void;
}) {
  const resposta = textoResposta(valor, cupom);
  const lembrete = textoLembrete(valor, cupom);
  // Como chega no WhatsApp: *assim* vira negrito.
  const previa = (t: string) => textoDoBotao(t, { nome: "Rafael", cupom, link: EXEMPLO_LINK })
    .split(/(\*[^*\n]+\*)/g).map((p, i) => (/^\*[^*\n]+\*$/.test(p) ? <b key={i}>{p.slice(1, -1)}</b> : p));
  const horas = Math.round(Number(valor.horas));
  const horasRuim = !(horas >= 1 && horas <= 23);
  return (
    <div className="mt-4 space-y-3 rounded-cartao bg-superficie-suave p-3 text-sm">
      <div>
        <p className="font-semibold">Quando o cliente tocar em “{botoes[0]}”</p>
        <p className="text-xs text-texto-suave">
          O toque abre 24 horas de conversa com o cliente. Nesse tempo o sistema pode mandar texto livre, sem pagar outra mensagem de promoção.
          Use {"{nome}"}, {"{cupom}"} e {"{link}"}: são trocados na hora.
        </p>
      </div>

      <label className="flex min-h-11 items-center gap-2 font-medium">
        <input type="checkbox" checked={valor.responder} onChange={(e) => onChange({ ...valor, responder: e.target.checked })} className="h-4 w-4" />
        Responder na hora
      </label>
      {valor.responder && (
        <div className="grid gap-3 sm:grid-cols-2">
          <textarea aria-label="Texto da resposta na hora" value={resposta} onChange={(e) => onChange({ ...valor, resposta: e.target.value })} rows={5} maxLength={1000} className="campo w-full" />
          <div className={balao}>{previa(resposta)}</div>
        </div>
      )}
      {valor.responder && usaCupomSemCupom(resposta, cupom) && (
        <p role="status" className="rounded-controle bg-amber-500/10 px-3 py-2 text-aviso-texto dark:text-amber-400">O texto usa {"{cupom}"}, mas a campanha está sem cupom. Escolha o cupom no passo 4 ou tire o {"{cupom}"} do texto.</p>
      )}
      {valor.responder && cupom && <p className="text-xs text-texto-suave">Se o cupom {cupom} já tiver vencido ou esgotado quando o cliente tocar, ele recebe um aviso de que o cupom encerrou, com o link do cardápio.</p>}

      <label className="flex min-h-11 flex-wrap items-center gap-2 font-medium">
        <input type="checkbox" checked={valor.lembrar} onChange={(e) => onChange({ ...valor, lembrar: e.target.checked })} className="h-4 w-4" />
        Lembrar quem tocou e não pediu, depois de
        <input aria-label="Horas até o lembrete" value={valor.horas} onChange={(e) => onChange({ ...valor, horas: e.target.value.replace(/\D/g, "").slice(0, 2) })} inputMode="numeric" disabled={!valor.lembrar} className="campo w-16 text-right" />
        horas
      </label>
      {valor.lembrar && (
        <>
          {horasRuim && <p role="status" className="text-urgente-texto">Digite de 1 a 23 horas (depois de 24 horas a conversa fecha e o lembrete não sai).</p>}
          <div className="grid gap-3 sm:grid-cols-2">
            <textarea aria-label="Texto do lembrete" value={lembrete} onChange={(e) => onChange({ ...valor, lembrete: e.target.value })} rows={4} maxLength={1000} className="campo w-full" />
            <div className={balao}>{previa(lembrete)}</div>
          </div>
          {usaCupomSemCupom(lembrete, cupom) && (
            <p role="status" className="rounded-controle bg-amber-500/10 px-3 py-2 text-aviso-texto dark:text-amber-400">O lembrete usa {"{cupom}"}, mas a campanha está sem cupom.</p>
          )}
          <p className="text-xs text-texto-suave">Um lembrete só por pessoa, dentro do horário dos automáticos (Modelos e limites). Não vai pra quem já pediu, pra quem respondeu SAIR, nem se o cupom já venceu.</p>
        </>
      )}
    </div>
  );
}
