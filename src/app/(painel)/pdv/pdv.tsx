"use client";

// PDV de balcão (Etapa 6 da atualização, 26/12/2026): produtos à esquerda, o
// pedido no cartão de foco à direita e "Cobrar" com a mesma peça do caixa do
// salão. Abaixo de 1024px os produtos ocupam a tela e o pedido vira uma barra.
//
// Aqui só se decide O QUE mostrar. As contas do pedido moram em lib/pdv-pedido,
// receber em components/caixa/usar-cobranca, e a venda em ./actions.
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { avisar, confirmar, perguntar } from "@/components/dialogo";
import { BotaoAcao } from "@/components/enviar";
import { Icone } from "@/components/icone";
import { QuadroJanela, TelaCheia } from "@/components/janela";
import { NfceAutoToggle } from "@/components/nfce-auto-toggle";
import { ColunaPagamento } from "@/components/caixa/coluna-pagamento";
import { useCobranca, type NotaDaVenda } from "@/components/caixa/usar-cobranca";
import type { ColabMini } from "@/components/caixa/usar-forma";
import type { DadosPagamento, RespostaReceber } from "@/components/caixa/usar-pagamento";
import { ComboModal, PizzaModal, type CartLine, type Grupo, type Opcao, type PizzaData } from "@/components/delivery-pedido-ui";
import { novoUuid } from "@/app/(garcom)/garcom/rascunho";
import type { NotaEscolha } from "@/lib/caixa-novo";
import type { Convenio } from "@/lib/convenios";
import type { FormaOpcao } from "@/lib/formas-pagamento";
import { contarItens } from "@/lib/garcom-rascunho";
import { fmtKg, lerPesoKg } from "@/lib/peso-kg";
import { itensDoDesconto, mudarObs, mudarQtd, paraEnviar, porProduto, totalDoPedido, type Produto } from "@/lib/pdv-pedido";
import { EmitirNotaCaixa } from "../salao/caixa/emitir-nota-caixa";
import { emitirNotaDoRecebimento } from "../salao/caixa/usar-conta";
import { conferirVendaPdv, finalizarVendaPdv } from "./actions";
import { ContaDoBalcao } from "./cobrar";
import { JanelaCliente, JanelaVendas } from "./janelas";
import { Pedido } from "./pedido";
import { Produtos } from "./produtos";
import { cashbackDoCliente, useCliente } from "./usar-cliente";

const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const temJanela = () => !!document.querySelector('[role="dialog"], [role="alertdialog"]');
const telaLarga = () => window.matchMedia("(min-width: 1024px)").matches;
const SEM_RESPOSTA = "Sem conexão. O pedido continua aqui: quando a internet voltar, toque de novo. Se ele já tiver sido gravado, não sai em dobro.";

type Venda = Awaited<ReturnType<typeof finalizarVendaPdv>>;
type PagamentoDaVenda = NonNullable<Parameters<typeof finalizarVendaPdv>[2]>;
type Feito = {
  numero: number; comandaId: string; pago: boolean; viagem: boolean; forma: string; total: number; troco: number; desconto: number; semCaixa: boolean;
  /** A internet caiu e a venda já estava gravada. */
  recuperada: boolean;
  cashbackUsado: number; cashbackGanho: number; notaTexto: string; podeEmitir: boolean;
};
type NotaComProblema = { comandaId: string; numero: number; erro: string; doc: string; papel: boolean };

