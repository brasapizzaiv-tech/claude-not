"use client";

// Janelas do PDV: "Cliente e cashback" e "Últimas vendas".
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { avisar } from "@/components/dialogo";
import { BotaoAcao } from "@/components/enviar";
import { Icone } from "@/components/icone";
import { QuadroJanela } from "@/components/janela";
import { reimprimirTef } from "../salao/actions";
import { buscarClientesPdv, reimprimirVendaPdv, ultimasVendasPdv, type VendaDoDia } from "./actions";
import { cashbackDoCliente, type ClienteDaVenda } from "./usar-cliente";

const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const SEM_INTERNET = "Confira a internet e tente de novo.";

export function JanelaCliente({ cliente, escolher, usarCashback, aoFechar }: {
  cliente: ClienteDaVenda | null;
  escolher: (c: { id: string; nome: string } | null) => void;
  usarCashback: (sim: boolean) => void;
  aoFechar: () => void;
}) {
  const [busca, setBusca] = useState("");
  const [achados, setAchados] = useState<{ de: string; lista: Awaited<ReturnType<typeof buscarClientesPdv>>; falhou?: boolean }>({ de: "", lista: [] });
  const termo = busca.trim();
  useEffect(() => {
    if (termo.length < 2) return;
    let vale = true;
    const t = setTimeout(() => {
      buscarClientesPdv(termo).then((lista) => { if (vale) setAchados({ de: termo, lista }); }, () => { if (vale) setAchados({ de: termo, lista: [], falhou: true }); });
    }, 250);
    return () => { vale = false; clearTimeout(t); };
  }, [termo]);
  const pronto = achados.de === termo;
  const cb = cliente?.cashback;
  return (
    <QuadroJanela titulo="Cliente e cashback" onFechar={aoFechar} rodape={cliente ? <button type="button" onClick={aoFechar} className="btn-principal">Pronto</button> : undefined}>
      {cliente ? (
        <div className="rounded-controle bg-superficie-suave p-4">
          <div className="flex items-center gap-3">
            <Icone nome="pessoa" tamanho={18} />
            <span className="min-w-0 flex-1 text-base font-semibold text-texto [overflow-wrap:anywhere]">{cliente.nome}</span>
            <button type="button" onClick={() => escolher(null)} className="btn-mini">Trocar</button>
          </div>
          {cliente.situacao === "carregando" ? <p role="status" className="mt-3 text-sm text-texto-suave">Vendo o cashback…</p>
            : cliente.situacao === "falhou" ? (
              <div role="alert" className="mt-3 flex flex-wrap items-center gap-2 text-sm text-urgente-texto"><span className="min-w-0 flex-1">Não deu para ver o saldo deste cliente. {SEM_INTERNET}</span><button type="button" onClick={() => escolher(cliente)} className="btn-mini">Tentar de novo</button></div>
            ) : cb === null || cb === undefined ? <p className="mt-3 text-sm text-texto-suave">O cashback está desligado no balcão.</p>
            : cb.saldo > 0 ? (
              <label className="mt-3 flex min-h-12 cursor-pointer items-center gap-3 rounded-controle bg-painel-cartao px-3 text-[15px] text-texto">
                <input type="checkbox" checked={cliente.usar} onChange={(e) => usarCashback(e.target.checked)} className="size-5 accent-[var(--marca-primaria)]" />
                <span>Usar {brl(cashbackDoCliente({ ...cliente, usar: true }))} de cashback{cb.maxResgate != null && cb.saldo > cb.maxResgate ? ` (tem ${brl(cb.saldo)}; o limite é ${brl(cb.maxResgate)} por venda)` : ""}</span>
              </label>
            ) : <p className="mt-3 text-sm text-texto-suave">Ainda não tem saldo. Ganha {String(cb.percentual).replace(".", ",")}% desta compra.</p>}
        </div>
      ) : (
        <>
          <input aria-label="Buscar cliente por nome, telefone ou CPF" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Nome, telefone ou CPF" className="campo w-full" />
          <div className="mt-2 min-h-48" aria-live="polite">
            {termo.length >= 2 && pronto && achados.lista.map((c) => (
              <button key={c.id} type="button" onClick={() => escolher({ id: c.id, nome: c.nome })} className="flex min-h-12 w-full items-center gap-3 rounded-controle px-3 text-left text-[15px] hover:bg-superficie-suave">
                <span className="min-w-0 flex-1 truncate font-semibold text-texto">{c.nome}</span>
                <span className="text-sm text-texto-suave">{c.telefone || c.cpf_cnpj}</span>
              </button>
            ))}
            {(termo.length < 2 || !pronto || achados.lista.length === 0) && (
              <p className="py-10 text-center text-sm text-texto-suave">{termo.length < 2 ? "Digite ao menos 2 letras. O cliente ganha e usa cashback, e pode pagar com o Saldo cliente." : !pronto ? "Buscando…" : achados.falhou ? `Não deu para buscar. ${SEM_INTERNET}` : "Nenhum cliente com esse nome, telefone ou CPF."}</p>
            )}
          </div>
        </>
      )}
    </QuadroJanela>
  );
}

