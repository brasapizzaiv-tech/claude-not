"use client";

// A tela de PAGAMENTO, uma só pra todo lugar que recebe: caixa do salão, pedido
// do delivery e PDV de balcão (pedido do Rafael, 08/12/2026: "o caixa tem que
// ser igual para todos, com todas as funções"). Antes cada tela tinha a sua, e
// só a do salão dava desconto, convênio, vários pagamentos e pinpad por parte;
// só a do PDV tinha desconto de funcionário; a do delivery só escolhia a forma.
//
// Quem abre a tela diz QUAL é a conta (valor, itens) e COMO gravar (`receber`).
// Daqui pra dentro é igual: desconto em R$ ou %, convênio, funcionário, 5% no
// dinheiro, acréscimo, dividir por pessoas, vários pagamentos (pinpad, QR Pix,
// vale-presente, compra da equipe, saldo do cliente, cortesia) e o Finalizar,
// que confirma ou desfaz o cartão conforme a venda gravou ou não.
//
// Fica sempre montada pelo dono (prop `aberta`): os pagamentos lançados não
// somem ao voltar pra conta, e sair da página com cartão aprovado manda ele pra
// "Recebido sem conta" em vez de perder (BUG-001).
import { useEffect, useRef, useState, useTransition } from "react";
import { PainelPagamentos, type ColabMini, type Pagamento } from "@/app/(painel)/salao/caixa/pagamentos";
import { conferirVendaGravada, registrarTefAvulso } from "@/app/(painel)/salao/actions";
import { confirmarVendaGravada, desfazerNoPinpad, guardarSemConta } from "@/lib/tef-guarda";
import { PixQr } from "@/components/pix-qr";
import { Icone } from "@/components/icone";
import { rotuloConvenio, type Convenio } from "@/lib/convenios";
import { naoEntraNoCaixa, tipoDe, type FormaOpcao } from "@/lib/formas-pagamento";
import { percentualFuncionario } from "@/lib/desconto-pdv";
import { calcularConta, descontoDigitado } from "@/lib/caixa-conta";
import type { TefDados } from "@/lib/tef-client";

const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const num = (s: string) => Number(String(s).replace(/\./g, "").replace(",", ".")) || 0;
const r2 = (n: number) => Math.round(n * 100) / 100;
const emTexto = (n: number) => (n > 0 ? n.toFixed(2).replace(".", ",") : "");

/** Item da conta que pode ganhar o desconto de funcionário (preço de UM). */
export type ItemDaConta = { key: string; nome: string; preco: number };

export type ContaPagamento = {
  /** De que conta é ("Comandas #238, #239", "Delivery #12 · Maria"): vai junto se o cartão ficar sem venda. */
  conta: string;
  /** Linha embaixo do título da janela. */
  subtitulo: string;
  /** O que se cobra antes dos descontos daqui: itens + serviço + taxa de entrega. */
  bruto: number;
  /** Só os itens (sem serviço nem taxa): é sobre isso que vale o desconto em %. */
  consumo: number;
  /** Serviço deste pagamento (0,10 = 10%); 0 fora do salão. */
  servFrac: number;
  /** Linhas de explicação em cima do subtotal ("Serviço (10%) incluso", "Taxa de entrega"). */
  linhas?: { rotulo: string; valor?: number | null; riscado?: boolean }[];
  /** Itens que podem ganhar o desconto de funcionário. Vazio = sem o botão. */
  itens: ItemDaConta[];
};

export type PagamentoEnviado = {
  forma: string;
  valor: number;
  recebido: number | null;
  bandeira: string | null;
  observacao: string | null;
  tef: TefDados | null;
  valeCodigo: string | null;
  colaboradorId: string | null;
  colaboradorNome: string | null;
};

export type DadosPagamento = {
  pagamentos: PagamentoEnviado[];
  /** Tudo que foi dado de desconto aqui: digitado/convênio + funcionário + 5% do dinheiro. */
  desconto: number;
  descDigitado: number;
  descFuncionario: number;
  descDinheiro: number;
  acrescimo: number;
  cashback: number;
  /** "Convênio MBRF 10%" ou "Funcionário (Pizza grande)": vai na observação do caixa. */
  rotuloDesconto: string | null;
  funcionario: boolean;
  subtotal: number;
  total: number;
  troco: number;
};

