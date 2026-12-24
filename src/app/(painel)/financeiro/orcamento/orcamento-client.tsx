"use client";

import { Fragment, useMemo, useState, useTransition } from "react";
import { campoDinheiro, dinheiroOuZero, lerDinheiro } from "@/lib/dinheiro";
import { salvarOrcamento } from "../actions";

export type LinhaOrc = {
  id: string;
  grupo: string;
  nome: string;
  tipo: string;
  orcado: number;
  realizado: number;
};

const moeda = (n: number) =>
  n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

export function OrcamentoClient({
  mes,
  linhas,
}: {
  mes: string;
  linhas: LinhaOrc[];
}) {
  const [salvando, start] = useTransition();
  const [msg, setMsg] = useState<{ ok: boolean; texto: string } | null>(null);
  const [valores, setValores] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      linhas.map((l) => [l.id, campoDinheiro(l.orcado || null)]),
    ),
  );

  const num = dinheiroOuZero;

  const porGrupo = useMemo(() => {
    const m = new Map<string, LinhaOrc[]>();
    for (const l of linhas) {
      const arr = m.get(l.grupo) ?? [];
      arr.push(l);
      m.set(l.grupo, arr);
    }
    return m;
  }, [linhas]);

  function salvar() {
    const naoEntendi = linhas.filter((l) => (valores[l.id] ?? "").trim() && lerDinheiro(valores[l.id]) === null);
    if (naoEntendi.length) {
      setMsg({ ok: false, texto: `Não salvei. Não entendi o valor de: ${naoEntendi.map((l) => l.nome).join(", ")}.` });
      return;
    }
    start(async () => {
      const r = await salvarOrcamento(
        mes,
        linhas.map((l) => ({ categoria_id: l.id, valor: num(valores[l.id]) })),
      ).catch(() => ({ ok: false as const, mensagem: "Não consegui salvar. Confira a internet e tente de novo." }));
      if (!r.ok) { setMsg({ ok: false, texto: r.mensagem }); return; }
      setMsg({ ok: true, texto: "Orçamento salvo." });
      setTimeout(() => setMsg(null), 4000);
    });
  }

  return (
    <div>
      <div className="mb-4 flex items-center gap-3">
        <button
          onClick={salvar}
          disabled={salvando}
          className="btn-principal min-h-11 px-4 text-sm"
        >
          {salvando ? "Salvando..." : "Salvar orçamento"}
        </button>
        {msg && <span role={msg.ok ? "status" : "alert"} className={`text-sm ${msg.ok ? "text-ok-texto" : "font-semibold text-urgente-texto"}`}>{msg.texto}</span>}
      </div>

      <div className="overflow-x-auto rounded-cartao bg-painel-cartao" tabIndex={0} role="region" aria-label="Tabela (role para os lados se precisar)">
        <table className="min-w-[560px] w-full text-sm">
          <thead className="rotulo text-left">
            <tr>
              <th className="px-4 py-3">Categoria</th>
              <th className="px-4 py-3 text-right">Orçado</th>
              <th className="px-4 py-3 text-right">Realizado</th>
              <th className="px-4 py-3 text-right">Diferença</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-borda">
            {[...porGrupo.entries()].map(([grupo, ls]) => (
              <Fragment key={grupo}>
                <tr>
                  <td
                    colSpan={4}
                    className="bg-superficie-suave px-4 py-1.5 text-xs font-semibold text-texto-suave"
                  >
                    {grupo}
                  </td>
                </tr>
                {ls.map((l) => {
                  const orc = num(valores[l.id]);
                  const dif = l.realizado - orc;
                  const receita = l.tipo === "receita";
                  // receita: passar da meta é bom; despesa: passar da meta é ruim.
                  const bom = receita ? dif >= 0 : dif <= 0;
                  const temDado = orc > 0 || l.realizado > 0;
                  return (
                    <tr
                      key={l.id}
                      className={`bg-painel-cartao ${temDado ? "" : "opacity-60"}`}
                    >
                      <td className="px-4 py-1.5 text-texto">
                        {l.nome}
                      </td>
                      <td className="px-4 py-1.5 text-right">
                        <input
                          inputMode="decimal"
                          placeholder="—"
                          value={valores[l.id] ?? ""}
                          onChange={(e) =>
                            setValores((s) => ({ ...s, [l.id]: e.target.value }))
                          }
                          className="w-24 rounded-controle border border-borda-forte bg-white px-2 py-1 text-right text-sm focus:border-orange-500 dark:border-borda-forte dark:bg-zinc-950 dark:text-zinc-100"
                        />
                      </td>
                      <td className="px-4 py-1.5 text-right text-texto-suave">
                        {l.realizado > 0 ? moeda(l.realizado) : "—"}
                      </td>
                      <td
                        className={`px-4 py-1.5 text-right ${
                          !temDado || orc === 0
                            ? "text-texto-fraco"
                            : bom
                              ? "text-ok-texto"
                              : "text-urgente-texto"
                        }`}
                      >
                        {orc > 0 ? moeda(dif) : "—"}
                      </td>
                    </tr>
                  );
                })}
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
