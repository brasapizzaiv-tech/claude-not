"use client";

// Conferência (dez/2026): o que falta conferir primeiro; ao lado, o que foi
// cobrado a mais no mês e as entregas esperadas.
import { useState } from "react";
import Link from "next/link";
import { Etiqueta, Filtro, Filtros } from "@/components/pecas";
import { cobradoNoMes, DIAS_NA_CONFERENCIA, entregasEsperadas, filtrarPedidos, fraseDoPedido, nomeDoMes, paraConferir, seloDoPedido, type FiltroConferencia, type PedidoLinha } from "@/lib/conferencia-tela";
import { moedaBR } from "@/lib/format";
import { JanelaRemarcar } from "./remarcar";

const GRADE = "grid items-center gap-x-3.5 gap-y-1.5 grid-cols-[minmax(0,1fr)_auto] @[760px]:grid-cols-[minmax(0,1.6fr)_116px_150px_118px_108px]";
const FILTROS: [FiltroConferencia, string][] = [["conferir", "Para conferir"], ["diferenca", "Com diferença"], ["semnota", "Sem nota"], ["todos", "Todos"]];
const VAZIO: Record<FiltroConferencia, string> = {
  conferir: "Nada esperando conferência. O pedido aparece aqui quando sai de uma cotação ou em Pedido manual.",
  diferenca: "Nenhum pedido com diferença neste período.",
  semnota: "Todo pedido conferido neste período já tem a nota ligada.",
  todos: "Nenhum pedido neste período. Faça um pedido numa cotação ou toque em Pedido manual.",
};

