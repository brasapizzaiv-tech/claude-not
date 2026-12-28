"use client";

// O pedido aberto na Conferência (dez/2026): o que chegou à esquerda; ao lado, as
// diferenças, a nota do fornecedor, a entrega e a observação.
import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { verPagamentoDoPedido } from "@/app/(painel)/financeiro/pago-em-dinheiro-actions";
import { avisar, confirmar } from "@/components/dialogo";
import { BotaoAcao } from "@/components/enviar";
import { gravar } from "@/components/gravar";
import { Icone } from "@/components/icone";
import { Mais, type ItemMais } from "@/components/mais";
import { PagoEmDinheiro } from "@/components/pago-em-dinheiro";
import { Etiqueta } from "@/components/pecas";
import { type ResumoDivergencias } from "@/lib/conferencia-core";
import { avisosDoItem, NOME_CURTO, numerosDaDiferenca, qtdBR } from "@/lib/conferencia-tela";
import { campoDinheiro, dinheiroOuZero } from "@/lib/dinheiro";
import { moedaBR, numeroBR } from "@/lib/format";
import { diaCurto } from "@/lib/notas-tela";
import type { SituacaoPagamento } from "@/lib/pedido-pagamento-core";
import { adicionarItemConferencia, encerrarAvisoEntrega, excluirPedido, ligarNotaConferencia, removerItemConferencia, salvarConferencia } from "../actions";
import { JanelaRemarcar } from "../remarcar";
import { JanelaItemConferencia, JanelaVeioAMais } from "./janelas";

export type ItemLinha = {
  id: string;
  nome: string;
  unidade: string;
  qtd: number;
  cotado: number | null;
  recebida: number | null;
  pago: number | null;
  /** O que a equipe contou no app. */
  equipe: number | null;
  obs: string | null;
  /** Da nota ligada, já na unidade do produto. */
  notaQtd: number | null;
  notaPreco: number | null;
};
export type NotaLigada = { id: string; numero: string | null; valor: number; emissao: string | null; semProduto: number };
export type NotaSugerida = { id: string; numero: string | null; valor: number; data_emissao: string | null };
export type Entrega = { dia: string | null; urgente: boolean; encerrado: boolean; selo: string; texto: string; aviso: string | null };
export type Digitado = { chegou: string; preco: string; obs: string };

const TITULO = "font-numero text-lg font-bold text-texto";
const GRADE = "grid items-center gap-x-3.5 gap-y-2 grid-cols-[minmax(0,1fr)_104px_44px] @[760px]:grid-cols-[minmax(0,1.5fr)_74px_104px_116px_116px_44px]";
// Item que chegou depois (atualização da tela) ainda não foi mexido: vale o que veio do pedido.
const deAgora = (m: Record<string, Digitado>, i: ItemLinha): Digitado => m[i.id] ?? { chegou: campoQtd(i.recebida ?? i.equipe ?? i.qtd), preco: campoDinheiro(i.pago ?? i.cotado), obs: i.obs ?? "" };
const campoQtd = (n: number) => String(Math.round(n * 1000) / 1000).replace(".", ",");

