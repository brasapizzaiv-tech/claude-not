"use client";

// Receber no desenho novo (uma coluna, um botão que muda conforme a forma): junta
// a conta (usar-pagamento), a forma (usar-forma) e a nota, e diz o que o botão faz.
// O caixa do salão e o PDV usam esta mesma peça; quem mostra é coluna-pagamento.
// Saiu de caixa-novo.tsx em 26/12/2026 (Etapa 6) sem mudar regra.
import { useState } from "react";
import { avisar } from "@/components/dialogo";
import { useForma, type ColabMini } from "@/components/caixa/usar-forma";
import { usePagamento, type ContaPagamento, type DadosPagamento, type RespostaReceber } from "@/components/caixa/usar-pagamento";
import { documentoCompleto, notaDaForma, separarFormas, type NotaEscolha } from "@/lib/caixa-novo";
import { emiteNotaAuto, tipoDe, type FormaOpcao } from "@/lib/formas-pagamento";

const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const emTexto = (n: number) => n.toFixed(2).replace(".", ",");

export type AcaoPrincipal = { rotulo: string; fazer: () => void; bloqueada: boolean };
/** A nota que ficou escolhida quando a conta foi recebida. */
export type NotaDaVenda = { escolha: NotaEscolha | null; doc: string; papel: boolean };
export type EstadoNota = {
  opcoes: NotaEscolha[]; escolhida: NotaEscolha | null; escolher: (n: NotaEscolha) => void;
  doc: string; setDoc: (v: string) => void; papel: boolean; setPapel: (v: boolean) => void;
  /** O que ainda falta escolher ("Escolha a nota fiscal"), ou null. */
  falta: string | null;
};

