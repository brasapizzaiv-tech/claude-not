"use client";

// Quanto se gasta de cada produto por semana e para quanto tempo dá o que tem.
import { useMemo, useState } from "react";
import Link from "next/link";
import { Icone } from "@/components/icone";
import { QuadroJanela } from "@/components/janela";
import { Etiqueta, Filtro, Filtros } from "@/components/pecas";
import { daPara, filtrarConsumo, type FiltroConsumo, type LinhaConsumo } from "@/lib/contagens-tela";
import { numConsumo } from "@/lib/cotacoes-tela";
import { Grafico, Tirinha } from "./grafico";

const GRADE = "grid items-center gap-x-3.5 gap-y-1 grid-cols-[minmax(0,1fr)_auto] @[800px]:grid-cols-[minmax(0,1fr)_130px_140px_130px_190px]";
const dm = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;

export function ConsumoClient({ linhas, semanas }: { linhas: LinhaConsumo[]; semanas: string[] }) {
  const [filtro, setFiltro] = useState<FiltroConsumo>("todos"), [busca, setBusca] = useState(""), [categoria, setCategoria] = useState("");
  const [aberto, setAberto] = useState<string | null>(null), [ajuda, setAjuda] = useState(false);
  const categorias = useMemo(() => [...new Set(linhas.map((l) => l.categoria))].sort((a, b) => a.localeCompare(b, "pt-BR")), [linhas]);
  const quantos = (f: FiltroConsumo) => filtrarConsumo(linhas, f, "", "").length, lista = filtrarConsumo(linhas, filtro, busca, categoria);
  return (
    <div className="pagina">
      <div className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-3">
        <div className="mr-auto min-w-0"><h1 className="titulo-pagina">Consumo do estoque</h1><p className="mt-0.5 text-[15px] text-texto-suave">O que tinha, mais o que chegou, menos o que tem agora.</p></div>
        <button type="button" onClick={() => setAjuda(true)} className="btn-secundario max-sm:w-full">Como é feita a conta</button>
      </div>
      <div className="mb-3.5 flex flex-wrap items-center gap-2">
        <Filtros rotulo="Quais produtos" rola className="max-w-full">
          <Filtro ativo={filtro === "todos"} contador={linhas.length} aoClicar={() => setFiltro("todos")}>Todos</Filtro>
          <Filtro ativo={filtro === "acaba"} contador={quantos("acaba")} aoClicar={() => setFiltro("acaba")}>Acaba nesta semana</Filtro>
          <Filtro ativo={filtro === "conferir"} contador={quantos("conferir")} urgente={quantos("conferir") > 0} aoClicar={() => setFiltro("conferir")}>A conferir</Filtro>
        </Filtros>
        <label className="relative min-w-[200px] max-w-[330px] flex-1 max-sm:max-w-none max-sm:basis-full"><span className="sr-only">Buscar produto</span><Icone nome="buscar" tamanho={18} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-texto-suave" /><input type="search" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar produto" className="campo w-full pl-10" /></label>
        <select value={categoria} onChange={(e) => setCategoria(e.target.value)} aria-label="Categoria" className="campo max-sm:w-full"><option value="">Todas as categorias</option>{categorias.map((c) => <option key={c} value={c}>{c}</option>)}</select>
      </div>
      <div className="@container cartao p-2">
        {lista.length === 0 ? <p className="p-8 text-center text-texto-suave">{!linhas.length ? "Ainda não dá para calcular. É preciso ter pelo menos duas contagens finalizadas." : busca || categoria ? "Nenhum produto com essa busca." : filtro === "acaba" ? "Nada acaba nesta semana." : "Nenhuma nota para conferir."}</p> : (
          <>
            <div aria-hidden className={`${GRADE} rotulo hidden px-3 pb-2 pt-2 @[800px]:grid`}><span>Produto</span><span className="text-right">Gasta por semana</span><span className="text-right">Tinha na última</span><span className="text-right">Dá para</span><span>Últimas 8 semanas</span></div>
            <ul>
              {lista.map((l) => {
                const este = aberto === l.id, dura = daPara(l), nota = l.aConferir.find((a) => a.notaId)?.notaId;
                return (
                  <li key={l.id} className={este ? "rounded-controle bg-destaque shadow-[inset_0_0_0_1.5px_var(--marca-primaria)]" : "border-t border-borda first:border-t-0"}>
                    <div className={`${GRADE} relative min-h-[60px] px-3 py-2.5 ${este ? "" : "hover:bg-superficie-suave"}`}>
                      <span className="min-w-0">
                        <button type="button" aria-expanded={este} onClick={() => setAberto(este ? null : l.id)} className="block w-full text-left text-[15.5px] font-semibold text-texto [overflow-wrap:anywhere] after:absolute after:inset-0 after:rounded-controle after:content-['']">{l.nome}</button>
                        <span className="block text-[13.5px] text-texto-suave">{l.categoria}</span>
                        {l.aConferir.length > 0 && <span className="mt-1 flex flex-wrap items-center gap-2"><Etiqueta tom="urgente">Uma nota parece errada</Etiqueta>{nota && <Link href={`/notas/${nota}`} aria-label={`Abrir a nota de ${l.nome}`} className="btn-mini relative">Abrir a nota</Link>}</span>}
                      </span>
                      <span className="text-right"><b className="font-numero text-[15.5px] font-semibold text-texto">{l.media == null ? "–" : `${numConsumo(l.media)} ${l.unidade}`}</b><span className="block text-[13.5px] text-texto-suave @[800px]:hidden">{l.media == null ? "sem média ainda" : "por semana"}</span></span>
                      <span className="text-right @max-[800px]:col-start-1 @max-[800px]:text-left"><span className="font-numero text-[15.5px] text-texto @max-[800px]:font-sans @max-[800px]:text-[14px]"><span className="@[800px]:hidden">Tinha </span>{numConsumo(l.estoque)} {l.unidade}</span><span className="block text-[13.5px] text-texto-suave @max-[800px]:ml-1 @max-[800px]:inline">em {dm(l.contadoEm)}</span></span>
                      <span className={`text-right text-[15px] ${dura?.curto ? "font-bold text-urgente-texto" : "text-texto"}`}>{dura ? <><span className="sr-only">Dá para </span>{dura.texto}</> : <span className="@max-[800px]:hidden">–</span>}</span>
                      <span className="@max-[800px]:hidden"><Tirinha valores={l.semanas.slice(-8)} /></span>
                    </div>
                    {este && (
                      <div className="px-3 pb-4">
                        <div className="rounded-controle bg-painel-cartao p-4">
                          <p className="mb-2 text-[15px] font-semibold text-texto">Por semana, em {l.unidade}</p>
                          <Grafico linha={l} semanas={semanas} />
                          {l.aConferir.map((a) => <p key={`${a.semana}-${a.notaId}`} className="mt-3 flex flex-wrap items-center gap-2 text-sm text-texto-suave"><span className="min-w-0 flex-1 basis-60">Semana de {dm(a.semana)}: a nota entrou multiplicada por {numConsumo(a.fator)}, e a contagem nunca passou de {numConsumo(a.maior)} {l.unidade}. Ficou fora da média.</span>{a.notaId && <Link href={`/notas/${a.notaId}`} className="btn-mini">Abrir a nota</Link>}</p>)}
                          {l.erradas > 0 && <p className="mt-3 text-sm text-texto-suave">{l.erradas === 1 ? "1 contagem ficou" : `${l.erradas} contagens ficaram`} fora da conta porque o estoque subiu sem nota nem pedido. Pode ser produção da casa, compra no mercado sem nota ou contagem em outra unidade.</p>}
                        </div>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </div>
      {ajuda && (
        <QuadroJanela titulo="Como é feita a conta" onFechar={() => setAjuda(false)} rodape={<button type="button" onClick={() => setAjuda(false)} className="btn-principal max-sm:flex-1">Entendi</button>}>
          <ul className="grid gap-3 text-[15px] text-texto">
            <li>Entre duas contagens: o que tinha, mais o que chegou, menos o que tem agora. Isso é o que se gastou.</li>
            <li>A compra conta no dia em que chegou, pelo Chegou da equipe ou pela conferência.</li>
            <li>A média é das últimas 8 semanas. Toque num produto para ver as últimas 12, uma a uma.</li>
            <li>Fica fora da conta a contagem em que o estoque subiu sem nota nem pedido, e a nota fora de proporção (a nota em peças e a contagem em caixa, por exemplo).</li>
          </ul>
        </QuadroJanela>
      )}
    </div>
  );
}
