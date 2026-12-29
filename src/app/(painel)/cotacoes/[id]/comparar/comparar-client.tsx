"use client";

// Passo 3 da cotação: o preço de cada fornecedor lado a lado, do mais barato pro
// mais caro. O laranja é o escolhido. A tabela inteira continua, no outro botão.
import { useEffect, useState } from "react";
import Link from "next/link";
import { BotaoAcao } from "@/components/enviar";
import { gravar } from "@/components/gravar";
import { Icone } from "@/components/icone";
import { Janela } from "@/components/janela";
import { Mais, type ItemMais } from "@/components/mais";
import { useNomeEmpresa } from "@/components/nome-empresa";
import { Etiqueta, Filtro, Filtros } from "@/components/pecas";
import { semAcento } from "@/lib/ajudante/acoes/financeiro-core";
import { ofertasDaLinha, ofertasDoItem, textoDoPedido, type Oferta } from "@/lib/comparar-tela";
import { linkWhatsWeb } from "@/lib/conferencia-cobranca";
import { diferencaDaUltima, pctBR, type Etapas } from "@/lib/cotacoes-tela";
import { dataBR, moedaBR } from "@/lib/format";
import { novaCotacaoDosFaltantes } from "../../actions";
import { Cabecalho, type CotacaoTopo } from "../cabecalho";
import { JanelaItem, qtdTexto } from "./janela-item";
import { TabelaInteira } from "./tabela-inteira";
import { useComparacao, type Comparacao, type DadosComparacao, type ProdutoLinha } from "./usar-comparacao";

type FiltroItens = "todos" | "falta" | "subiu";
const GRADE = "grid items-center gap-x-3.5 gap-y-2 grid-cols-[minmax(0,1fr)_auto] @[720px]:grid-cols-[minmax(0,1fr)_92px_minmax(0,2.1fr)_124px]";
const CHAVE_VISTA = "cotacao-comparar-vista";

