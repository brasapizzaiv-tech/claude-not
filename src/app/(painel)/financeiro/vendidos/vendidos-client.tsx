"use client";

import { useMemo, useState } from "react";
import { Barra } from "@/components/financeiro-pecas";
import { Icone } from "@/components/icone";
import { fracao, porcento } from "@/lib/financeiro-tela";
import { moedaBR } from "@/lib/format";
import { ROTULO, type Agrupar } from "./rotulos";

export type Linha = { nome: string; categoria: string; qtd: number; valor: number; pagos: number };
type Ordem = "valor" | "qtd" | "nome";
const semAcento = (t: string) => t.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");

/** As primeiras linhas de uma lista, com um botão para ver o resto. */
export function ListaCurta({ itens, ate = 5 }: { itens: { nome: string; sobre: string; valor: string }[]; ate?: number }) {
  const [tudo, setTudo] = useState(false);
  return (
    <>
      <ul>
        {(tudo ? itens : itens.slice(0, ate)).map((i, k) => (
          <li key={k} className="flex min-h-[56px] items-center justify-between gap-3 border-t border-borda px-5 py-2">
            <span className="min-w-0"><b className="block text-[15px] font-semibold text-texto [overflow-wrap:anywhere]">{i.nome}</b><span className="block text-[13.5px] text-texto-suave [overflow-wrap:anywhere]">{i.sobre}</span></span>
            <b className="shrink-0 font-numero text-[15px] font-semibold text-texto">{i.valor}</b>
          </li>
        ))}
      </ul>
      {itens.length > ate && <div className="border-t border-borda px-5 py-3"><button type="button" aria-expanded={tudo} onClick={() => setTudo(!tudo)} className="btn-mini">{tudo ? "Mostrar menos" : `Ver os ${itens.length}`}</button></div>}
    </>
  );
}

