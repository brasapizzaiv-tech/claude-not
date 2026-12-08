"use client";

import { Icone } from "@/components/icone";
import { avisar, perguntar } from "@/components/dialogo";
import { fmtKg, lerPesoKg } from "@/lib/peso-kg";

import Link from "next/link";
import { useMemo, useRef, useState, useTransition } from "react";
import { buscarClientesPdv, cashbackClientePdv, fiadoClientePdv, finalizarVendaPdv } from "./actions";
import { EmitirNotaCaixa } from "../salao/caixa/emitir-nota-caixa";
import { NfceAutoToggle } from "@/components/nfce-auto-toggle";
import { FORMAS_PADRAO, emiteNotaAuto, tipoDe, type FormaOpcao } from "@/lib/formas-pagamento";
import { TelaPagamento, type DadosPagamento, type RespostaReceber } from "@/components/caixa/tela-pagamento";
import type { Convenio } from "@/lib/convenios";
import { ComboModal, type CartLine, type Grupo, type Opcao } from "@/components/delivery-pedido-ui";

export type ItemMenu = { id: string; nome: string; categoria: string; preco: number; porKg?: boolean };

const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
type Feito = { numero: number; comandaId?: string; pago: boolean; forma?: string; troco?: number; semCaixa?: boolean; viagem?: boolean; cliente?: string; cashbackUsado?: number; cashbackGanho?: number; desconto?: number; /** Teve Pix, cartão ou vale: a nota sai sozinha. */ notaAuto?: boolean };

// Linha do pedido: item simples (o carrinho conta por produto) ou item com
// adicionais escolhidos (cada escolha é uma linha, como no garçom).
type LinhaCart = { key: string; item: ItemMenu; qtd: number; preco: number; descricao: string; opcaoIds?: string[]; obsEscolha?: string };