export function useCobranca({
  aberta = true, conta, formas, fiado, colaboradores, pronta, trava, abertura, dinheiro5Padrao = false, cashbackTeto = 0,
  nota: cfgNota, pixAtivo, pedirCliente, ler = () => false, receber, aoReceber, aoMudarPagos, aoAtualizar,
}: {
  aberta?: boolean;
  conta: ContaPagamento;
  formas: FormaOpcao[];
  fiado: { nome: string; saldo: number; limite: number | null } | null;
  colaboradores: ColabMini[];
  /** A conta tem o que receber. */
  pronta: boolean;
  /** Por que não dá pra cobrar agora ("Escolha a comanda"). null = dá. */
  trava: string | null;
  /** Muda a cada conta aberta (ver usar-forma). */
  abertura: string;
  dinheiro5Padrao?: boolean;
  cashbackTeto?: number;
  /** semFila: a nota de Pix e cartão sai na hora, não pela fila (PDV). */
  nota: { automatica: boolean; doDinheiro: NotaEscolha | null; semFila?: boolean };
  pixAtivo: boolean;
  /** "Saldo cliente" sem cliente: abre a janela de escolher. */
  pedirCliente: () => void;
  /** Leitor de QR: devolve true se o texto era de um cupom (e não um valor). */
  ler?: (texto: string) => boolean;
  receber: (dados: DadosPagamento) => Promise<RespostaReceber>;
  aoReceber: (dados: DadosPagamento, resposta: Extract<RespostaReceber, { ok: true }>, nota: NotaDaVenda) => void;
  aoMudarPagos?: (info: { qtd: number; pinpad: boolean }) => void;
  aoAtualizar?: () => void;
}) {
  const [verOutras, setVerOutras] = useState(false);
  const [dividindo, setDividindo] = useState(false);
  const [tocado, setTocado] = useState(false); // digitou o valor: para de acompanhar o que falta
  const [outro, setOutro] = useState(false);
  const [verObs, setVerObs] = useState(false);
  const [pixAberto, setPixAberto] = useState(false);
  const [notaEscolhida, setNotaEscolhida] = useState<NotaEscolha | null>(null);
  const [doc, setDoc] = useState("");
  const [papelEscolhido, setPapel] = useState<boolean | null>(null);
  // A nota tem que estar escolhida antes de cobrar: é o que deixa a conta fechar sozinha.
  const [notaPronta, setNotaPronta] = useState(false);

  const p = usePagamento({
    aberta: aberta && notaPronta, conta, formas, fiado, dinheiro5Padrao, pronta, cashbackTeto, fechaSozinha: true, aoMudarPagos, aoAtualizar, receber,
    aoReceber: (dados, resposta) => aoReceber(dados, resposta, { escolha: nota, doc: nota === "cpf" ? doc : "", papel }),
  });
  const f = useForma({
    formas, total: p.c.total, pagos: p.pagos, onAdicionar: p.lancarPagamento, onRemover: p.tirarPagamento, onTefConfirmado: p.marcarConfirmado,
    ativo: !trava && !p.proc, fiado, colaboradores, fatorDaForma: p.fatorDaForma,
    conta: conta.conta, onOcupado: p.setPinpadOcupado, comSemConta: true, atalhos: false, abertura,
  });
  const { T, forma } = f;
  const travado = !!f.tefEtapa || p.proc || pixAberto;
  const parado = travado || p.pagos.length > 0;
  const motivoParado = f.tefEtapa ? "O pinpad está esperando o cliente." : pixAberto ? "Tem um QR de Pix esperando o cliente." : p.proc ? "Gravando o recebimento." : "Já tem pagamento lançado nesta conta.";

  // O valor acompanha o que falta (mudou o desconto, tirou o serviço), até a pessoa digitar.
  const valorCerto = forma ? emTexto(f.faltaNo(forma)) : "";
  if (forma && !tocado && !travado && f.valor !== valorCerto) f.setValor(valorCerto);
  // Trocou a forma, os itens ou o valor: o QR antigo não serve mais.
  if (pixAberto && (!forma || !T.pix(forma) || f.falta <= 0.005)) setPixAberto(false);

  // ---------- nota ----------
  const daNota = notaDaForma({ forma, pagas: p.pagos.map((x) => x.forma), formas, nfceAuto: cfgNota.automatica, notaDinheiro: cfgNota.doDinheiro, semFila: cfgNota.semFila });
  const nota = notaEscolhida && daNota.opcoes.includes(notaEscolhida) ? notaEscolhida : daNota.padrao;
  // A automática nunca imprime; no PDV ela já vem como "Sem CPF" e continua sem papel.
  const saiSozinha = !!cfgNota.semFila && cfgNota.automatica && nota === "semcpf" && [forma, ...p.pagos.map((x) => x.forma)].some((x) => !!x && emiteNotaAuto(tipoDe(x, formas)));
  const papel = papelEscolhido ?? !saiSozinha;
  const faltaNota = !nota ? "Escolha a nota fiscal" : nota === "cpf" && !documentoCompleto(doc) ? "Digite o CPF ou CNPJ" : null;
  if (notaPronta !== !faltaNota) setNotaPronta(!faltaNota);

  function limpar() {
    p.limpar();
    p.setMsg(null);
    f.fechar();
    setVerOutras(false); setDividindo(false); setTocado(false); setOutro(false); setVerObs(false); setPixAberto(false);
    setNotaEscolhida(null); setDoc(""); setPapel(null);
  }

  // ---------- forma ----------
  function trocarForma(nome: string) {
    if (travado) { if (pixAberto) void avisar(motivoParado, "Cancele o QR antes de trocar a forma."); return; }
    f.fechar();
    setTocado(false); setOutro(false); setVerObs(false);
    setVerOutras(false);
    p.setMsg(null);
    if (forma !== nome) f.abrir(nome);
  }
  function digitarValor(v: string) {
    if (ler(v)) return;
    setTocado(v !== valorCerto);
    f.setValor(v);
    f.setAviso(null);
  }

  // ---------- o botão principal ----------
  const aplica = f.aplica;
  const acao: AcaoPrincipal = (() => {
    const travar = (rotulo: string): AcaoPrincipal => ({ rotulo, fazer: () => {}, bloqueada: true });
    if (p.proc) return travar("Recebendo…");
    if (f.tefEtapa) return travar("Aguardando o pinpad…");
    if (trava) return travar(trava);
    if (faltaNota && (forma || p.pagos.length > 0)) return travar(faltaNota);
    if (p.podeFinalizar) return { rotulo: `Concluir ${brl(p.c.total)}`, fazer: p.finalizar, bloqueada: false };
    if (!forma) return travar(p.pagos.length > 0 ? `Falta receber ${brl(f.falta)}` : "Escolha a forma");
    if (T.fiado(forma) && !fiado) return { rotulo: "Vincular cliente", fazer: pedirCliente, bloqueada: false };
    const v = brl(aplica);
    const parcial = aplica < f.faltaNo(forma) - 0.005;
    if (!(aplica > 0.005)) return travar("Digite o valor");
    if (f.tefAplica(forma)) {
      const t = T.tef(forma);
      return { rotulo: t === "pix" ? `Mostrar o QR · ${v}` : `Passar no ${t === "credito" ? "crédito" : t === "debito" ? "débito" : "vale"} · ${v}`, fazer: () => { void f.passarNoCartao(); }, bloqueada: false };
    }
    if (T.pix(forma) && pixAtivo) return { rotulo: `Gerar QR do Pix · ${v}`, fazer: () => setPixAberto(true), bloqueada: pixAberto };
    if (T.tipo(forma) === "vale_presente" && !f.valeSemCodigo && !f.vale) return travar("Confira o código do vale");
    if (T.equipe(forma)) return f.colabId ? { rotulo: `Lançar na conta da equipe · ${v}`, fazer: f.salvar, bloqueada: false } : travar("Escolha o funcionário");
    if (T.cartao(forma) && !f.bandeira) return travar("Escolha a bandeira");
    if (parcial) return { rotulo: `Lançar ${v} e completar com outra forma`, fazer: f.salvar, bloqueada: false };
    if (T.fiado(forma)) return { rotulo: `Pôr no saldo · ${v}`, fazer: f.salvar, bloqueada: false };
    if (T.tipo(forma) === "cortesia") return { rotulo: "Fechar como cortesia", fazer: f.salvar, bloqueada: false };
    return { rotulo: `Receber ${v}`, fazer: f.salvar, bloqueada: false };
  })();

  const { aVista, outras } = separarFormas(formas);
  const estadoNota: EstadoNota = { opcoes: daNota.opcoes, escolhida: nota, escolher: setNotaEscolhida, doc, setDoc: (v) => { if (!ler(v)) setDoc(v); }, papel, setPapel, falta: faltaNota };
  return {
    p, f, aVista, outras, verOutras, setVerOutras, dividindo, setDividindo, outro, setOutro, verObs, setVerObs, pixAberto, setPixAberto,
    nota: estadoNota, acao, travado, parado, motivoParado, trocarForma, digitarValor, limpar,
    /** Mudou a parte a pagar: o valor volta a acompanhar o que falta. */
    soltarValor: () => setTocado(false),
  };
}
export type Cobranca = ReturnType<typeof useCobranca>;
