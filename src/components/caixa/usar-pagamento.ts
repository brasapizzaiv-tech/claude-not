"use client";

// A CONTA e a proteção do pinpad da tela de pagamento, sem nenhum visual
// (Etapa 3 da atualização, 25/12/2026). Saiu de tela-pagamento.tsx sem mudar
// regra: a tela cheia do PDV e do Delivery e o caixa novo do salão usam esta
// mesma peça. Mexer em desconto, convênio, cashback, pinpad ou no "Finalizar"
// é aqui, uma vez só.
import { useEffect, useRef, useState, useTransition } from "react";
import { dinheiroOuZero } from "@/lib/dinheiro";
import type { Pagamento } from "@/components/caixa/usar-forma";
import { conferirVendaGravada, registrarTefAvulso } from "@/app/(painel)/salao/actions";
import { confirmarVendaGravada, desfazerNoPinpad, guardarSemConta } from "@/lib/tef-guarda";
import { rotuloConvenio, type Convenio } from "@/lib/convenios";
import { tipoDe, type FormaOpcao } from "@/lib/formas-pagamento";
import { percentualFuncionario } from "@/lib/desconto-pdv";
import { calcularConta, descontoDigitado } from "@/lib/caixa-conta";
import type { TefDados } from "@/lib/tef-client";

const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const num = dinheiroOuZero;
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

export type OpcoesPagamento = {
  /** A tela está em uso: só assim a conta paga no pinpad fecha sozinha. */
  aberta: boolean;
  conta: ContaPagamento;
  formas: FormaOpcao[];
  fiado?: { nome: string; saldo: number; limite: number | null } | null;
  dinheiro5Padrao?: boolean;
  semAcrescimo?: boolean;
  pronta?: boolean;
  cashbackTeto?: number;
  descontoInicial?: number;
  /** Caixa novo: o botão principal já é a confirmação. Fecha sozinha com
   *  QUALQUER forma, não só pinpad, e se a venda não gravar nenhum pagamento
   *  fica lançado (os descontos ficam). */
  fechaSozinha?: boolean;
  outraAcao?: { rotulo: string; titulo?: string; executar: (dados: DadosPagamento) => Promise<{ ok: boolean; mensagem?: string | null }> };
  receber: (dados: DadosPagamento) => Promise<RespostaReceber>;
  aoReceber: (dados: DadosPagamento, resposta: Extract<RespostaReceber, { ok: true }>) => void;
  aoMudarPagos?: (info: { qtd: number; pinpad: boolean }) => void;
  aoAtualizar?: () => void;
};

export function usePagamento({
  aberta, conta, formas, fiado = null, dinheiro5Padrao = false, semAcrescimo = false, pronta = true,
  cashbackTeto = 0, descontoInicial = 0, fechaSozinha = false, outraAcao, receber, aoReceber, aoMudarPagos, aoAtualizar,
}: OpcoesPagamento) {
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
    const tirarCartoes = () => setPagos((l) => (fechaSozinha ? [] : l.filter((x) => !x.tef?.idAgente || !!x.tef.semContaId)));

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
    const doPinpad = pagos.filter((x) => fechaSozinha || (x.tef?.idAgente && !x.tef.semContaId));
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

  /** Põe um pagamento na conta. false = a tela já saiu (o pinpad guarda em "Recebido sem conta"). */
  function lancarPagamento(x: Pagamento): boolean {
    if (!montadoRef.current) return false;
    setPagos((l) => [...l, x]);
    setMsg(null);
    return true;
  }
  function marcarConfirmado(uid: string) {
    setPagos((l) => l.map((p) => (p.uid === uid && p.tef ? { ...p, tef: { ...p.tef, confirmado: true } } : p)));
  }

  return {
    proc, desconto, setDesconto, descontoPct, setDescontoPct, convenio, setConvenio, funcionario, itemFunc, setItemFuncKey, funcLigado,
    dinheiro5, setDinheiro5, acrescimo, setAcrescimo, acr, pagos, pessoas, setPessoas, msg, setMsg, pinpadOcupado, setPinpadOcupado,
    tipo, c, troco, usaSaldoCliente, fatorDaForma, zerouComPagamento, fecha, descontoDemais, podeFinalizar, descontoTotal,
    escolherConvenio, alternarFuncionario, limpar, finalizar, executarOutra, tirarPagamento, lancarPagamento, marcarConfirmado,
  };
}
export type PagamentoDaConta = ReturnType<typeof usePagamento>;