export function PdvClient({ itens, categorias, pixAtivo = false, nfce = { ligado: false, producao: false }, formas = FORMAS_PADRAO.pdv, colaboradores = [], convenios = [], complementos = { grupos: [], opcoes: [] } }: {
  itens: ItemMenu[];
  categorias: string[];
  pixAtivo?: boolean;
  nfce?: { ligado: boolean; producao: boolean };
  formas?: FormaOpcao[];
  colaboradores?: { id: string; nome: string; aberto: number }[];
  /** Convênios de empresa (o mesmo botão do caixa do salão). */
  convenios?: Convenio[];
  complementos?: { grupos: Grupo[]; opcoes: Opcao[] };
}) {
  const [proc, start] = useTransition();
  const [aba, setAba] = useState<string>("Todos");
  const [busca, setBusca] = useState("");
  const [cart, setCart] = useState<Record<string, number>>({});
  // Itens com adicionais (sabor da caipira, escolhas da marmita): uma linha por escolha.
  const [linhas, setLinhas] = useState<CartLine[]>([]);
  const [comboItem, setComboItem] = useState<ItemMenu | null>(null);
  const [obs, setObs] = useState("");
  // Observação por item (ex.: sem cebola): sai embaixo do item na cozinha.
  const [obsItem, setObsItem] = useState<Record<string, string>>({});
  // "Cobrar e finalizar" abre a tela de pagamento, a mesma do caixa do salão e
  // do delivery (08/12/2026): desconto, convênio, funcionário, várias formas,
  // pinpad, QR Pix, vale-presente, compra da equipe, saldo do cliente, cortesia.
  const [pagando, setPagando] = useState(false);
  const [local, setLocal] = useState<"aqui" | "viagem">("aqui");
  // Cliente (opcional no balcão): pro cashback e pro "Saldo cliente".
  const [cliente, setCliente] = useState<{ id: string; nome: string } | null>(null);
  const [buscaCli, setBuscaCli] = useState("");
  const [cliResultados, setCliResultados] = useState<{ id: string; nome: string; cpf_cnpj: string | null; telefone?: string | null }[]>([]);
  const [cb, setCb] = useState<{ saldo: number; percentual: number; maxResgate: number | null } | null>(null);
  const [usarCb, setUsarCb] = useState(true);
  const [fiado, setFiado] = useState<{ nome: string; saldo: number; limite: number | null } | null>(null);
  const escolherCliente = (c: { id: string; nome: string } | null) => {
    setCliente(c); setCliResultados([]); setCb(null); setUsarCb(true); setFiado(null);
    if (c) {
      cashbackClientePdv(c.id).then(setCb).catch(() => setCb(null));
      fiadoClientePdv(c.id).then(setFiado).catch(() => setFiado(null));
    }
  };
  const [feito, setFeito] = useState<Feito | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  // Trava contra mandar pra cozinha duas vezes (toque duplo).
  const finalizandoRef = useRef(false);

  const abas = ["Todos", ...categorias];
  
  const visiveis = useMemo(() => {
    const q = busca.trim().toLowerCase();
    return itens.filter((i) => (aba === "Todos" || i.categoria === aba) && (!q || i.nome.toLowerCase().includes(q)));
  }, [itens, aba, busca]);

  const itemDe = useMemo(() => new Map(itens.map((i) => [i.id, i])), [itens]);
  const gruposDe = (itemId: string) => complementos.grupos.filter((g) => g.item_id === itemId);
  const opcoesDe = (grupoId: string) => complementos.opcoes.filter((o) => o.grupo_id === grupoId);
  const cartLista: LinhaCart[] = [
    ...Object.entries(cart)
      .filter(([, q]) => q > 0)
      .map(([id, q]) => ({ key: id, item: itemDe.get(id)!, qtd: q, preco: itemDe.get(id)?.preco ?? 0, descricao: itemDe.get(id)?.nome ?? "" }))
      .filter((x) => x.item),
    ...linhas
      .filter((l) => l.qtd > 0 && "itemId" in l.payload && itemDe.has(l.payload.itemId))
      .map((l) => ({
        key: l.uid,
        item: itemDe.get((l.payload as { itemId: string }).itemId)!,
        qtd: l.qtd,
        preco: l.preco,
        descricao: l.descricao,
        opcaoIds: l.payload.kind === "combo" ? l.payload.opcaoIds : [],
        obsEscolha: l.payload.obs,
      })),
  ];
  // Linha a linha, como o servidor grava (duas pesagens não podem dar 1 centavo de diferença).
  const total = Math.round(cartLista.reduce((s, x) => s + Math.round(x.preco * x.qtd * 100) / 100, 0) * 100) / 100;
  const cartCount = cartLista.reduce((s, x) => s + (x.item.porKg ? 1 : x.qtd), 0);
  // Preço de "um" do item (é sobre ele o desconto de funcionário): no vendido
  // por kg, é a pesagem inteira.
  const precoDeUm = (x: LinhaCart) => (x.item.porKg ? Math.round(x.preco * x.qtd * 100) / 100 : x.preco);
  // Cashback que o cliente quer usar: o saldo, até o limite por venda. A tela
  // de pagamento tira do total (o servidor confere e tem a palavra final).
  const cashbackTeto = cliente && cb && usarCb && cb.saldo > 0 ? Math.min(cb.saldo, cb.maxResgate ?? Infinity) : 0;

  const setQtd = (key: string, q: number) => {
    if (linhas.some((l) => l.uid === key)) {
      setLinhas((ls) => ls.map((l) => (l.uid === key ? { ...l, qtd: q } : l)).filter((l) => l.qtd > 0));
      return;
    }
    setCart((c) => { const n = { ...c }; if (q <= 0) delete n[key]; else n[key] = q; return n; });
  };
  const add = async (id: string) => {
    // Vendido por kg (migration 0259): pede o peso; pesar de novo soma.
    const it = itemDe.get(id);
    // Com adicionais: abre a janela de escolha (a mesma do garçom).
    if (it && !it.porKg && gruposDe(id).length) { setComboItem(it); return; }
    if (it?.porKg) {
      const txt = await perguntar(`Peso — ${it.nome}`, "", { detalhe: "Em kg (ex.: 0,452) ou em gramas (452).", obrigatorio: true });
      if (txt == null) return;
      const kg = lerPesoKg(txt);
      if (!kg) { void avisar("Peso inválido. Ex.: 0,452 ou 452."); return; }
      setCart((c) => ({ ...c, [id]: Math.round(((c[id] || 0) + kg) * 1000) / 1000 }));
      return;
    }
    setCart((c) => ({ ...c, [id]: (c[id] || 0) + 1 }));
  };

  const itensParaEnviar = () =>
    cartLista.map((x) => {
      const obsJunta = [x.obsEscolha?.trim(), obsItem[x.key]?.trim()].filter(Boolean).join(" · ") || undefined;
      return x.opcaoIds
        ? { kind: "combo" as const, itemId: x.item.id, opcaoIds: x.opcaoIds, qtd: x.qtd, obs: obsJunta, preco: x.preco }
        : { kind: "item" as const, itemId: x.item.id, qtd: x.qtd, obs: obsJunta, preco: x.preco };
    });

  function limparPedido() {
    setCart({}); setLinhas([]); setObs(""); setObsItem({}); setLocal("aqui"); escolherCliente(null); setBuscaCli("");
  }
  // O que o servidor respondeu na última venda paga.
  const ultimaRef = useRef<{ numero: number; comandaId?: string; semCaixa: boolean; cashbackUsado: number; cashbackGanho: number; desconto: number } | null>(null);

  // Grava a venda paga. Confirmar (ou desfazer) o cartão é com a tela de
  // pagamento, conforme o que voltar daqui.
  async function receberVenda(dados: DadosPagamento): Promise<RespostaReceber> {
    if (cartLista.length === 0) return { ok: false, mensagem: "O pedido está vazio." };
    const r = await finalizarVendaPdv(itensParaEnviar(), obs, {
      pagamentos: dados.pagamentos.map((x) => ({ forma: x.forma, valor: x.valor, bandeira: x.bandeira, observacao: x.observacao, tef: x.tef, valeCodigo: x.valeCodigo, colaboradorId: x.colaboradorId })),
      clienteId: cliente?.id ?? null,
      cashback: dados.cashback,
      desconto: dados.desconto,
      acrescimo: dados.acrescimo,
      rotuloDesconto: dados.rotuloDesconto,
    }, local);
    if (!r.ok) {
      // O pedido já foi pra cozinha e a comanda ficou aberta pra receber no
      // caixa: limpa o pedido, senão um segundo "Finalizar" mandaria tudo de novo.
      const naCozinha = "naCozinha" in r && !!r.naCozinha;
      if (naCozinha) limparPedido();
      return { ok: false, mensagem: ("mensagem" in r && r.mensagem) || null, limpar: naCozinha };
    }
    ultimaRef.current = {
      numero: r.numero ?? 0,
      comandaId: r.comandaId,
      semCaixa: "semCaixa" in r ? !!r.semCaixa : false,
      cashbackUsado: "cashbackUsado" in r ? Number(r.cashbackUsado) || 0 : 0,
      cashbackGanho: "cashbackGanho" in r ? Number(r.cashbackGanho) || 0 : 0,
      desconto: "desconto" in r ? Number(r.desconto) || 0 : 0,
    };
    return { ok: true, tefRegistros: "tefRegistros" in r ? r.tefRegistros : [] };
  }
  // Venda gravada: mostra a tela de concluído e limpa o pedido.
  function vendaRecebida(dados: DadosPagamento) {
    const u = ultimaRef.current;
    if (!u) return;
    setFeito({
      numero: u.numero, comandaId: u.comandaId, pago: true,
      forma: [...new Set(dados.pagamentos.map((x) => x.forma))].join(" + ") || "cashback",
      troco: dados.troco, semCaixa: u.semCaixa, viagem: local === "viagem",
      cliente: cliente?.nome,
      cashbackUsado: u.cashbackUsado, cashbackGanho: u.cashbackGanho, desconto: u.desconto,
      notaAuto: dados.pagamentos.some((x) => emiteNotaAuto(tipoDe(x.forma, formas))),
    });
    setPagando(false);
    limparPedido();
  }

  // Só manda pra cozinha: a comanda fica aberta pra receber no caixa.
  function soEnviar() {
    if (cartLista.length === 0 || finalizandoRef.current) return;
    finalizandoRef.current = true;
    const ehViagem = local === "viagem";
    start(async () => {
      try {
        const r = await finalizarVendaPdv(itensParaEnviar(), obs, null, local);
        if (r.ok) {
          setFeito({ numero: r.numero ?? 0, comandaId: r.comandaId, pago: false, viagem: ehViagem });
          limparPedido();
        } else {
          setErro(("mensagem" in r && r.mensagem) || "Não deu certo. Confira a internet e tente de novo."); setTimeout(() => setErro(null), 3500);
        }
      } catch {
        setErro("Sem conexão. Tente de novo."); setTimeout(() => setErro(null), 3500);
      } finally {
        finalizandoRef.current = false;
      }
    });
  }

  if (feito) {
    return (
      <div className="mx-auto max-w-md p-10 text-center">
        <div className="mb-3 flex justify-center">
              <Icone
                nome={feito.pago ? "certo" : "panela"}
                tamanho={52}
                className={feito.pago ? "text-ok-texto dark:text-emerald-400" : "text-aviso-texto dark:text-amber-400"}
              />
            </div>
        <h1 className="font-numero text-[28px] font-bold leading-[1.1] tracking-apertada text-texto">Venda nº {feito.numero} {feito.pago ? "paga!" : "enviada!"}</h1>
        {feito.viagem && <div className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-amber-500/15 px-3 py-1 text-sm font-bold text-aviso-texto"><Icone nome="viagem" tamanho={14} /> Viagem</div>}
        <p className="mt-1 text-texto-suave">
          {feito.pago ? <>Pagou em <b>{feito.forma}</b> e o pedido foi pra cozinha.</> : "O pedido foi pra cozinha. Receba o pagamento no caixa."}
        </p>
        {feito.pago && (feito.desconto ?? 0) > 0 && <p className="mt-1 text-sm text-texto-suave">Com {brl(feito.desconto!)} de desconto.</p>}
        {feito.pago && ((feito.cashbackUsado ?? 0) > 0 || (feito.cashbackGanho ?? 0) > 0) && (
          <p className="mt-3 inline-flex items-center gap-1.5 rounded-cartao bg-emerald-500/10 px-3 py-2 text-sm text-ok-texto dark:text-emerald-400">
            <Icone nome="presente" tamanho={15} />
            {feito.cliente ?? "Cliente"}
            {(feito.cashbackUsado ?? 0) > 0 ? ` usou ${brl(feito.cashbackUsado!)} de cashback` : ""}
            {(feito.cashbackUsado ?? 0) > 0 && (feito.cashbackGanho ?? 0) > 0 ? " e" : ""}
            {(feito.cashbackGanho ?? 0) > 0 ? ` ganhou ${brl(feito.cashbackGanho!)}` : ""}.
          </p>
        )}
        {feito.pago && (feito.troco ?? 0) > 0 && (
          <div className="mt-4 rounded-cartao bg-amber-500/10 px-4 py-3 text-xl font-bold text-aviso-texto">Troco: {brl(feito.troco!)}</div>
        )}
        {feito.pago && feito.semCaixa && (
          <p className="mt-3 flex items-start gap-1.5 text-sm text-aviso-texto"><Icone nome="alerta" tamanho={15} className="mt-0.5" /> Nenhum caixa aberto — a venda foi registrada, mas não entrou no caixa. Abra o caixa pra controlar o dinheiro.</p>
        )}
        {feito.pago && feito.comandaId && (
          <div className="mt-4 text-left">
            <EmitirNotaCaixa comandas={[{ id: feito.comandaId, numero: feito.numero }]} autoIds={nfce.ligado && nfce.producao && feito.notaAuto ? [feito.comandaId] : []} />
          </div>
        )}
        <div className="mt-6 flex justify-center gap-3">
          <button onClick={() => setFeito(null)} className="btn-principal px-5">Nova venda</button>
          {!feito.pago && <Link href="/salao/caixa" className="rounded-cartao border border-borda-forte px-5 py-3 font-semibold">Ir pro caixa →</Link>}
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-[calc(100vh-1rem)] gap-3 p-3">
      {/* Cardápio */}
      <div className="flex flex-1 flex-col overflow-hidden rounded-cartao bg-painel-cartao">
        <div className="flex items-center gap-2 border-b border-borda p-3">
          <h1 className="font-numero text-[22px] font-bold tracking-apertada text-texto">PDV · balcão</h1>
          <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar produto…" aria-label="Buscar produto" className="ml-auto h-11 w-64 rounded-controle bg-painel-fundo px-4 text-sm text-texto placeholder:text-texto-fraco" />
        </div>
        <div className="flex flex-wrap gap-1.5 border-b border-borda p-2">
          {abas.map((c) => (
            <button key={c} onClick={() => setAba(c)} aria-pressed={aba === c} className={`filtro shrink-0 ${aba === c ? "filtro-ativo" : ""}`}>{c}</button>
          ))}
        </div>
        <div className="grid flex-1 grid-cols-2 content-start gap-2 overflow-y-auto p-3 sm:grid-cols-3 lg:grid-cols-4">
          {visiveis.map((i) => {
            const q = (cart[i.id] || 0) + linhas.filter((l) => "itemId" in l.payload && l.payload.itemId === i.id).reduce((s, l) => s + l.qtd, 0);
            return (
              <button key={i.id} onClick={() => add(i.id)} className={`flex min-h-[76px] flex-col justify-between rounded-controle p-3 text-left transition ${q > 0 ? "bg-destaque shadow-[inset_0_0_0_2px_var(--marca-primaria)]" : "bg-painel-fundo hover:bg-superficie-suave"}`}>
                <span className="text-sm font-medium leading-tight">{i.nome}{q > 0 ? ` (${i.porKg ? fmtKg(q) : q})` : ""}</span>
                <span className="font-numero text-sm font-bold text-texto">{i.preco > 0 ? brl(i.preco) : "—"}</span>
              </button>
            );
          })}
          {visiveis.length === 0 && <p className="col-span-full py-10 text-center text-sm text-texto-suave">Nenhum produto com esse nome nesta categoria. Tente outra palavra ou outra categoria.</p>}
        </div>
      </div>

      {/* Carrinho / Pagamento */}
      <div className="flex w-80 shrink-0 flex-col overflow-hidden rounded-cartao bg-painel-cartao">
        <div className="border-b border-borda p-3 font-bold">
          <span className="inline-flex items-center gap-1.5"><Icone nome="compras" tamanho={14} /> Pedido {cartCount > 0 ? `(${cartCount})` : ""}</span>
        </div>

        <div className="flex-1 overflow-y-auto p-2">
              {cartLista.length === 0 ? (
                <p className="py-10 text-center text-sm text-texto-suave">Toque nos produtos pra adicionar.</p>
              ) : (
                <div className="space-y-1.5">
                  {cartLista.map((x) => (
                    <div key={x.key} className="flex items-center justify-between gap-2 rounded-controle border border-borda p-2">
                      <div className="min-w-0 flex-1">
                        <div className={`text-sm font-medium ${x.opcaoIds ? "" : "truncate"}`}>{x.descricao}{x.item.porKg ? ` · ${fmtKg(x.qtd)}` : ""}</div>
                        {x.obsEscolha && <div className="text-xs text-texto-suave">Obs: {x.obsEscolha}</div>}
                        <div className="font-numero text-xs font-semibold text-texto-suave">{brl(x.preco * x.qtd)}</div>
                        <input
                          aria-label={`Observação de ${x.item.nome}`}
                          value={obsItem[x.key] ?? ""}
                          onChange={(e) => setObsItem((o) => ({ ...o, [x.key]: e.target.value }))}
                          maxLength={200}
                          placeholder="Observação (ex.: sem cebola)"
                          className="campo mt-1.5 w-full text-xs"
                        />
                      </div>
                      <div className="flex items-center gap-2">
                        {x.item.porKg ? (
                          <button onClick={() => setQtd(x.key, 0)} className="flex h-9 w-9 items-center justify-center rounded border border-borda-forte" aria-label="Tirar do pedido"><Icone nome="lixeira" tamanho={14} titulo="Tirar do pedido" /></button>
                        ) : (<>
                        <button onClick={() => setQtd(x.key, x.qtd - 1)} className="h-7 w-7 rounded border border-borda-forte">{x.qtd === 1 ? <Icone nome="lixeira" tamanho={14} titulo="Tirar do pedido" /> : "−"}</button>
                        <span className="w-5 text-center font-bold">{x.qtd}</span>
                        <button onClick={() => setQtd(x.key, x.qtd + 1)} className="h-9 w-9 rounded-mesa bg-destaque font-bold text-texto-marca-pilula" aria-label="Mais um">+</button>
                        </>)}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
            <div className="border-t border-borda p-3">
              <div className="mb-2 grid grid-cols-2 gap-2">
                <button onClick={() => setLocal("aqui")} className={`min-h-11 rounded-controle py-2 text-sm font-semibold ${local === "aqui" ? "bg-destaque text-texto-marca-pilula shadow-[inset_0_0_0_2px_var(--marca-primaria)]" : "bg-painel-fundo text-texto-suave"}`}><span className="inline-flex items-center justify-center gap-1.5"><Icone nome="salao" tamanho={14} /> Comer aqui</span></button>
                <button onClick={() => setLocal("viagem")} className={`min-h-11 rounded-controle py-2 text-sm font-semibold ${local === "viagem" ? "bg-destaque text-texto-marca-pilula shadow-[inset_0_0_0_2px_var(--marca-primaria)]" : "bg-painel-fundo text-texto-suave"}`}><span className="inline-flex items-center justify-center gap-1.5"><Icone nome="viagem" tamanho={14} /> Viagem</span></button>
              </div>
              <input aria-label="Nome do cliente / obs (opcional)" value={obs} onChange={(e) => setObs(e.target.value)} placeholder="Nome do cliente / obs (opcional)" className="campo mb-2 w-full" />
              <div className="mb-2 flex justify-between text-lg font-bold"><span>Total</span><span>{brl(total)}</span></div>
              {erro && <p role="alert" className="mb-2 text-sm text-urgente-texto">{erro}</p>}
              <button onClick={() => setPagando(true)} disabled={cartLista.length === 0} className="btn-principal mb-2 w-full text-base"><span className="inline-flex items-center justify-center gap-2"><Icone nome="dinheiro" tamanho={18} /> Cobrar e finalizar</span></button>
              <button onClick={soEnviar} disabled={proc || cartLista.length === 0} className="btn-secundario w-full text-sm">{proc ? "Enviando..." : <span className="inline-flex items-center justify-center gap-1.5"><Icone nome="panela" tamanho={14} /> Só enviar pra cozinha (pago no caixa)</span>}</button>
            </div>
      </div>

      {/* ---------- PAGAMENTO: a mesma tela do caixa do salão e do delivery ---------- */}
      <TelaPagamento
        aberta={pagando}
        conta={{
          conta: "PDV balcão",
          subtitulo: `Balcão${local === "viagem" ? " · viagem" : ""} · ${cartCount} ${cartCount === 1 ? "item" : "itens"}${cliente ? ` · ${cliente.nome}` : ""}`,
          bruto: total,
          consumo: total,
          servFrac: 0,
          itens: cartLista.map((x) => ({ key: x.key, nome: x.descricao, preco: precoDeUm(x) })).filter((i) => i.preco > 0),
        }}
        formas={formas}
        colaboradores={colaboradores}
        convenios={convenios}
        fiado={cliente ? fiado : null}
        avisoFiado="Saldo cliente: escolha o cliente no alto desta tela pra conta ir pro fiado dele."
        pix={pixAtivo ? { descricao: "Brasa balcão", origem: "pdv" } : null}
        pronta={cartLista.length > 0}
        cashbackTeto={cashbackTeto}
        topo={
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              {local === "viagem" ? <span className="pilula pilula-neutra inline-flex items-center gap-1"><Icone nome="viagem" tamanho={13} /> Viagem</span> : <span />}
              <NfceAutoToggle ligado={nfce.ligado} producao={nfce.producao} compacto />
            </div>
            <div>
              <label htmlFor="pdv-cliente" className="text-xs text-texto-suave">Cliente <span className="text-texto-fraco">(opcional: pro cashback e pro Saldo cliente)</span></label>
              {cliente ? (
                <div className="mt-1 rounded-controle bg-superficie-suave px-3 py-2 text-sm">
                  <div className="flex items-center justify-between gap-2"><span className="font-semibold text-texto">{cliente.nome}</span><button type="button" onClick={() => escolherCliente(null)} className="btn-mini">Tirar</button></div>
                  {cb === null ? (
                    <p className="mt-0.5 text-xs text-texto-suave">Cashback desligado no balcão.</p>
                  ) : cb.saldo > 0 ? (
                    <label className="mt-1 flex min-h-11 cursor-pointer items-center gap-2 text-xs text-texto"><input type="checkbox" checked={usarCb} onChange={(e) => setUsarCb(e.target.checked)} className="h-4 w-4 accent-[var(--marca-primaria)]" /> Usar cashback: tem {brl(cb.saldo)}{cb.maxResgate != null && cb.saldo > cb.maxResgate ? ` (até ${brl(cb.maxResgate)} por venda)` : ""}</label>
                  ) : (
                    <p className="mt-0.5 text-xs text-texto-suave">Sem saldo ainda. Ganha {String(cb.percentual).replace(".", ",")}% desta compra.</p>
                  )}
                </div>
              ) : (
                <>
                  <input id="pdv-cliente" value={buscaCli} onChange={(e) => { const v = e.target.value; setBuscaCli(v); if (v.trim().length >= 2) buscarClientesPdv(v).then(setCliResultados).catch(() => setCliResultados([])); else setCliResultados([]); }} placeholder="Nome, telefone ou CPF" className="campo mt-1 w-full" />
                  {cliResultados.length > 0 && (
                    <div className="mt-1 max-h-40 overflow-y-auto rounded-controle border border-borda">
                      {cliResultados.map((c) => <button key={c.id} type="button" onClick={() => { escolherCliente({ id: c.id, nome: c.nome }); setBuscaCli(""); }} className="block min-h-11 w-full px-3 py-2 text-left text-sm hover:bg-superficie-suave">{c.nome}{c.telefone ? <span className="text-texto-fraco"> · {c.telefone}</span> : c.cpf_cnpj ? <span className="text-texto-fraco"> · {c.cpf_cnpj}</span> : null}</button>)}
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        }
        receber={receberVenda}
        aoReceber={vendaRecebida}
        aoVoltar={() => setPagando(false)}
        aoAtualizar={limparPedido}
      />
      {comboItem && (
        <ComboModal
          comObs
          item={{ id: comboItem.id, nome: comboItem.nome, categoria: comboItem.categoria, preco: comboItem.preco }}
          grupos={gruposDe(comboItem.id)}
          opcoesDe={opcoesDe}
          onClose={() => setComboItem(null)}
          onAdd={(l) => { setLinhas((c) => [...c, l]); setComboItem(null); }}
        />
      )}
    </div>
  );
}
