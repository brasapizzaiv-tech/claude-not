"use client";

// Coluna do meio do caixa: o que a comanda consumiu, linha por linha, com o que
// dá pra fazer em cada uma, e embaixo consumo, serviço, dividir, desconto e cliente.
import { useState } from "react";
import { Icone } from "@/components/icone";
import { BotaoAcao } from "@/components/enviar";
import { Chave } from "@/components/chave";
import { haQuanto } from "@/lib/caixa-novo";
import { juntarIguais, nomeSemObs } from "@/lib/itens-iguais";
import { JuntarComandas } from "../juntar-comandas";
import type { ContaDoCaixa, Linha } from "../usar-conta";

const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const qtdTexto = (n: number) => n.toLocaleString("pt-BR", { maximumFractionDigits: 3 });

export type JanelaDoCaixa = "dividir" | "desconto" | "cliente" | "produto" | null;

export function Consumo({ conta, servPercent, agora, parado, motivoParado, travado, juntando, aoJuntar, aoTirarComanda, abrirJanela, temDesconto, aoVoltar, aoPagar, aoJuntadas }: {
  conta: ContaDoCaixa;
  servPercent: number;
  agora: number;
  /** Pinpad esperando, pagamento lançado ou venda gravando: a conta não muda. */
  parado: boolean;
  motivoParado: string;
  /** Cobrança em andamento: nem desconto nem cliente mudam. */
  travado: boolean;
  juntando: boolean;
  aoJuntar: () => void;
  aoTirarComanda: (id: string) => void;
  abrirJanela: (j: JanelaDoCaixa) => void;
  temDesconto: boolean;
  aoVoltar: () => void;
  aoPagar: () => void;
  aoJuntadas: (id: string, numero: number, valor: number) => void;
}) {
  const { selComandas, linhas, linhasCarrinho, carrinho, setCarrinho, soEscolhidos, setSoEscolhidos, extras, tirarExtra, parte, setParte } = conta;
  const [aberto, setAberto] = useState<string | null>(null); // linha com o "⋯" aberto
  const varias = selComandas.length > 1;
  const uma = selComandas[0];
  const grupos = juntarIguais(linhas);
  const dica = parado ? motivoParado : undefined;

  if (!uma) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-3 py-10 text-center">
        {conta.msg && <p role="status" className="rounded-controle bg-destaque px-4 py-2 text-sm text-texto">{conta.msg}</p>}
        <span className="flex size-14 items-center justify-center rounded-full bg-superficie-suave text-texto-suave"><Icone nome="cupom" tamanho={26} /></span>
        <p className="font-numero text-lg font-bold text-texto">Escolha uma comanda</p>
        <p className="max-w-xs text-sm text-texto-suave">Toque na lista, digite o número ou passe o leitor no QR do cupom.</p>
      </div>
    );
  }

  function alternar(ls: Linha[]) {
    const tem = ls.every((l) => carrinho.has(l.key));
    setCarrinho((s) => { const n = new Set(s); for (const l of ls) { if (tem) n.delete(l.key); else n.add(l.key); } return n; });
  }
  const acoes = (l: Linha) => (
    <div className="flex flex-wrap items-center gap-2">
      <button type="button" onClick={() => conta.dividirItem(l)} disabled={parado || conta.proc} title={dica} className="btn-mini"><Icone nome="dividir" tamanho={15} /> Dividir</button>
      <button type="button" onClick={() => conta.cortesiaItem(l)} disabled={parado || conta.proc} title={dica} className="btn-mini"><Icone nome="presente" tamanho={15} /> Cortesia</button>
      <button type="button" onClick={() => conta.excluirItem(l)} disabled={parado || conta.proc} title={dica} className="btn-mini btn-perigo ml-auto"><Icone nome="lixeira" tamanho={15} /> Excluir item</button>
    </div>
  );
  const consumo = parte ? conta.consumoBase : conta.baseCarrinho;

  return (
    <>
      <div className="flex shrink-0 flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="flex flex-wrap items-center gap-2 font-numero text-[22px] font-bold leading-tight tracking-apertada text-texto">
            {varias ? `${selComandas.length} comandas juntas` : `Comanda ${uma.numero}`}
            {!varias && uma.livre && <span className="pilula">buffet livre</span>}
          </h2>
          {!varias && <p className="mt-0.5 text-sm text-texto-suave">{[uma.mesa, uma.abertaEm ? `aberta ${haQuanto(uma.abertaEm, agora)}` : ""].filter(Boolean).join(" · ")}</p>}
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={aoVoltar} className="btn-mini lg:hidden"><Icone nome="voltar" tamanho={15} /> Comandas</button>
          {!varias && uma.pesada && !uma.livre && !uma.buffetPago && (
            <BotaoAcao aoClicar={() => conta.virarLivre(uma)} disabled={parado || conta.proc} title={dica ?? "Troca o valor do peso pelo buffet livre do dia"} className="btn-mini"><Icone nome="salao" tamanho={15} /> Virar livre</BotaoAcao>
          )}
          <button type="button" aria-pressed={juntando} onClick={aoJuntar} disabled={parado} title={dica} className={juntando ? "btn-grafite" : "btn-mini"}><Icone nome={juntando ? "ok" : "novo"} tamanho={15} /> {juntando ? "Pronto" : "Juntar comanda"}</button>
        </div>
      </div>

      {varias && (
        <div className="mt-3 flex shrink-0 flex-wrap items-center gap-2">
          {selComandas.map((c) => (
            <span key={c.id} className="inline-flex min-h-11 items-center gap-2 rounded-controle bg-superficie-suave pl-3 text-sm font-semibold text-texto">
              {c.numero}{c.mesa ? ` · ${c.mesa}` : ""}{c.livre ? " · livre" : ""}
              {c.pesada && !c.livre && !c.buffetPago && <BotaoAcao aoClicar={() => conta.virarLivre(c)} disabled={parado || conta.proc} className="btn-mini">Virar livre</BotaoAcao>}
              <button type="button" aria-label={`Tirar a comanda ${c.numero}`} onClick={() => aoTirarComanda(c.id)} disabled={parado} title={dica} className="btn-icone"><Icone nome="fechar" tamanho={15} /></button>
            </span>
          ))}
          {!parado && !parte && (
            <JuntarComandas ids={selComandas.map((c) => c.id)} aoJuntar={aoJuntadas} />
          )}
        </div>
      )}

      {conta.msg && <p role="status" className="mt-3 shrink-0 rounded-controle bg-destaque px-3 py-2 text-sm text-texto">{conta.msg}</p>}

      <div className="mt-3 min-h-0 flex-1 overflow-y-auto lg:-mr-2 lg:pr-2">
        {soEscolhidos && linhas.length > 0 && (
          <div className="mb-2 flex items-center justify-between gap-2 rounded-controle bg-destaque px-3 py-1.5 text-sm text-texto">
            <span>Marque os itens que esta pessoa vai pagar.</span>
            <button type="button" onClick={() => { setSoEscolhidos(false); conta.limparCarrinho(); }} disabled={parado} className="btn-mini">Pagar tudo</button>
          </div>
        )}
        {linhas.length === 0 && extras.length === 0 && <p className="py-8 text-center text-sm text-texto-suave">{varias ? "Nada a pagar nessas comandas." : "Nada a pagar nesta comanda."}</p>}
        <ul className="divide-y divide-borda">
          {grupos.map((g) => {
            const abertoAqui = aberto === g.chave;
            const temItem = g.tipo === "item";
            const marcado = g.linhas.every((l) => carrinho.has(l.key));
            const nome = g.linhas.length > 1 ? nomeSemObs(g.nome) : g.nome;
            return (
              <li key={g.chave} className={abertoAqui ? "rounded-controle bg-superficie-suave" : ""}>
                <div className="flex min-h-12 items-center gap-2 px-2 py-0.5">
                  {soEscolhidos && !parte && (
                    <input type="checkbox" aria-label={`Pagar ${nome.split("\n")[0]}`} checked={marcado} disabled={parado} onChange={() => alternar(g.linhas)} className="size-6 shrink-0 accent-[var(--marca-primaria)]" />
                  )}
                  <span className="min-w-9 shrink-0 font-numero text-sm font-bold text-texto-marca">{qtdTexto(g.qtd)}×</span>
                  <span className="min-w-0 flex-1 whitespace-pre-line break-words py-1 text-sm text-texto">
                    {nome}
                    {varias && <span className="ml-1.5 text-xs text-texto-suave">{g.comandas.length > 3 ? `${g.comandas.length} comandas` : g.comandas.map((n) => `#${n}`).join(", ")}</span>}
                    {g.linhas.some((l) => l.parcial) && <span className="ml-1.5 text-xs text-texto-suave">(falta desta linha)</span>}
                  </span>
                  <span className="shrink-0 font-numero text-sm font-semibold text-texto">{brl(g.valorSem)}</span>
                  {temItem ? (
                    <button type="button" aria-expanded={abertoAqui} aria-label={`Opções de ${nome.split("\n")[0]}`} onClick={() => setAberto(abertoAqui ? null : g.chave)} className="btn-icone !border-transparent !bg-transparent">⋯</button>
                  ) : <span className="w-11 shrink-0" />}
                </div>
                {abertoAqui && temItem && (
                  <div className="space-y-3 px-3 pb-3 pt-1">
                    {g.linhas.map((l) => (
                      <div key={l.key} className="space-y-1.5">
                        {g.linhas.length > 1 && (
                          <p className="flex items-center gap-2 text-xs text-texto-suave">
                            {soEscolhidos && !parte && <input type="checkbox" aria-label={`Pagar esta linha da comanda ${l.numero}`} checked={carrinho.has(l.key)} disabled={parado} onChange={() => alternar([l])} className="size-6 accent-[var(--marca-primaria)]" />}
                            {qtdTexto(l.qtd)}× da comanda {l.numero}{l.nome.includes("\n") ? ` · ${l.nome.split("\n").slice(1).join(" ")}` : ""}
                          </p>
                        )}
                        {acoes(l)}
                      </div>
                    ))}
                  </div>
                )}
              </li>
            );
          })}
          {extras.map((e) => (
            <li key={e.uid} className="flex min-h-12 items-center gap-2 px-2 py-0.5">
              <span className="min-w-9 shrink-0 font-numero text-sm font-bold text-texto-marca">{e.qtd}×</span>
              <span className="min-w-0 flex-1 break-words py-1 text-sm text-texto">{e.nome} <span className="pilula pilula-info ml-1">inserido agora</span></span>
              <span className="shrink-0 font-numero text-sm font-semibold text-texto">{brl(e.preco * e.qtd)}</span>
              <button type="button" aria-label={`Tirar ${e.nome}`} onClick={() => tirarExtra(e.uid)} disabled={parado} title={dica} className="btn-icone"><Icone nome="fechar" tamanho={15} /></button>
            </li>
          ))}
        </ul>
        {/* Item em dobro com número ímpar: o último copo paga inteiro. */}
        {!parte && conta.dobroImpar.map(({ m, copos }) => (
          <div key={m.id} role="status" className="mt-2 flex flex-wrap items-center gap-2 rounded-controle bg-destaque px-3 py-2 text-sm text-texto">
            <span className="min-w-0 flex-1"><b>{m.nome}: {copos} {copos === 1 ? "copo" : "copos"}.</b> O que ficou sozinho paga inteiro: lance mais 1 pra fechar o par.</span>
            <button type="button" onClick={() => conta.completarDobro(m)} disabled={parado} className="btn-mini">Lançar mais 1 ({brl(m.preco)})</button>
          </div>
        ))}
        <div className="mt-3 flex flex-wrap gap-2">
        {linhas.length > 1 && !soEscolhidos && !parte && (
          <button type="button" onClick={() => { conta.limparCarrinho(); setSoEscolhidos(true); }} disabled={parado} title={dica} className="btn-mini"><Icone nome="checklist" tamanho={15} /> Pagar só alguns itens</button>
        )}
        <button type="button" onClick={() => abrirJanela("produto")} disabled={parado} title={dica} className="flex min-h-11 flex-1 items-center justify-center gap-2 rounded-controle border-2 border-dashed border-borda-forte text-sm font-semibold text-texto hover:bg-superficie-suave disabled:opacity-45"><Icone nome="novo" tamanho={16} /> Inserir produto</button>
        </div>
      </div>

      <div className="mt-3 shrink-0 border-t border-borda pt-3">
        {conta.pagoDinheiroSel > 0.005 && (
          <p className="mb-1 flex items-center justify-between text-sm"><span className="pilula pilula-ok">Já pago antes</span><span className="font-numero font-semibold text-ok-texto">{brl(conta.pagoDinheiroSel)}</span></p>
        )}
        {parte ? (
          <div className="flex items-center gap-2 rounded-controle bg-destaque px-3 py-1.5 text-sm text-texto">
            <span className="min-w-0 flex-1">
              <b>Parte da conta{parte.pessoas ? ` (1 de ${parte.pessoas} pessoas)` : ""}</b>
              {servPercent > 0 && <span className="block text-xs text-texto-suave">{parte.comServico ? `com ${servPercent}% de serviço: ${brl(conta.servicoParte)}` : `sem os ${servPercent}% de serviço`}</span>}
            </span>
            <span className="font-numero font-bold">{brl(parte.valor)}</span>
            <button type="button" aria-label="Voltar para a conta inteira" onClick={() => setParte(null)} disabled={parado} className="btn-icone"><Icone nome="fechar" tamanho={15} /></button>
          </div>
        ) : (
          <>
            <p className="flex min-h-7 items-center justify-between text-sm text-texto-suave"><span>{soEscolhidos ? `Consumo (${linhasCarrinho.length} de ${linhas.length} linhas)` : "Consumo"}</span><span className="font-numero font-semibold text-texto">{brl(consumo)}</span></p>
            {servPercent > 0 && (
              <div className="flex items-center justify-between text-sm">
                <span className="-ml-1.5"><Chave ligado={conta.cobrarServico} rotulo={`Serviço ${servPercent}%`} titulo={dica ?? "Desligue se o cliente não quiser pagar o serviço"} disabled={parado} aoMudar={(v) => conta.setCobrarServico(v)} /></span>
                <span className={`font-numero font-semibold ${conta.cobrarServico ? "text-texto" : "text-texto-fraco line-through"}`}>{brl(conta.servicoCarrinho)}</span>
              </div>
            )}
          </>
        )}
        <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3">
          <button type="button" onClick={() => abrirJanela("dividir")} disabled={parado || linhas.length === 0} title={dica} className="btn-secundario !px-2 text-sm">Dividir a conta</button>
          <button type="button" onClick={() => abrirJanela("desconto")} disabled={travado} className="btn-secundario !px-2 text-sm">{temDesconto && <Icone nome="ok" tamanho={15} />} Desconto</button>
          <button type="button" onClick={() => abrirJanela("cliente")} disabled={travado} className="btn-secundario col-span-2 !px-1 text-sm sm:col-span-1 baixa:text-mini">
            <span className="truncate">{conta.clienteSel ? conta.clienteSel.nome : "Vincular cliente"}</span>
          </button>
        </div>
        <button type="button" onClick={aoPagar} disabled={!conta.temAlgo} className="btn-principal mt-3 w-full lg:hidden">Ir para o pagamento</button>
      </div>
    </>
  );
}