export function ConferirClient({ pedidoId, fornecedor, texto, conferido, observacoes, hoje, itens, produtos, nota, sugeridas, divergencias, entrega, pagamento, abreNota, cobrar }: {
  pedidoId: string;
  fornecedor: string;
  texto: string;
  conferido: boolean;
  observacoes: string;
  hoje: string;
  itens: ItemLinha[];
  produtos: { id: string; nome: string }[];
  nota: NotaLigada | null;
  sugeridas: NotaSugerida[];
  divergencias: ResumoDivergencias;
  entrega: Entrega | null;
  pagamento: SituacaoPagamento | null;
  abreNota: boolean;
  /** O botão que abre a mensagem de cobrança (montado na página). */
  cobrar: React.ReactNode;
}) {
  const router = useRouter();
  const [obs, setObs] = useState(observacoes);
  const [mudado, setMudado] = useState<Record<string, Digitado>>({});
  const [aberto, setAberto] = useState<string | null>(null);
  const [aMais, setAMais] = useState(false);
  const [remarcar, setRemarcar] = useState(false);

  const totais = useMemo(() => {
    let pedido = 0, chegou = 0;
    for (const i of itens) {
      const d = deAgora(mudado, i);
      pedido += (i.cotado ?? 0) * i.qtd;
      chegou += dinheiroOuZero(d.preco) * numeroBR(d.chegou);
    }
    return { pedido, chegou };
  }, [mudado, itens]);
  const mudar = (i: ItemLinha, parte: Partial<Digitado>) => setMudado((m) => ({ ...m, [i.id]: { ...deAgora(m, i), ...parte } }));
  const daVez = itens.find((i) => i.id === aberto) ?? null;

  const guardar = (finalizar: boolean) => salvarConferencia(pedidoId, itens.map((i) => {
    const d = deAgora(mudado, i);
    return { id: i.id, qtd_recebida: numeroBR(d.chegou), preco_recebido: d.preco.trim() ? dinheiroOuZero(d.preco) : null, obs: d.obs.trim() || null };
  }), obs, finalizar);
  const salvar = (finalizar: boolean) => gravar(() => guardar(finalizar));

  async function confirmarTudo() {
    if (!(await salvar(true))) return;
    // Pedido sem nota que parece já ter sido pago com dinheiro do cofre ou do
    // caixa (0364): fica na tela, com a pergunta no alto, em vez de voltar pra lista.
    const pago = await verPagamentoDoPedido(pedidoId).catch(() => null);
    if (pago?.estado === "livre" && pago.sugestoes.length > 0) {
      router.refresh();
      window.scrollTo({ top: 0 });
      await avisar("Conferência confirmada.", "Este pedido parece já ter sido pago em dinheiro. Veja o quadro no alto da tela.");
    } else router.push("/conferencia");
  }
  // Tirar ou pôr item grava antes o que já foi digitado, para não perder.
  async function tirar(i: ItemLinha) {
    if (!(await confirmar(`Tirar ${i.nome} deste pedido?`, { detalhe: "O item sai do pedido e da conferência. O que você digitou nos outros fica salvo.", okTexto: "Tirar" }))) return;
    if (!(await salvar(false))) return;
    if (await gravar(() => removerItemConferencia(i.id, pedidoId))) setAberto(null);
    router.refresh();
  }
  async function excluir() {
    if (!(await confirmar(`Excluir o pedido de ${fornecedor}?`, { detalhe: "Some o pedido e a conta dele no financeiro. Não dá para desfazer.", perigo: true, okTexto: "Excluir o pedido" }))) return;
    if (await gravar(() => excluirPedido(pedidoId))) router.push("/conferencia");
  }
  const ligar = async (id: string | null) => { if (await gravar(() => ligarNotaConferencia(pedidoId, id))) router.refresh(); };

  const mais: ItemMais[] = [
    ...(conferido ? [] : [{ nome: "Salvar sem confirmar", icone: "caderno" as const, dica: "Guarda o que você digitou para terminar depois", fazer: () => void salvar(false).then((r) => { if (r) { router.refresh(); void avisar("Conferência salva.", "Falta confirmar quando terminar."); } }) }]),
    { nome: "Excluir o pedido", icone: "lixeira", dica: nota ? "Desligue a nota antes" : "Some o pedido e a conta dele", fazer: () => void excluir() },
  ];
  const quadroPago = pagamento && <section aria-label="Pagamento em dinheiro" className="cartao px-5 py-4"><PagoEmDinheiro pedidoId={pedidoId} inicial={pagamento} /></section>;
  const pagoEmCima = pagamento?.estado === "livre" && pagamento.sugestoes.length > 0;

  return (
    <div className="pagina">
      <Link href="/conferencia" className="btn-mini mb-3">← Conferência</Link>
      <div className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-3">
        <div className="mr-auto min-w-0"><h1 className="titulo-pagina [overflow-wrap:anywhere]">{fornecedor}</h1><p className="text-[15px] text-texto-suave">{texto}</p></div>
        <div className="flex gap-2 max-sm:w-full">
          <Mais itens={mais} className="max-sm:order-last" />
          <BotaoAcao aoClicar={confirmarTudo} className="btn-principal max-sm:flex-1">{conferido ? "Atualizar conferência" : "Confirmar conferência"}</BotaoAcao>
        </div>
      </div>
      {pagoEmCima && <div className="mb-4">{quadroPago}</div>}

      <div className="grid items-start gap-4 min-[1200px]:grid-cols-[minmax(0,1fr)_392px]">
        <div className="grid min-w-0 gap-4">
          <section aria-labelledby="titulo-chegou" className="@container cartao min-w-0">
            <h2 id="titulo-chegou" className={`${TITULO} px-5 pb-3 pt-4`}>O que chegou</h2>
            <div aria-hidden className={`${GRADE} rotulo hidden px-5 pb-2 @[760px]:grid`}><span>Produto</span><span className="text-right">Pedido</span><span className="text-right">Chegou</span><span className="text-right">Preço cotado</span><span className="text-right">{nota ? "Preço da nota" : "Preço pago"}</span><span /></div>
            {itens.length === 0 && <p className="border-t border-borda px-5 py-6 text-center text-texto-suave">Este pedido está sem itens. Ponha o que chegou no botão aqui embaixo.</p>}
            <ul>{itens.map((i) => <Linha key={i.id} i={i} d={deAgora(mudado, i)} comNota={!!nota} aoMudar={(p) => mudar(i, p)} aoAbrir={() => setAberto(i.id)} />)}</ul>
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-borda px-5 py-4">
              <button type="button" onClick={() => setAMais(true)} className="btn-mini">Veio algo que não estava no pedido</button>
              <p className="text-[15px] text-texto">Pedido <b className="font-numero">{moedaBR(totais.pedido)}</b>, chegou <b className="font-numero">{moedaBR(totais.chegou)}</b></p>
            </div>
          </section>
          {!pagoEmCima && quadroPago}
        </div>

        <div className="grid min-w-0 gap-4">
          {entrega && (
            <section aria-labelledby="titulo-entrega" className="cartao px-5 py-4">
              <div className="flex items-center justify-between gap-3"><h2 id="titulo-entrega" className={TITULO}>Entrega</h2><Etiqueta tom={entrega.encerrado ? "neutra" : entrega.urgente ? "urgente" : "marca"}>{entrega.selo}</Etiqueta></div>
              <p className="mt-1 text-[15px] text-texto">{entrega.texto}</p>
              {entrega.aviso && <p className="mt-1 text-[15px] text-texto-suave">{entrega.aviso}</p>}
              <div className="mt-3 flex flex-wrap gap-2">
                <button type="button" onClick={() => setRemarcar(true)} className="btn-grafite">Remarcar</button>
                {!entrega.encerrado && <BotaoAcao aoClicar={async () => { if (await gravar(() => encerrarAvisoEntrega(pedidoId))) router.refresh(); }} title="Não vem mais, ou já foi resolvido" className="btn-mini">Encerrar o aviso</BotaoAcao>}
              </div>
            </section>
          )}
          {divergencias.n > 0 && (
            <section aria-labelledby="titulo-diferencas" className="cartao px-5 py-4">
              <div className="flex items-center justify-between gap-3"><h2 id="titulo-diferencas" className={TITULO}>{divergencias.n === 1 ? "Uma diferença" : `${divergencias.n} diferenças`}</h2>{divergencias.valor_a_mais > 0 && <Etiqueta tom="urgente">{moedaBR(divergencias.valor_a_mais)} a mais</Etiqueta>}</div>
              <ul className="mt-1">
                {divergencias.itens.map((d, i) => (
                  <li key={i} className="flex items-start justify-between gap-4 border-t border-borda py-2.5 first:border-t-0">
                    <span className="min-w-0 text-[15px] text-texto [overflow-wrap:anywhere]">{d.produto}, {NOME_CURTO[d.tipo]}<span className="block text-[13.5px] text-texto-suave">{numerosDaDiferenca(d)}</span></span>
                    {!!d.valor && <span className={`shrink-0 font-numero text-[15px] font-semibold ${d.valor > 0 ? "text-urgente-texto" : "text-ok-texto"}`}>{moedaBR(Math.abs(d.valor))}{d.valor < 0 ? " a menos" : ""}</span>}
                  </li>
                ))}
              </ul>
              {!divergencias.tem_conferencia && <p className="mt-1 text-[13.5px] text-texto-suave">Ainda sem contagem: as diferenças de quantidade aparecem quando a equipe contar no app ou você confirmar aqui.</p>}
              {Object.keys(mudado).length > 0 && <p className="mt-1 text-[13.5px] text-texto-suave">Vale o que está salvo. Confirme para refazer a conta com o que você digitou agora.</p>}
              {cobrar}
            </section>
          )}
          <NotaDoFornecedor nota={nota} sugeridas={sugeridas} total={totais.pedido} hoje={hoje} abreNota={abreNota} aoLigar={ligar} />
          <section className="cartao px-5 py-4">
            <label className="block"><span className={`${TITULO} mb-3 block`}>Observação do pedido</span><textarea rows={3} value={obs} onChange={(e) => setObs(e.target.value)} placeholder="Ex.: prometeram repor na próxima" className="campo w-full" /></label>
          </section>
        </div>
      </div>

      {daVez && <JanelaItemConferencia item={daVez} digitado={deAgora(mudado, daVez)} comNota={!!nota} aoMudar={(p) => mudar(daVez, p)} aoTirar={() => tirar(daVez)} onFechar={() => setAberto(null)} />}
      {aMais && (
        <JanelaVeioAMais produtos={produtos} onFechar={() => setAMais(false)} aoPor={async (produto, qtd) => {
          const antes = await guardar(false);
          return antes.ok ? adicionarItemConferencia(pedidoId, produto, qtd) : antes;
        }} aoSalvar={() => { setAMais(false); router.refresh(); }} />
      )}
      {remarcar && <JanelaRemarcar id={pedidoId} fornecedor={fornecedor} hoje={hoje} dia={entrega?.dia} onFechar={() => setRemarcar(false)} />}
    </div>
  );
}

