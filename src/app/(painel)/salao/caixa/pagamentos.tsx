"use client";

// Painel de pagamento do caixa, no formato que o Rafael já conhecia do Consumer:
// a conta aceita VÁRIOS pagamentos até "Falta pagar" zerar; cada forma tem uma
// tecla de atalho; ao escolher a forma abre um passo com o valor já selecionado,
// botão de "auto preencher o que falta", cédulas (Shift soma), observação e,
// no cartão, a bandeira. Enter salva, Esc volta.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { agenteAceitaModalidade, motivoRecusa, tefConfirmar, tefDisponivel, tefPix, tefVenda, type ModalidadeDebito, type TefDados, type TefStatus } from "@/lib/tef-client";
import { aguardarConfirmacoes, anotarAprovada, anotarCobranca, anotarRecusa, esquecerCobranca, guardarSemConta, resgatarPendente } from "@/lib/tef-guarda";
import { listarTefSemConta, resolverTefSemConta, type TefSemConta } from "@/app/(painel)/salao/actions";
import { BotaoAcao } from "@/components/enviar";
import { confirmar as perguntarSeOk } from "@/components/dialogo";
import { atalhoDoTipo, codigoDaForma, ehCartaoTipo, iconeDoTipo, naoEntraNoCaixa, formaPelaBandeira, tefDoTipo, tipoDe, type FormaOpcao, type TipoForma } from "@/lib/formas-pagamento";
import { Icone } from "@/components/icone";
import { CampoVale } from "@/components/campo-vale";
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
const num = (s: string) => Number(String(s).replace(/\./g, "").replace(",", ".")) || 0;
const cent = (n: number) => Math.round(n * 100) / 100;
// Identificador local de um pagamento lançado (fora do componente: o compilador
// do React não deixa chamar Date.now/Math.random dentro do render).
const novoUid = () => `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
const nomeTef = (t: TefDados["tipo"] | null) =>
  t === "pix" ? "Pix" : t === "credito" ? "Crédito" : t === "debito" ? "Débito" : t === "voucher" ? "Vale" : "Pagamento";
const horaCurta = (iso: string) =>
  new Date(iso).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

// Comportamento de cada forma vem do TIPO (cadastro em /formas-pagamento);
// forma antiga ou fixa cai na regra pelo nome.
function testesDeForma(formas: FormaOpcao[]) {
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
const CEDULAS = [2, 5, 10, 20, 50, 100];
const BANDEIRAS: { tecla: string; nome: string }[] = [
  { tecla: "V", nome: "Visa" },
  { tecla: "M", nome: "Master" },
  { tecla: "E", nome: "Elo" },
  { tecla: "X", nome: "Amex" },
  { tecla: "S", nome: "Outra" },
];

/** A conta em que o pagamento "sem conta" foi cobrado (vem depois do " · " no motivo). */
function contaDoSemConta(sc: TefSemConta): string | null {
  const i = sc.motivo.indexOf(" · ");
  return i >= 0 ? sc.motivo.slice(i + 3).trim() || null : null;
}

export function PainelPagamentos({
  formas,
  total,
  pagos,
  onAdicionar,
  onRemover,
  onTefConfirmado,
  ativo,
  fiado,
  qrPix,
  colaboradores = [],
  fatorDinheiro = 1,
  fatorDaForma,
  conta = "",
  onOcupado,
  comSemConta = false,
}: {
  formas: FormaOpcao[];
  total: number;
  pagos: Pagamento[];
  /** false = a tela que ia receber não existe mais (o caixa saiu): o pinpad
   *  aprovado depois disso vai pra "Recebido sem conta" em vez de sumir. */
  onAdicionar: (p: Pagamento) => boolean | void;
  onRemover: (uid: string) => void;
  // Um cartão já lançado foi confirmado (CNF) no pinpad antes de passar o
  // próximo — o dono da lista marca `tef.confirmado` nele.
  onTefConfirmado?: (uid: string) => void;
  ativo: boolean; // a tela está pronta pra receber (tem itens)
  fiado?: { nome: string; saldo: number; limite: number | null } | null;
  qrPix?: (valor: number, aoPagar: () => void) => React.ReactNode;
  colaboradores?: ColabMini[];
  /** Desconto do dinheiro (5% só no consumo, nunca nos 10%): o que falta, se
   *  for pago em dinheiro, é o "falta" × este fator. 1 = sem desconto. */
  fatorDinheiro?: number;
  /** Desconto que depende da forma (funcionário: 30% dinheiro, 20% cartão/Pix): o
   *  que falta, pago nesta forma, é o "falta" × este fator. Quando vem, vale no
   *  lugar do fatorDinheiro (que fica só pra dica "no dinheiro"). */
  fatorDaForma?: (forma: string) => number;
  /** De que conta é (ex.: "Comandas #238, #239"): vai junto se o pagamento ficar sem conta. */
  conta?: string;
  /** O pinpad está esperando o cliente: o dono da tela trava a saída. */
  onOcupado?: (ocupado: boolean) => void;
  /** Mostra os pagamentos do pinpad que ficaram sem conta, pra usar nesta. */
  comSemConta?: boolean;
}) {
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
  }, [recarregarSemConta]);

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
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [forma, formas, ativo, falta, tefEtapa]);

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

  const btn = "rounded-cartao border px-3 py-2 text-sm font-semibold transition";
  const campo = "campo w-full";

  return (
    <div className="space-y-3">
      {/* ---------- recebido na maquininha sem conta (BUG-001) ---------- */}
      {recadoGuarda && <p className="rounded-controle bg-destaque px-3 py-2 text-sm text-texto">{recadoGuarda}</p>}
      {semContaFora.length > 0 && (
        <div className="rounded-cartao bg-destaque p-3">
          <p className="text-sm font-bold text-texto">Recebido na maquininha sem conta</p>
          <p className="mt-0.5 text-xs text-texto-suave">
            O cliente pagou, mas a venda não foi lançada. Se for desta conta, use aqui. Se não for de nenhuma, cancele em Cartões (TEF) pra devolver.
          </p>
          <ul className="mt-2 space-y-1.5">
            {semContaFora.map((sc) => (
              <li key={sc.id} className="flex flex-wrap items-center gap-2 rounded-controle bg-painel-cartao px-3 py-2">
                <span className="min-w-0 flex-1 text-sm text-texto">
                  <span className="font-semibold">{nomeTef(sc.tef.tipo)}</span> · {horaCurta(sc.criadoEm)}
                  {sc.tef.nsu ? <span className="text-texto-fraco"> · NSU {sc.tef.nsu}</span> : null}
                  {contaDoSemConta(sc) && <span className="block text-xs font-semibold text-texto">Cobrado na {contaDoSemConta(sc)}</span>}
                  {sc.motivo && <span className="block truncate text-mini text-texto-fraco" title={sc.motivo}>{sc.motivo.split(" · ")[0]}</span>}
                </span>
                <span className="font-numero font-semibold tabular-nums text-texto">{brl(sc.valor)}</span>
                <button type="button" onClick={() => usarSemConta(sc)} disabled={!!tefEtapa} className="btn-principal !min-h-11 px-4 text-sm">
                  Usar nesta conta
                </button>
                <BotaoAcao aoClicar={() => resolverSemConta(sc)} disabled={!!tefEtapa} className="btn-secundario !min-h-11 px-4 text-sm">
                  Já resolvido
                </BotaoAcao>
              </li>
            ))}
          </ul>
          {avisoSemConta && <p role="status" className="mt-2 text-sm font-medium text-urgente-texto">{avisoSemConta}</p>}
        </div>
      )}

      {/* ---------- pagamentos já lançados ---------- */}
      {pagos.length > 0 && (
        <ul className="space-y-1">
          {pagos.map((p) => (
            <li key={p.uid} className="flex items-center gap-2 rounded-controle bg-superficie-suave px-2.5 py-1.5 text-sm">
              <span className="min-w-0 flex-1 truncate text-texto-suave">
                {p.forma}
                {p.bandeira ? <span className="text-texto-fraco"> · {p.bandeira}</span> : null}
                {p.tef ? <span className="ml-1 rounded bg-emerald-100 px-1 text-mini font-semibold text-ok-texto dark:bg-emerald-900/40 dark:text-emerald-300">TEF · NSU {p.tef.nsu ?? "—"}</span> : null}
                {p.observacao ? <span className="block truncate text-mini text-texto-fraco">{p.observacao}</span> : null}
              </span>
              <span className="font-semibold tabular-nums text-texto">{brl(p.valor)}</span>
              <button aria-label="Fechar" onClick={() => onRemover(p.uid)} title="Tirar este pagamento" className="btn-icone btn-perigo">✕</button>
            </li>
          ))}
        </ul>
      )}

      {/* ---------- total pago / falta pagar ---------- */}
      <div className="grid grid-cols-2 gap-2 cartao p-2.5">
        <div>
          <p className="text-mini text-texto-fraco">Total pago</p>
          <p className="text-xl font-black tabular-nums text-texto">{brl(somaPagos)}</p>
        </div>
        <div className="text-right">
          <p className="text-mini text-texto-fraco">{falta > 0.005 ? "Falta pagar" : "Fechou"}</p>
          <p className={`text-xl font-black tabular-nums ${falta > 0.005 ? "text-aviso-texto" : "text-ok-texto"}`}>
            {falta > 0.005 ? brl(falta) : "✓"}
          </p>
          {falta > 0.005 && fatorDinheiro < 0.9999 && (
            <p className="text-mini text-texto-suave">no dinheiro: <b className="text-texto">{brl(cent(falta * fatorDinheiro))}</b></p>
          )}
        </div>
        {trocoTotal > 0.005 && (
          <p className="col-span-2 text-right text-sm font-semibold text-ok-texto">Troco: {brl(trocoTotal)}</p>
        )}
      </div>

      {/* ---------- escolher a forma ---------- */}
      {!forma ? (
        falta > 0.005 && (
          <div>
            <p className="mb-1.5 text-mini text-texto-fraco">Adicionar pagamento</p>
            <div className="grid grid-cols-2 gap-2">
              {formas.map(({ nome: f }) => {
                const k = T.atalho(f);
                return (
                  <button
                    key={f}
                    onClick={() => abrir(f)}
                    disabled={!ativo}
                    className={`${btn} flex items-center gap-2 border-borda-forte text-left text-texto-suave hover:border-orange-500 hover:bg-orange-500/5 disabled:opacity-40 dark:border-borda-forte`}
                  >
                    <span className="flex h-4 items-center"><Icone nome={T.icone(f)} tamanho={15} /></span>
                    <span className="min-w-0 flex-1 truncate">
                      <span className="rounded bg-zinc-200 px-1 text-mini font-bold text-texto-suave dark:bg-zinc-700">{k}</span>{" "}
                      {f}
                    </span>
                  </button>
                );
              })}
            </div>
            <p className="mt-1.5 text-mini text-texto-fraco">Aperte a letra do atalho pra lançar direto.</p>
          </div>
        )
      ) : (
        /* ---------- passo da forma escolhida ---------- */
        <div className="rounded-cartao border-2 border-orange-500 p-3">
          <div className="mb-2 flex items-center justify-between">
            <p className="flex items-center gap-1.5 font-bold text-texto">
              <Icone nome={T.icone(forma)} tamanho={16} /> {forma}
            </p>
            <button onClick={fechar} className="btn-mini">Voltar (Esc)</button>
          </div>

          <input
            ref={campoRef}
            inputMode="decimal"
            value={valor}
            onChange={(e) => { setValor(e.target.value); setAviso(null); }}
            onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); if (tefAplica(forma)) passarNoCartao(); else salvar(); } }}
            disabled={!!tefEtapa}
            className={`${campo} text-center text-3xl font-black tabular-nums`}
          />

          <button
            onClick={() => cedula(faltaNo(forma), false)}
            className="mt-2 w-full rounded-controle border border-borda-forte px-3 py-2 text-sm text-texto-suave hover:border-orange-500"
          >
            <b>{brl(faltaNo(forma))}</b> <span className="text-texto-fraco">(faltando{fatorDe(forma) < 0.9999 ? ", já com o desconto" : ""})</span>
          </button>

          {T.dinheiro(forma) && (
            <>
              <div className="mt-2 grid grid-cols-3 gap-1.5">
                {CEDULAS.map((c) => (
                  <button
                    key={c}
                    onClick={(e) => cedula(c, e.shiftKey)}
                    className="rounded-controle border border-borda-forte py-2 text-sm font-semibold tabular-nums text-texto-suave hover:border-orange-500 dark:border-borda-forte"
                  >
                    {brl(c)}
                  </button>
                ))}
              </div>
              <p className="mt-1 text-mini text-texto-fraco">Clique para preencher. Segure Shift para somar.</p>
              {troco > 0.005 && <p className="mt-1 text-right text-sm font-bold text-ok-texto">Troco: {brl(troco)}</p>}
            </>
          )}

          {tefAplica(forma) && (
            <div className="mt-3 rounded-cartao border border-emerald-600/40 bg-emerald-50 p-3 dark:bg-emerald-950/30">
              {tefEtapa ? (
                <div className="text-center">
                  <p className="text-base font-bold text-emerald-800 dark:text-emerald-300">
                    {tefEtapa === "enviando" ? "Enviando pro pinpad…" : T.tef(forma) === "pix" ? "Aguardando o Pix no pinpad…" : "Aguardando o cartão no pinpad…"}
                  </p>
                  <p className="mt-1 text-xs text-ok-texto/80 dark:text-emerald-400/80">
                    {T.tef(forma) === "pix"
                      ? "O cliente lê o QR da maquininha com o app do banco. Assim que pagar, entra sozinho. Pra desistir, cancele no pinpad."
                      : "O cliente insere ou aproxima o cartão e digita a senha. Pra desistir, cancele no pinpad."}
                  </p>
                </div>
              ) : (
                <>
                  {T.tef(forma) === "credito" && (
                    <div className="mb-2 flex items-center gap-2">
                      <label className="text-xs font-semibold text-emerald-800/80 dark:text-emerald-300/80">Parcelas</label>
                      <select
                        value={parcelas}
                        onChange={(e) => setParcelas(Number(e.target.value))}
                        className="rounded-controle border border-emerald-600/40 bg-painel-cartao px-2 py-1.5 text-sm text-texto"
                      >
                        {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((n) => (
                          <option key={n} value={n}>{n === 1 ? "à vista" : `${n}x de ${brl(cent(aplica / n))}`}</option>
                        ))}
                      </select>
                      {parcelas > 1 && <span className="text-mini text-emerald-800/70 dark:text-emerald-400/70">parcelado pela loja (sem juros)</span>}
                    </div>
                  )}
                  {T.tef(forma) === "debito" && agenteAceitaModalidade(tef?.versao) && (
                    <div className="mb-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {([["avista", "À vista"], ["predatado", "Pré-datado"], ["parcelado", "Parcelado"]] as [ModalidadeDebito, string][]).map(([m, rot]) => (
                          <button key={m} type="button" onClick={() => { setModDebito(m); setParcelas(m === "parcelado" ? 2 : 1); }} aria-pressed={modDebito === m}
                            className={`min-h-9 rounded-full px-3 text-xs font-semibold ${modDebito === m ? "bg-texto text-fundo" : "bg-painel-cartao text-texto shadow-controle"}`}>
                            {rot}
                          </button>
                        ))}
                        {modDebito === "parcelado" && (
                          <select value={parcelas} onChange={(e) => setParcelas(Number(e.target.value))} className="rounded-controle border border-emerald-600/40 bg-painel-cartao px-2 py-1.5 text-sm text-texto">
                            {[2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((n) => <option key={n} value={n}>{`${n}x de ${brl(cent(aplica / n))}`}</option>)}
                          </select>
                        )}
                      </div>
                      {modDebito !== "avista" && (
                        <p className="mt-1 text-mini text-emerald-800/80 dark:text-emerald-300/80">
                          Só cartão <b>Banrisul (Banricompras)</b>.{modDebito === "predatado" ? " A data (ex.: 30 dias) o gerenciador pede na tela dele." : ""}
                        </p>
                      )}
                    </div>
                  )}
                  <button
                    onClick={passarNoCartao}
                    className="w-full rounded-cartao bg-texto py-3 text-base font-bold text-fundo hover:opacity-90"
                  >
                    {T.tef(forma) === "pix"
                      ? <><Icone nome="rapido" tamanho={15} className="mr-1.5" /> Mostrar QR na maquininha · {brl(cent(aplica))}</>
                      : <><Icone nome="cartao" tamanho={15} className="mr-1.5" /> Passar no cartão · {brl(cent(aplica))}{parcelas > 1 && (T.tef(forma) === "credito" || modDebito === "parcelado") ? ` em ${parcelas}x` : ""}{T.tef(forma) === "debito" && modDebito === "predatado" ? " pré-datado" : ""}</>}
                    <span className="ml-2 rounded bg-white/20 px-1.5 py-0.5 text-mini font-semibold">Enter</span>
                  </button>
                  <p className="mt-1.5 text-center text-mini text-emerald-800/70 dark:text-emerald-400/70">
                    Pinpad {tef?.terminal}{tef?.gerenciador ? "" : " · gerenciador de TEF não encontrado neste PC"}. Bandeira, NSU e autorização vêm sozinhos.
                  </p>
                </>
              )}
            </div>
          )}

          {T.cartao(forma) && !tefAplica(forma) && (
            <div className="mt-3">
              <p className="mb-1 text-mini text-texto-fraco">Bandeira</p>
              <div className="flex flex-wrap gap-1.5">
                {BANDEIRAS.map((b) => (
                  <button
                    key={b.nome}
                    onClick={() => { setBandeira(b.nome); setAviso(null); }}
                    className={`rounded-controle px-2.5 py-1.5 text-xs font-semibold ${
                      bandeira === b.nome
                        ? "bg-orange-500 text-marca-sobre-primaria"
                        : "border border-borda-forte text-texto-suave hover:border-orange-500  "
                    }`}
                  >
                    <span className="mr-1 opacity-60">{b.tecla}</span>{b.nome}
                  </button>
                ))}
              </div>
              <p className="mt-1 text-mini text-texto-fraco">Número da autorização e NSU vão vir sozinhos quando a maquininha for integrada.</p>
            </div>
          )}

          {T.fiado(forma) && (
            <div className="mt-3 rounded-controle bg-superficie-suave p-2 text-xs">
              {fiado ? (
                <>
                  <p className="text-texto-suave">
                    <b>{fiado.nome}</b> · já deve {brl(fiado.saldo)}
                    {fiado.limite != null ? ` · limite ${brl(fiado.limite)}` : " · sem limite"}
                  </p>
                  {fiado.limite != null && (
                    <p className={fiadoEstoura ? "mt-0.5 font-semibold text-urgente-texto" : "mt-0.5 text-texto-suave"}>
                      Com esta conta ficaria {brl(cent(fiado.saldo + aplica))}
                      {fiadoEstoura ? " — passa do limite." : "."}
                    </p>
                  )}
                </>
              ) : (
                <p className="text-aviso-texto">Vincule o cliente lá em cima pra usar o Saldo cliente.</p>
              )}
            </div>
          )}

          {T.equipe(forma) && (
            <div className="mt-3 rounded-controle bg-superficie-suave p-2">
              <p className="mb-1 text-mini text-texto-fraco">Funcionário</p>
              {colaboradores.length === 0 ? (
                <p className="text-xs text-aviso-texto">Nenhum funcionário ativo cadastrado.</p>
              ) : (
                <>
                  <input aria-label="Buscar pelo nome"
                    value={buscaColab}
                    onChange={(e) => setBuscaColab(e.target.value)}
                    placeholder="Buscar pelo nome…"
                    className="mb-1.5 w-full rounded-controle border border-borda-forte bg-white px-2 py-1.5 text-sm text-texto focus:border-orange-500 dark:border-borda-forte dark:bg-zinc-950"
                  />
                  <div className="max-h-36 overflow-y-auto rounded-controle border border-borda dark:border-borda-forte">
                    {colaboradores
                      .filter((c) => !buscaColab.trim() || c.nome.toLowerCase().includes(buscaColab.trim().toLowerCase()))
                      .slice(0, 40)
                      .map((c) => (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => setColabId(c.id === colabId ? "" : c.id)}
                          className={`flex w-full items-center justify-between px-2 py-1.5 text-left text-sm ${c.id === colabId ? "bg-orange-500 text-marca-sobre-primaria" : "hover:bg-superficie-suave "}`}
                        >
                          <span>{c.nome}</span>
                          <span className={`text-xs ${c.id === colabId ? "text-white/80" : "text-texto-fraco"}`}>
                            {c.aberto > 0 ? `já deve ${brl(c.aberto)}` : "em dia"}
                          </span>
                        </button>
                      ))}
                  </div>
                  <p className="mt-1 text-mini text-texto-suave">Vai pra conta da pessoa em Compras internas, pra descontar depois.</p>
                </>
              )}
            </div>
          )}

          {T.pix(forma) && qrPix && aplica > 0.005 && (
            <div className="mt-3">{qrPix(cent(aplica), salvar)}</div>
          )}

          {T.tipo(forma) === "vale_presente" && (
            <CampoVale
              vale={vale}
              // Vale de valor: já preenche o que dá pra usar. Vale de item: o caixa
              // digita quanto o item custa nesta conta (campo fica vazio de propósito).
              onVale={(v) => { setVale(v); if (v) setValor(v.item ? "" : cent(Math.min(falta, v.saldo)).toFixed(2).replace(".", ",")); }}
              semCodigo={valeSemCodigo}
              onSemCodigo={setValeSemCodigo}
              campoCls={campo}
            />
          )}
          {T.semDinheiro(forma) && (
            <p className="mt-3 rounded-controle bg-amber-50 px-3 py-2 text-xs text-aviso-texto dark:bg-amber-950/30 dark:text-amber-300">
              Fecha a conta sem entrar dinheiro: não conta no caixa nem no faturamento e não sai nota. Fica no relatório de cortesias e vales.
            </p>
          )}
          <label className="mt-3 block text-mini text-texto-fraco">
            {T.codigo(forma) ? `${T.codigo(forma)} (obrigatório)` : T.semDinheiro(forma) && !(T.tipo(forma) === "vale_presente" && !valeSemCodigo) ? "Motivo (obrigatório)" : "Observação"}
            <input
              value={obs}
              onChange={(e) => setObs(e.target.value.slice(0, 200))}
              onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); salvar(); } }}
              placeholder={T.codigo(forma) ? "digite o código" : T.semDinheiro(forma) && !(T.tipo(forma) === "vale_presente" && !valeSemCodigo) ? (T.tipo(forma) === "cortesia" ? "ex.: aniversário do cliente, cortesia da casa" : "ex.: vale nº 123, presente do João") : "opcional"}
              className={`${campo} mt-1 normal-case`}
            />
          </label>

          {aviso && <p role="status" className="mt-2 text-sm font-medium text-urgente-texto">{aviso}</p>}

          <div className="mt-3 flex gap-2">
            <button onClick={fechar} disabled={!!tefEtapa} className={`${btn} flex-1 border-borda-forte text-texto-suave disabled:opacity-40`}>
              Voltar
            </button>
            {tefAplica(forma) ? (
              <button
                onClick={() => { if (!bandeira) setBandeira("Outra"); salvar(); }}
                disabled={!!tefEtapa}
                title="Usou a maquininha avulsa? Lança sem passar no pinpad."
                className={`${btn} flex-[2] border-borda-forte text-texto-suave disabled:opacity-40 `}
              >
                Lançar sem passar no pinpad
              </button>
            ) : (
              <button
                onClick={salvar}
                className={`${btn} flex-[2] border-emerald-600 bg-texto text-fundo hover:opacity-90`}
              >
                ✓ Salvar {aplica > 0.005 ? brl(cent(aplica)) : ""}
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