export type RespostaReceber =
  | { ok: true; tefRegistros?: { idAgente: string; transacaoId: string }[] }
  | { ok: false; mensagem?: string | null; /** A conta deixou de existir nesta tela (o PDV mandou o pedido pra cozinha e a comanda ficou aberta): esvazia os pagamentos e os descontos. */ limpar?: boolean };

export function TelaPagamento({
  aberta,
  conta,
  formas,
  colaboradores = [],
  convenios = [],
  fiado = null,
  avisoFiado = "Saldo cliente: vincule o cliente pra conta ir pro fiado dele.",
  pix = null,
  dinheiro5Padrao = false,
  semAcrescimo = false,
  pronta = true,
  cashbackTeto = 0,
  descontoInicial = 0,
  topo,
  outraAcao,
  receber,
  aoReceber,
  aoVoltar,
  aoMudarPagos,
  aoAtualizar,
}: {
  aberta: boolean;
  conta: ContaPagamento;
  formas: FormaOpcao[];
  colaboradores?: ColabMini[];
  /** Convênios de empresa (pdv_config "convenios"): botão que dá o desconto. */
  convenios?: Convenio[];
  /** Cliente ligado à conta, pro "Saldo cliente" (fiado). */
  fiado?: { nome: string; saldo: number; limite: number | null } | null;
  avisoFiado?: string;
  /** QR do Pix online na tela (quando a empresa tem). */
  pix?: { descricao: string; origem: "caixa" | "pdv" } | null;
  /** "5% no dinheiro" já vem ligado (só no salão). */
  dinheiro5Padrao?: boolean;
  semAcrescimo?: boolean;
  /** A conta tem o que receber (itens escolhidos). */
  pronta?: boolean;
  /** Cashback que o cliente quer usar (saldo, até o limite por venda). */
  cashbackTeto?: number;
  /** Desconto que já estava salvo nesta conta (delivery): vem preenchido. */
  descontoInicial?: number;
  /** Bloco de quem abriu, no alto da tela (ex.: cliente e cashback no PDV). */
  topo?: React.ReactNode;
  /** Segundo botão, que NÃO recebe (delivery: "Só salvar, o boy cobra na entrega"). */
  outraAcao?: { rotulo: string; titulo?: string; executar: (dados: DadosPagamento) => Promise<{ ok: boolean; mensagem?: string | null }> };
  /** Grava a venda. Se a conexão cair, pode lançar erro: a tela confere o cartão antes de desfazer. */
  receber: (dados: DadosPagamento) => Promise<RespostaReceber>;
  aoReceber: (dados: DadosPagamento, resposta: Extract<RespostaReceber, { ok: true }>) => void;
  aoVoltar: () => void;
  aoMudarPagos?: (info: { qtd: number; pinpad: boolean }) => void;
  /** A venda gravou mas a resposta se perdeu: o dono recarrega os dados. */
  aoAtualizar?: () => void;
}) {
  const [proc, start] = useTransition();
  const [desconto, setDesconto] = useState(() => emTexto(descontoInicial));
  const [descontoPct, setDescontoPct] = useState(false); // false = R$, true = %
  // Convênio (ex.: MBRF 10%): preenche o desconto e não acumula com os 5% do dinheiro.
  const [convenio, setConvenio] = useState<Convenio | null>(null);
  // Funcionário: o percentual vem da forma e vale pra UM item (a regra do PDV).
  const [funcionario, setFuncionario] = useState(false);
  const [itemFuncKey, setItemFuncKey] = useState<string | null>(null);
  // 5% no dinheiro: só na parte do consumo paga em dinheiro, nunca nos 10%.
  const [dinheiro5, setDinheiro5] = useState(dinheiro5Padrao);
  const [acrescimo, setAcrescimo] = useState("");
  // A conta aceita vários pagamentos até "Falta pagar" zerar.
  const [pagos, setPagos] = useState<Pagamento[]>([]);
  // O desconto guardado mudou por fora (outra tela salvou, ou o recebimento foi
  // desfeito): a tela acompanha, desde que ninguém tenha começado a lançar aqui.
  const [inicialVisto, setInicialVisto] = useState(descontoInicial);
  if (descontoInicial !== inicialVisto && pagos.length === 0) {
    setInicialVisto(descontoInicial);
    setDesconto(emTexto(descontoInicial));
    setDescontoPct(false);
    setConvenio(null);
  }
  const [pessoas, setPessoas] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [pinpadOcupado, setPinpadOcupado] = useState(false);
  // Evita receber 2× (clique em Finalizar no mesmo instante em que o Pix cai).
  const confirmandoRef = useRef(false);

  // Guarda do pinpad (BUG-001, comanda 238 em 31/10): Pix/cartão aprovado que
  // está na conta mas a venda ainda não gravou não pode sumir se o caixa sair
  // da página. Saiu → confirma no pinpad e guarda em "Recebido sem conta".
  const montadoRef = useRef(true);
  const pagosRef = useRef(pagos);
  const contaRef = useRef(conta.conta);
  const aoMudarRef = useRef(aoMudarPagos);
  useEffect(() => {
    pagosRef.current = pagos;
    contaRef.current = conta.conta;
    aoMudarRef.current = aoMudarPagos;
  });
  useEffect(() => {
    aoMudarRef.current?.({ qtd: pagos.length, pinpad: pagos.some((x) => !!x.tef?.idAgente && !x.tef.semContaId) });
  }, [pagos]);
  useEffect(() => {
    montadoRef.current = true;
    return () => {
      montadoRef.current = false;
      const c = contaRef.current;
      for (const x of pagosRef.current) {
        if (x.tef?.idAgente) void guardarSemConta(x.tef, x.valor, `o caixa saiu da tela sem gravar a venda${c ? ` · ${c}` : ""}`);
      }
    };
  }, []);
  // Com pagamento do pinpad na conta (ou o pinpad esperando), fechar ou
  // recarregar a aba pergunta antes.
  const temTefNaConta = pinpadOcupado || pagos.some((x) => !!x.tef?.idAgente);
  useEffect(() => {
    if (!temTefNaConta) return;
    const segurar = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ""; };
    window.addEventListener("beforeunload", segurar);
    return () => window.removeEventListener("beforeunload", segurar);
  }, [temTefNaConta]);

  // ---------- a conta ----------
  const tipo = (forma: string) => tipoDe(forma, formas);
  const precoDeUm = (i: ItemDaConta) => i.preco;
  // Começa no item mais caro; quem está no caixa pode trocar.
  const itemFunc = funcionario
    ? conta.itens.find((i) => i.key === itemFuncKey) ?? conta.itens.reduce<ItemDaConta | null>((m, i) => (!m || precoDeUm(i) > precoDeUm(m) ? i : m), null)
    : null;
  const funcLigado = funcionario && !!itemFunc;
  const descDigitadoBruto = funcLigado ? 0 : descontoDigitado(conta.consumo, desconto, descontoPct);
  const acr = semAcrescimo ? 0 : Math.max(0, num(acrescimo));
  // Compra da equipe não usa cashback (já é desconto em folha).
  const tetoCashback = pagos.some((x) => tipo(x.forma) === "equipe") ? 0 : cashbackTeto;
  const c = calcularConta({
    bruto: conta.bruto,
    servFrac: conta.servFrac,
    desconto: descDigitadoBruto,
    funcionarioPreco: funcLigado ? itemFunc!.preco : null,
    dinheiro5: dinheiro5 && !funcLigado,
    acrescimo: acr,
    cashbackTeto: tetoCashback,
    pagos: pagos.map((x) => ({ valor: x.valor, dinheiro: tipo(x.forma) === "dinheiro", pctFunc: percentualFuncionario(tipo(x.forma)) })),
  });
  const descontoTotal = r2(c.desc + c.descFuncionario + c.descDinheiro);
  const troco = r2(pagos.reduce((s, x) => s + Math.max(0, (x.recebido ?? x.valor) - x.valor), 0));
  const usaSaldoCliente = pagos.some((x) => tipo(x.forma) === "saldo");
  const fatorDaForma = (forma: string) => c.fator({ dinheiro: tipo(forma) === "dinheiro", pctFunc: percentualFuncionario(tipo(forma)) });
  const rotuloDesconto = funcLigado
    ? `Funcionário (${itemFunc!.nome.split("\n")[0].trim().slice(0, 40)})`
    : convenio && c.desc > 0 ? rotuloConvenio(convenio) : null;
  // Total zerado só fecha sem pagamento se não foi por desconto: desconto de
  // 100% é Cortesia (o servidor recusa, CX-06).
  // E conta zerada (o cashback cobriu) não leva pagamento junto: tira antes.
  const zerouComPagamento = c.total < 0.005 && c.somaPagos >= 0.005;
  const fecha = (c.total < 0.005 && !(descontoTotal > 0) && !zerouComPagamento) || (c.total >= 0.005 && Math.abs(c.falta) < 0.01);
  const descontoDemais = c.total < 0.005 && descontoTotal > 0;
  const podeFinalizar = pronta && fecha && (!usaSaldoCliente || !!fiado);

  function escolherConvenio(cv: Convenio) {
    if (convenio?.nome === cv.nome) {
      setConvenio(null);
      setDesconto("");
      setDescontoPct(false);
      setDinheiro5(dinheiro5Padrao);
      return;
    }
    setFuncionario(false);
    setConvenio(cv);
    setDescontoPct(true);
    setDesconto(String(cv.pct).replace(".", ","));
    setDinheiro5(false);
  }
  function alternarFuncionario() {
    if (funcionario) {
      setFuncionario(false);
      setDinheiro5(dinheiro5Padrao);
      return;
    }
    setFuncionario(true);
    setConvenio(null);
    setDesconto("");
    setDescontoPct(false);
    setDinheiro5(false);
  }

  function montarDados(): DadosPagamento {
    return {
      pagamentos: pagos.filter((x) => x.valor > 0).map((x) => ({
        forma: x.forma, valor: x.valor, recebido: x.recebido ?? null, bandeira: x.bandeira ?? null, observacao: x.observacao ?? null,
        tef: x.tef ?? null, valeCodigo: x.valeCodigo ?? null, colaboradorId: x.colaboradorId ?? null, colaboradorNome: x.colaboradorNome ?? null,
      })),
      desconto: descontoTotal,
      descDigitado: c.desc,
      descFuncionario: c.descFuncionario,
      descDinheiro: c.descDinheiro,
      acrescimo: acr,
      cashback: c.cashback,
      rotuloDesconto,
      funcionario: funcLigado,
      subtotal: conta.bruto,
      total: c.total,
      troco: troco > 0.005 ? troco : 0,
    };
  }
  function limpar() {
    pagosRef.current = [];
    setPagos([]);
    setDesconto("");
    setDescontoPct(false);
    setConvenio(null);
    setFuncionario(false);
    setItemFuncKey(null);
    setDinheiro5(dinheiro5Padrao);
    setAcrescimo("");
    setPessoas("");
  }

  function finalizar() {
    if (!podeFinalizar) {
      // Chamado pelo Pix (caiu) com a tela sem condição de fechar: avisa em vez de sumir.
      setMsg("Pix recebido, mas a conta ainda não fecha (confira os valores) e toque em Finalizar.");
      return;
    }
    if (confirmandoRef.current) return;
    confirmandoRef.current = true;
    const dados = montarDados();
    const comTef = pagos.filter((x) => x.tef?.idAgente);
    // Já confirmados no pinpad (o 1º de dois cartões, ou o que veio de
    // "Recebido sem conta"): depois da venda não precisam do agente.
    const jaConfirmados = new Set(comTef.filter((x) => x.tef!.confirmado).map((x) => x.tef!.idAgente));
    // Se a venda não gravar, o cartão NÃO pode ficar cobrado: desfaz no pinpad.
    // Cartão que já foi CONFIRMADO (a conta tinha dois: o primeiro é confirmado
    // antes de passar o segundo) não tem mais desfazer, só cancelamento: fica
    // em Cartões (TEF), e o caixa fica sabendo pelo texto que volta daqui.
    const desfazerTefs = async (motivo: string) => {
      const presos: string[] = [];
      for (const x of comTef) {
        // Veio de "Recebido sem conta": continua lá, nada a fazer.
        if (x.tef!.semContaId) continue;
        if (x.tef!.confirmado) {
          try { await registrarTefAvulso(x.tef!, x.valor, motivo); } catch { /* sem conexão: fica só no pinpad */ }
          presos.push(`${x.tef!.nsu ?? "?"} (${brl(x.valor)})`);
          continue;
        }
        await desfazerNoPinpad(x.tef!.idAgente, motivo);
      }
      return presos.length > 0
        ? ` O cartão NSU ${presos.join(" e ")} já tinha sido confirmado no pinpad e continua cobrado: ficou em Cartões (TEF), cancele por lá.`
        : "";
    };
    // O cartão foi desfeito (ou guardado em Cartões): sai da lista, senão um
    // segundo "Finalizar" gravava a venda com um cartão que já voltou.
    const tirarCartoes = () => setPagos((l) => l.filter((x) => !x.tef?.idAgente || !!x.tef.semContaId));

    setMsg(null);
    start(async () => {
      let r: RespostaReceber;
      try {
        r = await receber(dados);
      } catch {
        confirmandoRef.current = false;
        // A resposta pode ter se perdido DEPOIS de gravar (CX-05): antes de desfazer
        // o cartão, pergunta se a venda está lá (pelo NSU). Gravada → confirma o
        // cartão. Sem conseguir perguntar, tenta mais 2 vezes antes de desfazer.
        const aConferir = comTef.filter((x) => !x.tef!.semContaId && !x.tef!.confirmado);
        for (let tentativa = 0; aConferir.length > 0 && tentativa < 3; tentativa++) {
          try {
            const v = await conferirVendaGravada(aConferir.map((x) => ({ idAgente: x.tef!.idAgente, nsu: x.tef!.nsu ?? null })));
            if (v.gravada) {
              confirmarVendaGravada(v.tefRegistros.map((reg) => ({ ...reg, confirmado: jaConfirmados.has(reg.idAgente) })));
              limpar();
              setMsg("A conexão caiu, mas a venda tinha sido gravada: o cartão foi confirmado. Atualize a tela pra ver a conta fechada.");
              aoAtualizar?.();
              return;
            }
            break; // respondeu que não gravou: pode desfazer
          } catch {
            await new Promise((res) => setTimeout(res, 2000));
          }
        }
        const presos = await desfazerTefs("sem conexão ao gravar a venda");
        tirarCartoes();
        setMsg((comTef.length > 0
          ? "Sem conexão. A cobrança no cartão foi DESFEITA: passe de novo quando a conexão voltar."
          : "Sem conexão. Atualize a tela antes de tentar de novo (pode já ter recebido).") + presos);
        return;
      }
      confirmandoRef.current = false;
      if (!r.ok) {
        const presos = await desfazerTefs(r.mensagem || "a venda não foi aceita");
        const desfez = comTef.some((x) => !x.tef!.semContaId && !x.tef!.confirmado);
        if (r.limpar) limpar(); else tirarCartoes();
        setMsg((r.mensagem || "Não foi possível receber. Tente de novo.") + (desfez ? " A cobrança no cartão foi DESFEITA: passe de novo." : "") + presos);
        return;
      }
      // Venda gravada → confirma cada cartão no pinpad e registra no sistema,
      // fora da tela: o caixa não espera os ~3,9 s do CNF (DES-010).
      confirmarVendaGravada((r.tefRegistros ?? []).map((reg) => ({ ...reg, confirmado: jaConfirmados.has(reg.idAgente) })));
      limpar();
      aoReceber(dados, r);
    });
  }

  function executarOutra() {
    if (!outraAcao || proc || pinpadOcupado) return;
    const dados = montarDados();
    setMsg(null);
    start(async () => {
      try {
        const r = await outraAcao.executar(dados);
        if (!r.ok) { setMsg(r.mensagem || "Não consegui salvar. Tente de novo."); return; }
        pagosRef.current = [];
        setPagos([]);
      } catch {
        setMsg("Sem conexão. Confira a internet e tente de novo.");
      }
    });
  }

  // Trava (05/12/2026, pedido do Rafael): pagamento do pinpad na conta e a conta
  // fechou → finaliza sozinho. Antes a venda só gravava no botão "Finalizar";
  // esquecido (ou com F5), o cartão ficava aprovado sem venda e virava "Recebido
  // sem conta". Espera o pinpad soltar: ele ainda pode avisar que desfez um
  // cartão anterior desta conta.
  const autoFinalizados = useRef(new Set<string>());
  useEffect(() => {
    if (!aberta || proc || pinpadOcupado || !podeFinalizar) return;
    // Só quando o que entrou bate com o total (conta zerada não fecha por aqui).
    if (c.total < 0.005 || Math.abs(c.falta) >= 0.01) return;
    const doPinpad = pagos.filter((x) => x.tef?.idAgente && !x.tef.semContaId);
    if (doPinpad.length === 0 || doPinpad.every((x) => autoFinalizados.current.has(x.uid))) return;
    for (const x of doPinpad) autoFinalizados.current.add(x.uid);
    finalizar();
  });

  function tirarPagamento(uid: string) {
    const x = pagos.find((y) => y.uid === uid);
    if (x?.tef?.semContaId) {
      setMsg(`O ${x.forma} de ${brl(x.valor)} voltou pra "Recebido sem conta".`);
    } else if (x?.tef?.idAgente) {
      if (x.tef.confirmado) {
        // Já confirmado no pinpad (era o 1º de dois cartões): não desfaz mais,
        // fica em Cartões (TEF) pra cancelar por lá.
        registrarTefAvulso(x.tef, x.valor, "pagamento removido pelo caixa").catch(() => {});
        setMsg(`O cartão NSU ${x.tef.nsu ?? "?"} (${brl(x.valor)}) já tinha sido confirmado no pinpad e continua cobrado. Ficou em Cartões (TEF): cancele por lá.`);
      } else {
        void desfazerNoPinpad(x.tef.idAgente, "pagamento removido pelo caixa");
      }
    }
    setPagos((l) => l.filter((y) => y.uid !== uid));
  }

  if (!aberta) return null;

  const pilula = (ativo: boolean) => `inline-flex min-h-11 items-center gap-1.5 rounded-full px-4 text-sm font-semibold ${ativo ? "bg-texto text-painel-fundo" : "btn-secundario"}`;
  // O "Só salvar" não recebe: não aceita o que só existe recebendo (pinpad,
  // fiado, compra da equipe, vale-presente, cortesia).
  const outraBloqueada = !outraAcao || proc || pinpadOcupado || !fecha || pagos.length === 0
    || pagos.some((x) => !!x.tef?.idAgente || ["saldo", "equipe"].includes(tipo(x.forma)) || naoEntraNoCaixa(tipo(x.forma)));

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/60 p-3 sm:p-6" role="dialog" aria-modal="true" aria-label="Pagamento">
      <div className="w-full max-w-3xl rounded-cartao bg-painel-cartao">
        <div className="flex items-center justify-between gap-3 border-b border-borda px-4 py-3">
          <div className="min-w-0">
            <p className="text-lg font-bold text-texto">Pagamento</p>
            <p className="truncate text-xs text-texto-suave">{conta.subtitulo}</p>
          </div>
          <button
            onClick={() => { setMsg(null); aoVoltar(); }}
            disabled={pinpadOcupado || proc}
            title={pinpadOcupado ? "O pinpad está esperando o cliente. Espere terminar, ou cancele na maquininha." : undefined}
            className="btn-mini shrink-0"
          >
            ← Voltar
          </button>
        </div>
        <div className="p-4">
          {!pronta ? (
            <div className="space-y-3">
              <p className="py-10 text-center text-sm text-texto-fraco">Nenhum item para pagamento.</p>
              {msg && <p role="alert" className="rounded-controle bg-destaque px-3 py-2 text-sm text-texto">{msg}</p>}
            </div>
          ) : (
            <div className="space-y-3">
              {topo}

              {/* ---------- descontos de um toque: convênio e funcionário ---------- */}
              {(convenios.length > 0 || conta.itens.length > 0) && (
                <div>
                  <div className="flex flex-wrap gap-2">
                    {convenios.map((cv) => {
                      const ativo = convenio?.nome === cv.nome && !funcLigado;
                      return (
                        <button key={cv.nome} type="button" aria-pressed={ativo} onClick={() => escolherConvenio(cv)} className={pilula(ativo)}>
                          <Icone nome={ativo ? "certo" : "cracha"} tamanho={15} /> {rotuloConvenio(cv)}
                        </button>
                      );
                    })}
                    {conta.itens.length > 0 && (
                      <button type="button" aria-pressed={funcionario} onClick={alternarFuncionario} className={pilula(funcionario)}>
                        <Icone nome={funcionario ? "certo" : "pessoa"} tamanho={15} /> Funcionário
                      </button>
                    )}
                  </div>
                  {convenio && !funcLigado && <p className="mt-1 text-xs font-semibold text-texto-marca">Confira o crachá {convenio.nome} antes de receber. Não acumula com os 5% do dinheiro.</p>}
                  {funcLigado && (
                    <div className="mt-2 rounded-controle bg-superficie-suave p-2">
                      <p className="text-xs text-texto-suave">
                        Desconto de funcionário em <b>um</b> item: 30% no dinheiro e na Compra da equipe, 20% no cartão e no Pix. Em qual item?
                      </p>
                      <div role="radiogroup" aria-label="Item que ganha o desconto de funcionário" className="mt-1 max-h-44 space-y-1 overflow-y-auto">
                        {conta.itens.map((i) => {
                          const sel = itemFunc?.key === i.key;
                          return (
                            <button key={i.key} type="button" role="radio" aria-checked={sel} onClick={() => setItemFuncKey(i.key)}
                              className={`flex min-h-11 w-full items-center justify-between gap-2 rounded-controle px-3 py-1.5 text-left text-sm ${sel ? "bg-destaque text-texto-marca-pilula shadow-[inset_0_0_0_2px_var(--marca-primaria)]" : "bg-painel-cartao text-texto"}`}>
                              <span className="min-w-0 truncate font-medium">{i.nome.split("\n")[0]}</span>
                              <span className="shrink-0 font-numero font-semibold">{brl(i.preco)}</span>
                            </button>
                          );
                        })}
                      </div>
                      <p className="mt-1 text-xs text-texto-suave">
                        No dinheiro: − {brl(r2(itemFunc!.preco * 0.3))} · no cartão ou Pix: − {brl(r2(itemFunc!.preco * 0.2))}. Não acumula com outro desconto.
                      </p>
                    </div>
                  )}
                </div>
              )}

              {/* ---------- desconto digitado e acréscimo ---------- */}
              <div className={`grid gap-2 ${semAcrescimo ? "" : "grid-cols-2"}`}>
                <div>
                  <div className="mb-1 flex items-center justify-between">
                    <label htmlFor="pag-desconto" className="text-xs text-texto-suave">Desconto</label>
                    <span className="flex overflow-hidden rounded-controle border border-borda-forte text-mini" role="radiogroup" aria-label="Desconto em reais ou em percentual">
                      <button type="button" role="radio" aria-checked={!descontoPct} disabled={funcLigado} onClick={() => { setDescontoPct(false); setConvenio(null); }} className={`min-h-8 px-3 ${!descontoPct ? "bg-orange-500 text-marca-sobre-primaria" : "text-texto-suave"}`}>R$</button>
                      <button type="button" role="radio" aria-checked={descontoPct} disabled={funcLigado} onClick={() => setDescontoPct(true)} className={`min-h-8 px-3 ${descontoPct ? "bg-orange-500 text-marca-sobre-primaria" : "text-texto-suave"}`}>%</button>
                    </span>
                  </div>
                  <input
                    id="pag-desconto"
                    inputMode="decimal"
                    value={funcLigado ? "" : desconto}
                    disabled={funcLigado}
                    onChange={(e) => { setDesconto(e.target.value); setConvenio(null); }}
                    placeholder={funcLigado ? "funcionário" : descontoPct ? "0" : "0,00"}
                    className="campo w-full text-right disabled:opacity-50"
                  />
                  <label className={`mt-1 flex min-h-11 items-center gap-2 rounded-controle bg-superficie-suave px-2 text-xs text-texto ${funcLigado ? "opacity-50" : "cursor-pointer"}`}>
                    <input type="checkbox" checked={dinheiro5 && !funcLigado} disabled={funcLigado} onChange={(e) => setDinheiro5(e.target.checked)} className="h-4 w-4 accent-[var(--marca-primaria)]" />
                    <span className="inline-flex items-center gap-1.5"><Icone nome="dinheiro" tamanho={14} /> 5% no dinheiro (só no consumo)</span>
                  </label>
                  {descontoPct && c.desc > 0 && <p className="mt-0.5 text-right text-mini text-texto-suave">= {brl(c.desc)}</p>}
                </div>
                {!semAcrescimo && (
                  <div>
                    <label htmlFor="pag-acrescimo" className="mb-1 block text-xs text-texto-suave">Acréscimo (R$)</label>
                    <input id="pag-acrescimo" inputMode="decimal" value={acrescimo} onChange={(e) => setAcrescimo(e.target.value)} placeholder="0,00" className="campo w-full text-right" />
                  </div>
                )}
              </div>

              {/* ---------- resumo ---------- */}
              <div className="rounded-controle bg-superficie-suave p-2">
                {(conta.linhas ?? []).map((l) => (
                  <div key={l.rotulo} className="flex items-center justify-between text-sm text-texto-suave">
                    <span>{l.rotulo}</span>
                    <span className={l.riscado ? "line-through" : ""}>{l.valor != null ? brl(l.valor) : ""}</span>
                  </div>
                ))}
                <div className="flex items-center justify-between text-sm text-texto-suave">
                  <span>Subtotal</span>
                  <span>{brl(conta.bruto)}</span>
                </div>
                {c.desc > 0.005 && (
                  <div className="flex items-center justify-between text-sm text-texto-suave">
                    <span>{convenio ? rotuloConvenio(convenio) : "Desconto"}</span>
                    <span>− {brl(c.desc)}</span>
                  </div>
                )}
                {c.descFuncionario > 0.005 && (
                  <div className="flex items-center justify-between text-sm text-texto-suave">
                    <span>Desconto de funcionário</span>
                    <span>− {brl(c.descFuncionario)}</span>
                  </div>
                )}
                {c.descDinheiro > 0.005 && (
                  <div className="flex items-center justify-between text-sm text-texto-suave">
                    <span>Desconto do dinheiro (5% do consumo pago em dinheiro)</span>
                    <span>− {brl(c.descDinheiro)}</span>
                  </div>
                )}
                {acr > 0.005 && (
                  <div className="flex items-center justify-between text-sm text-texto-suave">
                    <span>Acréscimo</span>
                    <span>+ {brl(acr)}</span>
                  </div>
                )}
                {c.cashback > 0.005 && (
                  <div className="flex items-center justify-between text-sm text-ok-texto">
                    <span>Cashback usado</span>
                    <span>− {brl(c.cashback)}</span>
                  </div>
                )}
                <div className="mt-1 flex items-center justify-between text-lg font-black text-texto">
                  <span>Total</span>
                  <span className="font-numero">{brl(c.total)}</span>
                </div>
              </div>
              {descontoDemais && (
                <p role="alert" className="text-xs font-semibold text-urgente-texto">O desconto zerou a conta. Desconto de 100% não fecha: se é por conta da casa, use a forma Cortesia (ela pede o motivo).</p>
              )}

              {/* ---------- dividir por pessoa (calculadora) ---------- */}
              <div className="flex flex-wrap items-center gap-2 text-xs text-texto-suave">
                <span>Dividir por</span>
                {[2, 3, 4].map((n) => (
                  <button key={n} type="button" aria-pressed={num(pessoas) === n} onClick={() => setPessoas(num(pessoas) === n ? "" : String(n))}
                    className={`min-h-9 min-w-9 rounded-controle px-2 font-semibold ${num(pessoas) === n ? "bg-orange-500 text-marca-sobre-primaria" : "border border-borda-forte text-texto-suave"}`}>
                    {n}
                  </button>
                ))}
                <input aria-label="Número de pessoas" inputMode="numeric" value={pessoas} onChange={(e) => setPessoas(e.target.value)} placeholder="nº"
                  className="min-h-9 w-14 rounded-controle border border-borda-forte bg-painel-cartao px-1.5 text-center" />
                {num(pessoas) >= 2 && (
                  <span className="font-bold text-texto">= {brl(r2(c.total / Math.round(num(pessoas))))}/pessoa</span>
                )}
              </div>

              <PainelPagamentos
                formas={formas}
                total={c.total}
                pagos={pagos}
                onAdicionar={(x) => {
                  if (!montadoRef.current) return false;
                  setPagos((l) => [...l, x]);
                  setMsg(null);
                  return true;
                }}
                conta={conta.conta}
                onOcupado={setPinpadOcupado}
                comSemConta
                onRemover={tirarPagamento}
                onTefConfirmado={(uid) => setPagos((l) => l.map((p) => (p.uid === uid && p.tef ? { ...p, tef: { ...p.tef, confirmado: true } } : p)))}
                ativo={pronta && !proc}
                fatorDinheiro={c.fator({ dinheiro: true, pctFunc: 30 })}
                fatorDaForma={fatorDaForma}
                fiado={fiado}
                colaboradores={colaboradores}
                qrPix={pix ? (v, aoPagar) => <PixQr valor={v} descricao={pix.descricao} origem={pix.origem} onPago={aoPagar} compacto /> : undefined}
              />

              {usaSaldoCliente && !fiado && <p className="text-xs text-aviso-texto">{avisoFiado}</p>}
              {zerouComPagamento && <p className="text-xs text-aviso-texto">A conta zerou e ainda tem pagamento lançado: tire o pagamento (✕) pra finalizar.</p>}

              <button
                onClick={finalizar}
                disabled={proc || pinpadOcupado || !podeFinalizar}
                className="w-full rounded-controle bg-texto py-3 text-base font-semibold text-fundo hover:opacity-90 disabled:opacity-50"
              >
                {proc ? "Recebendo..." : c.falta > 0.005 ? `Falta lançar ${brl(c.falta)}` : `Finalizar ${brl(c.total)}`}
              </button>
              {outraAcao && (
                <button type="button" onClick={executarOutra} disabled={outraBloqueada} title={outraAcao.titulo} className="btn-secundario min-h-11 w-full text-sm">
                  {outraAcao.rotulo}
                </button>
              )}
              {msg && <p role="alert" className="rounded-controle bg-destaque px-3 py-2 text-sm text-texto">{msg}</p>}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
