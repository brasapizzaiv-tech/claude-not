"use client";

// A CONTA do caixa do salão: comandas escolhidas, linhas de consumo, produtos
// avulsos, parte da conta, serviço, cliente, cortesia, dividir e excluir item, e
// a gravação do recebimento. Sem visual (Etapa 3 da atualização, 25/12/2026):
// saiu de receber.tsx sem mudar regra. Usam: o caixa antigo (receber.tsx) e o
// caixa novo (pasta novo/). Mexer na conta é aqui, uma vez só.
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { dinheiroOuZero } from "@/lib/dinheiro";
import { DIVIDIR_MAX } from "@/lib/comanda-parte";
import { avisar, confirmar as perguntarSeOk, perguntar } from "@/components/dialogo";
import { pagarSelecao, virarLivreComanda, removerItemCaixa, dividirItemCaixa, separarItemCaixa, buscarClientesCaixa } from "../actions";
import { emiteNotaAuto, tipoDe, type FormaOpcao } from "@/lib/formas-pagamento";
import type { DadosPagamento, RespostaReceber } from "@/components/caixa/usar-pagamento";
import type { ParteEscolhida } from "./pagar-parte";
import { emitirNotaPendenteAgora } from "./pendentes-actions";
import { emitirNfceComandas, imprimirNfce } from "../fiscal-actions";
import { ehEmDobro } from "@/lib/item-em-dobro";
import { juntarIguais } from "@/lib/itens-iguais";

const brl = (n: number) =>
  n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const num = dinheiroOuZero;

export type ItemComanda = {
  id: string;
  nome: string;
  qtd: number;
  preco: number;
  pago: boolean;
  valorPago: number; // dinheiro que já entrou
  basePago: number; // quanto do preço esse dinheiro já cobriu (migration 0238)
};
export type Comanda = {
  id: string;
  numero: number;
  mesa: string;
  total: number;
  restante: number;
  buffet: number;
  buffetPago: boolean;
  buffetValorPago: number;
  buffetBasePago: number;
  livre: boolean;   // já é buffet livre
  pesada: boolean;  // veio da balança (tem peso)
  itens: ItemComanda[];
  abertaEm?: string | null;
  contaPedidaEm?: string | null; // o garçom avisou que pediram a conta
};

// Uma linha de consumo (item ou buffet de uma comanda), com o que ainda falta pagar.
export type Linha = {
  key: string;
  comandaId: string;
  numero: number;
  tipo: "item" | "buffet";
  itemId?: string;
  nome: string;
  qtd: number;
  valor: number; // restante a pagar (já com serviço)
  valorSem: number; // o mesmo restante SEM o serviço
  preco: number; // preço de UM (é sobre ele o desconto de funcionário)
  parcial: boolean; // uma parte já foi paga (não junta com os iguais no resumo)
};

export type ItemMenu = { id: string; nome: string; preco: number };
export type ClienteMini = {
  id: string;
  nome: string;
  cpfCnpj: string | null;
  saldoFiado?: number;       // quanto já deve
  limiteCredito?: number | null; // teto do fiado (null = sem limite)
};
export type Extra = { uid: string; produtoId: string; nome: string; preco: number; qtd: number };

export type RecebimentoFeito = { pendenteId: string | null; recebimentoId: string | null; comandas: { id: string; numero: number }[] };

/** Emite a nota de um recebimento. Pagamento eletrônico já criou a pendência
 *  (fila dos minutos): emitir aqui é "adiantar" essa pendência. Dinheiro não tem
 *  pendência, emite direto. imprimir = false: a nota sai, mas sem papel. */
export async function emitirNotaDoRecebimento(u: RecebimentoFeito, documento: string, imprimir: boolean): Promise<{ ok: boolean; mensagem: string }> {
  const doc = (documento || "").replace(/\D/g, "");
  const como = imprimir ? " e enviada pra impressora" : ", sem imprimir";
  if (u.pendenteId) {
    const r = await emitirNotaPendenteAgora(u.pendenteId, doc, imprimir);
    return { ok: r.ok, mensagem: r.ok ? `Nota ${r.numero ?? ""} emitida${como}.` : r.mensagem };
  }
  const r = await emitirNfceComandas(u.comandas.map((c) => c.id), doc, u.recebimentoId);
  if (!r.ok) return { ok: false, mensagem: r.mensagem ?? "não autorizou" };
  const nfceId = "id" in r ? (r.id as string | undefined) : undefined;
  if (nfceId && imprimir) await imprimirNfce(nfceId);
  return { ok: true, mensagem: `✓ Nota ${r.numero ?? ""} emitida${como}.` };
}