export function ConferenciaClient({ pedidos, hoje, antigas, buscaInicial, fornecedor }: { pedidos: PedidoLinha[]; hoje: string; antigas: boolean; buscaInicial: string; fornecedor: { id: string; nome: string } | null }) {
  const [filtro, setFiltro] = useState<FiltroConferencia>(fornecedor || buscaInicial ? "todos" : "conferir");
  const [busca, setBusca] = useState(buscaInicial);
  const [remarcar, setRemarcar] = useState<PedidoLinha | null>(null);
  const lista = filtrarPedidos(pedidos, filtro, busca), mes = hoje.slice(0, 7), cobrado = cobradoNoMes(pedidos, mes), entregas = entregasEsperadas(pedidos, hoje);
  const termo = busca.trim();

  return (
    <div className="pagina">
      <div className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-3">
        <h1 className="titulo-pagina mr-auto">Conferência</h1>
        <Link href="/conferencia/novo" className="btn-principal max-sm:w-full">Pedido manual</Link>
      </div>
      {fornecedor && <p className="mb-3 flex flex-wrap items-center gap-3 text-[15px] text-texto"><span>Só os pedidos de <b>{fornecedor.nome}</b></span> <Link href="/conferencia" className="btn-mini">Ver de todos</Link></p>}
      <div className="mb-3.5 flex flex-wrap items-center gap-2">
        <Filtros rotulo="Quais pedidos" rola className="max-w-full">
          {FILTROS.map(([v, nome]) => <Filtro key={v} ativo={filtro === v} contador={v === "todos" ? undefined : filtrarPedidos(pedidos, v, "").length} aoClicar={() => setFiltro(v)}>{nome}</Filtro>)}
        </Filtros>
        <input type="search" aria-label="Buscar pelo fornecedor" placeholder="Fornecedor" value={busca} onChange={(e) => setBusca(e.target.value)} className="campo min-w-0 max-sm:w-full sm:w-80" />
      </div>

      <div className="grid items-start gap-4 min-[1200px]:grid-cols-[minmax(0,1fr)_392px]">
        <div className="@container cartao min-w-0 p-2">
          {lista.length === 0 ? (
            <p className="p-8 text-center text-texto-suave">{termo ? `Nenhum pedido de “${termo}”${filtro === "todos" ? "" : " neste filtro"}${antigas || fornecedor ? "" : ` nos últimos ${DIAS_NA_CONFERENCIA} dias`}.` : VAZIO[filtro]}</p>
          ) : (
            <>
              <div aria-hidden className={`${GRADE} rotulo hidden px-3 pb-2 pt-2 @[760px]:grid`}><span>Pedido</span><span className="text-right">Valor</span><span>Situação</span><span>Nota</span><span /></div>
              <ul>{lista.map((p) => <Linha key={p.id} p={p} hoje={hoje} aoRemarcar={() => setRemarcar(p)} />)}</ul>
            </>
          )}
          {!fornecedor && (
            <div className="flex flex-wrap items-center gap-3 border-t border-borda px-3 pb-2 pt-3 text-sm text-texto-suave">
              <span>{antigas ? "Mostrando todos os pedidos." : `Mostrando os dos últimos ${DIAS_NA_CONFERENCIA} dias.`}</span>
              {antigas ? <Link href="/conferencia" className="btn-mini">Só os recentes</Link>
                : <Link href={`/conferencia?antigas=1${termo ? `&q=${encodeURIComponent(termo)}` : ""}`} className="btn-mini">{termo ? "Procurar em todos" : "Mostrar os mais antigos"}</Link>}
            </div>
          )}
        </div>

        <div className="grid min-w-0 gap-4">
          <section aria-label="Cobrado a mais" className="cartao-foco p-5">
            <p className="text-[15px] font-semibold text-painel-foco-rotulo">Cobrado a mais em {nomeDoMes(mes, hoje)}</p>
            <p className="numero-grande mt-1 text-[32px]">{moedaBR(cobrado.total)}</p>
            <p className="text-[15px] opacity-80">{cobrado.texto}</p>
            <Link href="/conferencia/divergencias" className="btn-foco mt-4 w-full">Ver as divergências</Link>
          </section>
          {entregas.length > 0 && (
            <section aria-labelledby="titulo-entregas" className="cartao pb-1">
              <h2 id="titulo-entregas" className="px-5 pb-3 pt-4 font-numero text-lg font-bold text-texto">Entregas esperadas</h2>
              <ul>
                {entregas.map((e) => (
                  <li key={e.id} className="border-t border-borda">
                    <Link href={`/conferencia/${e.id}`} className="flex min-h-[52px] items-center justify-between gap-4 px-5 py-2.5 hover:bg-superficie-suave">
                      <span className="min-w-0 text-[15.5px] font-semibold text-texto [overflow-wrap:anywhere]">{e.fornecedor}</span>
                      <span className={`shrink-0 text-[14px] ${e.atrasada ? "font-semibold text-urgente-texto" : "text-texto-suave"}`}>{e.quando}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      </div>
      {remarcar && <JanelaRemarcar id={remarcar.id} fornecedor={remarcar.fornecedor} hoje={hoje} dia={remarcar.entrega} onFechar={() => setRemarcar(null)} />}
    </div>
  );
}

function Linha({ p, hoje, aoRemarcar }: { p: PedidoLinha; hoje: string; aoRemarcar: () => void }) {
  const selo = seloDoPedido(p), falta = paraConferir(p);
  return (
    <li className={`${GRADE} relative min-h-[60px] rounded-controle border-t border-borda px-3 py-2.5 first:border-t-0 hover:bg-superficie-suave`}>
      <span className="min-w-0">
        {/* O nome vale pela linha toda; o botão da direita fica por cima. */}
        <Link href={`/conferencia/${p.id}`} className="block text-[15.5px] font-semibold text-texto [overflow-wrap:anywhere] after:absolute after:inset-0 after:rounded-controle after:content-['']">{p.fornecedor}</Link>
        <span className="block text-[13.5px] text-texto-suave">{fraseDoPedido(p, hoje)}</span>
      </span>
      <span className="text-right font-numero text-base font-semibold text-texto">{moedaBR(p.total)}</span>
      <span className="flex flex-wrap items-center gap-x-3 gap-y-1"><Etiqueta tom={selo.tom}>{selo.texto}</Etiqueta><span className="text-sm text-texto-suave @[760px]:hidden">{nomeNota(p)}</span></span>
      <span className="hidden text-sm text-texto-suave @[760px]:block">{nomeNota(p)}</span>
      <span className="relative">
        {falta && p.naoVeio ? <button type="button" onClick={aoRemarcar} aria-label={`Remarcar a entrega de ${p.fornecedor}`} className="btn-grafite w-full">Remarcar</button>
          : <Link href={`/conferencia/${p.id}`} aria-label={`${falta ? "Conferir" : "Abrir"} o pedido de ${p.fornecedor}`} className={`${falta ? "btn-grafite" : "btn-mini"} w-full`}>{falta ? "Conferir" : "Abrir"}</Link>}
      </span>
    </li>
  );
}

const nomeNota = (p: PedidoLinha) => (p.temNota ? `Nota ${p.nota ?? "sem número"}` : "Sem nota");
