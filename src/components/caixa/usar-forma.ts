"use client";

// Lançar UMA forma de pagamento: valor, troco, bandeira, pinpad, vale-presente,
// funcionário, observação e as conferências de cada uma. Sem visual (Etapa 3 da
// atualização, 25/12/2026): saiu de pagamentos.tsx sem mudar regra. Quem desenha
// é o PainelPagamentos (PDV, Delivery e caixa antigo) e o caixa novo do salão.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { dinheiroOuZero } from "@/lib/dinheiro";
import { motivoRecusa, tefConfirmar, tefDisponivel, tefPix, tefVenda, type ModalidadeDebito, type TefDados, type TefStatus } from "@/lib/tef-client";
import { aguardarConfirmacoes, anotarAprovada, anotarCobranca, anotarRecusa, esquecerCobranca, guardarSemConta, resgatarPendente } from "@/lib/tef-guarda";
import { listarTefSemConta, resolverTefSemConta, type TefSemConta } from "@/app/(painel)/salao/actions";
import { confirmar as perguntarSeOk } from "@/components/dialogo";
import { atalhoDoTipo, codigoDaForma, ehCartaoTipo, iconeDoTipo, naoEntraNoCaixa, formaPelaBandeira, tefDoTipo, tipoDe, type FormaOpcao, type TipoForma } from "@/lib/formas-pagamento";
import type { ValeConsulta } from "@/app/(painel)/salao/caixa/vales/actions";
import { formatarCodigo } from "@/lib/vale-presente";

export type Pagamento = {
  uid: string;
  forma: string;
  valor: number;        // o que entra na conta
  recebido?: number;    // dinheiro: o que o cliente entregou (pra calcular troco)
  bandeira?: string | null;
  observacao?: string | null;
  tef?: TefDados | null;  // preenchido quando o cartão passou pelo pinpad (TEF)
  // Vale-presente com código (migration 0235): o servidor dá baixa no saldo.
  valeCodigo?: string | null;
  // "Compra da equipe": vai pra conta do funcionário em Compras internas.
  colaboradorId?: string | null;
  colaboradorNome?: string | null;
};
export type ColabMini = { id: string; nome: string; aberto: number };