function Linha({ i, d, comNota, aoMudar, aoAbrir }: { i: ItemLinha; d: Digitado; comNota: boolean; aoMudar: (p: Partial<Digitado>) => void; aoAbrir: () => void }) {
  const chegou = numeroBR(d.chegou), diferente = chegou !== i.qtd;
  const avisos = avisosDoItem({ qtd: i.qtd, chegou, cotado: i.cotado, notaQtd: i.notaQtd, notaPreco: i.notaPreco, unidade: i.unidade, equipe: i.equipe });
  const notaAcima = i.notaPreco !== null && i.cotado !== null && i.notaPreco > i.cotado + 0.004;
  return (
    <li className={`${GRADE} min-h-[60px] border-t border-borda px-5 py-2.5`}>
      <span className="min-w-0">
        <span className="block text-[15.5px] font-semibold text-texto [overflow-wrap:anywhere]">{i.nome}</span>
        {avisos.map((a) => <span key={a.texto} className={`block text-[13.5px] ${a.ruim ? "font-semibold text-urgente-texto" : "text-texto-suave"}`}>{a.texto}</span>)}
        {d.obs.trim() && <span className="block text-[13.5px] text-texto-suave">{d.obs}</span>}
      </span>
      <span className="col-start-1 text-[13.5px] text-texto-suave @[760px]:col-start-auto @[760px]:text-right"><span className="@[760px]:hidden">Pedido </span><span className="font-numero text-base font-semibold text-texto">{qtdBR(i.qtd)}</span> <span className="@[760px]:block">{i.unidade}</span></span>
      <span className="col-start-2 row-start-1 @[760px]:col-start-auto @[760px]:row-start-auto"><input inputMode="decimal" aria-label={`Quanto chegou de ${i.nome}`} value={d.chegou} onChange={(e) => aoMudar({ chegou: e.target.value })} className={`campo w-full text-right font-numero ${diferente && i.qtd > 0 ? "!border-urgente-texto" : ""}`} /></span>
      <span className="col-start-1 text-[13.5px] text-texto-suave @[760px]:col-start-auto @[760px]:text-right"><span className="@[760px]:hidden">Cotado </span><span className="font-numero text-base font-semibold text-texto">{i.cotado === null ? "sem preço" : moedaBR(i.cotado)}</span></span>
      <span className="col-span-2 col-start-2 row-span-2 row-start-2 text-right text-[13.5px] text-texto-suave @[760px]:col-span-1 @[760px]:col-start-auto @[760px]:row-span-1 @[760px]:row-start-auto">
        {comNota ? (
          i.notaPreco === null ? "não está na nota" : <><span className="block @[760px]:hidden">Na nota</span><span className={`font-numero text-base font-semibold ${notaAcima ? "text-urgente-texto" : "text-texto"}`}>{moedaBR(i.notaPreco)}</span></>
        ) : (
          <label className="block"><span className="mb-1 block @[760px]:sr-only">Preço pago</span><input inputMode="decimal" aria-label={`Preço pago de ${i.nome}`} value={d.preco} onChange={(e) => aoMudar({ preco: e.target.value })} className="campo w-full text-right font-numero" /></label>
        )}
      </span>
      <button type="button" aria-label={`Mais sobre ${i.nome}`} title="Observação, preço pago, tirar o item" onClick={aoAbrir} className="btn-icone col-start-3 row-start-1 @[760px]:col-start-auto @[760px]:row-start-auto"><Icone nome="mais" tamanho={18} /></button>
    </li>
  );
}