export function useContaCaixa({ comandas, formas, servPercent, autoAbrir, menu = [], nfceAuto = false, tudoEntra = false }: {
  comandas: Comanda[];
  formas: FormaOpcao[];
  servPercent: number;
  autoAbrir?: string;
  menu?: ItemMenu[];
  nfceAuto?: boolean;
  /** Caixa novo: escolheu a comanda, tudo o que falta já está no pagamento. */
  tudoEntra?: boolean;
}) {
  const router = useRouter();
  const fator = 1 + servPercent / 100;
  const alvo = autoAbrir ? comandas.find((c) => c.id === autoAbrir) : undefined;

  const [proc, start] = useTransition();
  const [sel, setSel] = useState<Set<string>>(alvo ? new Set([alvo.id]) : new Set());
  const [busca, setBusca] = useState("");
  // Leitor de código de barras/QR (USB, funciona como teclado): o QR do cupom
  // traz a URL da comanda (…/salao/comandas/{id}). Quando o texto digitado
  // contém um id desses, a comanda entra na hora — não precisa nem de Enter.
  function tratarLeitura(valor: string): boolean {
    const m = valor.match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i);
    if (!m) return false;
    const id = m[0].toLowerCase();
    const c = comandas.find((x) => x.id.toLowerCase() === id);
    if (c) {
      if (!sel.has(c.id)) addComanda(c.id);
      setBusca("");
      setMsg(null);
    } else {
      setBusca("");
      setMsg("Esse cupom é de uma comanda que não está aberta (já paga ou excluída).");
    }
    return true;
  }
  const [carrinho, setCarrinho] = useState<Set<string>>(new Set());
  // Caixa novo: tudo o que falta já entra no pagamento, e a pessoa só escolhe
  // item por item quando quer. No caixa antigo é sempre item por item.
  const [soEscolhidos, setSoEscolhidos] = useState(!tudoEntra);
  // Excluir um item da comanda direto do caixa (pede o motivo, como na
  // exclusão de comanda). Some da lista na hora; o servidor confirma no refresh.
  const [excluidos, setExcluidos] = useState<Set<string>>(new Set());
  // Com cartão ou Pix do pinpad já aprovado nesta conta, os itens não mudam:
  // o valor cobrado deixaria de bater e a venda não fecharia (05/12/2026).
  function cartaoNaConta() {
    if (!infoPagos.pinpad) return false;
    void avisar("Tem pagamento da maquininha aprovado nesta conta.", "Finalize a conta, ou tire o pagamento da lista, antes de mexer nos itens.");
    return true;
  }
  // Dividir um item em partes (duas pessoas pagam metade cada): vira N linhas.
  async function dividirItem(l: Linha) {
    if (!l.itemId) return;
    if (cartaoNaConta()) return;
    // "17× Rodízio": a sugestão já vem 17 (um pra cada pessoa).
    const sugestao = Number.isInteger(l.qtd) && l.qtd >= 2 && l.qtd <= DIVIDIR_MAX ? String(l.qtd) : "2";
    const resp = await perguntar(`Dividir "${l.nome.split("\n")[0].trim()}" em quantas partes?`, sugestao);
    if (resp == null) return;
    const partes = Number(resp);
    if (!(Number.isInteger(partes) && partes >= 2 && partes <= DIVIDIR_MAX)) { void avisar(`Digite um número de 2 a ${DIVIDIR_MAX}.`); return; }
    const itemId = l.itemId;
    start(async () => {
      const r = await dividirItemCaixa(itemId, partes);
      if (!r.ok) { void avisar(r.mensagem); return; }
      setCarrinho((prev) => { const n = new Set(prev); n.delete(l.key); return n; });
      router.refresh();
    });
  }
  // Cortesia de um item (11/12/2026, pedido do Rafael): mesa com 17 rodízios e
  // um é do aniversariante. Separa a unidade e fecha SÓ ela na forma Cortesia,
  // com o motivo (fica em Cortesias e vales, fora do caixa e do faturamento,
  // sem os 10%). O resto continua na conta, pra pagar junto ou dividir.
  async function cortesiaItem(l: Linha) {
    if (!l.itemId) return;
    if (cartaoNaConta()) return;
    const formaCortesia = formas.find((f) => f.tipo === "cortesia")?.nome;
    if (!formaCortesia) { void avisar("Não há forma de pagamento do tipo Cortesia.", "Cadastre uma em Formas de pagamento."); return; }
    const nome = l.nome.split("\n")[0].trim();
    // Já entrou dinheiro nesta linha: a cortesia não tem como saber de qual pedaço.
    if (Math.abs(l.valorSem - l.qtd * l.preco) > 0.01) { void avisar("Esse item já foi recebido em parte.", "A cortesia vale pra item que ainda não recebeu nada."); return; }
    let q = l.qtd;
    if (Number.isInteger(l.qtd) && l.qtd > 1) {
      const resp = await perguntar(`Quantos "${nome}" são cortesia?`, "1", { detalhe: `A comanda tem ${l.qtd}. Os outros continuam na conta.`, obrigatorio: true, okTexto: "Continuar" });
      if (resp == null) return;
      q = Number(resp.trim());
      if (!(Number.isInteger(q) && q >= 1 && q <= l.qtd)) { void avisar(`Digite um número de 1 a ${l.qtd}.`); return; }
    }
    const oQue = Number.isInteger(q) ? `${q}× ${nome}` : nome;
    const valor = Math.round(q * l.preco * 100) / 100;
    const motivo = await perguntar(`Motivo da cortesia de ${oQue} (${brl(valor)}):`, "Aniversário", { detalhe: "A casa dá este item: não entra dinheiro nem os 10%. Fica registrado em Cortesias e vales.", obrigatorio: true, okTexto: "Dar a cortesia" });
    if (motivo == null) return;
    if (motivo.trim().length < 3) { void avisar("Escreva o motivo (pelo menos 3 letras)."); return; }
    const itemId = l.itemId;
    start(async () => {
      let id = itemId;
      if (q < l.qtd) {
        const s = await separarItemCaixa(itemId, q);
        if (!s.ok) { void avisar(s.mensagem); router.refresh(); return; }
        id = s.novoId;
      }
      const r = await pagarSelecao(
        [{ comandaId: l.comandaId, itemIds: [id], buffet: false }],
        [{ forma: formaCortesia, valor, observacao: `${motivo.trim()} · ${oQue}`.slice(0, 200) }],
        [],
        null,
        false,
      );
      setCarrinho((prev) => { const n = new Set(prev); n.delete(l.key); return n; });
      setParte(null);
      if (!r.ok) {
        void avisar(("mensagem" in r && r.mensagem) || "Não consegui lançar a cortesia.", q < l.qtd ? "O item ficou separado numa linha própria: adicione essa linha ao pagamento e escolha a forma Cortesia." : undefined);
      } else {
        setMsg(`✓ ${oQue} saiu como cortesia (${motivo.trim()}).`);
      }
      router.refresh();
    });
  }
  async function excluirItem(l: Linha) {
    if (!l.itemId) return;
    if (cartaoNaConta()) return;
    const motivo = await perguntar(`Motivo da exclusão de "${l.nome}" (obrigatório):`, "", { perigo: true, okTexto: "Excluir o item", obrigatorio: true });
    if (motivo == null) return;
    if (motivo.trim().length < 3) { void avisar("Informe o motivo (pelo menos 3 caracteres)."); return; }
    const itemId = l.itemId;
    start(async () => {
      const r = await removerItemCaixa(itemId, motivo.trim());
      if (!r.ok) { void avisar(r.mensagem); return; }
      if (r.fechou) setMsg(`✓ Comanda ${r.numero ?? ""} já estava paga e foi fechada.`);
      setExcluidos((prev) => new Set(prev).add(itemId));
      setCarrinho((prev) => { const n = new Set(prev); n.delete(l.key); return n; });
      router.refresh();
    });
  }
  // Os pagamentos lançados moram na tela de pagamento (a mesma do delivery e do
  // PDV); aqui só interessa quantos são e se tem pinpad no meio.
  const [infoPagos, setInfoPagos] = useState({ qtd: 0, pinpad: false });
  const [extras, setExtras] = useState<Extra[]>([]);
  const [novoProd, setNovoProd] = useState("");
  const [novoQtd, setNovoQtd] = useState("1");
  const [clienteSel, setClienteSel] = useState<ClienteMini | null>(null);
  const [buscaCli, setBuscaCli] = useState("");
  const [abrirCli, setAbrirCli] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [pagas, setPagas] = useState<{ id: string; numero: number }[]>([]);
  const [autoIds, setAutoIds] = useState<string[]>([]);
  const [autoNaFila, setAutoNaFila] = useState(false);
  // A tela do caixa tem três momentos: montar a conta, receber (tela cheia) e
  // perguntar da nota. Separar assim tira o excesso de informação de uma tela só.
  const [etapa, setEtapa] = useState<"conta" | "pagamento" | "nota">("conta");
  const [pendenteId, setPendenteId] = useState<string | null>(null);
  // Recebimento que acabou de entrar: a nota dele é só do que ele pagou.
  const [recebimentoId, setRecebimentoId] = useState<string | null>(null);
  const [docNota, setDocNota] = useState("");
  const [notaMsg, setNotaMsg] = useState<string | null>(null);
  const [notaProc, setNotaProc] = useState(false);
  const [recibo, setRecibo] = useState<{
    itens: { numero: number; total: number }[];
    subtotal: number;
    desconto: number;
    acrescimo: number;
    total: number;
    pagamentos: { forma: string; valor: number }[];
    troco: number;
    quando: string;
    servico: number; // 10% cobrado neste pagamento
    servicoTirado: number; // 10% que o cliente não quis pagar
  } | null>(null);
  // Cobrar os 10% NESTE pagamento (numa conta dividida um paga e o outro não).
  const [cobrarServico, setCobrarServico] = useState(true);
  // "Pagar parte": um valor (por pessoas ou digitado) no lugar dos itens.
  const [parte, setParte] = useState<ParteEscolhida | null>(null);
  const [parteAberta, setParteAberta] = useState(false);

  // Comandas escolhidas no topo.
  const selComandas = comandas.filter((c) => sel.has(c.id));
  const contaTexto = selComandas.length > 0 ? `Comanda${selComandas.length > 1 ? "s" : ""} ${selComandas.map((c) => `#${c.numero}`).join(", ")}` : "";

  // Sugestões para adicionar comandas (as abertas ainda não escolhidas).
  // O número EXATO vem primeiro: digitando "1" com trezentas comandas da
  // balança abertas, a #1 ficava atrás de 321, 320, 319... e nunca aparecia
  // nas 8 sugestões (07/10/2026, comandas 1 e 2 "sumidas" do caixa).
  const sugestoes = useMemo(() => {
    const q = busca.trim().toLowerCase();
    const peso = (c: Comanda) => {
      if (!q) return 0;
      const n = String(c.numero);
      if (n === q) return 0;
      if (n.startsWith(q)) return 1;
      if (c.mesa.toLowerCase().includes(q)) return 2;
      return 3;
    };
    return comandas
      .filter((c) => !sel.has(c.id))
      .filter((c) => !q || String(c.numero).includes(q) || c.mesa.toLowerCase().includes(q))
      .map((c) => ({ c, p: peso(c) }))
      .sort((a, b) => a.p - b.p)
      .map((x) => x.c)
      .slice(0, 8);
  }, [comandas, sel, busca]);

  // Linhas de consumo (o que falta pagar) das comandas escolhidas.
  const linhas: Linha[] = useMemo(() => {
    const out: Linha[] = [];
    for (const c of selComandas) {
      // O que falta do PREÇO; com serviço é isso × 1,10.
      const buffetBase = Math.max(0, Math.round((c.buffet - c.buffetBasePago) * 100) / 100);
      const buffetRem = Math.round(buffetBase * fator * 100) / 100;
      if (buffetRem > 0.005) {
        out.push({
          key: `${c.id}|buffet`,
          comandaId: c.id,
          numero: c.numero,
          tipo: "buffet",
          nome: "Buffet",
          qtd: 1,
          valor: buffetRem,
          valorSem: buffetBase,
          preco: buffetBase,
          parcial: c.buffetBasePago > 0.005,
        });
      }
      for (const i of c.itens) {
        if (excluidos.has(i.id)) continue;
        const remBase = Math.max(0, Math.round((i.qtd * i.preco - i.basePago) * 100) / 100);
        const rem = Math.round(remBase * fator * 100) / 100;
        if (rem > 0.005) {
          out.push({
            key: `${c.id}|item|${i.id}`,
            comandaId: c.id,
            numero: c.numero,
            tipo: "item",
            itemId: i.id,
            nome: i.nome,
            qtd: i.qtd,
            valor: rem,
            valorSem: remBase,
            preco: Math.min(i.preco, remBase),
            parcial: i.basePago > 0.005,
          });
        }
      }
    }
    return out;
  }, [selComandas, fator, excluidos]);

  const linhasCarrinho = parte ? [] : soEscolhidos ? linhas.filter((l) => carrinho.has(l.key)) : linhas;
  // No resumo, item igual soma numa linha só (17 cervejas de várias comandas =
  // "17× Cerveja"). Só na tela: o pagamento segue por linha de cada comanda.
  const gruposCarrinho = juntarIguais(linhasCarrinho);
  // Item "em dobro" (chopp, 27/11/2026): o garçom lança 1 copo por vez pela
  // metade do preço do par. Número ímpar = o copo sozinho paga inteiro: o caixa
  // lança mais 1 e a conta fecha certa.
  const dobroImpar = menu
    .filter((m) => ehEmDobro(m.nome))
    .map((m) => ({
      m,
      copos:
        linhasCarrinho.filter((l) => l.tipo === "item" && l.nome.split("\n")[0].trim() === m.nome.trim()).reduce((s, l) => s + l.qtd, 0) +
        extras.filter((e) => e.produtoId === m.id).reduce((s, e) => s + e.qtd, 0),
    }))
    .filter((x) => x.copos % 2 === 1);
  function completarDobro(m: ItemMenu) {
    setParte(null);
    setExtras((s) => [...s, { uid: `${m.id}-${Date.now()}`, produtoId: m.id, nome: m.nome, preco: m.preco, qtd: 1 }]);
    setMsg(null);
  }
  // Itens sem os 10% e com os 10%: a diferença é o serviço, que aparece
  // separado (o cliente às vezes quer saber só o valor dos 10%) e pode ficar
  // de fora deste pagamento.
  const extraSem = Math.round(extras.reduce((s, e) => s + e.preco * e.qtd, 0) * 100) / 100;
  const extraCom = Math.round(extras.reduce((s, e) => s + e.preco * e.qtd * fator, 0) * 100) / 100;
  const baseCarrinho = Math.round((linhasCarrinho.reduce((s, l) => s + l.valorSem, 0) + extraSem) * 100) / 100;
  const comServCarrinho = Math.round((linhasCarrinho.reduce((s, l) => s + l.valor, 0) + extraCom) * 100) / 100;
  const servicoCarrinho = Math.max(0, Math.round((comServCarrinho - baseCarrinho) * 100) / 100);
  const extraValor = cobrarServico ? extraCom : extraSem;
  const fatorParte = parte?.comServico ? fator : 1;
  // Parte com serviço: o serviço é o que passa do preço coberto (valor ÷ 1,10).
  const servicoParte = parte?.comServico ? Math.round((parte.valor - parte.valor / fatorParte) * 100) / 100 : 0;
  const subtotalBruto = parte ? parte.valor : cobrarServico ? comServCarrinho : baseCarrinho;
  // Consumo (o que falta nas comandas escolhidas), separado do serviço.
  const faltaSem = Math.round(linhas.reduce((s, l) => s + l.valorSem, 0) * 100) / 100;
  const faltaCom = Math.round(linhas.reduce((s, l) => s + l.valor, 0) * 100) / 100;
  const temAlgo = linhasCarrinho.length > 0 || extras.length > 0 || !!parte;
  // Pra janela "Pagar parte": preço de tudo, dinheiro que já entrou e o que falta.
  const totalBaseSel = Math.round(selComandas.reduce((a, c) => a + c.buffet + c.itens.reduce((b, i) => b + i.qtd * i.preco, 0), 0) * 100) / 100;
  const pagoDinheiroSel = Math.round(selComandas.reduce((a, c) => a + c.buffetValorPago + c.itens.reduce((b, i) => b + i.valorPago, 0), 0) * 100) / 100;
  // Divide o valor da parte entre as comandas escolhidas, na ordem, até o que falta em cada uma.
  function partesPorComanda(p: ParteEscolhida) {
    const fp = p.comServico ? fator : 1;
    let resta = p.valor;
    const out: { comandaId: string; numero: number; valor: number }[] = [];
    for (const c of selComandas) {
      if (resta <= 0.004) break;
      const faltaC = Math.round(linhas.filter((l) => l.comandaId === c.id).reduce((a, l) => a + l.valorSem, 0) * fp * 100) / 100;
      if (faltaC <= 0.004) continue;
      const v = Math.min(resta, faltaC);
      out.push({ comandaId: c.id, numero: c.numero, valor: Math.round(v * 100) / 100 });
      resta = Math.round((resta - v) * 100) / 100;
    }
    // Sobra de centavo (arredondamento da divisão) fica na primeira.
    if (resta > 0.004 && out[0]) out[0].valor = Math.round((out[0].valor + resta) * 100) / 100;
    return out;
  }
  // Serviço deste pagamento (0 quando o cliente não paga os 10%).
  const servFrac = (parte ? parte.comServico : cobrarServico) ? servPercent / 100 : 0;
  // Consumo sem os 10%: é sobre ele que vale qualquer desconto.
  const consumoBase = parte ? Math.round((parte.valor / (1 + servFrac)) * 100) / 100 : baseCarrinho;
  const pixDescricao = `Brasa comanda ${selComandas.map((c) => `#${c.numero}`).join(" ")}`.slice(0, 120);
  // Dados do fiado do cliente vinculado (saldo atual + limite de crédito).
  const fiadoCli = clienteSel
    ? { nome: clienteSel.nome, saldo: Number(clienteSel.saldoFiado ?? 0), limite: clienteSel.limiteCredito ?? null }
    : null;
  // Itens que podem ganhar o desconto de funcionário (na "parte" não há itens).
  const itensFuncionario = parte
    ? []
    : [
        ...linhasCarrinho.map((l) => ({ key: l.key, nome: `${l.nome.split("\n")[0].trim()} · #${l.numero}`, preco: l.preco })),
        ...extras.map((e) => ({ key: `extra|${e.uid}`, nome: e.nome, preco: e.preco })),
      ].filter((i) => i.preco > 0);
  const linhasResumo = parte
    ? servPercent > 0
      ? [{ rotulo: parte.comServico ? `Parte da conta · serviço (${servPercent}%) incluso` : "Parte da conta · sem o serviço", valor: parte.comServico ? servicoParte : null }]
      : []
    : servPercent > 0 && servicoCarrinho > 0.005
      ? [{ rotulo: cobrarServico ? `Serviço (${servPercent}%) incluso` : `Sem o serviço (${servPercent}%)`, valor: servicoCarrinho, riscado: !cobrarServico }]
      : [];

  // Busca no servidor enquanto digita (espera 300 ms pra não chamar a cada
  // tecla). A lista inteira não vem mais junto com a página.
  const [cliFiltrados, setCliFiltrados] = useState<ClienteMini[]>([]);
  const [buscandoCli, setBuscandoCli] = useState(false);
  useEffect(() => {
    const q = buscaCli.trim();
    let vivo = true;
    // setTimeout(0) no começo: o lint proíbe mexer no estado direto no corpo
    // do effect (renderização em cascata).
    const limpar = setTimeout(() => {
      if (!vivo) return;
      if (q.length < 2) { setCliFiltrados([]); setBuscandoCli(false); }
      else setBuscandoCli(true);
    }, 0);
    if (q.length < 2) return () => { vivo = false; clearTimeout(limpar); };
    const t = setTimeout(async () => {
      try {
        const r = await buscarClientesCaixa(q);
        if (vivo) setCliFiltrados(r as ClienteMini[]);
      } catch {
        if (vivo) setCliFiltrados([]);
      } finally {
        if (vivo) setBuscandoCli(false);
      }
    }, 300);
    return () => { vivo = false; clearTimeout(t); clearTimeout(limpar); };
  }, [buscaCli]);

  function lancarAvulso(p: ItemMenu, qtd: number) {
    setParte(null);
    setExtras((s) => [
      ...s,
      { uid: `${p.id}-${new Date().getTime()}`, produtoId: p.id, nome: p.nome, preco: p.preco, qtd: Math.max(1, Math.round(qtd || 1)) },
    ]);
    setMsg(null);
  }
  function addExtra() {
    const p = menu.find((m) => m.id === novoProd);
    if (!p) return;
    lancarAvulso(p, num(novoQtd));
    setNovoProd("");
    setNovoQtd("1");
  }
  function tirarExtra(uid: string) {
    setExtras((s) => s.filter((e) => e.uid !== uid));
  }

  function addComanda(id: string) {
    setSel((s) => new Set(s).add(id));
    setBusca("");
    setMsg(null);
  }
  // Cliente pesou e resolveu comer à vontade: o valor do peso vira o do buffet
  // livre do dia. Antes disso o caixa não tinha como fazer, e apagava a comanda.
  async function virarLivre(c: Comanda) {
    if (!await perguntarSeOk(`Comanda ${c.numero}: trocar o valor do peso pelo BUFFET LIVRE do dia?`)) return;
    start(async () => {
      const r = await virarLivreComanda(c.id);
      if (!r.ok) { setMsg(r.mensagem); return; }
      setMsg(`✓ Comanda ${c.numero} agora é buffet livre (${brl(r.valor)}).`);
      router.refresh();
    });
  }

  function removeComanda(id: string) {
    setSel((s) => {
      const n = new Set(s);
      n.delete(id);
      return n;
    });
    // tira do carrinho as linhas dessa comanda
    setCarrinho((c) => {
      const n = new Set(c);
      for (const k of n) if (k.startsWith(id + "|")) n.delete(k);
      return n;
    });
  }
  function mover(key: string) {
    setParte(null);
    setCarrinho((c) => new Set(c).add(key));
    setMsg(null);
  }
  function tirar(keys: string[]) {
    setCarrinho((c) => {
      const n = new Set(c);
      for (const k of keys) n.delete(k);
      return n;
    });
  }
  function pagarTudo() {
    setParte(null);
    setCarrinho(new Set(linhas.map((l) => l.key)));
    setMsg(null);
  }
  function limparCarrinho() {
    setCarrinho(new Set());
    setParte(null);
  }

  // O que o servidor respondeu no último recebimento e o total por comanda (recibo).
  const ultimoRef = useRef<{ pendenteId: string | null; recebimentoId: string | null; porComanda: Map<string, { numero: number; total: number }> } | null>(null);

  // Grava a venda. Confirmar ou desfazer o cartão é com a tela de pagamento,
  // conforme o que voltar daqui (se a conexão cair, o erro sobe e ela confere).
  async function receberConta(dados: DadosPagamento): Promise<RespostaReceber> {
    // agrupa as linhas do carrinho por comanda
    const porComanda = new Map<string, { itemIds: string[]; buffet: boolean }>();
    for (const l of linhasCarrinho) {
      const g = porComanda.get(l.comandaId) ?? { itemIds: [], buffet: false };
      if (l.tipo === "buffet") g.buffet = true;
      else if (l.itemId) g.itemIds.push(l.itemId);
      porComanda.set(l.comandaId, g);
    }
    const payload = [...porComanda.entries()].map(([comandaId, g]) => ({
      comandaId,
      itemIds: g.itemIds,
      buffet: g.buffet,
    }));
    // Produtos avulsos → vão para a primeira comanda selecionada.
    const comandaExtra = selComandas[0]?.id;
    const extrasPayload = comandaExtra
      ? extras.map((e) => ({ comandaId: comandaExtra, itemId: e.produtoId, qtd: e.qtd }))
      : [];

    // recibo: total por comanda no carrinho (+ extras na primeira comanda)
    const totPorCom = new Map<string, { numero: number; total: number }>();
    const partesPayload = parte ? partesPorComanda(parte) : [];
    for (const p of partesPayload) totPorCom.set(p.comandaId, { numero: p.numero, total: p.valor });
    for (const l of linhasCarrinho) {
      const t = totPorCom.get(l.comandaId) ?? { numero: l.numero, total: 0 };
      t.total = Math.round((t.total + (cobrarServico ? l.valor : l.valorSem)) * 100) / 100;
      totPorCom.set(l.comandaId, t);
    }
    if (extraValor > 0 && comandaExtra) {
      const c0 = selComandas[0];
      const t = totPorCom.get(comandaExtra) ?? { numero: c0.numero, total: 0 };
      t.total = Math.round((t.total + extraValor) * 100) / 100;
      totPorCom.set(comandaExtra, t);
    }

    setMsg(null);
    const r = await pagarSelecao(
      payload,
      dados.pagamentos,
      extrasPayload,
      clienteSel?.id ?? null,
      parte ? parte.comServico : cobrarServico,
      partesPayload.map((p) => ({ comandaId: p.comandaId, valor: p.valor })),
      // Sai na nota: desconto (digitado, convênio ou funcionário) + 5% do dinheiro, menos o acréscimo.
      Math.max(0, Math.round((dados.desconto - dados.acrescimo) * 100) / 100),
      // Vai na observação do caixa: "Convênio MBRF 10%" ou "Funcionário (item)".
      dados.rotuloDesconto,
    );
    if (!r.ok) return { ok: false, mensagem: ("mensagem" in r && r.mensagem) || null };
    ultimoRef.current = { pendenteId: r.pendenteId ?? null, recebimentoId: r.recebimentoId ?? null, porComanda: totPorCom };
    return { ok: true, tefRegistros: r.tefRegistros };
  }

  // Venda gravada: recibo, pergunta da nota e limpa a conta.
  function contaRecebida(dados: DadosPagamento): RecebimentoFeito | null {
    const u = ultimoRef.current;
    if (!u) return null;
    setRecibo({
      itens: [...u.porComanda.values()],
      subtotal: subtotalBruto,
      desconto: dados.desconto,
      acrescimo: dados.acrescimo,
      total: dados.total,
      pagamentos: dados.pagamentos.map((p) => ({ forma: p.forma, valor: p.valor })),
      troco: dados.troco,
      quando: new Date().toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" }),
      servico: parte ? servicoParte : cobrarServico ? servicoCarrinho : 0,
      servicoTirado: parte ? 0 : cobrarServico ? 0 : servicoCarrinho,
    });
    setCobrarServico(true);
    setParte(null);
    setPagas([...u.porComanda.entries()].map(([id, t]) => ({ id, numero: t.numero })));
    // Pix/cartão/vale com o interruptor ligado entram na FILA da nota
    // automática (aparece no topo do caixa com o tempo pra digitar o CPF),
    // então aqui não pedimos nada. A caixinha manual continua pro dinheiro.
    setAutoNaFila(nfceAuto && dados.pagamentos.some((p) => emiteNotaAuto(tipoDe(p.forma, formas))));
    setAutoIds([]);
    setCarrinho(new Set());
    setExtras([]);
    setClienteSel(null);
    setPendenteId(u.pendenteId);
    setRecebimentoId(u.recebimentoId);
    setDocNota("");
    setNotaMsg(null);
    setMsg(null);
    setEtapa("nota");
    router.refresh();
    return { pendenteId: u.pendenteId, recebimentoId: u.recebimentoId, comandas: [...u.porComanda.entries()].map(([id, t]) => ({ id, numero: t.numero })) };
  }

  // ---------- etapa da nota (logo depois de receber) ----------
  function emitirNota(documento: string, imprimir = true) {
    if (notaProc) return;
    setNotaProc(true);
    setNotaMsg("Emitindo…");
    start(async () => {
      try {
        const r = await emitirNotaDoRecebimento({ pendenteId, recebimentoId, comandas: pagas }, documento, imprimir);
        setNotaMsg(r.mensagem);
        if (r.ok) setTimeout(fecharNota, 1800);
      } catch {
        setNotaMsg("Sem conexão. Confira em Notas fiscais.");
      } finally {
        setNotaProc(false);
      }
    });
  }
  function fecharNota() {
    setEtapa("conta");
    setPendenteId(null);
    setDocNota("");
    setNotaMsg(null);
    setNotaProc(false);
    router.refresh();
  }

  return {
    router, fator, proc, sel, setSel, busca, setBusca, tratarLeitura, carrinho, setCarrinho, soEscolhidos, setSoEscolhidos, excluidos, setExcluidos,
    dividirItem, cortesiaItem, excluirItem, infoPagos, setInfoPagos, extras, setExtras, novoProd, setNovoProd, novoQtd, setNovoQtd, clienteSel,
    setClienteSel, buscaCli, setBuscaCli, abrirCli, setAbrirCli, msg, setMsg, pagas, setPagas, autoIds, setAutoIds, autoNaFila, setAutoNaFila, etapa,
    setEtapa, pendenteId, setPendenteId, recebimentoId, setRecebimentoId, docNota, setDocNota, notaMsg, setNotaMsg, notaProc, setNotaProc, recibo,
    setRecibo, cobrarServico, setCobrarServico, parte, setParte, parteAberta, setParteAberta, selComandas, contaTexto, sugestoes, linhas,
    linhasCarrinho, gruposCarrinho, dobroImpar, completarDobro, baseCarrinho, comServCarrinho, servicoCarrinho, servicoParte, subtotalBruto, faltaSem,
    faltaCom, temAlgo, totalBaseSel, pagoDinheiroSel, servFrac, consumoBase, pixDescricao, fiadoCli, itensFuncionario, linhasResumo, cliFiltrados,
    setCliFiltrados, buscandoCli, setBuscandoCli, addExtra, lancarAvulso, tirarExtra, addComanda, virarLivre, removeComanda, mover, tirar, pagarTudo,
    limparCarrinho, receberConta, contaRecebida, emitirNota, fecharNota,
  };
}
export type ContaDoCaixa = ReturnType<typeof useContaCaixa>;
