"use client";

// Caixa novo do salão (Etapa 3 da atualização, 25/12/2026): três colunas, sem
// janela por cima no caminho comum. Comanda → forma → receber.
//
// Aqui só se decide O QUE mostrar e QUANDO pode: a conta mora em ../usar-conta,
// os descontos e a proteção do pinpad em usar-pagamento e cada forma em
// usar-forma (as mesmas peças do caixa antigo, do PDV e do Delivery).
import { useEffect, useRef, useState, type ReactNode } from "react";
import { avisar, confirmar } from "@/components/dialogo";
import { BotaoAcao } from "@/components/enviar";
import { Icone } from "@/components/icone";
import { QuadroJanela } from "@/components/janela";
import { DescontosDaConta } from "@/components/caixa/descontos-da-conta";
import { useForma, type ColabMini } from "@/components/caixa/usar-forma";
import { usePagamento, type DadosPagamento } from "@/components/caixa/usar-pagamento";
import { documentoCompleto, notaDaForma, procurarComandas, separarFormas, type NotaEscolha } from "@/lib/caixa-novo";
import type { Convenio } from "@/lib/convenios";
import type { FormaOpcao } from "@/lib/formas-pagamento";
import { CupomRecibo } from "../cupom-recibo";
import { NotasPendentes, type Pendente } from "../notas-pendentes";
import { PagarParte } from "../pagar-parte";
import { emitirNotaDoRecebimento, useContaCaixa, type Comanda, type ItemMenu, type RecebimentoFeito } from "../usar-conta";
import { Consumo, type JanelaDoCaixa } from "./consumo";
import { JanelaCliente, JanelaProduto } from "./janelas";
import { ListaComandas } from "./lista-comandas";
import { Pagamento, type AcaoPrincipal } from "./pagamento";

const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const emTexto = (n: number) => n.toFixed(2).replace(".", ",");
const temJanela = () => !!document.querySelector('[role="dialog"], [role="alertdialog"]');
const telaLarga = () => window.matchMedia("(min-width: 1024px)").matches;

type Passo = "comanda" | "consumo" | "pagamento";
type Ultimo = { id: number; total: number; troco: number; contas: string; nota: "auto" | "sem" | "emitindo" | "ok"; notaTexto: string; ficouResto: boolean };
type NotaComProblema = { id: number; contas: string; erro: string; feito: RecebimentoFeito; doc: string; papel: boolean };