function NotaDoFornecedor({ nota, sugeridas, total, hoje, abreNota, aoLigar }: { nota: NotaLigada | null; sugeridas: NotaSugerida[]; total: number; hoje: string; abreNota: boolean; aoLigar: (id: string | null) => Promise<void> }) {
  const dif = nota ? Math.round((nota.valor - total) * 100) / 100 : 0;
  return (
    <section aria-labelledby="titulo-nota" className="cartao px-5 py-4">
      <div className="flex items-center justify-between gap-3"><h2 id="titulo-nota" className={TITULO}>Nota do fornecedor</h2>{nota && <Etiqueta tom="ok">Ligada</Etiqueta>}</div>
      {nota ? (
        <>
          <p className="mt-1 text-[15px] text-texto"><b>Nota {nota.numero ?? "sem número"}</b>{nota.emissao ? `, de ${diaCurto(nota.emissao, hoje)}` : ""}, {moedaBR(nota.valor)}.<br />{Math.abs(dif) < 0.01 ? <span className="text-ok-texto">Bate com o pedido.</span> : <span className={dif > 0 ? "text-urgente-texto" : "text-texto-suave"}>{moedaBR(Math.abs(dif))} {dif > 0 ? "acima" : "abaixo"} do pedido.</span>}</p>
          {nota.semProduto > 0 && <p className="mt-1 text-[13.5px] text-texto-suave">{nota.semProduto === 1 ? "Um item da nota está" : `${nota.semProduto} itens da nota estão`} sem o produto escolhido: escolha na nota para comparar.</p>}
          <div className="mt-3 flex flex-wrap gap-2">
            {abreNota && <Link href={`/notas/${nota.id}`} className="btn-mini">Abrir a nota</Link>}
            <BotaoAcao className="btn-mini" aoClicar={async () => { if (await confirmar("Desligar a nota deste pedido?", { detalhe: "As notas deste fornecedor voltam a aparecer aqui, para ligar a certa.", okTexto: "Desligar" })) await aoLigar(null); }}>Desligar</BotaoAcao>
          </div>
        </>
      ) : sugeridas.length === 0 ? (
        <p className="mt-1 text-[15px] text-texto-suave">Nenhuma nota ligada. Quando a nota deste fornecedor entrar, ela aparece aqui.</p>
      ) : (
        <>
          <p className="mt-1 text-[15px] text-texto-suave">Qual é a nota deste pedido?</p>
          <ul className="mt-1">
            {sugeridas.map((n) => (
              <li key={n.id} className="flex items-center gap-3 border-t border-borda py-2.5 first:border-t-0">
                <span className="min-w-0 flex-1 text-[14.5px] text-texto"><span className="block font-semibold">Nota {n.numero ?? "sem número"}{n.data_emissao ? `, de ${diaCurto(n.data_emissao, hoje)}` : ""}</span>{moedaBR(Number(n.valor))}{Math.abs(Number(n.valor) - total) < 0.011 && <span className="text-ok-texto">, bate com o pedido</span>}</span>
                <BotaoAcao aria-label={`Ligar a nota ${n.numero ?? "sem número"}`} aoClicar={() => aoLigar(n.id)} className="btn-mini">Ligar</BotaoAcao>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
