"use client";

import { useState, useTransition } from "react";
import { avisar } from "@/components/dialogo";

// A chave liga/desliga (Etapa 2 da atualização, dez/2026). Eram sete, feitas à
// mão em sete telas. O nome vem sempre escrito do lado; verde = ligado.
//
// Muda na hora e, se o servidor recusar (`{ ok: false, mensagem }`) ou a
// internet cair, volta pro que era e diz o motivo.

/** O desenho do interruptor, sem o clique. */
function Trilho({ on, grande }: { on: boolean; grande?: boolean }) {
  return (
    <span aria-hidden className={`relative inline-block shrink-0 rounded-full transition-colors ${grande ? "h-6 w-11" : "h-5 w-9"} ${on ? "bg-ok-texto" : "bg-texto-fraco"}`}>
      <span className={`absolute left-0.5 top-0.5 rounded-full bg-painel-cartao shadow-sm transition-transform ${grande ? "size-5" : "size-4"} ${on ? (grande ? "translate-x-5" : "translate-x-4") : ""}`} />
    </span>
  );
}

export function Chave({ ligado, rotulo, sobre, detalhe, titulo, disabled, largo = false, pergunta = false, aoMudar }: {
  ligado: boolean;
  rotulo: string;
  /** De quem é a chave, para o leitor de tela, quando o rótulo é só "Ligada". */
  sobre?: string;
  /** Segunda linha, explicando (só na larga). */
  detalhe?: string;
  /** Dica ao passar o mouse. */
  titulo?: string;
  disabled?: boolean;
  /** Ocupa a linha toda (telas de ajuste). Sem isso, cabe numa célula de tabela. */
  largo?: boolean;
  /** `aoMudar` faz uma pergunta antes: a chave só vira depois da resposta. */
  pergunta?: boolean;
  aoMudar: (novo: boolean) => Promise<unknown> | void;
}) {
  const [pend, start] = useTransition();
  const [otimista, setOtimista] = useState<boolean | null>(null);
  const on = otimista ?? ligado;

  function clicou() {
    const novo = !on;
    if (!pergunta) setOtimista(novo);
    // Dentro da transição: a espera dura até a tela chegar atualizada, e a chave
    // não pisca de volta no meio.
    start(async () => {
      try {
        const r = (await aoMudar(novo)) as { ok?: boolean; mensagem?: string; erro?: string } | null | undefined;
        if (r && r.ok === false) void avisar("Não deu para mudar.", r.mensagem ?? r.erro);
      } catch {
        void avisar("Não deu para mudar.", "Confira a internet e tente de novo.");
      } finally {
        setOtimista(null);
      }
    });
  }

  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={sobre ? `${sobre}: ${rotulo}` : undefined}
      title={titulo}
      disabled={pend || disabled}
      onClick={clicou}
      className={`min-h-11 items-center rounded-controle px-1.5 hover:bg-superficie-suave disabled:cursor-not-allowed ${pend ? "disabled:cursor-wait" : ""} ${largo ? "flex w-full gap-3 py-1 text-left text-sm" : "inline-flex gap-1.5 text-xs font-semibold"}`}
    >
      <Trilho on={on} grande={largo} />
      <span className="min-w-0">
        <span className={`block ${on ? "text-texto" : "text-texto-suave"} ${detalhe ? "font-semibold" : ""}`}>{rotulo}</span>
        {detalhe && <span className="block text-xs font-normal text-texto-suave">{detalhe}</span>}
      </span>
    </button>
  );
}

/** A chave dentro de um formulário: vai junto quando salva (vira "on", como uma
 *  caixinha). Também serve controlada, com `ligado` + `aoMudar`. */
export function ChaveForm({ nome, inicial, ligado, aoMudar, rotulo, detalhe }: {
  nome?: string;
  inicial?: boolean;
  ligado?: boolean;
  aoMudar?: (novo: boolean) => void;
  rotulo: string;
  detalhe?: string;
}) {
  return (
    <label className="flex min-h-14 cursor-pointer items-center justify-between gap-4 border-t border-borda py-2.5 text-sm">
      <span className="min-w-0"><span className="block font-semibold">{rotulo}</span>{detalhe && <span className="text-texto-suave">{detalhe}</span>}</span>
      <span className="relative h-6 w-11 shrink-0">
        <input
          type="checkbox"
          role="switch"
          name={nome}
          {...(ligado === undefined ? { defaultChecked: inicial } : { checked: ligado, onChange: (e: React.ChangeEvent<HTMLInputElement>) => aoMudar?.(e.target.checked) })}
          className="peer absolute inset-0 h-6 w-11 cursor-pointer appearance-none rounded-full bg-texto-fraco transition-colors checked:bg-ok-texto"
        />
        <span aria-hidden className="pointer-events-none absolute left-0.5 top-0.5 size-5 rounded-full bg-painel-cartao shadow-sm transition-transform peer-checked:translate-x-5" />
      </span>
    </label>
  );
}
