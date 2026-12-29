"use client";

// A comparação inteira numa tabela: produtos nas linhas, fornecedores nas
// colunas, com a condição de cada um. É a vista para quem quer ver tudo junto.
import { Fragment, useState } from "react";
import { Icone } from "@/components/icone";
import { embalagemDiferente, porMedida, detalheDoPreco } from "@/lib/comparar-tela";
import { diferencaDaUltima } from "@/lib/cotacoes-tela";
import { dataBR, moedaBR } from "@/lib/format";
import { CampoQtd } from "./janela-item";
import type { Comparacao, DadosComparacao, ProdutoLinha } from "./usar-comparacao";

const FIXO = "bg-superficie-suave", CEL = "px-3 py-2 align-top";

export function TabelaInteira({ c, dados, visiveis, aoVerFoto }: { c: Comparacao; dados: DadosComparacao; visiveis: ProdutoLinha[]; aoVerFoto: (url: string) => void }) {
  const { fornecedores, produtos, ultimaCompra, travada } = dados;
  // Quem não mandou nenhum preço fica escondido (a coluna inteira seria vazia).
  const [todos, setTodos] = useState(false);
  const temPreco = new Set(produtos.flatMap((p) => Object.entries(p.precos).filter(([, x]) => x.preco != null || x.extras.length).map(([id]) => id)));
  const colunas = fornecedores.filter((f) => todos || temPreco.has(f.id) || c.gerados.has(f.id)), escondidos = fornecedores.length - colunas.length;
  const grupos = [...new Set(visiveis.map((p) => p.categoria))].map((cat) => [cat, visiveis.filter((p) => p.categoria === cat)] as const);

  return (
    <div className="cartao overflow-hidden">
      {(escondidos > 0 || todos) && (
        <div className="flex justify-end px-3 pt-3"><button type="button" onClick={() => setTodos((v) => !v)} className="btn-mini">{todos ? "Esconder quem não mandou preço" : `Mostrar ${escondidos === 1 ? "1 fornecedor" : `${escondidos} fornecedores`} sem preço`}</button></div>
      )}
      <div className="mt-2 max-h-[75dvh] overflow-auto" tabIndex={0} role="region" aria-label="Tabela de preços (role para os lados)">
        <table className="w-full min-w-[720px] text-sm">
          <thead>
            <tr className="rotulo text-left">
              <th className={`sticky left-0 top-0 z-30 px-3 py-3 ${FIXO}`}>Produto</th>
              <th className={`sticky top-0 z-20 px-3 py-3 text-right ${FIXO}`}>Quantidade</th>
              <th className={`sticky top-0 z-20 px-3 py-3 text-right ${FIXO}`}>Última compra</th>
              <th className={`sticky top-0 z-20 border-r border-borda px-3 py-3 text-right ${FIXO}`}>Vai custar</th>
              {colunas.map((f) => (
                <th key={f.id} className={`sticky top-0 z-20 min-w-[8.5rem] max-w-[12rem] px-3 py-3 text-right align-top normal-case tracking-normal ${FIXO}`}>
                  <span className="block text-sm font-semibold text-texto [overflow-wrap:anywhere]">{f.nome}</span>
                  <span className="block text-[13px] font-normal text-texto-suave">{f.respondido_em ? `Respondeu ${new Date(f.respondido_em).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}` : temPreco.has(f.id) ? "Preço lançado" : "Não respondeu"}</span>
                  {[f.prazo_entrega && `Entrega ${dataBR(f.prazo_entrega)}`, f.pedido_minimo && `Mínimo ${moedaBR(f.pedido_minimo)}`, f.condicao_pagamento].filter(Boolean).map((d) => <span key={d as string} className="block text-[13px] font-normal text-texto-suave [overflow-wrap:anywhere]">{d}</span>)}
                  {c.gerados.has(f.id) && <span className="pilula pilula-ok mt-1">Pedido feito</span>}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {grupos.map(([cat, itens]) => (
              <Fragment key={cat}>
                <tr><td colSpan={4 + colunas.length} className={`px-3 py-2 text-[14.5px] font-semibold text-texto ${FIXO}`}><span className="sticky left-3">{cat} <span className="ml-1 font-normal text-texto-suave">{itens.length === 1 ? "1 produto" : `${itens.length} produtos`}</span></span></td></tr>
                {itens.map((p) => {
                  const pid = p.produto_id, conferido = c.conf.has(pid), dividido = c.dividindo.has(pid), l = c.linhaEscolha(p), ult = ultimaCompra[pid], dif = diferencaDaUltima(l.total, l.qtd, l.ult), menor = c.menorPreco[pid], fundo = conferido ? "bg-ok-fundo" : "bg-painel-cartao";
                  const kgs = p.porTamanho ? colunas.map((f) => { const x = p.precos[f.id]; return x?.disp ? porMedida(x.preco, x.tam)?.v : undefined; }).filter((v): v is number => v != null) : [];
                  const menorKg = kgs.length >= 2 ? Math.min(...kgs) : null, mostrarKg = !!p.porTamanho && colunas.some((f) => embalagemDiferente(p.precos[f.id]?.tam ?? null));
                  return (
                    <tr key={pid} className={`border-t border-borda ${fundo}`}>
                      <td className={`sticky left-0 z-10 min-w-[14rem] ${CEL} ${fundo}`}>
                        <span className="flex items-start gap-1">
                          <button type="button" role="checkbox" aria-checked={conferido} aria-label={`${p.nome} conferido`} onClick={() => c.toggleConf(pid)} disabled={travada} className="-my-2 -ml-2 grid size-11 shrink-0 place-items-center"><span className={`grid size-[22px] place-items-center rounded-[7px] ${conferido ? "bg-ok-texto text-painel-cartao" : "border-[1.5px] border-borda-forte"}`}>{conferido && <Icone nome="ok" tamanho={15} />}</span></button>
                          <span className="pt-0.5 font-semibold text-texto [overflow-wrap:anywhere]">{p.nome} <span className="font-normal text-texto-suave">{p.unidade}</span></span>
                        </span>
                      </td>
                      <td className={`${CEL} text-right`}>
                        <CampoQtd valor={c.qtds[pid] ?? 0} aoMudar={(n) => c.setQtd(pid, n)} disabled={travada} rotulo={`Quantidade de ${p.nome}`} className="w-20" />
                        {!travada && <button type="button" onClick={() => c.toggleDividir(pid)} aria-pressed={dividido} className="btn-mini ml-auto mt-1 flex">{dividido ? "Dividido" : "Dividir"}</button>}
                      </td>
                      <td className={`${CEL} text-right`}>{ult ? <><span className="block font-numero font-semibold text-texto">{ult.preco != null ? moedaBR(ult.preco) : "–"}</span><span className="block text-[13px] text-texto-suave [overflow-wrap:anywhere]">{ult.forn}, {ult.data.slice(0, 5)}</span></> : <span className="text-texto-suave">–</span>}</td>
                      <td className={`${CEL} border-r border-borda text-right`}>{l.medio != null ? <><span className="block font-numero font-semibold text-texto">{moedaBR(l.total)}</span>{dif && <span className={`block text-[13px] ${dif.tom === "ok" ? "text-ok-texto" : dif.tom === "urgente" ? "text-urgente-texto" : "text-texto-suave"}`}>{dif.texto}</span>}</> : <span className="font-semibold text-urgente-texto">Falta escolher</span>}</td>
                      {colunas.map((f) => {
                        const x = p.precos[f.id];
                        if (!x) return <td key={f.id} className={`${CEL} text-right text-texto-suave`}>–</td>;
                        if (!x.disp || (x.preco == null && !x.extras.length)) return <td key={f.id} className={`${CEL} text-right text-aviso-texto`}>{x.disp ? "Sem preço" : "Em falta"}</td>;
                        const este = c.escolha[pid] === f.id, of = c.oferta[pid] ?? "main", detalhe = detalheDoPreco(x), acima = x.preco != null && menor ? (x.preco - menor) / menor : 0;
                        const kg = mostrarKg ? porMedida(x.preco, x.tam) : null, melhorKg = kg && menorKg != null && Math.abs(kg.v - menorKg) < 0.0001;
                        return (
                          <td key={f.id} className="px-2 py-1.5 text-right align-top">
                            {dividido ? (
                              <span className="flex items-center justify-end gap-2"><span className="text-[13px] text-texto-suave">{x.preco == null ? "–" : moedaBR(x.preco)}</span><CampoQtd valor={c.divisao[pid]?.[f.id] ?? 0} aoMudar={(n) => c.setDivQty(pid, f.id, n)} disabled={travada} rotulo={`Quantidade de ${p.nome} com ${f.nome}`} className="w-16" /></span>
                            ) : (
                              <span className="grid gap-1">
                                {x.preco != null && (
                                  <button type="button" disabled={travada} aria-pressed={este && of === "main"} onClick={() => c.escolherOferta(pid, f.id, "main")} className={`min-h-11 rounded-controle px-2.5 py-1 text-right ${este && of === "main" ? "bg-primaria text-marca-sobre-primaria" : p.melhorForn === f.id ? "text-ok-texto shadow-[inset_0_0_0_1.5px_var(--ok-texto)]" : "text-texto hover:bg-superficie-suave"}`}>
                                    <span className="block font-numero font-semibold">{moedaBR(x.preco)}</span>
                                    {kg && <span className="block text-[13px]">{moedaBR(kg.v)}/{kg.medida}{melhorKg ? `, melhor por ${kg.medida}` : ""}</span>}
                                    {acima >= 0.005 ? <span className="block text-[13px]">+{Math.round(acima * 100)}%</span> : p.melhorForn === f.id && <span className="block text-[13px]">mais barato</span>}
                                  </button>
                                )}
                                {x.extras.map((e) => (
                                  <button key={e.id} type="button" disabled={travada || e.preco == null} aria-pressed={este && of === e.id} onClick={() => c.escolherOferta(pid, f.id, e.id)} title={e.obs ?? undefined} className={`min-h-11 rounded-controle px-2.5 py-1 text-right text-[13px] ${este && of === e.id ? "bg-primaria text-marca-sobre-primaria" : "bg-superficie-suave text-texto"}`}>
                                    <span className="block [overflow-wrap:anywhere]">{e.marca || "outra marca"}</span><b className="font-numero">{e.preco == null ? "sem preço" : moedaBR(e.preco)}</b>
                                  </button>
                                ))}
                              </span>
                            )}
                            {detalhe && <span className="mt-0.5 block text-[13px] leading-tight text-texto-suave [overflow-wrap:anywhere]">{detalhe}</span>}
                            {x.foto && <button type="button" onClick={() => aoVerFoto(x.foto!)} className="btn-mini mt-1"><Icone nome="camera" tamanho={14} /> Foto</button>}
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </Fragment>
            ))}
          </tbody>
          <tfoot>
            <tr className="font-semibold text-texto">
              <td colSpan={3} className={`sticky bottom-0 left-0 z-30 px-3 py-3 ${FIXO}`}>Total escolhido</td>
              <td className={`sticky bottom-0 z-20 border-r border-borda px-3 py-3 text-right font-numero ${FIXO}`}>{moedaBR(c.totalGeral)}</td>
              {colunas.map((f) => {
                const total = c.totalPorForn[f.id] ?? 0, n = produtos.filter((p) => c.alocacaoDe(p.produto_id)[f.id]).length, abaixo = f.pedido_minimo != null && total > 0 && total < f.pedido_minimo;
                return <td key={f.id} className={`sticky bottom-0 z-20 px-3 py-3 text-right ${FIXO} ${abaixo ? "text-urgente-texto" : ""}`}><span className="font-numero">{total > 0 ? moedaBR(total) : "–"}</span>{n > 0 && <span className="block text-[13px] font-normal">{n === 1 ? "1 item" : `${n} itens`}{abaixo ? ", abaixo do mínimo" : ""}</span>}</td>;
              })}
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  );
}