const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const num = dinheiroOuZero;
const cent = (n: number) => Math.round(n * 100) / 100;
// Identificador local de um pagamento lançado (fora do componente: o compilador
// do React não deixa chamar Date.now/Math.random dentro do render).
const novoUid = () => `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
export const nomeTef = (t: TefDados["tipo"] | null) =>
  t === "pix" ? "Pix" : t === "credito" ? "Crédito" : t === "debito" ? "Débito" : t === "voucher" ? "Vale" : "Pagamento";
export const horaCurta = (iso: string) =>
  new Date(iso).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

// Comportamento de cada forma vem do TIPO (cadastro em /formas-pagamento);
// forma antiga ou fixa cai na regra pelo nome.
export function testesDeForma(formas: FormaOpcao[]) {
  const tipo = (f: string | null | undefined): TipoForma => tipoDe(f, formas);
  return {
    tipo,
    dinheiro: (f: string) => tipo(f) === "dinheiro",
    cartao: (f: string) => ehCartaoTipo(tipo(f)),
    pix: (f: string) => tipo(f) === "pix",
    fiado: (f: string) => tipo(f) === "saldo",
    equipe: (f: string) => tipo(f) === "equipe",
    // Cortesia / vale-presente: fecham a conta sem dinheiro e pedem o motivo.
    semDinheiro: (f: string) => naoEntraNoCaixa(tipo(f)),
    // Forma que exige código (ex.: cupom do Juntos Sicredi, migration 0240).
    codigo: (f: string) => codigoDaForma(f, formas),
    tef: (f: string) => tefDoTipo(tipo(f)),
    icone: (f: string) => iconeDoTipo(tipo(f)),
    // Tecla de atalho (a letra é mostrada no botão).
    atalho: (f: string) => atalhoDoTipo(tipo(f)) ?? f.trim().charAt(0).toUpperCase(),
  };
}
export const CEDULAS = [2, 5, 10, 20, 50, 100];
export const BANDEIRAS: { tecla: string; nome: string }[] = [
  { tecla: "V", nome: "Visa" },
  { tecla: "M", nome: "Master" },
  { tecla: "E", nome: "Elo" },
  { tecla: "X", nome: "Amex" },
  { tecla: "S", nome: "Outra" },
];

/** A conta em que o pagamento "sem conta" foi cobrado (vem depois do " · " no motivo). */
export function contaDoSemConta(sc: TefSemConta): string | null {
  const i = sc.motivo.indexOf(" · ");
  return i >= 0 ? sc.motivo.slice(i + 3).trim() || null : null;
}

export type OpcoesForma = {
  formas: FormaOpcao[];
  total: number;
  pagos: Pagamento[];
  /** false = a tela que ia receber não existe mais (o caixa saiu): o pinpad
   *  aprovado depois disso vai pra "Recebido sem conta" em vez de sumir. */
  onAdicionar: (p: Pagamento) => boolean | void;
  onRemover: (uid: string) => void;
  onTefConfirmado?: (uid: string) => void;
  ativo: boolean;
  fiado?: { nome: string; saldo: number; limite: number | null } | null;
  colaboradores?: ColabMini[];
  fatorDinheiro?: number;
  fatorDaForma?: (forma: string) => number;
  conta?: string;
  onOcupado?: (ocupado: boolean) => void;
  comSemConta?: boolean;
  /** Letra abre a forma, Esc fecha, letra da bandeira. O caixa novo tem as próprias (leitor de QR). */
  atalhos?: boolean;
  /** Muda a cada conta aberta: procura de novo o que ficou no pinpad e o "sem conta". */
  abertura?: string;
};

export function useForma({
  formas, total, pagos, onAdicionar, onRemover, onTefConfirmado, ativo, fiado, colaboradores = [], fatorDinheiro = 1, fatorDaForma,
  conta = "", onOcupado, comSemConta = false, atalhos = true, abertura = "",
}: OpcoesForma) {
  const T = useMemo(() => testesDeForma(formas), [formas]);
  const [forma, setForma] = useState<string | null>(null); // forma sendo lançada
  const [valor, setValor] = useState("");
  const [bandeira, setBandeira] = useState("");
  const [obs, setObs] = useState("");
  const [colabId, setColabId] = useState("");
  const [buscaColab, setBuscaColab] = useState("");
  const [vale, setVale] = useState<ValeConsulta | null>(null);
  const [valeSemCodigo, setValeSemCodigo] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);
  const [parcelas, setParcelas] = useState(1); // crédito (e débito parcelado) com pinpad; volta a 1 ao fechar
  // Débito do Banricompras: à vista, pré-datado ou parcelado pela loja.
  const [modDebito, setModDebito] = useState<ModalidadeDebito>("avista");
  const campoRef = useRef<HTMLInputElement>(null);
  // Agente TEF neste PC (pinpad integrado) e em que pé está a cobrança.
  const [tef, setTef] = useState<TefStatus | null>(null);
  const [tefEtapa, setTefEtapa] = useState<"" | "enviando" | "pinpad">("");
  // Pagamentos do pinpad que ficaram sem conta (BUG-001) e o recado da guarda.
  const [semConta, setSemConta] = useState<TefSemConta[]>([]);
  const [recadoGuarda, setRecadoGuarda] = useState<string | null>(null);
  const [avisoSemConta, setAvisoSemConta] = useState<string | null>(null);
  const recarregarSemConta = useCallback(async () => {
    if (!comSemConta) return;
    try { setSemConta(await listarTefSemConta()); } catch { /* sem conexão: tenta na próxima */ }
  }, [comSemConta]);
  useEffect(() => {
    const t = setTimeout(async () => {
      // Aba recarregada com o pinpad esperando: o pagamento ficou aprovado no
      // agente sem dono. Guarda já, sem esperar a próxima cobrança.
      if (comSemConta) {
        const daConta = pagos.filter((p) => p.tef?.idAgente && !p.tef.confirmado).map((p) => p.tef!.idAgente);
        const g = await resgatarPendente(daConta).catch(() => null);
        if (g?.recado) setRecadoGuarda(g.recado);
      }
      void recarregarSemConta();
    }, 0);
    return () => clearTimeout(t);
    // Só ao abrir o pagamento.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recarregarSemConta, abertura]);

  // Enquanto o pinpad espera o cliente, o dono da tela trava a saída da conta
  // e o navegador pergunta antes de fechar ou recarregar a aba.
  useEffect(() => {
    onOcupado?.(!!tefEtapa);
    if (!tefEtapa) return;
    const segurar = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ""; };
    window.addEventListener("beforeunload", segurar);
    return () => window.removeEventListener("beforeunload", segurar);
  }, [tefEtapa, onOcupado]);
  useEffect(() => () => onOcupado?.(false), [onOcupado]);


  const somaPagos = cent(pagos.reduce((s, p) => s + p.valor, 0));
  const semContaFora = semConta.filter((sc) => !pagos.some((p) => p.tef?.idAgente === sc.tef.idAgente && p.tef?.nsu === sc.tef.nsu));
  const falta = cent(total - somaPagos);
  // No dinheiro o que falta já vem com o desconto (o caixa recalcula o resto).
  const fatorDe = (f: string | null) => (!f ? 1 : fatorDaForma ? fatorDaForma(f) : T.dinheiro(f) ? fatorDinheiro : 1);
  const faltaNo = (f: string | null) => (fatorDe(f) < 0.9999 ? cent(falta * fatorDe(f)) : falta);
  const trocoTotal = cent(pagos.reduce((s, p) => s + Math.max(0, (p.recebido ?? p.valor) - p.valor), 0));

  // Abre o passo de uma forma com o que falta já preenchido.
  function abrir(f: string) {
    if (!ativo || falta <= 0.005) return;
    setForma(f);
    setRecadoGuarda(null);
    setValor(faltaNo(f).toFixed(2).replace(".", ","));
    setBandeira("");
    setObs("");
    setAviso(null);
    setVale(null);
    setValeSemCodigo(false);
  }
  function fechar() {
    setForma(null);
    setValor("");
    setBandeira("");
    setObs("");
    setAviso(null);
    setParcelas(1);
    setModDebito("avista");
    setColabId("");
    setBuscaColab("");
    setVale(null);
    setValeSemCodigo(false);
  }

  // Foco no valor assim que o passo abre (o caixa já digita por cima).
  useEffect(() => {
    if (!forma) return;
    const t = setTimeout(() => campoRef.current?.select(), 0);
    return () => clearTimeout(t);
  }, [forma]);

  // Atalhos de teclado. Só valem fora de campos de texto, pra não atrapalhar
  // quem está digitando busca, desconto ou observação.
  useEffect(() => {
    if (!atalhos) return;
    function onKey(e: KeyboardEvent) {
      const alvo = e.target as HTMLElement | null;
      const digitando = !!alvo && (alvo.tagName === "INPUT" || alvo.tagName === "TEXTAREA" || alvo.tagName === "SELECT" || alvo.isContentEditable);
      if (forma) {
        if (e.key === "Escape") { e.preventDefault(); if (!tefEtapa) fechar(); }
        // Bandeira por tecla, mas só com o foco no campo do valor (senão a letra
        // sumiria de dentro da observação).
        if (T.cartao(forma) && campoRef.current && document.activeElement === campoRef.current) {
          const b = BANDEIRAS.find((x) => x.tecla === e.key.toUpperCase());
          if (b) { e.preventDefault(); setBandeira(b.nome); setAviso(null); }
        }
        return;
      }
      if (digitando || e.ctrlKey || e.altKey || e.metaKey) return;
      const letra = e.key.toUpperCase();
      const f = formas.find((x) => T.atalho(x.nome) === letra)?.nome;
      if (f) { e.preventDefault(); abrir(f); }
    }
    // Na captura: o Esc fecha primeiro a forma aberta, e só o próximo fecha a tela de pagamento.
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [forma, formas, ativo, falta, tefEtapa, atalhos]);

  // Quanto o cliente entregou (dinheiro) x quanto entra na conta.
  const entregue = num(valor);
  // Nunca lança mais do que falta; no dinheiro a diferença vira troco.
  const aplica = cent(Math.min(entregue, faltaNo(forma)));
  const troco = forma && T.dinheiro(forma) ? Math.max(0, cent(entregue - faltaNo(forma))) : 0;

  const fiadoEstoura = useMemo(() => {
    if (!forma || !T.fiado(forma) || !fiado || fiado.limite == null) return null;
    const novo = cent(fiado.saldo + aplica);
    return novo > fiado.limite + 0.005 ? { novo, limite: fiado.limite, saldo: fiado.saldo } : null;
  }, [forma, fiado, aplica, T]);

  // Agente TEF neste PC? (pinpad integrado). Procura ao abrir a tela e de
  // tempos em tempos — se o programa for ligado depois, o botão aparece sozinho.
  useEffect(() => {
    let vivo = true;
    const olhar = async () => { const s = await tefDisponivel(); if (vivo) setTef(s); };
    const t0 = setTimeout(olhar, 0);
    const t = setInterval(olhar, 15000);
    return () => { vivo = false; clearTimeout(t0); clearInterval(t); };
  }, []);
  const tefAplica = (f: string | null) => !!f && !!tef && T.tef(f) !== null;

  // Manda o valor pro pinpad; aprovado → vira pagamento já com NSU/bandeira.
  async function passarNoCartao() {
    if (!forma || !tef || tefEtapa) return;
    const tipo = T.tef(forma);
    if (!tipo) return;
    if (!(aplica > 0.005)) { setAviso("Informe o valor."); return; }
    setAviso(null);
    setTefEtapa("enviando");
    try {
      // A venda anterior pode estar confirmando no pinpad (fora da tela).
      await aguardarConfirmacoes();
      // Dois cartões na mesma conta: o gerenciador exige que a transação
      // anterior esteja confirmada (CNF) ou desfeita antes de começar outra.
      // Até 24/09 o caixa só confirmava depois de gravar a venda inteira, e o
      // agente — seguindo a regra — DESFAZIA o primeiro cartão em silêncio ao
      // receber o segundo. Então o cartão que já passou é confirmado aqui,
      // antes do próximo. Daí em diante ele não tem mais "desfazer": se a
      // venda não gravar, vai pra Cartões (TEF) pra ser cancelado (quem cuida
      // disso é a tela de receber).
      for (const p of pagos) {
        if (!p.tef?.idAgente || p.tef.confirmado) continue;
        const c = await tefConfirmar(p.tef.idAgente);
        if (!c.ok) { setAviso(`Não consegui confirmar o cartão anterior (NSU ${p.tef.nsu ?? "?"}): ${c.erro || "o agente não respondeu"}.`); return; }
        if (c.aviso) {
          // Outra tela pode ter guardado este em "Recebido sem conta" (a guarda
          // confirma antes de guardar): aí ele vale, e a venda liga aquela linha.
          const guardado = comSemConta
            ? (await listarTefSemConta().catch(() => [])).some((x) => x.tef.idAgente === p.tef!.idAgente && x.tef.nsu === p.tef!.nsu)
            : false;
          if (guardado) { onTefConfirmado?.(p.uid); continue; }
          setAviso(`O cartão anterior (NSU ${p.tef.nsu ?? "?"}) não está mais em aberto no agente — deve ter sido desfeito. Tire esse pagamento da conta e passe o cartão de novo.`);
          return;
        }
        onTefConfirmado?.(p.uid);
      }
      // O que ainda estiver aprovado no agente não é desta conta (os desta
      // acabaram de ser confirmados): é de uma tela que saiu no meio. O agente
      // desfaria ao receber a cobrança nova — então guarda antes (BUG-001).
      const g = await resgatarPendente();
      if (g.bloquear) { setAviso(g.bloquear); return; }
      if (g.recado) { setRecadoGuarda(g.recado); void recarregarSemConta(); }
      anotarCobranca(tipo, cent(aplica), conta);
      setTefEtapa("pinpad");
      // Pix na maquininha: o QR aparece no pinpad e o agente só responde quando
      // o cliente paga (ou cancela). Daí pra frente é igual ao cartão.
      const r = tipo === "pix"
        ? await tefPix({ valor: cent(aplica) })
        : await tefVenda({
            valor: cent(aplica),
            tipo,
            parcelas: tipo === "credito" || (tipo === "debito" && modDebito === "parcelado") ? parcelas : 1,
            ...(tipo === "debito" && modDebito !== "avista" ? { modalidade: modDebito } : {}),
          });
      if (!r.ok) {
        esquecerCobranca();
        anotarRecusa({ status: "erro", tipo, valor: cent(aplica), parcelas, terminal: tef.terminal, hostname: tef.hostname, mensagem: r.erro, conta });
        setAviso(r.erro || "O TEF não respondeu.");
        return;
      }
      if (!r.aprovada) {
        esquecerCobranca();
        const motivo = motivoRecusa(r);
        anotarRecusa({ status: "negada", tipo, valor: cent(aplica), parcelas, terminal: r.terminal ?? tef.terminal, hostname: tef.hostname, rede: r.rede, bandeira: r.bandeira, produto: r.produto, panMascarado: r.panMascarado, mensagem: motivo.registro, conta });
        setAviso(`${tipo === "pix" ? "Pix" : "Cartão"} não aprovado: ${motivo.tela}.`);
        return;
      }
      const dados: TefDados = {
        idAgente: r.idAgente || "",
        terminal: r.terminal ?? null,
        nsu: r.nsu ?? null,
        nsuHost: r.nsuHost ?? null,
        autorizacao: r.autorizacao ?? null,
        rede: r.rede ?? null,
        bandeira: r.bandeira ?? null,
        produto: r.produto ?? null,
        tipo,
        parcelas: Number(r.parcelas) || (tipo === "credito" ? parcelas : 1),
        panMascarado: r.panMascarado ?? null,
        viaCliente: r.viaCliente ?? [],
        viaLoja: r.viaLoja ?? [],
        requerConfirmacao: !!r.requerConfirmacao,
        confirmado: false,
      };
      anotarAprovada(dados);
      // PAG-06: cartão de vale passado como débito (ex.: LECARD VOUCHER) iria
      // pra NFC-e como "cartão de débito" (04) e não vale-refeição (11). Pela
      // bandeira que o pinpad devolve, lança na forma de vale do cadastro.
      const trocou = formaPelaBandeira(forma, dados, formas);
      const formaVale = trocou !== forma ? trocou : undefined;
      if (formaVale) setAviso(`A bandeira é ${dados.bandeira}: entrou como ${formaVale}, não como débito.`);
      const aceito = onAdicionar({
        uid: novoUid(),
        forma: formaVale ?? forma,
        valor: cent(aplica),
        bandeira: dados.bandeira || bandeira || null,
        observacao: obs.trim() || null,
        tef: dados,
      });
      // O cliente pagou depois que o caixa saiu da conta (comanda 238, 31/10):
      // não tem mais onde pôr. Confirma e guarda em "Recebido sem conta" — antes
      // isso ficava pendente e o agente devolvia o dinheiro na venda seguinte.
      if (aceito === false) {
        await guardarSemConta(dados, cent(aplica), `aprovado depois que o caixa saiu da conta${conta ? ` · ${conta}` : ""}`);
        return;
      }
      // Rede de segurança: se mesmo assim o agente desfez um cartão anterior
      // DESTA conta, o caixa fica sabendo e aquele pagamento sai da conta.
      // (Antes o aviso aparecia na conta de outro cliente, sem nada a ver.)
      const antigo = r.desfeitaAnterior ? pagos.find((p) => p.tef?.idAgente === r.desfeitaAnterior?.id) : undefined;
      if (r.desfeitaAnterior && antigo) {
        onRemover(antigo.uid);
        setAviso(`O agente DESFEZ o cartão anterior (NSU ${r.desfeitaAnterior.nsu ?? "?"}, ${brl(r.desfeitaAnterior.valor)}) porque estava sem confirmação. Esse pagamento saiu da conta — passe o cartão de novo.`);
        return;
      }
      if (r.desfeitaAnterior) {
        setRecadoGuarda(`Atenção: o pinpad desfez um pagamento anterior de ${brl(r.desfeitaAnterior.valor)} (NSU ${r.desfeitaAnterior.nsu ?? "?"}) que não era desta conta e estava sem lançamento. Esse valor volta pro cliente.`);
      }
      fechar();
    } catch {
      setAviso("O agente TEF não respondeu. Confira o ícone na bandeja.");
    } finally {
      setTefEtapa("");
    }
  }

  // Pagamento do pinpad que ficou sem conta entra nesta, já confirmado: a venda
  // liga aquela transação (não cobra de novo nem cria outra).
  async function usarSemConta(sc: TefSemConta) {
    setAvisoSemConta(null);
    if (!ativo) { setAvisoSemConta("Escolha os itens da conta antes."); return; }
    if (sc.valor > falta + 0.005) { setAvisoSemConta(`Esse pagamento é de ${brl(sc.valor)} e nesta conta falta ${brl(falta)}.`); return; }
    // Foi cobrado em outra conta: pergunta antes, pra não pagar a conta de um
    // cliente com o cartão de outro (05/12/2026).
    const era = contaDoSemConta(sc);
    if (era && conta && era !== conta) {
      const ok = await perguntarSeOk(`Esse pagamento foi feito na ${era}. Usar nesta conta (${conta})?`, {
        detalhe: "Só use se for o mesmo cliente. Se não for, deixe na lista ou cancele em Cartões (TEF).",
        okTexto: "Usar nesta conta",
      });
      if (!ok) return;
    }
    const f = (sc.tef.tipo ? formas.find((x) => T.tef(x.nome) === sc.tef.tipo)?.nome : undefined) ?? (forma && T.tef(forma) ? forma : null);
    const tipo = sc.tef.tipo ?? (f ? T.tef(f) : null);
    if (!f || !tipo) { setAvisoSemConta("Não ficou anotado se foi Pix ou cartão: abra a forma certa (ex.: Pix na máquina) e toque de novo em Usar nesta conta."); return; }
    const aceito = onAdicionar({
      uid: novoUid(),
      forma: f,
      valor: sc.valor,
      bandeira: sc.tef.bandeira,
      observacao: null,
      tef: { ...sc.tef, tipo, requerConfirmacao: false, confirmado: true, semContaId: sc.id },
    });
    // Some da lista enquanto estiver na conta (semContaFora); tirou da conta, volta.
    if (aceito === false) setAvisoSemConta("A tela não está pronta. Feche o pagamento e abra de novo.");
  }
  async function resolverSemConta(sc: TefSemConta) {
    const ok = await perguntarSeOk(`Tirar o ${nomeTef(sc.tef.tipo)} de ${brl(sc.valor)} da lista?`, {
      detalhe: "Só se ele já foi lançado à mão, ou se não era de nenhuma conta daqui. Pra devolver o dinheiro ao cliente, cancele em Cartões (TEF).",
      okTexto: "Tirar da lista",
    });
    if (!ok) return;
    const r = await resolverTefSemConta(sc.id);
    if (!r.ok) { setAvisoSemConta(r.mensagem); return; }
    setSemConta((l) => l.filter((x) => x.id !== sc.id));
  }

  function salvar() {
    if (!forma) return;
    if (!(aplica > 0.005)) {
      setAviso(T.tipo(forma) === "vale_presente" && !valeSemCodigo && vale?.item ? `Digite quanto custa nesta conta o item do vale (${vale.item}).` : "Informe o valor.");
      return;
    }
    if (T.fiado(forma) && !fiado) { setAviso("Vincule o cliente antes de usar o Saldo cliente."); return; }
    if (T.equipe(forma) && !colabId) { setAviso("Escolha o funcionário."); return; }
    const comCodigo = T.tipo(forma) === "vale_presente" && !valeSemCodigo;
    if (comCodigo && !vale) { setAviso("Digite o código do vale e toque em Conferir."); return; }
    if (comCodigo && vale && !vale.item && aplica > vale.saldo + 0.005) { setAviso(`O vale só tem ${brl(vale.saldo)}. Lance esse valor e o resto em outra forma.`); return; }
    if (T.semDinheiro(forma) && !comCodigo && !obs.trim()) { setAviso("Escreva o motivo na observação (ex.: aniversário, nº do vale)."); return; }
    const pedeCodigo = T.codigo(forma);
    if (pedeCodigo && !obs.trim()) { setAviso(`Preencha o ${pedeCodigo.toLowerCase()}.`); return; }
    if (fiadoEstoura) {
      setAviso(`Passa do limite: ${fiado?.nome} já deve ${brl(fiadoEstoura.saldo)} e o limite é ${brl(fiadoEstoura.limite)}.`);
      return;
    }
    if (T.cartao(forma) && !bandeira && !tefAplica(forma)) { setAviso("Escolha a bandeira."); return; }
    onAdicionar({
      uid: novoUid(),
      forma,
      valor: cent(aplica),
      recebido: T.dinheiro(forma) ? cent(entregue) : undefined,
      bandeira: bandeira || null,
      observacao: comCodigo && vale ? `Vale ${formatarCodigo(vale.codigo)}${obs.trim() ? ` · ${obs.trim()}` : ""}` : pedeCodigo ? `${pedeCodigo}: ${obs.trim()}` : obs.trim() || null,
      valeCodigo: comCodigo && vale ? vale.codigo : null,
      colaboradorId: T.equipe(forma) ? colabId : null,
      colaboradorNome: T.equipe(forma) ? (colaboradores.find((c) => c.id === colabId)?.nome ?? null) : null,
    });
    fechar();
  }

  // Clique na cédula: preenche; com Shift, soma ao que já está lá.
  function cedula(v: number, somar: boolean) {
    setValor((atual) => (somar ? cent(num(atual) + v) : v).toFixed(2).replace(".", ","));
    setAviso(null);
    campoRef.current?.focus();
  }

  return {
    T, forma, valor, setValor, bandeira, setBandeira, obs, setObs, colabId, setColabId, buscaColab, setBuscaColab, vale, setVale,
    valeSemCodigo, setValeSemCodigo, aviso, setAviso, parcelas, setParcelas, modDebito, setModDebito, campoRef, tef, tefEtapa,
    recadoGuarda, avisoSemConta, semContaFora, somaPagos, falta, fatorDe, faltaNo, trocoTotal, abrir, fechar, entregue, aplica, troco,
    fiadoEstoura, tefAplica, passarNoCartao, usarSemConta, resolverSemConta, salvar, cedula,
  };
}
export type FormaSendoLancada = ReturnType<typeof useForma>;