export function VendidosClient({ linhas, total, agrupar, periodo }: { linhas: Linha[]; total: number; agrupar: Agrupar; periodo: string }) {
  const [busca, setBusca] = useState("");
  const [ordem, setOrdem] = useState<Ordem>("valor");
  const [desc, setDesc] = useState(true);
  const comCategoria = agrupar === "produto", rotulo = ROTULO[agrupar];
  const GRADE = `grid items-center gap-x-4 gap-y-0.5 grid-cols-[minmax(0,1fr)_auto] ${comCategoria ? "@[720px]:grid-cols-[minmax(0,1.3fr)_minmax(0,.7fr)_100px_130px_minmax(0,.7fr)]" : "@[720px]:grid-cols-[minmax(0,1.3fr)_100px_130px_minmax(0,.7fr)]"}`;

  const lista = useMemo(() => {
    const q = semAcento(busca.trim());
    return linhas.filter((l) => !q || semAcento(`${l.nome} ${l.categoria}`).includes(q)).sort((a, b) => {
      const d = ordem === "nome" ? a.nome.localeCompare(b.nome, "pt-BR") : ordem === "qtd" ? a.qtd - b.qtd : a.valor - b.valor;
      return desc ? -d : d;
    });
  }, [linhas, busca, ordem, desc]);

  function baixar() {
    const num = (n: number, casas?: number) => (casas === undefined ? String(n) : n.toFixed(casas)).replace(".", ",");
    const corpo = lista.map((l) => [l.nome, ...(comCategoria ? [l.categoria] : []), num(l.qtd), num(l.valor, 2), total > 0 ? `${num((l.valor / total) * 100, 1)}%` : "", num(l.pagos, 2)]);
    const csv = "\ufeff" + [[rotulo, ...(comCategoria ? ["Categoria"] : []), "Quantidade", "Valor total", "% do total", "Pago"], ...corpo].map((r, i) => (i ? r.map((v) => `"${v.replace(/"/g, '""')}"`) : r).join(";")).join("\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    a.download = `produtos-vendidos-${periodo.replace(/ /g, "")}.csv`;
    a.click();
  }
  const cabeca = (k: Ordem, nome: string, cls = "") => (
    <span className={cls}><button type="button" aria-label={`Ordenar por ${nome.toLowerCase()}`} aria-pressed={ordem === k} onClick={() => { if (ordem === k) setDesc(!desc); else { setOrdem(k); setDesc(k !== "nome"); } }} className="inline-flex min-h-11 items-center gap-1 whitespace-nowrap uppercase hover:text-texto">{nome}<span aria-hidden className="w-3">{ordem === k ? (desc ? "↓" : "↑") : ""}</span></button></span>
  );

  return (
    <section aria-label={`Por ${rotulo.toLowerCase()}`} className="cartao @container overflow-hidden">
      <div className="flex flex-wrap items-center gap-3 p-4 pb-2">
        <input type="search" aria-label={`Buscar ${rotulo.toLowerCase()}`} value={busca} onChange={(e) => setBusca(e.target.value)} placeholder={`Buscar ${rotulo.toLowerCase()}`} className="campo min-w-0 flex-1 basis-48" />
        <button type="button" onClick={baixar} disabled={!lista.length} className="btn-mini"><Icone nome="baixar" tamanho={16} />Baixar planilha</button>
      </div>
      <div className={`${GRADE} rotulo px-4`}>
        {cabeca("nome", rotulo)}{comCategoria && <span className="@max-[720px]:hidden">Categoria</span>}
        {cabeca("qtd", "Vendidos", "text-right @max-[720px]:hidden")}{cabeca("valor", "Valor", "text-right")}<span className="text-right @max-[720px]:hidden">Do total</span>
      </div>
      {lista.length === 0 ? <p className="border-t border-borda px-5 py-10 text-center text-texto-suave">{busca.trim() ? "Nada com esse nome no período." : "Nada vendido nesse período com esses filtros."}</p> : (
        <ul>
          {lista.map((l) => {
            const parte = fracao(l.valor, total), aberto = Math.round((l.valor - l.pagos) * 100) / 100;
            return (
              <li key={l.nome} className={`${GRADE} min-h-[56px] border-t border-borda px-4 py-2`}>
                <span className="min-w-0"><b className="block text-[15.5px] font-semibold text-texto [overflow-wrap:anywhere]">{l.nome}</b>
                  <span className="block text-[13.5px] text-texto-suave @[720px]:hidden">{l.qtd.toLocaleString("pt-BR")} {l.qtd === 1 ? "vendido" : "vendidos"}{comCategoria ? `, ${l.categoria}` : ""}</span>
                  {aberto > 0 && <span className="block text-[13.5px] font-semibold text-aviso-texto">{moedaBR(aberto)} ainda em aberto</span>}</span>
                {comCategoria && <span className="text-[14.5px] text-texto-suave @max-[720px]:hidden">{l.categoria}</span>}
                <span className="text-right font-numero text-[15px] text-texto @max-[720px]:hidden">{l.qtd.toLocaleString("pt-BR")}</span>
                <b className="text-right font-numero text-[15px] font-semibold text-texto">{moedaBR(l.valor)}<span className="block text-[13.5px] font-normal text-texto-suave @[720px]:hidden">{porcento(parte)}</span></b>
                <span className="flex items-center gap-2.5 @max-[720px]:hidden"><Barra parte={parte} className="flex-1" /><span className="w-12 text-right font-numero text-[14px] text-texto">{porcento(parte)}</span></span>
              </li>
            );
          })}
          <li className={`${GRADE} min-h-[52px] border-t border-borda bg-superficie-suave px-4 py-2 text-[15px] font-bold text-texto`}>
            <span>Total{busca.trim() ? " da busca" : ""}, {lista.length} {lista.length === 1 ? "linha" : "linhas"}</span>{comCategoria && <span className="@max-[720px]:hidden" />}
            <span className="text-right font-numero @max-[720px]:hidden">{(Math.round(lista.reduce((s, l) => s + l.qtd, 0) * 1000) / 1000).toLocaleString("pt-BR")}</span>
            <span className="text-right font-numero">{moedaBR(lista.reduce((s, l) => s + l.valor, 0))}</span><span className="@max-[720px]:hidden" />
          </li>
        </ul>
      )}
    </section>
  );
}
