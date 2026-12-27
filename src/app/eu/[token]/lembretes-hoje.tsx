"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Icone } from "@/components/icone";
import { BotaoAcao } from "@/components/enviar";
import type { LembreteDoApp } from "@/lib/lembretes-server";
import { confirmarLembreteApp } from "./lembretes-actions";

const fData = (s: string) => `${s.slice(8, 10)}/${s.slice(5, 7)}`;
const fHora = (iso: string) => new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });

// Um cartão por lembrete que falta confirmar, dentro de "Para fazer agora".
export function LembretesPendentes({ token, itens }: { token: string; itens: LembreteDoApp[] }) {
  const router = useRouter();
  const [erro, setErro] = useState<{ chave: string; texto: string } | null>(null);
  return itens.map(({ lembrete: l, dia, atrasado }) => {
    const chave = `${l.id}|${dia}`;
    return (
      <div key={chave} className="cartao p-4">
        <div className="flex items-center gap-3">
          <div className="min-w-0 flex-1">
            <p className="text-base font-bold leading-snug text-texto">{l.titulo}</p>
            {l.texto && <p className="mt-0.5 whitespace-pre-wrap text-sm text-texto-suave">{l.texto}</p>}
            <p className="mt-0.5 text-sm text-texto-fraco">Lembrete · {atrasado ? `desde ${fData(dia)}` : l.hora ? `às ${l.hora}` : "hoje"}</p>
          </div>
          <BotaoAcao
            aoClicar={async () => {
              setErro(null);
              const r = await confirmarLembreteApp(token, l.id, dia).catch(() => null);
              if (r?.ok) router.refresh();
              else setErro({ chave, texto: r?.mensagem ?? "Não deu para salvar. Confira a internet e tente de novo." });
            }}
            className="btn-principal shrink-0"
          >
            {l.tipo === "tarefa" ? "Feito" : "Visto"}
          </BotaoAcao>
        </div>
        {erro?.chave === chave && <p role="alert" className="mt-2 text-sm text-urgente-texto">{erro.texto}</p>}
      </div>
    );
  });
}

// Os já confirmados de hoje ficam recolhidos, pra quem quiser reler.
export function LembretesFeitos({ itens }: { itens: LembreteDoApp[] }) {
  if (itens.length === 0) return null;
  return (
    <details className="group rounded-cartao bg-superficie-suave px-4">
      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 text-sm font-semibold text-texto-suave">
        <span className="inline-flex items-center gap-1.5"><Icone nome="certo" tamanho={16} className="text-ok-texto" /> {itens.length === 1 ? "1 lembrete confirmado hoje" : `${itens.length} lembretes confirmados hoje`}</span>
        <Icone nome="seguir" tamanho={16} className="transition group-open:rotate-90" />
      </summary>
      <ul className="space-y-2 pb-3">
        {itens.map(({ lembrete: l, dia, confirmadoEm }) => (
          <li key={`${l.id}|${dia}`} className="text-sm text-texto-suave">
            <b className="text-texto">{l.titulo}</b>
            {l.texto && <span className="block whitespace-pre-wrap">{l.texto}</span>}
            {confirmadoEm && <span className="block text-xs text-texto-fraco">{l.tipo === "tarefa" ? "feito" : "visto"} às {fHora(confirmadoEm)}</span>}
          </li>
        ))}
      </ul>
    </details>
  );
}