export function CaixaNovo({ comandas: vindas, formas, servPercent, autoAbrir, menu, pixAtivo, nfceAuto, notaDinheiro, colaboradores, convenios, pendentes, agoraInicial, titulo, botoes, resumo, aviso }: {
  comandas: Comanda[];
  formas: FormaOpcao[];
  servPercent: number;
  autoAbrir?: string;
  menu: ItemMenu[];
  pixAtivo: boolean;
  nfceAuto: boolean;
  /** Nota que já vem marcada no dinheiro (pdv_config). null = a pessoa escolhe. */
  notaDinheiro: NotaEscolha | null;
  colaboradores: ColabMini[];
  convenios: Convenio[];
  pendentes: Pendente[];
  agoraInicial: number;
  titulo: ReactNode;
  /** Botões do alto que vêm prontos do servidor (nota automática, entrada e saída, fechar). */
  botoes: ReactNode;
  /** Resumo do caixa: só vem pra quem é dono ou do Financeiro. */
  resumo?: ReactNode;
  aviso?: ReactNode;
}) {
  // Com cobrança em andamento a conta fica congelada: a lista se atualiza
  // sozinha, e um item novo no meio mudaria o valor já aprovado no pinpad.
  const [congelada, setCongelada] = useState<Comanda[] | null>(null);
  const comandas = congelada ?? vindas;
  const conta = useContaCaixa({ comandas, formas, servPercent, autoAbrir, menu, nfceAuto, tudoEntra: true });
  const { selComandas, sel, setSel, router } = conta;

  const [passo, setPasso] = useState<Passo>(autoAbrir ? "consumo" : "comanda");
  const [soPediu, setSoPediu] = useState(false);
  const [juntando, setJuntando] = useState(false);
  const [janela, setJanela] = useState<JanelaDoCaixa | "notas" | "resumo">(null);
  const [verOutras, setVerOutras] = useState(false);
  const [dividindo, setDividindo] = useState(false);
  const [tocado, setTocado] = useState(false); // digitou o valor: para de acompanhar o que falta
  const [outro, setOutro] = useState(false);
  const [verObs, setVerObs] = useState(false);
  const [pixAberto, setPixAberto] = useState(false);
  const [notaEscolhida, setNotaEscolhida] = useState<NotaEscolha | null>(null);
  const [doc, setDoc] = useState("");
  const [papel, setPapel] = useState(true);
  const [ultimo, setUltimo] = useState<Ultimo | null>(null);
  const [problemas, setProblemas] = useState<NotaComProblema[]>([]);
  // Acabou de receber: some da lista (ou espera, se ficou resto) até o servidor
  // devolver a comanda atualizada. O valor guardado é o que faltava antes.
  const [recebidas, setRecebidas] = useState<Record<string, { restante: number; inteira: boolean }>>({});
  const [agora, setAgora] = useState(agoraInicial);
  const buscaRef = useRef<HTMLInputElement>(null);
  const painelRef = useRef<HTMLElement>(null);
  const contador = useRef(0);

  const atualizada = (c: Comanda) => !recebidas[c.id] || Math.abs(recebidas[c.id].restante - c.restante) > 0.005;
  const aguardando = selComandas.some((c) => !atualizada(c));

  // ---------- a conta e a forma ----------
  // A nota tem que estar escolhida antes de cobrar: é o que deixa a conta fechar sozinha.
  const [notaPronta, setNotaPronta] = useState(false);
  const contaPag = {
    conta: conta.contaTexto,
    subtitulo: conta.contaTexto,
    bruto: conta.subtotalBruto,
    consumo: conta.consumoBase,
    servFrac: conta.servFrac,
    itens: conta.itensFuncionario,
  };
  const p = usePagamento({
    aberta: notaPronta, conta: contaPag, formas, fiado: conta.fiadoCli, dinheiro5Padrao: true, pronta: conta.temAlgo && selComandas.length > 0,
    fechaSozinha: true, aoMudarPagos: conta.setInfoPagos, aoAtualizar: () => router.refresh(),
    receber: async (dados) => { const r = await conta.receberConta(dados); if (!r.ok) router.refresh(); return r; },
    aoReceber,
  });
  const f = useForma({
    formas, total: p.c.total, pagos: p.pagos, onAdicionar: p.lancarPagamento, onRemover: p.tirarPagamento, onTefConfirmado: p.marcarConfirmado,
    ativo: conta.temAlgo && selComandas.length > 0 && !p.proc && !aguardando, fiado: conta.fiadoCli, colaboradores, fatorDaForma: p.fatorDaForma,
    conta: conta.contaTexto, onOcupado: p.setPinpadOcupado, comSemConta: true, atalhos: false, abertura: [...sel].join(","),
  });
  const { T, forma } = f;
  const travado = !!f.tefEtapa || p.proc || pixAberto;
  const parado = travado || p.pagos.length > 0;
  const motivoParado = f.tefEtapa ? "O pinpad está esperando o cliente." : pixAberto ? "Tem um QR de Pix esperando o cliente." : p.proc ? "Gravando o recebimento." : "Já tem pagamento lançado nesta conta.";

  if (parado && !congelada) setCongelada(vindas);
  if (!parado && congelada) setCongelada(null);
  // O valor acompanha o que falta (mudou o desconto, tirou o serviço), até a pessoa digitar.
  const valorCerto = forma ? emTexto(f.faltaNo(forma)) : "";
  if (forma && !tocado && !travado && f.valor !== valorCerto) f.setValor(valorCerto);
  // Trocou a forma, os itens ou o valor: o QR antigo não serve mais.
  if (pixAberto && (!forma || !T.pix(forma) || f.falta <= 0.005)) setPixAberto(false);
  // A comanda foi recebida (ou excluída) em outro caixa.
  const sumiram = congelada ? [] : [...sel].filter((id) => !comandas.some((c) => c.id === id));
  if (sumiram.length > 0) {
    setSel(new Set([...sel].filter((id) => !sumiram.includes(id))));
    if (sumiram.some((id) => !recebidas[id])) conta.setMsg("Essa comanda não está mais aberta: foi recebida em outro caixa ou excluída.");
  }

  // ---------- nota ----------
  const daNota = notaDaForma({ forma, pagas: p.pagos.map((x) => x.forma), formas, nfceAuto, notaDinheiro });
  const nota = notaEscolhida && daNota.opcoes.includes(notaEscolhida) ? notaEscolhida : daNota.padrao;
  const faltaNota = !nota ? "Escolha a nota fiscal" : nota === "cpf" && !documentoCompleto(doc) ? "Digite o CPF ou CNPJ" : null;
  if (notaPronta !== !faltaNota) setNotaPronta(!faltaNota);

  function limparTudo() {
    p.limpar();
    p.setMsg(null);
    f.fechar();
    setVerOutras(false); setDividindo(false); setTocado(false); setOutro(false); setVerObs(false); setPixAberto(false);
    setNotaEscolhida(null); setDoc(""); setPapel(true); setJuntando(false);
    conta.limparCarrinho();
    conta.setSoEscolhidos(false);
    conta.setExtras([]);
    conta.setClienteSel(null);
    conta.setCobrarServico(true);
    conta.setMsg(null);
  }

  function emitir(feito: RecebimentoFeito, id: number, contas: string, documento: string, imprimir: boolean) {
    const falhou = (erro: string) => {
      setUltimo((u) => (u?.id === id ? { ...u, nota: "sem", notaTexto: "A nota não saiu: veja o aviso." } : u));
      setProblemas((l) => [...l.filter((x) => x.id !== id), { id, contas, erro, feito, doc: documento, papel: imprimir }]);
    };
    return emitirNotaDoRecebimento(feito, documento, imprimir).then(
      (r) => {
        if (!r.ok) { falhou(r.mensagem); return; }
        setProblemas((l) => l.filter((x) => x.id !== id));
        setUltimo((u) => (u?.id === id ? { ...u, nota: "ok", notaTexto: r.mensagem.replace("✓ ", "") } : u));
      },
      () => falhou("Sem conexão. Confira em Notas fiscais antes de tentar de novo."),
    );
  }

  function aoReceber(dados: DadosPagamento) {
    const pagouLinha = new Set(conta.linhasCarrinho.map((l) => l.key));
    const marcas: typeof recebidas = {};
    for (const c of selComandas) marcas[c.id] = { restante: c.restante, inteira: !conta.parte && conta.linhas.filter((l) => l.comandaId === c.id).every((l) => pagouLinha.has(l.key)) };
    const contas = conta.contaTexto;
    const feito = conta.contaRecebida(dados);
    const id = ++contador.current;
    const vaiEmitir = !!feito && (nota === "semcpf" || nota === "cpf");
    const sobrou = Object.entries(marcas).filter(([, m]) => !m.inteira).map(([k]) => k);
    setUltimo({ id, ficouResto: sobrou.length > 0, total: dados.total, troco: dados.troco, contas, nota: vaiEmitir ? "emitindo" : nota === "auto" ? "auto" : "sem", notaTexto: vaiEmitir ? "Emitindo a nota…" : nota === "auto" ? "A nota sai sozinha em alguns minutos." : "Sem nota." });
    if (feito && vaiEmitir) void emitir(feito, id, contas, nota === "cpf" ? doc : "", papel);
    setRecebidas((r) => ({ ...r, ...marcas }));
    // Se a lista demorar a voltar do servidor, solta de novo (o servidor recusa receber duas vezes).
    setTimeout(() => setRecebidas((r) => Object.fromEntries(Object.entries(r).filter(([k]) => !(k in marcas)))), 20000);
    limparTudo();
    setSel(new Set(sobrou));
    setPasso(sobrou.length > 0 ? "pagamento" : "comanda");
    // Ficou resto na comanda: o foco fica no pagamento (as letras valem). Senão, volta pra busca.
    if (telaLarga()) setTimeout(() => (sobrou.length > 0 ? painelRef : buscaRef).current?.focus({ preventScroll: true }), 0);
  }

  // ---------- escolher comandas ----------
  async function podeMexer() {
    if (parado) { void avisar(motivoParado, "Termine de receber, ou tire o pagamento, antes de trocar de comanda."); return false; }
    if (conta.extras.length > 0 && !await confirmar("Trocar de comanda?", { detalhe: "O produto inserido agora só é gravado quando a conta é paga. Se trocar, ele sai.", okTexto: "Trocar" })) return false;
    return true;
  }
  async function escolher(id: string) {
    if (juntando) {
      if (parado) { void avisar(motivoParado); return; }
      if (sel.has(id)) conta.removeComanda(id); else conta.addComanda(id);
      return;
    }
    if (sel.size === 1 && sel.has(id)) { setPasso("consumo"); return; }
    if (!await podeMexer()) return;
    limparTudo();
    setSel(new Set([id]));
    conta.setBusca("");
    setPasso("consumo");
  }
  // A lista tem centenas de linhas memorizadas: a função não pode mudar a cada tecla.
  const escolherRef = useRef(escolher);
  useEffect(() => { escolherRef.current = escolher; });
  const [tocar] = useState(() => (id: string) => { void escolherRef.current(id); });

  const abertas = comandas.filter((c) => !(recebidas[c.id]?.inteira && !atualizada(c)));
  const lista = procurarComandas(abertas, conta.busca, soPediu);

  /** QR do cupom ou número digitado: SOMA à conta (vários cupons da mesma pessoa). */
  function ler(texto: string): boolean {
    if (!/[0-9a-f]{8}-[0-9a-f]{4}-/i.test(texto)) return false;
    if (parado) { conta.setBusca(""); void avisar(motivoParado, "Termine esta conta antes de ler outro cupom."); return true; }
    const leu = conta.tratarLeitura(texto);
    if (leu) { setPasso("consumo"); setTimeout(() => painelRef.current?.focus({ preventScroll: true }), 0); }
    return leu;
  }
  // ---------- forma ----------
  async function trocarForma(nome: string) {
    if (travado) { if (pixAberto) void avisar(motivoParado, "Cancele o QR antes de trocar a forma."); return; }
    f.fechar();
    setTocado(false); setOutro(false); setVerObs(false);
    setVerOutras(false);
    p.setMsg(null);
    if (forma !== nome) f.abrir(nome);
  }

  const aplica = f.aplica;
  const acao: AcaoPrincipal = (() => {
    const nada = () => {};
    const trava = (rotulo: string): AcaoPrincipal => ({ rotulo, fazer: nada, bloqueada: true });
    if (selComandas.length === 0) return trava("Escolha a comanda");
    if (aguardando) return trava("Atualizando a conta…");
    if (p.proc) return trava("Recebendo…");
    if (f.tefEtapa) return trava("Aguardando o pinpad…");
    if (!conta.temAlgo) return trava(conta.soEscolhidos ? "Marque os itens" : "Nada a pagar");
    if (faltaNota && (forma || p.pagos.length > 0)) return trava(faltaNota);
    if (p.podeFinalizar) return { rotulo: `Concluir ${brl(p.c.total)}`, fazer: p.finalizar, bloqueada: false };
    if (!forma) return trava(p.pagos.length > 0 ? `Falta receber ${brl(f.falta)}` : "Escolha a forma");
    if (T.fiado(forma) && !conta.fiadoCli) return { rotulo: "Vincular cliente", fazer: () => setJanela("cliente"), bloqueada: false };
    const v = brl(aplica);
    const parcial = aplica < f.faltaNo(forma) - 0.005;
    if (!(aplica > 0.005)) return trava("Digite o valor");
    if (f.tefAplica(forma)) {
      const t = T.tef(forma);
      return { rotulo: t === "pix" ? `Mostrar o QR · ${v}` : `Passar no ${t === "credito" ? "crédito" : t === "debito" ? "débito" : "vale"} · ${v}`, fazer: () => { void f.passarNoCartao(); }, bloqueada: false };
    }
    if (T.pix(forma) && pixAtivo) return { rotulo: `Gerar QR do Pix · ${v}`, fazer: () => setPixAberto(true), bloqueada: pixAberto };
    if (T.tipo(forma) === "vale_presente" && !f.valeSemCodigo && !f.vale) return trava("Confira o código do vale");
    if (T.equipe(forma)) return f.colabId ? { rotulo: `Lançar na conta da equipe · ${v}`, fazer: f.salvar, bloqueada: false } : trava("Escolha o funcionário");
    if (T.cartao(forma) && !f.bandeira) return trava("Escolha a bandeira");
    if (parcial) return { rotulo: `Lançar ${v} e completar com outra forma`, fazer: f.salvar, bloqueada: false };
    if (T.fiado(forma)) return { rotulo: `Pôr no saldo · ${v}`, fazer: f.salvar, bloqueada: false };
    if (T.tipo(forma) === "cortesia") return { rotulo: "Fechar como cortesia", fazer: f.salvar, bloqueada: false };
    return { rotulo: `Receber ${v}`, fazer: f.salvar, bloqueada: false };
  })();

  function digitarValor(v: string) {
    if (ler(v)) return;
    setTocado(v !== valorCerto);
    f.setValor(v);
    f.setAviso(null);
  }

  function enterNaBusca() {
    const q = conta.busca.trim();
    if (!q) { if (forma) acao.fazer(); return; }
    if (ler(q)) return;
    const alvo = procurarComandas(abertas, q, false).find((c) => !sel.has(c.id));
    if (!alvo) return;
    if (parado) { void avisar(motivoParado); return; }
    conta.addComanda(alvo.id);
    setPasso("consumo");
    if (!juntando) painelRef.current?.focus({ preventScroll: true });
  }

  // ---------- teclado e leitor de QR ----------
  // O leitor é um teclado muito rápido que termina com Enter. Fora de um campo,
  // as teclas ficam guardadas por um instante: rajada = cupom; uma só = atalho.
  const teclado = useRef<(e: KeyboardEvent) => void>(() => {});
  const guardadas = useRef({ texto: "", timer: 0, ultima: 0, seguidas: 0, rajadaEm: 0 });
  useEffect(() => {
    teclado.current = (e: KeyboardEvent) => {
      const g = guardadas.current;
      const hora = e.timeStamp; // a hora da tecla, não a de quando a tela conseguiu atender
      const imprime = e.key.length === 1 && !e.ctrlKey && !e.altKey && !e.metaKey;
      if (imprime) {
        g.seguidas = hora - g.ultima < 40 ? g.seguidas + 1 : 1;
        g.ultima = hora;
        if (g.seguidas >= 6) g.rajadaEm = hora;
      }
      if (temJanela()) return;
      const alvo = e.target as HTMLElement | null;
      const campo = !!alvo && (alvo.matches("input:not([type=checkbox]), textarea, select") || alvo.isContentEditable);

      if (e.key === "Enter") {
        if (e.repeat) { e.preventDefault(); return; }
        // Enter do leitor: nunca confirma pagamento.
        if (hora - g.rajadaEm < 800) {
          if (alvo !== buscaRef.current) { e.preventDefault(); e.stopPropagation(); }
          return;
        }
        if (alvo === buscaRef.current || alvo?.matches("select, textarea, a, summary")) return;
        if (alvo?.closest("button") && alvo.closest("button")!.getAttribute("aria-pressed") !== "true") return;
        if (selComandas.length === 0 || pixAberto) return;
        e.preventDefault();
        if (!acao.bloqueada) acao.fazer();
        return;
      }
      if (e.key === "Escape" && !travado) {
        if (verOutras) setVerOutras(false);
        else if (juntando) setJuntando(false);
        else if (forma) void trocarForma(forma);
        return;
      }
      if (campo || !imprime || e.key === " ") return;
      e.preventDefault();
      g.texto += e.key;
      window.clearTimeout(g.timer);
      g.timer = window.setTimeout(() => {
        const t = g.texto;
        g.texto = "";
        if (t.length > 3) { if (!ler(t) && /^\d+$/.test(t)) { conta.setBusca(t); buscaRef.current?.focus(); } return; }
        if (/^\d/.test(t)) {
          if (forma && T.dinheiro(forma) && !travado) { setOutro(true); digitarValor(t); setTimeout(() => f.campoRef.current?.focus(), 0); }
          else { conta.setBusca(t); buscaRef.current?.focus(); }
          return;
        }
        const nome = formas.find((x) => T.atalho(x.nome) === t.at(-1)!.toUpperCase())?.nome;
        if (nome && nome !== forma && selComandas.length > 0) void trocarForma(nome);
      }, 90);
    };
  });
  useEffect(() => {
    const ouvir = (e: KeyboardEvent) => teclado.current(e);
    window.addEventListener("keydown", ouvir, true);
    return () => window.removeEventListener("keydown", ouvir, true);
  }, []);

  // ---------- a lista se atualiza sozinha ----------
  const paradoRef = useRef(parado);
  useEffect(() => { paradoRef.current = parado; });
  useEffect(() => {
    const t = setInterval(() => { if (!document.hidden && !paradoRef.current) router.refresh(); }, 15000);
    const r = setInterval(() => setAgora(Date.now()), 30000);
    const voltou = () => { if (!document.hidden && !paradoRef.current) router.refresh(); };
    document.addEventListener("visibilitychange", voltou);
    return () => { clearInterval(t); clearInterval(r); document.removeEventListener("visibilitychange", voltou); };
  }, [router]);
  useEffect(() => { if (telaLarga() && !autoAbrir) buscaRef.current?.focus(); }, [autoAbrir]);

  // No celular cada passo ocupa a tela: começa sempre do alto.
  useEffect(() => { if (!telaLarga()) document.getElementById("conteudo")?.scrollTo(0, 0); }, [passo]);

  const { aVista, outras } = separarFormas(formas);
  const notasComErro = pendentes.filter((x) => x.status === "erro").length;
  const coluna = (qual: Passo) => `${passo === qual ? "flex" : "hidden"} min-h-0 flex-col lg:flex`;
  const imprimirRecibo = () => { try { window.print(); } catch { /* sem impressora no navegador */ } };
  const reciboPronto = ultimo && (
    <div role="status" className="w-full rounded-controle bg-painel-foco-texto/10 p-4">
      <p className="flex items-center justify-between gap-3 text-sm"><span>Recebido · {ultimo.contas}</span><span className="font-numero text-lg font-bold">{brl(ultimo.total)}</span></p>
      {ultimo.troco > 0.005 && <p className="mt-2 flex items-baseline justify-between"><span className="text-sm">Troco</span><span className="numero-grande text-[40px] text-[color:var(--painel-foco-ok)]">{brl(ultimo.troco)}</span></p>}
      <p className="mt-2 text-sm text-painel-foco-suave">{ultimo.notaTexto}</p>
      <button type="button" onClick={imprimirRecibo} className="btn-foco mt-3 w-full text-sm"><Icone nome="cupom" tamanho={15} /> Imprimir recibo (sem valor fiscal)</button>
    </div>
  );

  return (
    <div className="pagina caixa-tela">
      <div className="mb-4 flex shrink-0 flex-wrap items-center justify-between gap-3 baixa:mb-3">
        <div className="flex flex-wrap items-center gap-3">
          {titulo}
          {pendentes.length > 0 && (
            <button type="button" onClick={() => setJanela("notas")} className={`filtro !px-3 ${notasComErro > 0 ? "!text-urgente-texto" : ""}`}>
              {notasComErro > 0 ? "Nota com problema" : "Notas saindo"} <span className={`filtro-contador ${notasComErro > 0 ? "filtro-contador-urgente" : ""}`}>{notasComErro || pendentes.length}</span>
            </button>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {resumo && <button type="button" onClick={() => setJanela("resumo")} className="btn-mini !min-h-[46px]"><Icone nome="grafico" tamanho={15} /> Resumo</button>}
          {botoes}
        </div>
      </div>
      {(problemas.length > 0 || aviso) && (
        <div className="mb-3 shrink-0 space-y-2 empty:hidden">
          {aviso}
          {problemas.map((x) => (
            <div key={x.id} role="alert" className="flex flex-wrap items-center gap-2 rounded-controle bg-urgente-fundo px-3 py-1.5 text-sm text-urgente-texto">
              <span className="min-w-0 flex-1"><b>{x.contas}: a conta foi recebida, mas a nota não saiu.</b> {x.erro}</span>
              <BotaoAcao aoClicar={() => emitir(x.feito, x.id, x.contas, x.doc, x.papel)} className="btn-mini">Tentar de novo</BotaoAcao>
              <button type="button" onClick={() => setProblemas((l) => l.filter((y) => y.id !== x.id))} className="btn-mini">Resolver depois</button>
            </div>
          ))}
        </div>
      )}

      <div className="grid min-h-0 flex-1 gap-4 lg:grid-cols-[292px_minmax(0,1fr)_392px] baixa:gap-3">
        <section aria-label="Comandas abertas" className={`cartao p-4 lg:px-3 ${coluna("comanda")}`}>
          {ultimo && <div className="cartao-foco mb-3 lg:hidden">{reciboPronto}</div>}
          <ListaComandas
            lista={lista} total={abertas.length} pediram={abertas.filter((c) => c.contaPedidaEm).length} soPediu={soPediu} aoFiltrar={setSoPediu}
            busca={conta.busca} aoBuscar={(v) => { if (!ler(v)) conta.setBusca(v); }} aoEnter={enterNaBusca} buscaRef={buscaRef}
            marcadas={sel} juntando={juntando} agora={agora} aoTocar={tocar}
          />
          {juntando && <button type="button" onClick={() => { setJuntando(false); setPasso("consumo"); }} className="btn-principal mt-3 shrink-0 lg:hidden">Pronto ({sel.size})</button>}
        </section>

        <section aria-label="Consumo" className={`cartao p-5 baixa:p-4 ${coluna("consumo")}`}>
          <Consumo
            conta={conta} servPercent={servPercent} agora={agora} parado={parado || aguardando} motivoParado={motivoParado} travado={travado} juntando={juntando}
            aoJuntar={() => { const vai = !juntando; setJuntando(vai); if (vai) { setPasso("comanda"); if (telaLarga()) buscaRef.current?.focus(); } }}
            aoTirarComanda={conta.removeComanda} abrirJanela={setJanela} temDesconto={p.descontoTotal > 0.005 || p.acr > 0.005 || p.funcionario}
            aoVoltar={() => setPasso("comanda")} aoPagar={() => setPasso("pagamento")}
            aoJuntadas={(id, numero, valor) => { limparTudo(); setSel(new Set([id])); conta.setMsg(`✓ Comandas juntadas na ${numero}. Buffet: ${brl(valor)}.`); router.refresh(); }}
          />
        </section>

        <div className={coluna("pagamento")}>
          <section ref={painelRef} tabIndex={-1} aria-label="Pagamento" className="cartao-foco flex min-h-0 flex-1 flex-col p-5 outline-offset-2 baixa:p-4">
            {selComandas.length === 0 ? (
              <div className="flex flex-1 flex-col items-center justify-center gap-4 text-center">
                {reciboPronto ?? <p className="text-sm text-painel-foco-suave">O total e as formas de pagamento aparecem aqui.</p>}
              </div>
            ) : (
              <>
              {/* Pagou uma parte e ficou resto: o troco e o recibo desta parte aparecem até escolher a próxima forma. */}
              {ultimo?.ficouResto && !forma && p.pagos.length === 0 && (
                <div role="status" className="mb-3 shrink-0 rounded-controle bg-painel-foco-texto/10 px-3 py-2">
                  <p className="flex items-center justify-between gap-3 text-sm"><span>Recebido · {ultimo.contas}</span><span className="font-numero font-bold">{brl(ultimo.total)}</span></p>
                  {ultimo.troco > 0.005 && <p className="flex items-baseline justify-between"><span className="text-sm">Troco</span><span className="numero-grande text-[28px] text-[color:var(--painel-foco-ok)]">{brl(ultimo.troco)}</span></p>}
                  <p className="flex items-center justify-between gap-2 text-xs text-painel-foco-suave"><span>{ultimo.notaTexto}</span><button type="button" onClick={imprimirRecibo} className="btn-foco !min-h-11 !px-3 text-xs"><Icone nome="cupom" tamanho={14} /> Recibo</button></p>
                </div>
              )}
              <Pagamento
                p={p} f={f} aVista={aVista} outras={outras} verOutras={verOutras} setVerOutras={setVerOutras} dividindo={dividindo} setDividindo={setDividindo}
                outro={outro} setOutro={setOutro} aoDigitarValor={digitarValor} trocarForma={(n) => { void trocarForma(n); }}
                nota={{ opcoes: daNota.opcoes, escolhida: nota, escolher: setNotaEscolhida, doc, setDoc: (v) => { if (!ler(v)) setDoc(v); }, papel, setPapel, falta: faltaNota }}
                acao={acao} travado={travado} pixAberto={pixAberto} setPixAberto={setPixAberto} pixDescricao={conta.pixDescricao}
                colaboradores={colaboradores} fiado={conta.fiadoCli} servPercent={servPercent} comServico={conta.servFrac > 0}
                aoVoltar={() => setPasso("consumo")} verObs={verObs} setVerObs={setVerObs}
              />
              </>
            )}
          </section>
        </div>
      </div>

      {janela === "dividir" && (
        <PagarParte
          totalBase={conta.totalBaseSel} pagoDinheiro={conta.pagoDinheiroSel} faltaBase={conta.faltaSem} servPercent={servPercent}
          onCancelar={() => setJanela(null)}
          onSalvar={(x) => { setJanela(null); conta.limparCarrinho(); conta.setSoEscolhidos(false); conta.setExtras([]); conta.setParte(x); conta.setMsg(null); setTocado(false); }}
        />
      )}
      {janela === "desconto" && (
        <QuadroJanela titulo="Desconto" sobre={conta.contaTexto} onFechar={() => setJanela(null)} rodape={<button type="button" onClick={() => setJanela(null)} className="btn-principal">Pronto</button>}>
          <div className="space-y-3"><DescontosDaConta p={p} conta={contaPag} convenios={convenios} /></div>
        </QuadroJanela>
      )}
      {janela === "cliente" && <JanelaCliente conta={conta} aoFechar={() => setJanela(null)} />}
      {janela === "produto" && <JanelaProduto menu={menu} aoInserir={conta.lancarAvulso} aoFechar={() => setJanela(null)} />}
      {janela === "notas" && pendentes.length > 0 && (
        <QuadroJanela titulo="Notas saindo" largura="g" onFechar={() => setJanela(null)}><NotasPendentes lista={pendentes} agoraInicial={agora} /></QuadroJanela>
      )}
      {janela === "resumo" && resumo && <QuadroJanela titulo="Resumo do caixa" onFechar={() => setJanela(null)}>{resumo}</QuadroJanela>}

      <CupomRecibo recibo={conta.recibo} />
    </div>
  );
}