export function Pdv({ itens, categorias, ranking, pizza, complementos, caixaAberto, abreCaixa, abreNotas, pixAtivo, nfce, notaDinheiro, formas, colaboradores, convenios }: {
  itens: Produto[];
  categorias: string[];
  /** Ids dos produtos, do que mais sai para o que menos sai. */
  ranking: string[];
  pizza: PizzaData;
  complementos: { grupos: Grupo[]; opcoes: Opcao[] };
  caixaAberto: boolean;
  /** Quem está no PDV pode abrir o caixa? */
  abreCaixa: boolean;
  abreNotas: boolean;
  pixAtivo: boolean;
  nfce: { ligado: boolean; producao: boolean };
  notaDinheiro: NotaEscolha | null;
  formas: FormaOpcao[];
  colaboradores: ColabMini[];
  convenios: Convenio[];
}) {
  const router = useRouter();
  const [cart, setCart] = useState<CartLine[]>([]);
  const [obs, setObs] = useState("");
  const [local, setLocal] = useState<"aqui" | "viagem">("aqui");
  const { cliente, escolher: escolherCliente, usarCashback } = useCliente();
  const [montando, setMontando] = useState<{ combo: Produto } | { pizza: { tamanho?: string; sabor?: string } } | null>(null);
  const [janela, setJanela] = useState<"cliente" | "vendas" | "nota" | null>(null);
  const [verPedido, setVerPedido] = useState(false); // só na tela pequena
  const [cobranca, setCobranca] = useState(0);
  const [pagando, setPagando] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [feito, setFeito] = useState<Feito | null>(null);
  const [problemas, setProblemas] = useState<NotaComProblema[]>([]);
  const buscaRef = useRef<HTMLInputElement>(null);
  const painelRef = useRef<HTMLElement>(null);

  const total = totalDoPedido(cart);
  const n = contarItens(cart);
  const cashback = cashbackDoCliente(cliente);
  const voltarProFoco = () => { if (telaLarga()) setTimeout(() => buscaRef.current?.focus({ preventScroll: true }), 0); };

  // ---------- montar o pedido ----------
  function mexer(muda: (c: CartLine[]) => CartLine[]) { setFeito(null); setCart(muda); }
  const novaLinha = (l: CartLine) => { mexer((c) => [...c, { ...l, uid: novoUuid() }]); setMontando(null); voltarProFoco(); };
  async function por(i: Produto) {
    // Vendido por kg (migration 0259): pede o peso; cada pesagem é uma linha.
    if (i.porKg) {
      const txt = await perguntar(`Peso — ${i.nome}`, "", { detalhe: "Em kg (ex.: 0,452) ou em gramas (452).", obrigatorio: true });
      if (txt == null) return;
      const kg = lerPesoKg(txt);
      if (!kg) { void avisar("Peso inválido. Ex.: 0,452 ou 452."); return; }
      novaLinha({ uid: "", descricao: `${i.nome} (${fmtKg(kg)})`, preco: i.preco, qtd: kg, porKg: true, payload: { kind: "item", itemId: i.id, qtd: kg } });
      return;
    }
    if (complementos.grupos.some((g) => g.item_id === i.id)) { setMontando({ combo: i }); return; }
    mexer((c) => porProduto(c, i, novoUuid));
  }
  function limparPedido() {
    setCart([]); setObs(""); setLocal("aqui"); escolherCliente(null); setVerPedido(false);
  }
  async function esvaziar() {
    if (await confirmar("Esvaziar o pedido?", { detalhe: "Tudo o que está no pedido sai. Nada foi mandado para a cozinha.", okTexto: "Esvaziar", perigo: true })) { limparPedido(); voltarProFoco(); }
  }

  // ---------- mandar a venda, sem sair em dobro ----------
  // A internet caiu e não se sabe se o pedido foi gravado: a próxima tentativa
  // leva a mesma marca, e o servidor devolve o que já tem em vez de repetir.
  const semResposta = useRef<{ lancId: string; oQue: string } | null>(null);
  async function mandar(pagamento: PagamentoDaVenda | null): Promise<Venda> {
    const envio = paraEnviar(cart);
    const oQue = JSON.stringify([envio, obs, local]);
    const cartoes = pagamento ? pagamento.pagamentos.flatMap((x) => x.tef?.idAgente ?? []) : null;
    const anterior = semResposta.current;
    if (anterior && anterior.oQue !== oQue) {
      // Mudou o pedido depois da queda: antes de mandar outro, vê se o de antes entrou.
      const v = await conferirVendaPdv(anterior.lancId, cartoes).catch(() => null);
      if (!v) return { ok: false, mensagem: SEM_RESPOSTA };
      semResposta.current = null;
      if (v.situacao !== "nao") {
        const num = "numero" in v.resposta ? ` (venda nº ${v.resposta.numero})` : "";
        return { ok: false, mensagem: `O pedido de antes de a internet cair já tinha sido gravado${num}${v.situacao === "paga" ? "" : ", e falta receber no caixa"}. Veja em Últimas vendas e deixe aqui só o que faltou.` };
      }
    }
    const lancId = semResposta.current?.lancId ?? novoUuid();
    try {
      const r = await finalizarVendaPdv(envio, obs, pagamento, local, lancId);
      semResposta.current = null;
      return r;
    } catch {
      semResposta.current = { lancId, oQue };
      for (let vez = 0; vez < 3; vez++) {
        await new Promise((ok) => setTimeout(ok, vez === 0 ? 1200 : 2500));
        const v = await conferirVendaPdv(lancId, cartoes).catch(() => null);
        if (!v || v.situacao === "nao") continue;
        // Gravou o pedido e pode ainda estar recebendo: dá mais um tempo.
        if (v.situacao === "aberta" && pagamento && vez < 2) continue;
        semResposta.current = null;
        return v.resposta;
      }
      return { ok: false, mensagem: SEM_RESPOSTA };
    }
  }

  // ---------- receber ----------
  const conta = {
    conta: "PDV balcão",
    subtitulo: `${local === "viagem" ? "Viagem" : "Comer aqui"} · ${n} ${n === 1 ? "item" : "itens"}`,
    bruto: total, consumo: total, servFrac: 0, itens: itensDoDesconto(cart),
  };
  const ultima = useRef<Extract<Venda, { ok: true }> | null>(null);
  const cob = useCobranca({
    aberta: pagando, conta, formas, fiado: cliente?.fiado ?? null, colaboradores, cashbackTeto: cashback, pronta: cart.length > 0,
    trava: pagando && cart.length > 0 ? null : "O pedido está vazio", abertura: String(cobranca),
    nota: { automatica: nfce.ligado && nfce.producao, doDinheiro: notaDinheiro, semFila: true }, pixAtivo,
    pedirCliente: () => setJanela("cliente"),
    receber: async (dados): Promise<RespostaReceber> => {
      const r = await mandar({
        pagamentos: dados.pagamentos.map((x) => ({ forma: x.forma, valor: x.valor, bandeira: x.bandeira, observacao: x.observacao, tef: x.tef, valeCodigo: x.valeCodigo, colaboradorId: x.colaboradorId })),
        clienteId: cliente?.id ?? null, cashback: dados.cashback, desconto: dados.desconto, acrescimo: dados.acrescimo, rotuloDesconto: dados.rotuloDesconto,
      });
      if (r.ok) { ultima.current = r; return { ok: true, tefRegistros: "tefRegistros" in r ? r.tefRegistros : [] }; }
      // O pedido já foi pra cozinha e a comanda ficou aberta pra receber no caixa:
      // limpa, senão um segundo "Receber" mandaria tudo de novo.
      const naCozinha = "naCozinha" in r && !!r.naCozinha;
      if (naCozinha) { limparPedido(); setPagando(false); }
      return { ok: false, mensagem: ("mensagem" in r && r.mensagem) || null, limpar: naCozinha };
    },
    aoReceber: (dados, _r, nota) => vendaRecebida(dados, nota),
  });
  const { p, f, acao, travado, parado, motivoParado, verOutras, setVerOutras, trocarForma } = cob;

  function emitir(venda: { comandaId: string; numero: number }, doc: string, papel: boolean) {
    const falhou = (erro: string) => {
      setFeito((x) => (x?.comandaId === venda.comandaId ? { ...x, notaTexto: "A nota não saiu: veja o aviso.", podeEmitir: false } : x));
      setProblemas((l) => [...l.filter((x) => x.comandaId !== venda.comandaId), { ...venda, erro, doc, papel }]);
    };
    return emitirNotaDoRecebimento({ pendenteId: null, recebimentoId: null, comandas: [{ id: venda.comandaId, numero: venda.numero }] }, doc, papel).then(
      (r) => {
        if (!r.ok) { falhou(r.mensagem); return; }
        setProblemas((l) => l.filter((x) => x.comandaId !== venda.comandaId));
        setFeito((x) => (x?.comandaId === venda.comandaId ? { ...x, notaTexto: r.mensagem.replace("✓ ", ""), podeEmitir: false } : x));
      },
      () => falhou("Sem conexão. Confira em Notas fiscais antes de tentar de novo."),
    );
  }
  function vendaRecebida(dados: DadosPagamento, nota: NotaDaVenda) {
    const r = ultima.current;
    if (!r) return;
    const vaiEmitir = nota.escolha === "semcpf" || nota.escolha === "cpf";
    const x = r as Partial<{ semCaixa: boolean; cashbackUsado: number; cashbackGanho: number; jaGravada: boolean }>;
    const venda = { comandaId: r.comandaId ?? "", numero: r.numero ?? 0 };
    setFeito({
      ...venda, pago: true, viagem: local === "viagem", forma: [...new Set(dados.pagamentos.map((y) => y.forma))].join(" + ") || "cashback",
      total: dados.total, troco: dados.troco, desconto: dados.desconto, semCaixa: !!x.semCaixa, recuperada: !!x.jaGravada,
      cashbackUsado: Number(x.cashbackUsado) || 0, cashbackGanho: Number(x.cashbackGanho) || 0,
      notaTexto: vaiEmitir ? "Emitindo a nota…" : "Sem nota.", podeEmitir: !vaiEmitir,
    });
    if (vaiEmitir) void emitir(venda, nota.doc, nota.papel);
    limparPedido();
    setPagando(false);
    cob.limpar();
  }
  function cobrar() {
    if (cart.length === 0) return;
    p.setMsg(null);
    setFeito(null);
    setVerPedido(false);
    setCobranca((x) => x + 1);
    setPagando(true);
    setTimeout(() => (telaLarga() ? painelRef.current?.focus({ preventScroll: true }) : document.getElementById("conteudo")?.scrollTo(0, 0)), 0);
  }
  function voltarAoPedido() {
    if (parado) { void avisar(motivoParado, "Termine de receber, ou tire o pagamento, antes de mexer no pedido."); return; }
    f.fechar();
    setPagando(false);
    if (!telaLarga()) setVerPedido(true);
  }

  async function soEnviar() {
    if (cart.length === 0 || enviando) return;
    setEnviando(true);
    try {
      const r = await mandar(null);
      if (!r.ok) { void avisar("O pedido não foi mandado", ("mensagem" in r && r.mensagem) || "Confira a internet e tente de novo."); return; }
      setFeito({
        numero: r.numero ?? 0, comandaId: r.comandaId ?? "", pago: false, viagem: local === "viagem", forma: "", total, troco: 0, desconto: 0, semCaixa: false,
        recuperada: "jaGravada" in r && !!r.jaGravada, cashbackUsado: 0, cashbackGanho: 0, notaTexto: "", podeEmitir: false,
      });
      limparPedido();
      voltarProFoco();
    } finally { setEnviando(false); }
  }

  // ---------- teclado ----------
  // Montando o pedido, qualquer letra vai para a busca. Cobrando, vale o mesmo do
  // caixa: a letra escolhe a forma, Enter recebe e Esc volta.
  const teclado = useRef<(e: KeyboardEvent) => void>(() => {});
  useEffect(() => {
    teclado.current = (e: KeyboardEvent) => {
      if (temJanela() || e.ctrlKey || e.altKey || e.metaKey) return;
      const alvo = e.target as HTMLElement | null;
      const campo = !!alvo && (alvo.matches("input:not([type=checkbox]), textarea, select") || alvo.isContentEditable);
      const imprime = e.key.length === 1 && e.key !== " ";
      if (!pagando) { if (!campo && imprime) buscaRef.current?.focus({ preventScroll: true }); return; }
      if (e.key === "Enter") {
        if (e.repeat) { e.preventDefault(); return; }
        if (alvo?.matches("select, textarea, a, summary, #pag-desconto, #pag-acrescimo")) return;
        const botao = alvo?.closest("button");
        if (botao && botao.getAttribute("aria-pressed") !== "true") return;
        e.preventDefault();
        if (!acao.bloqueada) acao.fazer();
      } else if (e.key === "Escape" && !travado) {
        if (verOutras) setVerOutras(false);
        else if (f.forma) trocarForma(f.forma);
        else voltarAoPedido();
      } else if (!campo && imprime && !e.repeat) {
        const nome = formas.find((x) => f.T.atalho(x.nome) === e.key.toUpperCase())?.nome;
        if (nome && nome !== f.forma) trocarForma(nome);
      }
    };
  });
  useEffect(() => {
    const ouvir = (e: KeyboardEvent) => teclado.current(e);
    window.addEventListener("keydown", ouvir, true);
    return () => window.removeEventListener("keydown", ouvir, true);
  }, []);
  // Ao abrir, depois de cada venda e ao voltar da cobrança: pronto para digitar.
  useEffect(() => { if (!pagando && telaLarga()) buscaRef.current?.focus({ preventScroll: true }); }, [pagando]);

  // Abriram o caixa em outra aba: ao voltar para cá o aviso some.
  useEffect(() => {
    if (caixaAberto) return;
    const voltou = () => { if (!document.hidden) router.refresh(); };
    document.addEventListener("visibilitychange", voltou);
    return () => document.removeEventListener("visibilitychange", voltou);
  }, [caixaAberto, router]);

  const pedido = (aoFechar?: () => void) => (
    <Pedido
      cart={cart} obs={obs} local={local} cliente={cliente?.nome ?? null} cashback={cashback} enviando={enviando} aoFechar={aoFechar}
      mudarQtd={(uid, q) => { setCart((c) => mudarQtd(c, uid, q)); if (cart.length === 1 && q <= 0) setVerPedido(false); }}
      mudarObsDaLinha={(uid, t) => setCart((c) => mudarObs(c, uid, t))}
      mudarObs={setObs} mudarLocal={setLocal} abrirCliente={() => setJanela("cliente")} esvaziar={() => void esvaziar()} cobrar={cobrar} soEnviar={soEnviar}
    />
  );
  const vendaFeita = feito && (
    <div role="status" className="w-full">
      <p className="flex flex-wrap items-center gap-2"><span className="font-numero text-2xl font-bold">Venda nº {feito.numero} {feito.pago ? "paga" : "enviada"}</span>{feito.viagem && <span className="pilula">viagem</span>}</p>
      <p className="mt-1 text-[15px] text-painel-foco-suave">{feito.pago ? `${brl(feito.total)} em ${feito.forma}. O pedido foi para a cozinha.` : "O pedido foi para a cozinha. Receba no caixa."}</p>
      {feito.recuperada && <p className="mt-3 rounded-controle bg-aviso-fundo px-3 py-2 text-sm text-aviso-texto">A internet caiu, mas a venda já estava gravada: não saiu em dobro.{feito.pago ? " Confira a forma em Últimas vendas." : ""}</p>}
      {feito.troco > 0.005 && <p className="mt-3 flex items-baseline justify-between rounded-controle bg-painel-foco-texto/10 px-4 py-3"><span className="text-base">Troco</span><span className="numero-grande text-[44px] text-[color:var(--painel-foco-ok)]">{brl(feito.troco)}</span></p>}
      {feito.desconto > 0.005 && <p className="mt-2 text-sm text-painel-foco-suave">Com {brl(feito.desconto)} de desconto.</p>}
      {(feito.cashbackUsado > 0 || feito.cashbackGanho > 0) && <p className="mt-2 text-sm text-painel-foco-suave">Cashback: {[feito.cashbackUsado > 0 && `usou ${brl(feito.cashbackUsado)}`, feito.cashbackGanho > 0 && `ganhou ${brl(feito.cashbackGanho)}`].filter(Boolean).join(" e ")}.</p>}
      {feito.semCaixa && <p className="mt-3 rounded-controle bg-aviso-fundo px-3 py-2 text-sm text-aviso-texto">O caixa está fechado: a venda foi registrada, mas não entrou em nenhum caixa.</p>}
      {feito.notaTexto && <p className="mt-2 text-sm text-painel-foco-suave">{feito.notaTexto}</p>}
      <div className="mt-4 flex flex-wrap gap-2">
        {feito.podeEmitir && feito.comandaId && <button type="button" onClick={() => setJanela("nota")} className="btn-foco flex-1 text-sm">Emitir nota</button>}
        {!feito.pago && abreCaixa && <a href={`/salao/caixa?abrir=${feito.comandaId}`} className="btn-foco flex-1 text-sm">Receber no caixa</a>}
        <button type="button" onClick={() => { setFeito(null); voltarProFoco(); }} className="btn-foco flex-1 text-sm">Nova venda</button>
      </div>
    </div>
  );

  return (
    <div className={`pagina caixa-tela ${!pagando && n > 0 ? "max-lg:!pb-28" : ""}`}>
      <div className="mb-4 flex shrink-0 flex-wrap items-center gap-3 baixa:mb-3 lg:pr-[120px]">
        <h1 className="titulo-pagina">Balcão</h1>
        <span className={`pilula ${caixaAberto ? "pilula-ok" : "pilula-urgente"}`}>{caixaAberto ? "caixa aberto" : "caixa fechado"}</span>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <NfceAutoToggle ligado={nfce.ligado} producao={nfce.producao} rotulo="Nota automática" />
          <button type="button" onClick={() => setJanela("vendas")} className="btn-mini !min-h-[46px]"><Icone nome="cupom" tamanho={15} /> Últimas vendas</button>
        </div>
      </div>

      <div className="mb-3 shrink-0 space-y-2 empty:hidden">
        {!caixaAberto && (
          <div role="alert" className="flex flex-wrap items-center gap-3 rounded-controle bg-urgente-fundo px-4 py-2 text-[15px] text-urgente-texto">
            <span className="min-w-0 flex-1"><b>O caixa está fechado.</b> Dá para vender, mas o dinheiro não entra em nenhum caixa.{abreCaixa ? "" : " Peça para quem cuida do caixa abrir."}</span>
            {abreCaixa && <a href="/salao/caixa" target="_blank" rel="noreferrer" className="btn-mini">Abrir o caixa</a>}
          </div>
        )}
        {!pagando && p.msg && (
          <div role="alert" className="flex flex-wrap items-center gap-3 rounded-controle bg-aviso-fundo px-4 py-2 text-[15px] text-aviso-texto"><span className="min-w-0 flex-1">{p.msg}</span><button type="button" onClick={() => p.setMsg(null)} className="btn-mini">Entendi</button></div>
        )}
        {problemas.map((x) => (
          <div key={x.comandaId} role="alert" className="flex flex-wrap items-center gap-2 rounded-controle bg-urgente-fundo px-4 py-2 text-sm text-urgente-texto">
            <span className="min-w-0 flex-1"><b>Venda nº {x.numero}: foi paga, mas a nota não saiu.</b> {x.erro}</span>
            <BotaoAcao aoClicar={() => emitir({ comandaId: x.comandaId, numero: x.numero }, x.doc, x.papel)} className="btn-mini">Tentar de novo</BotaoAcao>
            <button type="button" onClick={() => setProblemas((l) => l.filter((y) => y.comandaId !== x.comandaId))} className="btn-mini">Resolver depois</button>
          </div>
        ))}
      </div>

      {feito && !pagando && <div className="cartao-foco mb-4 p-4 lg:hidden">{vendaFeita}</div>}

      <div className="grid min-h-0 flex-1 gap-[18px] lg:grid-cols-[minmax(0,1fr)_420px] baixa:gap-3 baixa:lg:grid-cols-[minmax(0,1fr)_380px]">
        {pagando ? (
          <div className="flex min-h-0 min-w-0 flex-col max-lg:order-2">
            <ContaDoBalcao cart={cart} conta={conta} p={p} convenios={convenios} cliente={cliente ? `${cliente.nome}${cashback > 0 ? ` · cashback ${brl(cashback)}` : ""}` : null} parado={parado ? motivoParado : null} aoVoltar={voltarAoPedido} abrirCliente={() => { if (parado) void avisar(motivoParado); else setJanela("cliente"); }} />
          </div>
        ) : (
          <Produtos itens={itens} categorias={categorias} ranking={ranking} pizza={pizza} cart={cart} buscaRef={buscaRef} aoPor={(i) => void por(i)} aoMontar={(x) => setMontando({ pizza: x })} />
        )}
        <section ref={painelRef} tabIndex={-1} aria-label={pagando ? "Pagamento" : "Pedido"} className={`cartao-foco min-h-0 flex-col p-5 outline-offset-2 baixa:p-4 ${pagando ? "flex" : "hidden lg:flex"}`}>
          {pagando ? (
            <ColunaPagamento cob={cob} pix={{ descricao: "Brasa balcão", origem: "pdv" }} colaboradores={colaboradores} fiado={cliente?.fiado ?? null} aoVoltar={voltarAoPedido} voltarPara="Pedido" />
          ) : n > 0 ? pedido() : (
            <div className="flex flex-1 flex-col items-center justify-center">
              {vendaFeita ?? <p className="max-w-[28ch] text-center text-[15px] text-painel-foco-suave">Toque nos produtos, ou digite o nome e aperte Enter. O pedido aparece aqui.</p>}
            </div>
          )}
        </section>
      </div>

      {!pagando && n > 0 && (
        <button type="button" onClick={() => setVerPedido(true)} className="btn-principal fixed left-4 right-4 md:left-[112px] md:right-6 bottom-[calc(12px+env(safe-area-inset-bottom))] z-20 !min-h-16 !justify-between !px-5 text-base lg:hidden">
          <span>Ver pedido · {n} {n === 1 ? "item" : "itens"}</span><span className="font-numero text-xl font-bold">{brl(total)}</span>
        </button>
      )}
      {verPedido && !pagando && n > 0 && (
        <TelaCheia rotulo="Pedido" onFechar={() => setVerPedido(false)} className="area-segura z-40 bg-painel-foco-fundo lg:hidden">
          <div className="cartao-foco flex h-full min-h-0 flex-col !rounded-none p-4">{pedido(() => setVerPedido(false))}</div>
        </TelaCheia>
      )}

      {montando && "combo" in montando && (
        <ComboModal
          comObs item={montando.combo} grupos={complementos.grupos.filter((g) => g.item_id === montando.combo.id)}
          opcoesDe={(grupoId) => complementos.opcoes.filter((o) => o.grupo_id === grupoId)}
          onClose={() => { setMontando(null); voltarProFoco(); }} onAdd={novaLinha}
        />
      )}
      {montando && "pizza" in montando && (
        <PizzaModal comObs pizza={pizza} tamanhoInicial={montando.pizza.tamanho} saborInicial={montando.pizza.sabor} onClose={() => { setMontando(null); voltarProFoco(); }} onAdd={novaLinha} />
      )}
      {janela === "cliente" && <JanelaCliente cliente={cliente} escolher={escolherCliente} usarCashback={usarCashback} aoFechar={() => setJanela(null)} />}
      {janela === "vendas" && <JanelaVendas abreNotas={abreNotas} abreCaixa={abreCaixa} aoFechar={() => setJanela(null)} />}
      {janela === "nota" && feito && (
        <QuadroJanela titulo={`Nota da venda nº ${feito.numero}`} onFechar={() => setJanela(null)}><EmitirNotaCaixa comandas={[{ id: feito.comandaId, numero: feito.numero }]} autoIds={[]} /></QuadroJanela>
      )}
    </div>
  );
}