export function CompararClient({ cotacao, etapas, ...dados }: DadosComparacao & { cotacao: CotacaoTopo; etapas: Etapas }) {
  const { produtos, fornecedores, exclusivos, travada } = dados;
  const c = useComparacao(dados), { nome: empresa } = useNomeEmpresa();
  const [vista, setVista] = useState<"produto" | "tabela">("produto");
  useEffect(() => { if (localStorage.getItem(CHAVE_VISTA) === "tabela") setVista("tabela"); }, []); // eslint-disable-line react-hooks/set-state-in-effect
  const trocarVista = (v: "produto" | "tabela") => { setVista(v); localStorage.setItem(CHAVE_VISTA, v); };
  const [busca, setBusca] = useState("");
  // O filtro guarda quem estava nele na hora do toque: o item não some quando se escolhe o preço.
  const [filtro, setFiltro] = useState<{ qual: FiltroItens; ids: Set<string> | null }>({ qual: "todos", ids: null });
  const [aberto, setAberto] = useState<string | null>(null);
  const [foto, setFoto] = useState<string | null>(null);

  const falta = produtos.filter((p) => c.linhaEscolha(p).medio == null), subiu = produtos.filter((p) => (c.linhaEscolha(p).delta ?? 0) > 0.005);
  const escolher = (qual: FiltroItens) => setFiltro({ qual, ids: qual === "todos" ? null : new Set((qual === "falta" ? falta : subiu).map((p) => p.produto_id)) });
  const q = semAcento(busca), visiveis = produtos.filter((p) => (!q || semAcento(p.nome).includes(q)) && (!filtro.ids || filtro.ids.has(p.produto_id)));
  const item = produtos.find((p) => p.produto_id === aberto) ?? null;
  const ofertasFornecedor = fornecedores.filter((f) => f.promocaoTexto || f.promocaoFoto);

  // Quem entra no cartão "Por fornecedor": quem tem item escolhido, pedido direto ou pedido já feito.
  const nomeForn = new Map([...exclusivos.map((e) => [e.fornecedorId, e.fornecedorNome] as const), ...fornecedores.map((f) => [f.id, f.nome] as const)]);
  const compras = [...nomeForn].map(([id, nome]) => ({ id, nome, f: fornecedores.find((x) => x.id === id) ?? null, itens: c.escolhasDoForn(id), total: c.totalPorForn[id] ?? 0 }))
    .filter((x) => x.itens.length || c.gerados.has(x.id)).sort((a, b) => b.total - a.total || a.nome.localeCompare(b.nome, "pt-BR"));
  const nomeProduto = new Map([...produtos, ...exclusivos].map((p) => [p.produto_id, p]));
  const texto = (x: (typeof compras)[number]) => textoDoPedido(empresa, x.nome, x.itens.map((i) => ({ nome: nomeProduto.get(i.produto_id)?.nome ?? "", unidade: nomeProduto.get(i.produto_id)?.unidade ?? "", qtd: i.qtd, preco: i.preco_unit })));
  const { diferenca, pct, comHist } = c.resumo;
  const compara = !comHist ? "Sem compra anterior destes itens para comparar." : Math.abs(diferenca) < 0.005 ? "Igual à última compra." : `${moedaBR(Math.abs(diferenca))} a ${diferenca > 0 ? "mais" : "menos"} que na última compra${pct != null ? ` (${pctBR(Math.abs(pct)).replace("+", "")})` : ""}.`;

  return (
    <div className="pagina">
      <Cabecalho cotacao={cotacao} etapas={etapas} passo={2} faltaEscolher={falta.length}>
        {travada ? (
          <>
            <BotaoAcao aoClicar={() => gravar(async () => { const r = await novaCotacaoDosFaltantes(dados.cotacaoId); return { ok: false as const, mensagem: r.erro === "nada" ? "Todos os itens desta cotação já foram pedidos." : "Não deu para abrir a cotação nova. Tente de novo." }; })} className="btn-secundario max-sm:w-full">Nova cotação com os itens que faltam</BotaoAcao>
            <Link href={`/cotacoes/${cotacao.id}/pedidos`} className="btn-principal max-sm:order-first max-sm:w-full">Ver os pedidos</Link>
          </>
        ) : <BotaoAcao aoClicar={c.gerar} disabled={compras.every((x) => !x.itens.length)} className="btn-principal max-sm:w-full">Gerar pedidos</BotaoAcao>}
      </Cabecalho>
      {travada && <p className="mb-3.5 flex items-center gap-2 rounded-controle bg-ok-fundo px-4 py-3 text-[15px] text-ok-texto"><Icone nome="cadeado" tamanho={17} className="shrink-0" /> Os pedidos desta cotação já foram gerados. As escolhas daqui não mudam mais.</p>}

      {produtos.length > 0 && (
        <div className="mb-3.5 flex flex-wrap items-center gap-2">
          <Filtros rotulo="Quais itens" rola className="max-w-full">
            <Filtro ativo={filtro.qual === "todos"} contador={produtos.length} aoClicar={() => escolher("todos")}>Todos</Filtro>
            <Filtro ativo={filtro.qual === "falta"} contador={falta.length} aoClicar={() => escolher("falta")}>Falta escolher</Filtro>
            <Filtro ativo={filtro.qual === "subiu"} contador={subiu.length} aoClicar={() => escolher("subiu")}>Subiu de preço</Filtro>
          </Filtros>
          <input type="search" aria-label="Buscar produto" placeholder="Buscar produto" value={busca} onChange={(e) => setBusca(e.target.value)} className="campo min-w-0 max-sm:w-full sm:w-72" />
          <span role="group" aria-label="Como ver" className="flex gap-2 sm:ml-auto max-sm:w-full">
            {([["produto", "Por produto"], ["tabela", "Tabela inteira"]] as const).map(([v, nome]) => <button key={v} type="button" aria-pressed={vista === v} onClick={() => trocarVista(v)} className={`${vista === v ? "btn-grafite" : "btn-mini"} max-sm:flex-1`}>{nome}</button>)}
          </span>
        </div>
      )}

      <div className={vista === "tabela" ? "grid gap-4" : "grid items-start gap-4 min-[1200px]:grid-cols-[minmax(0,1fr)_392px]"}>
        <div className="min-w-0">
          {produtos.length > 0 && visiveis.length === 0 ? (
            <p className="cartao p-8 text-center text-texto-suave">{busca.trim() ? `Nenhum item com “${busca.trim()}”.` : filtro.qual === "falta" ? "Tudo escolhido." : "Nenhum item subiu de preço."} <button type="button" onClick={() => { escolher("todos"); setBusca(""); }} className="btn-mini ml-2">Ver todos</button></p>
          ) : vista === "tabela" ? <TabelaInteira c={c} dados={dados} visiveis={visiveis} aoVerFoto={setFoto} /> : produtos.length > 0 ? (
            <div className="@container cartao overflow-hidden">
              <div aria-hidden className={`${GRADE} rotulo hidden px-4 pb-2.5 pt-4 @[720px]:grid`}><span>Produto</span><span className="text-right">Última compra</span><span>Preços, do mais barato</span><span className="text-right">Vai custar</span></div>
              <ul>{visiveis.map((p) => <Linha key={p.produto_id} c={c} dados={dados} p={p} aoAbrir={() => setAberto(p.produto_id)} />)}</ul>
            </div>
          ) : <p className="cartao p-8 text-center text-texto-suave">Todos os itens desta cotação são de um fornecedor só: não têm o que comparar. Gere os pedidos direto.</p>}
          {!travada && c.salvoNoSistema && <p role="status" className={`mt-3 px-1 text-sm ${c.salvoNoSistema === "erro" ? "font-semibold text-urgente-texto" : "text-texto-suave"}`}>{c.salvoNoSistema === "salvando" ? "Salvando…" : c.salvoNoSistema === "erro" ? "Não salvou as escolhas. Confira a internet e mexa em qualquer preço para tentar de novo." : "Escolhas salvas. Abrem em qualquer computador."}</p>}
        </div>

        <div className={`grid min-w-0 items-start gap-4 ${vista === "tabela" ? "lg:grid-cols-3" : ""}`}>
          <section aria-label="Total escolhido" className="cartao-foco p-5">
            <p className="text-[15px] font-semibold text-painel-foco-rotulo">Total escolhido</p>
            <p className="numero-grande mt-1 text-[32px]">{moedaBR(c.totalGeral)}</p>
            <p className="text-[15px] opacity-80">{produtos.length - falta.length} de {produtos.length} itens. {compara}</p>
          </section>
          {compras.length > 0 && (
            <section aria-labelledby="titulo-forn" className="cartao overflow-hidden">
              <h2 id="titulo-forn" className="px-5 pb-3 pt-4 font-numero text-lg font-bold text-texto">Por fornecedor</h2>
              <ul>
                {compras.map((x) => {
                  const dif = travada ? null : c.diferencaPedido(x.id), feito = c.gerados.has(x.id), mudou = (dif?.total ?? 0) > 0, minimo = x.f?.pedido_minimo ?? null;
                  const itens: ItemMais[] = [
                    ...(!travada && (!feito || mudou) ? [{ nome: feito ? "Atualizar o pedido" : "Fazer já o pedido", icone: "rapido" as const, dica: feito ? "Deixa igual ao escolhido agora." : "Só deste. Os outros continuam abertos.", fazer: () => void c.adiantar(x.id, x.nome) }] : []),
                    ...(feito && !mudou ? [{ nome: "Mandar no WhatsApp", icone: "zap" as const, dica: "Para marcar como enviado, mande pelo passo Pedidos.", fazer: () => { window.open(linkWhatsWeb(x.f?.whatsapp, texto(x)), "_blank", "noopener"); } }] : []),
                  ];
                  return (
                    <li key={x.id} className="flex min-h-[60px] items-center gap-3 border-t border-borda px-5 py-2.5">
                      <span className="min-w-0 flex-1">
                        <span className="block text-[15px] font-semibold text-texto [overflow-wrap:anywhere]">{x.nome}</span>
                        <span className="block text-[13.5px] text-texto-suave [overflow-wrap:anywhere]">{[x.itens.length === 1 ? "1 item" : `${x.itens.length} itens`, x.f?.prazo_entrega && `entrega ${dataBR(x.f.prazo_entrega).slice(0, 5)}`, x.f?.condicao_pagamento].filter(Boolean).join(", ")}</span>
                        {minimo != null && x.total > 0 && x.total < minimo && <b className="block text-[13.5px] text-urgente-texto">Pedido mínimo: {moedaBR(minimo)}</b>}
                        {feito && <span className="mt-1 block"><Etiqueta tom={mudou ? "urgente" : "ok"}>{mudou ? "Pedido desatualizado" : "Pedido feito"}</Etiqueta></span>}
                      </span>
                      <b className="font-numero text-base font-semibold text-texto">{x.total > 0 ? moedaBR(x.total) : "Sem preço"}</b>
                      {itens.length > 0 && <Mais sobre={x.nome} itens={itens} />}
                    </li>
                  );
                })}
              </ul>
              {!travada && <p className="border-t border-borda px-5 py-3 text-sm text-texto-suave">Nos três pontos: fazer já o pedido só deste fornecedor.</p>}
            </section>
          )}
          {(ofertasFornecedor.length > 0 || exclusivos.length > 0) && (
            <div className="grid gap-4">
              {ofertasFornecedor.length > 0 && (
                <section aria-labelledby="titulo-ofertas" className="cartao px-5 pb-5 pt-4">
                  <h2 id="titulo-ofertas" className="font-numero text-lg font-bold text-texto">Ofertas dos fornecedores</h2>
                  <ul className="mt-2 grid gap-3">
                    {ofertasFornecedor.map((f) => (
                      <li key={f.id} className="flex items-center gap-3 text-[15px] text-texto">
                        {f.promocaoFoto && (
                          <button type="button" onClick={() => setFoto(f.promocaoFoto)} aria-label={`Ver a foto da oferta de ${f.nome}`} className="shrink-0">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img src={f.promocaoFoto} alt="" className="size-14 rounded-mesa object-cover" />
                          </button>
                        )}
                        <span className="min-w-0 [overflow-wrap:anywhere]"><b>{f.nome}</b>{f.promocaoTexto ? `: ${f.promocaoTexto}` : ""}</span>
                      </li>
                    ))}
                  </ul>
                </section>
              )}
              {exclusivos.length > 0 && (
                <section aria-labelledby="titulo-diretos" className="cartao px-5 pb-5 pt-4">
                  <h2 id="titulo-diretos" className="font-numero text-lg font-bold text-texto">De um fornecedor só</h2>
                  <p className="mt-1 text-sm text-texto-suave">Não entram na comparação: vão direto no pedido, sem preço.</p>
                  <ul className="mt-2 grid gap-2 text-[15px] text-texto">
                    {exclusivos.map((e) => <li key={e.produto_id} className="flex justify-between gap-3"><span className="min-w-0"><span className="block font-semibold [overflow-wrap:anywhere]">{e.nome}</span><span className="block text-[13.5px] text-texto-suave">{e.fornecedorNome}</span></span><span className="shrink-0">{qtdTexto(e.qtd)} {e.unidade}</span></li>)}
                  </ul>
                </section>
              )}
            </div>
          )}
        </div>
      </div>

      {item && <JanelaItem c={c} dados={dados} p={item} ofertas={ofertasDoItem(item, fornecedores)} aoVerFoto={setFoto} onFechar={() => setAberto(null)} />}
      {foto && (
        <Janela rotulo="Foto" fundoFecha onFechar={() => setFoto(null)} escuro="bg-black/80">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={foto} alt="Foto mandada pelo fornecedor" className="max-h-[90dvh] max-w-full rounded-controle object-contain" />
          <button type="button" className="btn-icone fixed right-4 top-4" aria-label="Fechar" onClick={() => setFoto(null)}><Icone nome="fechar" tamanho={18} /></button>
        </Janela>
      )}
    </div>
  );
}