export function JanelaVendas({ abreNotas, abreCaixa, aoFechar }: { abreNotas: boolean; abreCaixa: boolean; aoFechar: () => void }) {
  const [vendas, setVendas] = useState<VendaDoDia[] | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [recado, setRecado] = useState<string | null>(null);
  const vivo = useRef(true);
  const carregar = useCallback(async () => {
    try {
      const r = await ultimasVendasPdv();
      if (!vivo.current) return;
      if (r.ok) { setVendas(r.vendas); setErro(null); } else setErro(r.mensagem);
    } catch {
      if (vivo.current) setErro(`Não deu para carregar. ${SEM_INTERNET}`);
    }
  }, []);
  useEffect(() => { vivo.current = true; const t = setTimeout(() => void carregar(), 0); return () => { vivo.current = false; clearTimeout(t); }; }, [carregar]);

  async function imprimir(oQue: () => Promise<{ ok: true } | { ok: false; mensagem: string }>, texto: string) {
    setRecado(null);
    try {
      const r = await oQue();
      if (r.ok) setRecado(texto); else void avisar("Não foi para a impressora", r.mensagem);
    } catch { void avisar("Não foi para a impressora", SEM_INTERNET); }
  }
  return (
    <QuadroJanela titulo="Últimas vendas" sobre="Balcão, hoje" largura="g" onFechar={aoFechar} rodape={abreNotas ? <Link href="/salao/notas-fiscais" className="btn-secundario">Notas fiscais</Link> : undefined}>
      {recado && <p role="status" className="mb-3 rounded-controle bg-ok-fundo px-3 py-2 text-sm font-semibold text-ok-texto">{recado}</p>}
      {erro ? (
        <div role="alert" className="flex flex-wrap items-center gap-2 rounded-controle bg-urgente-fundo px-3 py-2 text-sm text-urgente-texto"><span className="flex-1">{erro}</span><BotaoAcao aoClicar={carregar} className="btn-mini">Tentar de novo</BotaoAcao></div>
      ) : !vendas ? <p role="status" className="py-12 text-center text-sm text-texto-suave">Carregando…</p>
        : vendas.length === 0 ? <p className="py-12 text-center text-sm text-texto-suave">Nenhuma venda no balcão hoje. As vendas feitas aqui aparecem nesta lista.</p>
        : (
          <ul className="divide-y divide-borda">
            {vendas.map((v) => (
              <li key={v.comandaId} className="py-3">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <span className="font-numero text-lg font-bold text-texto">nº {v.numero}</span>
                  <span className="font-numero text-sm text-texto-suave">{v.hora}</span>
                  {v.viagem && <span className="pilula pilula-neutra">viagem</span>}
                  {v.aberta && <span className="pilula pilula-urgente">falta pagar</span>}
                  <span className="ml-auto font-numero text-lg font-bold text-texto">{brl(v.total)}</span>
                </div>
                <p className="mt-0.5 text-[15px] leading-snug text-texto">{v.itens.map((i) => `${Number.isInteger(i.qtd) ? `${i.qtd}× ` : ""}${i.descricao.split("\n")[0]}`).join(", ")}</p>
                <p className="mt-0.5 text-sm text-texto-suave">{v.aberta ? "Receber no caixa" : [v.formas.join(" + ") || "Sem caixa aberto", v.notas.length ? `nota ${v.notas.join(", ")}` : "sem nota"].join(" · ")}</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  <BotaoAcao aoClicar={() => imprimir(() => reimprimirVendaPdv(v.comandaId), `Pedido da venda nº ${v.numero} mandado para a impressora da cozinha.`)} className="btn-mini"><Icone nome="imprimir" tamanho={15} /> Pedido na cozinha</BotaoAcao>
                  {v.cartoes.map((id, i) => (
                    <BotaoAcao key={id} aoClicar={() => imprimir(() => reimprimirTef(id), `Via do cartão da venda nº ${v.numero} mandada para a impressora.`)} className="btn-mini"><Icone nome="imprimir" tamanho={15} /> Via do cartão{v.cartoes.length > 1 ? ` ${i + 1}` : ""}</BotaoAcao>
                  ))}
                  {v.aberta && abreCaixa && <Link href={`/salao/caixa?abrir=${v.comandaId}`} className="btn-mini">Receber no caixa</Link>}
                </div>
              </li>
            ))}
          </ul>
        )}
    </QuadroJanela>
  );
}
