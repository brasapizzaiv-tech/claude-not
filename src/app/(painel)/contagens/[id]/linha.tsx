"use client";

import { memo } from "react";
import type { Referencia } from "@/lib/contagem-referencia";
import { ehConta, lerContado, perguntaDoSuspeito, type Resposta } from "@/lib/contagens-tela";
import { numConsumo } from "@/lib/cotacoes-tela";
import type { ProdutoContado } from "./contar";

export const GRADE_CONTAR = "grid items-center gap-x-3.5 gap-y-1 grid-cols-[minmax(0,1fr)_auto] @[760px]:grid-cols-[minmax(0,1fr)_150px_170px_190px]";
const n3 = (n: number) => n.toLocaleString("pt-BR", { maximumFractionDigits: 3 });

/** Enter leva ao próximo campo, como na planilha. */
function proximo(e: React.KeyboardEvent<HTMLInputElement>) {
  if (e.key !== "Enter") return;
  e.preventDefault();
  const todos = [...document.querySelectorAll<HTMLInputElement>("[data-contar]")], i = todos.indexOf(e.currentTarget);
  if (todos[i + 1]) todos[i + 1].focus(); else e.currentTarget.blur();
}

/** Uma linha da contagem. Com memo: são centenas, e só a que muda precisa redesenhar. */
export const LinhaContar = memo(function LinhaContar({ p, texto, precisa, contado, duvidoso, certo, onde, referencia: r, fixo, mexer, certoSim }: {
  p: ProdutoContado; texto: string; precisa: boolean | null; contado: boolean; duvidoso: boolean; certo: boolean; onde: string; referencia: Referencia | undefined; fixo: boolean;
  mexer: (id: string, r: Partial<Resposta>, espera?: number) => void; certoSim: (id: string) => void;
}) {
  const valor = lerContado(texto, p.unidade), naoEntendi = !!texto.trim() && valor === null, alerta = duvidoso && !certo;
  const semana = r?.consumo_semana != null && Number(r.consumo_semana) >= 0.05 ? numConsumo(Number(r.consumo_semana)) : null;
  const curto = r && !p.simNao ? [`última ${n3(r.ultima_qtd)}`, semana && `gasta ${semana} por semana`].filter(Boolean).join(", ") : "";
  return (
    <li className={`${GRADE_CONTAR} min-h-[60px] border-t border-borda px-5 py-2.5`}>
      <span className="min-w-0">
        <span className="block text-[15.5px] font-semibold text-texto [overflow-wrap:anywhere]">{p.nome}</span>
        {onde && <span className="block text-[13.5px] text-texto-suave">{onde}</span>}
        {naoEntendi && !ehConta(texto) && <span role="alert" className="block text-[13.5px] font-semibold text-urgente-texto">Não entendi esse número.</span>}
        {alerta && r && <span role="alert" className="mt-0.5 flex flex-wrap items-center gap-2 text-[13.5px] font-semibold text-urgente-texto">{perguntaDoSuspeito(r, valor ?? 0)} <button type="button" onClick={() => certoSim(p.id)} aria-label={`${p.nome}: está certo`} className="btn-mini">Está certo</button></span>}
        {duvidoso && certo && <span className="block text-[13.5px] text-texto-suave">Conferido por você</span>}
        {curto && <span className="block text-[13.5px] text-texto-suave @[760px]:hidden">{curto}</span>}
      </span>
      <Coluna valor={r && !p.simNao ? n3(r.ultima_qtd) : null} detalhe={r?.comprado ? `${p.unidade}, chegou ${n3(r.comprado)}` : p.unidade} />
      <Coluna valor={p.simNao ? null : semana} detalhe={p.unidade} />
      <span className="flex items-center justify-end gap-2">
        {p.simNao && fixo ? <b className={`text-[15.5px] font-semibold ${precisa ? "text-urgente-texto" : "text-texto"}`}>{precisa ? "Precisa comprar" : "Tem"}</b> : p.simNao ? ([[false, "Tem"], [true, "Precisa"]] as const).map(([v, nome]) => (
          <button key={nome} type="button" aria-pressed={precisa === v} aria-label={`${p.nome}: ${nome}`} onClick={() => mexer(p.id, { precisa: v }, 300)} className={precisa === v ? "btn-grafite" : "btn-mini"}>{nome}</button>
        )) : fixo ? <b className="font-numero text-[15.5px] font-semibold text-texto">{texto || "0"} <span className="font-normal text-texto-suave">{p.unidade}</span></b> : (
          <>
            {!texto && <button type="button" onClick={() => mexer(p.id, { texto: "0" }, 300)} aria-label={`${p.nome}: acabou, contei zero`} title="Contei e deu zero" className="btn-icone font-numero">0</button>}
            <input data-contar value={texto} inputMode="decimal" aria-label={`Quanto tem de ${p.nome}, em ${p.unidade}`} aria-invalid={naoEntendi || alerta || undefined}
              onChange={(e) => mexer(p.id, { texto: e.target.value })} onFocus={(e) => e.target.select()} onKeyDown={proximo}
              // Ao sair, mostra como foi lido: a conta vira o resultado, e o ponto some ("1.200" vira 1200, ou 1,2 em kg).
              onBlur={() => { if ((ehConta(texto) || texto.includes(".")) && valor !== null) mexer(p.id, { texto: String(valor).replace(".", ",") }, 300); }}
              className={`campo w-[130px] text-right font-numero font-semibold @max-[760px]:w-[104px] ${contado ? "" : "bg-destaque"} ${alerta || naoEntendi ? "!border-urgente-texto" : ""}`} />
            <span className="w-7 shrink-0 text-[13.5px] text-texto-suave @[760px]:hidden">{p.unidade}</span>
          </>
        )}
      </span>
    </li>
  );
});

function Coluna({ valor, detalhe }: { valor: string | null; detalhe: string }) {
  return <span className="text-right @max-[760px]:hidden">{valor != null && <><b className="block font-numero text-[15.5px] font-semibold text-texto">{valor}</b><span className="block text-[13.5px] text-texto-suave">{detalhe}</span></>}</span>;
}