function Linha({ c, dados, p, aoAbrir }: { c: Comparacao; dados: DadosComparacao; p: ProdutoLinha; aoAbrir: () => void }) {
  const pid = p.produto_id, { fornecedores, travada } = dados, ult = dados.ultimaCompra[pid], l = c.linhaEscolha(p), dif = diferencaDaUltima(l.total, l.qtd, l.ult), dividido = c.dividindo.has(pid);
  const ofertas = ofertasDoItem(p, fornecedores), ehEsta = (o: Oferta) => c.escolha[pid] === o.forn && (c.oferta[pid] ?? "main") === o.of;
  const mostra = ofertasDaLinha(ofertas, ofertas.find(ehEsta) ?? null), resto = ofertas.length - mostra.length, qtd = dividido ? l.qtd : c.qtds[pid] ?? 0;
  return (
    <li className={`${GRADE} border-t border-borda px-4 py-3`}>
      <span className="min-w-0">
        <span className="block text-[15.5px] font-semibold text-texto [overflow-wrap:anywhere]">{p.nome}{c.conf.has(pid) && <span className="ml-1.5 inline-block align-middle text-ok-texto" title="Conferido"><Icone nome="ok" tamanho={16} titulo="Conferido" /></span>}</span>
        <span className="mt-1 flex flex-wrap items-center gap-2">
          <button type="button" onClick={aoAbrir} aria-label={`Quantidade e preços de ${p.nome}: ${qtdTexto(qtd)} ${p.unidade}`} className="btn-mini">{qtdTexto(qtd)} {p.unidade}</button>
          <span className="text-[13.5px] text-texto-suave @[720px]:hidden">{ult?.preco != null ? `última ${moedaBR(ult.preco)}` : ""}</span>
        </span>
      </span>
      <span className="text-right font-numero font-semibold text-texto @max-[720px]:hidden" title={ult ? `${ult.forn}, ${ult.data}` : undefined}>{ult?.preco != null ? moedaBR(ult.preco) : "–"}</span>
      <span className="flex min-w-0 flex-wrap gap-[7px] @max-[720px]:col-span-2 @max-[720px]:row-start-2">
        {dividido
          ? Object.entries(c.alocacaoDe(pid)).map(([fid, n]) => <button key={fid} type="button" onClick={aoAbrir} className={PRECO + " border-transparent bg-primaria text-marca-sobre-primaria"}><b className="block font-numero text-[15px]">{qtdTexto(n)} {p.unidade}, {moedaBR(c.precoDe(p, fid).preco ?? 0)}</b><span className="block text-[13px] [overflow-wrap:anywhere]">{fornecedores.find((f) => f.id === fid)?.nome}</span></button>)
          : mostra.map((o) => {
            const este = ehEsta(o);
            return (
              <button key={o.forn + o.of} type="button" disabled={travada} aria-pressed={este} onClick={() => c.escolherOferta(pid, o.forn, o.of)} title={o.detalhe || undefined}
                className={`${PRECO} ${este ? "border-transparent bg-primaria text-marca-sobre-primaria" : `bg-painel-cartao text-texto hover:bg-superficie-suave ${o.acima < 0.005 ? "border-ok-texto" : "border-borda-forte"}`}`}>
                <b className="block font-numero text-[15px]">{moedaBR(o.preco)}</b>
                <span className="block text-[13px] leading-tight [overflow-wrap:anywhere]">{o.nome}{o.marca ? `, ${o.marca}` : ""}{o.acima >= 0.005 ? `, +${Math.round(o.acima * 100)}%` : ""}{o.porKg && <span className="block">{o.porKg}</span>}</span>
              </button>
            );
          })}
        {(resto > 0 || (dividido && !l.qtd)) && <button type="button" onClick={aoAbrir} aria-label={`Ver todos os preços de ${p.nome}`} className="btn-mini self-center">{dividido ? "Dizer quanto de cada um" : `mais ${resto}`}</button>}
        {!ofertas.length && <span className="self-center text-[14px] text-texto-suave">Ninguém mandou preço.</span>}
      </span>
      <span className="text-right @max-[720px]:col-start-2 @max-[720px]:row-start-1">
        {l.medio == null ? <b className="text-[14.5px] font-semibold text-urgente-texto">Falta escolher</b> : <><b className="block font-numero text-base font-semibold text-texto">{moedaBR(l.total)}</b>{dif && <span className={`block text-[13.5px] ${dif.tom === "ok" ? "text-ok-texto" : dif.tom === "urgente" ? "text-urgente-texto" : "text-texto-suave"}`}>{dif.texto}</span>}</>}
      </span>
    </li>
  );
}
const PRECO = "min-h-[52px] min-w-[104px] max-w-[190px] rounded-controle border-[1.5px] px-3 py-1.5 text-left disabled:cursor-default";
