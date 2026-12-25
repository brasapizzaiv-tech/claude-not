"use client";

import { useState, useTransition } from "react";
import { confirmar } from "@/components/dialogo";
import { useRouter } from "next/navigation";
import { dataCurta, type Apontamento } from "@/lib/checklists-core";
import { excluirApontamentoPainel, resolverApontamentoPainel, tirarApontamentoDaTv } from "../actions";

const quando = (iso: string) => new Date(iso).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

type Aba = "tv" | "resolvidos" | "expirados";

export function ApontamentosClient({
  apontamentos, hoje, maisRepetidos,
}: {
  apontamentos: Apontamento[]; hoje: string; maisRepetidos: { texto: string; setor: string | null; n: number }[];
}) {
  const router = useRouter();
  const [proc, start] = useTransition();
  const [aba, setAba] = useState<Aba>("tv");

  const naTv = apontamentos.filter((a) => a.na_tv && !a.resolvido_em && (!a.ate || a.ate >= hoje));
  const resolvidos = apontamentos.filter((a) => a.resolvido_em);
  const expirados = apontamentos.filter((a) => !a.resolvido_em && (!a.na_tv || (a.ate && a.ate < hoje)));
  const lista = aba === "tv" ? naTv : aba === "resolvidos" ? resolvidos : expirados;

  function agir<T>(fn: () => Promise<T>) {
    start(async () => { await fn(); router.refresh(); });
  }
  const abaCls = (a: Aba) =>
    `rounded-controle px-4 py-2 text-sm font-semibold ${aba === a ? "bg-texto text-fundo" : "border border-borda-forte text-texto-suave  "}`;

  return (
    <div>
      {maisRepetidos.length > 0 && (
        <div className="mb-5 rounded-cartao border border-aviso-texto/40 bg-aviso-fundo p-4">
          <p className="text-sm font-semibold text-texto">O que mais se repete</p>
          <ul className="mt-1.5 space-y-1 text-sm">
            {maisRepetidos.map((r, i) => (
              <li key={i} className="flex items-baseline gap-2">
                <span className="w-7 text-right font-bold text-aviso-texto">{r.n}×</span>
                <span className="text-texto">{r.texto}</span>
                {r.setor && <span className="text-xs text-texto-suave">{r.setor}</span>}
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="mb-3 flex flex-wrap gap-2">
        <button onClick={() => setAba("tv")} className={abaCls("tv")}>Na TV ({naTv.length})</button>
        <button onClick={() => setAba("resolvidos")} className={abaCls("resolvidos")}>Resolvidos ({resolvidos.length})</button>
        <button onClick={() => setAba("expirados")} className={abaCls("expirados")}>Fora da TV ({expirados.length})</button>
      </div>

      {lista.length === 0 ? (
        <p className="rounded-cartao bg-painel-cartao p-10 text-center text-texto-fraco">Nada por aqui.</p>
      ) : (
        <ul className="divide-y divide-borda cartao">
          {lista.map((a) => (
            <li key={a.id} className="flex flex-wrap items-start gap-2 p-3 text-sm">
              <span className="rounded bg-superficie-suave px-1.5 py-0.5 text-mini font-bold">{a.setor_nome ?? "geral"}</span>
              <div className="min-w-0 flex-1">
                <p className="text-texto">{a.texto}</p>
                <p className="text-xs text-texto-suave">
                  do dia {dataCurta(a.data_ref)}
                  {a.item_texto ? ` · item "${a.item_texto}"` : " · avulso"}
                  {a.ate ? ` · prazo ${dataCurta(a.ate)}` : ""}
                  {a.publicado_por ? ` · publicado por ${a.publicado_por}` : ""}
                  {a.resolvido_em ? ` · resolvido ${quando(a.resolvido_em)}${a.resolvido_por ? ` por ${a.resolvido_por}` : ""}` : ""}
                </p>
              </div>
              {!a.resolvido_em && (
                <button onClick={() => agir(() => resolverApontamentoPainel(a.id))} disabled={proc} className="rounded-controle border border-ok-texto/40 px-2 py-1 text-xs font-medium text-ok-texto">✓ Resolvido</button>
              )}
              {a.resolvido_em && (
                <button onClick={() => agir(() => resolverApontamentoPainel(a.id, true))} disabled={proc} className="btn-mini">Reabrir</button>
              )}
              {a.na_tv && (
                <button onClick={() => agir(() => tirarApontamentoDaTv(a.id))} disabled={proc} className="btn-mini">Tirar da TV</button>
              )}
              <button aria-label="Fechar"
                onClick={async () => { if (await confirmar("Apagar este apontamento?")) agir(() => excluirApontamentoPainel(a.id)); }}
                disabled={proc}
                className="btn-icone btn-perigo"
              >
                ✕
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
