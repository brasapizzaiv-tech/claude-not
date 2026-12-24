"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import type { Convenio } from "@/lib/convenios";
import { DIVIDIR_MAX } from "@/lib/comanda-parte";
import { avisar, confirmar as perguntarSeOk, perguntar } from "@/components/dialogo";
import { useRouter } from "next/navigation";
import { pagarSelecao, virarLivreComanda, removerItemCaixa, dividirItemCaixa, separarItemCaixa, buscarClientesCaixa } from "../actions";
import { EmitirNotaCaixa } from "./emitir-nota-caixa";
import { JuntarComandas } from "./juntar-comandas";
import { emiteNotaAuto, tipoDe, type FormaOpcao } from "@/lib/formas-pagamento";
import type { ColabMini } from "./pagamentos";
import { TelaPagamento, type DadosPagamento, type RespostaReceber } from "@/components/caixa/tela-pagamento";
import { Icone } from "@/components/icone";
import { PagarParte, type ParteEscolhida } from "./pagar-parte";
import { emitirNotaPendenteAgora } from "./pendentes-actions";
import { emitirNfceComandas, imprimirNfce } from "../fiscal-actions";
import { ehEmDobro } from "@/lib/item-em-dobro";
import { juntarIguais, linhaParaTirar } from "@/lib/itens-iguais";

const brl = (n: number) =>
  n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const num = (s: string) => Number(String(s).replace(/\./g, "").replace(",", ".")) || 0;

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
};

// Uma linha de consumo (item ou buffet de uma comanda), com o que ainda falta pagar.
type Linha = {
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
type Extra = { uid: string; produtoId: string; nome: string; preco: number; qtd: number };

export function ReceberComandas({
  comandas,
  formas,
  servPercent,
  autoAbrir,
  menu = [],
  pixAtivo = false,
  nfceAuto = false,
  colaboradores = [],
  convenios = [],
}: {
  comandas: Comanda[];
  formas: FormaOpcao[];
  servPercent: number;
  autoAbrir?: string;
  menu?: ItemMenu[];
  pixAtivo?: boolean;
  nfceAuto?: boolean;
  colaboradores?: ColabMini[];
  /** Convênios de empresa (pdv_config "convenios"): botão que dá o desconto. */
  convenios?: Convenio[];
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

  const linhasCarrinho = linhas.filter((l) => carrinho.has(l.key));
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

  function addExtra() {
    const p = menu.find((m) => m.id === novoProd);
    const q = Math.max(1, Math.round(num(novoQtd) || 1));
    if (!p) return;
    setParte(null);
    setExtras((s) => [
      ...s,
      { uid: `${p.id}-${new Date().getTime()}`, produtoId: p.id, nome: p.nome, preco: p.preco, qtd: q },
    ]);
    setNovoProd("");
    setNovoQtd("1");
    setMsg(null);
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
  function contaRecebida(dados: DadosPagamento) {
    const u = ultimoRef.current;
    if (!u) return;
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
  }

  // ---------- etapa da nota (logo depois de receber) ----------
  // Pagamento eletrônico já criou a pendência (fila dos minutos): emitir aqui é
  // "adiantar" essa pendência. Dinheiro não tem pendência — emite direto.
  // imprimir = false: a nota sai com o CPF, mas sem papel (o cliente não quer).
  function emitirNota(documento: string, imprimir = true) {
    if (notaProc) return;
    setNotaProc(true);
    setNotaMsg("Emitindo…");
    const doc = (documento || "").replace(/\D/g, "");
    start(async () => {
      try {
        if (pendenteId) {
          const r = await emitirNotaPendenteAgora(pendenteId, doc, imprimir);
          setNotaMsg(r.ok ? `Nota ${r.numero ?? ""} emitida${imprimir ? " e enviada pra impressora" : ", sem imprimir"}.` : r.mensagem);
          if (r.ok) setTimeout(fecharNota, 1800);
        } else {
          const r = await emitirNfceComandas(pagas.map((c) => c.id), doc, recebimentoId);
          if (r.ok) {
            const nfceId = "id" in r ? (r.id as string | undefined) : undefined;
            if (nfceId && imprimir) await imprimirNfce(nfceId);
            setNotaMsg(`✓ Nota ${r.numero ?? ""} emitida${imprimir ? " e enviada pra impressora" : ", sem imprimir"}.`);
            setTimeout(fecharNota, 1800);
          } else {
            setNotaMsg(r.mensagem ?? "não autorizou");
          }
        }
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

  // Enter na tela da conta abre o pagamento (fora de campos de texto, pra não
  // atrapalhar a busca de comanda nem o leitor de QR).
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key !== "Enter" || etapa !== "conta") return;
      const alvo = e.target as HTMLElement | null;
      if (alvo && (alvo.tagName === "INPUT" || alvo.tagName === "TEXTAREA" || alvo.tagName === "SELECT")) return;
      if (!temAlgo || selComandas.length === 0) return;
      e.preventDefault();
      setEtapa("pagamento");
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [etapa, temAlgo, selComandas.length]);

  const inputCls =
    "campo";
  const titulo = "text-center text-base font-bold text-zinc-800 dark:text-zinc-100";

  return (
    <>
    {parteAberta && (
      <PagarParte
        totalBase={totalBaseSel}
        pagoDinheiro={pagoDinheiroSel}
        faltaBase={Math.round(linhas.reduce((a, l) => a + l.valorSem, 0) * 100) / 100}
        servPercent={servPercent}
        onCancelar={() => setParteAberta(false)}
        onSalvar={(p) => {
          setParteAberta(false);
          setCarrinho(new Set());
          setExtras([]);
          setParte(p);
          setMsg(null);
        }}
      />
    )}
    <div>
      {/* Topo: comandas selecionadas + busca para adicionar mais + cliente */}
      <div className="cartao mb-3 p-4">
        <div className="mb-1 flex items-center justify-between">
          <p className="text-xs font-semibold text-texto-fraco">Comandas</p>
          <div className="relative">
            {clienteSel ? (
              <span className="pilula pilula-info flex items-center gap-1">
                <Icone nome="pessoa" tamanho={14} /> {clienteSel.nome}
                {clienteSel.cpfCnpj ? ` · ${clienteSel.cpfCnpj}` : ""}
                <button aria-label="Fechar" onClick={() => setClienteSel(null)} className="btn-icone btn-perigo ml-1">
                  ✕
                </button>
              </span>
            ) : (
              <button
                onClick={() => setAbrirCli((v) => !v)}
                className="rounded-controle border border-blue-400 px-3 py-1 text-xs font-medium text-info-texto hover:bg-blue-50 dark:hover:bg-blue-950/40"
              >
                <span className="inline-flex items-center gap-1.5"><Icone nome="pessoa" tamanho={14} /> Vincular Cliente</span>
              </button>
            )}
            {abrirCli && !clienteSel && (
              <div className="absolute right-0 z-30 mt-1 w-72 cartao p-2">
                <input aria-label="Buscar cliente por nome ou CNPJ/CPF"
                  autoFocus
                  value={buscaCli}
                  onChange={(e) => setBuscaCli(e.target.value)}
                  placeholder="Buscar cliente por nome ou CNPJ/CPF…"
                  className="mb-1 w-full rounded-controle border border-borda-forte bg-painel-cartao px-2 py-1.5 text-sm"
                />
                <div className="max-h-56 overflow-y-auto">
                  {cliFiltrados.map((c) => (
                    <button
                      key={c.id}
                      onClick={() => {
                        setClienteSel(c);
                        setAbrirCli(false);
                        setBuscaCli("");
                      }}
                      className="block w-full rounded-controle px-2 py-1.5 text-left text-sm hover:bg-superficie-suave"
                    >
                      <span className="font-medium text-zinc-800 dark:text-zinc-100">{c.nome}</span>
                      {c.cpfCnpj && <span className="ml-1 text-xs text-texto-fraco">{c.cpfCnpj}</span>}
                    </button>
                  ))}
                  {cliFiltrados.length === 0 && (
                    <p className="px-2 py-3 text-center text-xs text-texto-fraco">
                      {buscaCli.trim().length < 2 ? "Digite ao menos 2 letras." : buscandoCli ? "Buscando…" : "Nenhum cliente."}
                    </p>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {selComandas.map((c) => (
            <span
              key={c.id}
              className="pilula pilula-ok flex items-center gap-1"
            >
              Comanda {c.numero}
              {c.mesa ? ` · ${c.mesa}` : ""}
              {c.livre && <span className="ml-1 rounded bg-orange-500 px-1.5 text-mini font-bold text-marca-sobre-primaria">LIVRE</span>}
              {c.pesada && !c.livre && !c.buffetPago && (
                <button
                  onClick={() => virarLivre(c)}
                  title="Cliente vai comer à vontade: troca o valor do peso pelo buffet livre do dia"
                  className="ml-1 rounded-full bg-orange-500 px-2 py-0.5 text-mini font-bold text-marca-sobre-primaria hover:brightness-105"
                >
                  <span className="inline-flex items-center gap-1"><Icone nome="salao" tamanho={12} /> Virar livre</span>
                </button>
              )}
              <button aria-label="Fechar" onClick={() => removeComanda(c.id)} className="btn-icone btn-perigo ml-1">
                ✕
              </button>
            </span>
          ))}
          {/* Mesma pessoa com vários cupons. Com pagamento na conta, não mexe. */}
          {selComandas.length >= 2 && infoPagos.qtd === 0 && !parte && (
            <JuntarComandas
              ids={selComandas.map((c) => c.id)}
              aoJuntar={(id, numero, valor) => {
                setSel(new Set([id]));
                setCarrinho(new Set());
                setMsg(`✓ Comandas juntadas na #${numero}. Buffet: ${brl(valor)}.`);
                router.refresh();
              }}
            />
          )}
          <div className="relative min-w-[220px] flex-1">
            <input aria-label="Digite o nº, a mesa, ou passe o leitor no QR do cupom"
              value={busca}
              autoFocus
              onChange={(e) => { if (!tratarLeitura(e.target.value)) setBusca(e.target.value); }}
              onKeyDown={(e) => {
                if (e.key !== "Enter") return;
                e.preventDefault();
                const q = busca.trim();
                // Campo vazio: Enter não faz nada (antes puxava a próxima comanda
                // aberta da lista a cada Enter repetido).
                if (!q) return;
                if (tratarLeitura(q)) return;
                // Número exato tem preferência sobre "começa com" (12 ≠ 120).
                const exata = sugestoes.find((c) => String(c.numero) === q);
                const alvo = exata ?? sugestoes[0];
                if (alvo) addComanda(alvo.id);
              }}
              placeholder="Digite o nº, a mesa, ou passe o leitor no QR do cupom…"
              className={`${inputCls} w-full`}
            />
            {busca.trim() && sugestoes.length > 0 && (
              <div className="absolute z-20 mt-1 max-h-56 w-full overflow-y-auto rounded-controle border border-borda bg-painel-cartao dark:border-borda-forte">
                {sugestoes.map((c) => (
                  <button
                    key={c.id}
                    onClick={() => addComanda(c.id)}
                    className="flex w-full items-center justify-between px-3 py-2 text-left text-sm hover:bg-superficie-suave"
                  >
                    <span className="font-medium text-zinc-800 dark:text-zinc-100">
                      Comanda {c.numero} {c.mesa ? `· ${c.mesa}` : ""}
                    </span>
                    <span className="text-texto-suave">{brl(c.restante)}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Recado da conta (comanda fechada, virou livre, cupom que não achou). */}
      {msg && etapa !== "pagamento" && (
        <p role="status" className="mb-3 rounded-controle bg-destaque px-3 py-2 text-sm text-texto">{msg}</p>
      )}

      {selComandas.length === 0 ? (
        <p className="rounded-cartao bg-painel-cartao p-8 text-center text-sm text-texto-fraco">
          Busque uma comanda acima (ou use o “Pagamento rápido” no salão / leia o QR) para começar.
        </p>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {/* Coluna 1 — Consumo */}
          <div className="cartao flex min-h-[320px] flex-col p-4">
            <p className={titulo}>Consumo</p>
            <div className="mt-3 flex-1 space-y-1">
              {linhas.length === 0 ? (
                <p className="py-8 text-center text-sm text-texto-fraco">Nada a pagar nessas comandas.</p>
              ) : (
                linhas.map((l) => {
                  const noCarrinho = carrinho.has(l.key);
                  return (
                    <div
                      key={l.key}
                      className={`flex items-center gap-2 rounded-controle px-2 py-1.5 text-sm ${
                        noCarrinho ? "opacity-40" : "hover:bg-superficie-suave "
                      }`}
                    >
                      <span className={`flex-1 truncate ${noCarrinho ? "line-through" : ""} text-zinc-800 dark:text-zinc-100`}>
                        {l.tipo === "item" && l.qtd > 1 ? `${l.qtd}× ` : ""}
                        {l.nome}
                        <span className="ml-1 text-mini text-texto-fraco">#{l.numero}</span>
                      </span>
                      <span className={`${noCarrinho ? "line-through" : ""} text-texto-suave`}>
                        {brl(l.valorSem)}
                      </span>
                      <button aria-label="Mais um"
                        onClick={() => mover(l.key)}
                        disabled={noCarrinho}
                        title="Adicionar ao pagamento"
                        className="rounded-controle bg-texto px-2 py-0.5 text-xs font-bold text-fundo hover:opacity-90 disabled:opacity-30"
                      >
                        +
                      </button>
                      {l.tipo === "item" && (
                        <button
                          onClick={() => dividirItem(l)}
                          disabled={noCarrinho || proc}
                          title="Dividir este item em partes (cada pessoa paga a sua)"
                          className="rounded-controle px-1.5 text-xs font-bold text-info-texto hover:bg-blue-50 disabled:opacity-30 dark:hover:bg-blue-950/40"
                        >
                          ÷
                        </button>
                      )}
                      {l.tipo === "item" && (
                        <button
                          onClick={() => cortesiaItem(l)}
                          disabled={noCarrinho || proc}
                          title="Cortesia: a casa dá este item (aniversário, brinde). Pede quantos e o motivo."
                          className="rounded-controle px-1.5 text-texto-marca hover:bg-destaque disabled:opacity-30"
                        >
                          <Icone nome="presente" tamanho={15} titulo="Dar como cortesia" />
                        </button>
                      )}
                      {l.tipo === "item" && (
                        <button
                          onClick={() => excluirItem(l)}
                          disabled={noCarrinho || proc}
                          title="Excluir este item da comanda (pede o motivo)"
                          className="rounded-controle px-1.5 text-urgente-texto hover:bg-red-50 disabled:opacity-30 dark:hover:bg-red-950/40"
                        >
                          <Icone nome="lixeira" tamanho={15} titulo="Excluir item" />
                        </button>
                      )}
                    </div>
                  );
                })
              )}
            </div>
            <div className="mt-3 border-t border-borda pt-3">
              {servPercent > 0 && faltaCom - faltaSem > 0.005 && (
                <>
                  <div className="flex items-center justify-between text-sm">
                    <span className="text-texto-suave">Consumo</span>
                    <span className="text-texto">{brl(faltaSem)}</span>
                  </div>
                  <div className="flex items-center justify-between text-sm">
                    <span className="text-texto-suave">Serviço ({servPercent}%)</span>
                    <span className="text-texto">{brl(Math.round((faltaCom - faltaSem) * 100) / 100)}</span>
                  </div>
                </>
              )}
              <div className="mb-2 flex items-center justify-between text-sm">
                <span className="text-texto-suave">Falta (com serviço)</span>
                <span className="font-bold text-texto">{brl(faltaCom)}</span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  onClick={() => setParteAberta(true)}
                  disabled={linhas.length === 0}
                  title="Dividir por pessoas ou pagar um valor (cada parte escolhe os 10%)"
                  className="btn-secundario min-h-11 text-sm disabled:opacity-40"
                >
                  Pagar parte
                </button>
                <button
                  onClick={pagarTudo}
                  className="min-h-11 rounded-controle bg-texto py-2 text-sm font-semibold text-fundo hover:opacity-90"
                >
                  Pagar tudo
                </button>
              </div>
            </div>
          </div>

          {/* Coluna 2 — Resumo de Pagamento */}
          <div className="cartao flex min-h-[320px] flex-col p-4">
            <p className={titulo}>Resumo de Pagamento</p>
            <div className="mt-3 flex-1 space-y-1">
              {!temAlgo ? (
                <p className="py-8 text-center text-sm text-texto-fraco">
                  Toque no “+” dos itens (ou em “Pagar tudo”) para trazer aqui o que vai receber.
                </p>
              ) : (
                <>
                  {parte && (
                    <div className="rounded-controle bg-destaque px-3 py-2 text-sm">
                      <div className="flex items-center gap-2">
                        <span className="flex-1 font-semibold text-texto">
                          Parte da conta{parte.pessoas ? ` (1 de ${parte.pessoas} pessoas)` : ""}
                        </span>
                        <span className="font-numero font-bold text-texto">{brl(parte.valor)}</span>
                        <button onClick={() => setParte(null)} title="Tirar" className="rounded-controle px-1.5 text-urgente-texto hover:bg-red-50 dark:hover:bg-red-950/40">
                          <Icone nome="lixeira" tamanho={15} titulo="Tirar a parte" />
                        </button>
                      </div>
                      <p className="mt-0.5 text-xs text-texto-suave">
                        {parte.comServico && servPercent > 0
                          ? `Inclui ${servPercent}% de serviço: ${brl(servicoParte)}`
                          : servPercent > 0 ? `Sem os ${servPercent}% de serviço` : ""}
                      </p>
                    </div>
                  )}
                  {gruposCarrinho.map((g) => (
                    <div key={g.chave} className="flex items-center gap-2 rounded-controle px-2 py-1.5 text-sm">
                      <span className="min-w-0 flex-1 truncate text-zinc-800 dark:text-zinc-100" title={g.comandas.map((n) => `#${n}`).join(", ")}>
                        {g.qtd > 1 ? <b className="font-numero">{g.qtd.toLocaleString("pt-BR")}× </b> : ""}
                        {g.nome}
                        <span className="ml-1 text-mini text-texto-fraco">
                          {g.comandas.length > 3 ? `${g.comandas.length} comandas` : g.comandas.map((n) => `#${n}`).join(", ")}
                        </span>
                      </span>
                      <span className="font-numero text-texto-suave">{brl(g.valorSem)}</span>
                      {g.linhas.length > 1 && (
                        <button
                          onClick={() => tirar([linhaParaTirar(g).key])}
                          title="Tirar só um lançamento desta conta (continua na comanda)"
                          aria-label={`Tirar um: ${g.nome.split("\n")[0]}`}
                          className="btn-icone"
                        >
                          −
                        </button>
                      )}
                      <button
                        onClick={() => tirar(g.linhas.map((l) => l.key))}
                        title={g.linhas.length > 1 ? "Tirar todos desta conta (continuam nas comandas)" : "Tirar desta conta (continua na comanda)"}
                        className="btn-icone"
                      >
                        <Icone nome="fechar" tamanho={15} titulo={g.linhas.length > 1 ? "Tirar todos desta conta" : "Tirar desta conta"} />
                      </button>
                    </div>
                  ))}
                  {extras.map((e) => (
                    <div key={e.uid} className="flex items-center gap-2 rounded-controle px-2 py-1.5 text-sm">
                      <span className="flex-1 truncate text-zinc-800 dark:text-zinc-100">
                        {e.qtd > 1 ? `${e.qtd}× ` : ""}
                        {e.nome}
                        <span className="ml-1 rounded bg-blue-100 px-1 text-mini text-info-texto dark:bg-blue-500/20 dark:text-blue-200">
                          avulso
                        </span>
                      </span>
                      <span className="text-texto-suave">{brl(e.preco * e.qtd)}</span>
                      <button
                        onClick={() => tirarExtra(e.uid)}
                        title="Tirar desta conta (continua na comanda)"
                        className="rounded-controle px-1.5 text-texto-suave hover:bg-superficie-suave"
                      >
                        <Icone nome="fechar" tamanho={15} titulo="Tirar desta conta" />
                      </button>
                    </div>
                  ))}
                </>
              )}
            </div>

            {/* Item em dobro com número ímpar: o último copo paga inteiro. */}
            {dobroImpar.map(({ m, copos }) => (
              <div key={m.id} role="status" className="mt-2 rounded-controle bg-destaque px-3 py-2 text-sm">
                <p className="font-semibold text-texto">
                  {m.nome}: {copos} {copos === 1 ? "copo" : "copos"} (número ímpar)
                </p>
                <p className="mt-0.5 text-xs text-texto-suave">O copo que ficou sozinho paga inteiro. Lance mais 1 pra fechar o par.</p>
                <button onClick={() => completarDobro(m)} className="btn-principal mt-2 w-full text-sm">
                  Lançar mais 1 ({brl(m.preco)})
                </button>
              </div>
            ))}

            {/* Inserir Produto avulso */}
            {menu.length > 0 && (
              <div className="mt-2 flex items-end gap-2 border-t border-borda pt-2">
                <div className="min-w-0 flex-1">
                  <label className="mb-1 block text-mini text-texto-suave">Inserir produto</label>
                  <select
                    value={novoProd}
                    onChange={(e) => setNovoProd(e.target.value)}
                    className={`${inputCls} w-full`}
                  >
                    <option value="">Escolher…</option>
                    {menu.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.nome} — {brl(m.preco)}
                      </option>
                    ))}
                  </select>
                </div>
                <input
                  inputMode="numeric"
                  value={novoQtd}
                  onChange={(e) => setNovoQtd(e.target.value)}
                  className={`${inputCls} w-14 text-center`}
                  title="Quantidade"
                />
                <button aria-label="Mais um"
                  onClick={addExtra}
                  disabled={!novoProd}
                  className="rounded-controle bg-blue-600 px-3 py-2 text-sm font-bold text-white hover:bg-blue-700 disabled:opacity-40"
                >
                  +
                </button>
              </div>
            )}

            {temAlgo && (
              <>
                {!parte && servPercent > 0 && servicoCarrinho > 0.005 && (
                  <div className="mt-2 border-t border-borda pt-2">
                    <div className="flex items-center justify-between text-sm">
                      <span className="text-texto-suave">Consumo</span>
                      <span className="text-texto">{brl(baseCarrinho)}</span>
                    </div>
                    <label className="mt-1 flex min-h-11 cursor-pointer items-center justify-between gap-2 rounded-controle bg-superficie-suave px-3 text-sm">
                      <span className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={cobrarServico}
                          onChange={(e) => setCobrarServico(e.target.checked)}
                          className="h-5 w-5 accent-[var(--marca-primaria)]"
                        />
                        <span className="text-texto">Cobrar serviço ({servPercent}%)</span>
                      </span>
                      <span className={cobrarServico ? "font-semibold text-texto" : "text-texto-fraco line-through"}>
                        {brl(servicoCarrinho)}
                      </span>
                    </label>
                    {!cobrarServico && <p className="mt-1 text-xs text-texto-suave">Cliente não quis pagar os {servPercent}%: este pagamento sai sem o serviço.</p>}
                  </div>
                )}
                <div className="mt-2 flex items-center justify-between border-t border-borda pt-2 text-sm">
                  <button onClick={limparCarrinho} className="btn-mini">
                    Limpar itens
                  </button>
                  <span className="font-bold text-texto">{brl(subtotalBruto)}</span>
                </div>
                <button
                  onClick={() => setEtapa("pagamento")}
                  className="btn-principal mt-3 w-full text-base"
                >
                  Receber {brl(subtotalBruto)} →
                  <span className="ml-2 rounded bg-marca-escuro/10 px-1.5 py-0.5 text-mini font-semibold">Enter</span>
                </button>
              </>
            )}
          </div>

        </div>
      )}


      {/* ---------- Tela cheia: PAGAMENTO (a mesma do delivery e do PDV) ---------- */}
      <TelaPagamento
        aberta={etapa === "pagamento"}
        conta={{
          conta: contaTexto,
          subtitulo: [selComandas.map((c) => `Comanda ${c.numero}`).join(" · "), clienteSel?.nome].filter(Boolean).join(" · "),
          bruto: subtotalBruto,
          consumo: consumoBase,
          servFrac,
          linhas: linhasResumo,
          itens: itensFuncionario,
        }}
        formas={formas}
        colaboradores={colaboradores}
        convenios={convenios}
        fiado={fiadoCli}
        avisoFiado="Saldo cliente: volte e vincule o cliente (no alto da conta) pra ir pro fiado dele."
        pix={pixAtivo ? { descricao: pixDescricao, origem: "caixa" } : null}
        dinheiro5Padrao
        pronta={temAlgo && selComandas.length > 0}
        receber={receberConta}
        aoReceber={contaRecebida}
        aoVoltar={() => setEtapa("conta")}
        aoMudarPagos={setInfoPagos}
        aoAtualizar={() => router.refresh()}
      />

      {/* ---------- Tela cheia: NOTA FISCAL ---------- */}
      {etapa === "nota" && (
        <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/60 p-3 sm:p-6">
          <div className="w-full max-w-md rounded-cartao bg-painel-cartao p-5">
            <p className="text-center text-sm font-semibold text-ok-texto">Recebido</p>
            <p className="mb-1 text-center text-3xl font-black text-texto">{brl(recibo?.total ?? 0)}</p>
            {(recibo?.troco ?? 0) > 0.005 && (
              <p className="mb-1 text-center text-lg font-bold text-ok-texto">Troco: {brl(recibo?.troco ?? 0)}</p>
            )}
            <p className="mb-4 text-center text-xs text-texto-suave">
              {pagas.map((c) => `Comanda ${c.numero}`).join(" · ")}
            </p>

            <p className="mb-2 text-center text-lg font-bold text-texto">O cliente quer nota fiscal?</p>
            <input aria-label="CPF ou CNPJ (se ele pedir)"
              autoFocus
              value={docNota}
              onChange={(e) => setDocNota(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter" && docNota.trim()) emitirNota(docNota); }}
              inputMode="numeric"
              placeholder="CPF ou CNPJ (se ele pedir)"
              className={`${inputCls} mb-2 w-full text-center text-lg`}
            />
            <div className="grid gap-2">
              <button
                onClick={() => emitirNota(docNota)}
                disabled={notaProc || !docNota.trim()}
                className="btn-principal w-full text-base"
              >
                <span className="inline-flex items-center justify-center gap-2"><Icone nome="imprimir" tamanho={18} /> Sim, com CPF/CNPJ</span>
              </button>
              <button
                onClick={() => emitirNota(docNota, false)}
                disabled={notaProc || !docNota.trim()}
                className="btn-secundario w-full text-base disabled:opacity-40"
              >
                <span className="inline-flex items-center justify-center gap-2"><Icone nome="cupom" tamanho={18} /> Com CPF/CNPJ, sem imprimir</span>
              </button>
              <button
                onClick={() => emitirNota("")}
                disabled={notaProc}
                className="rounded-cartao border-2 border-emerald-600 py-3 text-base font-bold text-ok-texto hover:bg-emerald-50 disabled:opacity-40 dark:text-emerald-400 dark:hover:bg-emerald-950/40"
              >
                <span className="inline-flex items-center justify-center gap-2"><Icone nome="imprimir" tamanho={18} /> Sim, sem CPF</span>
              </button>
              <button
                onClick={fecharNota}
                disabled={notaProc}
                className="btn-secundario w-full text-base"
              >
                Não precisa
              </button>
            </div>
            {notaMsg && <p role="status" className="mt-3 text-center text-sm text-texto-suave">{notaMsg}</p>}
            {autoNaFila && !notaMsg && (
              <p className="mt-3 text-center text-xs text-texto-fraco">
                Se disser &quot;não precisa&quot;, a nota sai sozinha em alguns minutos, sem imprimir.
              </p>
            )}
            <button
              type="button"
              onClick={() => { try { window.print(); } catch {} }}
              className="btn-mini mt-3 w-full text-center"
            >
              Imprimir recibo (sem valor fiscal)
            </button>
          </div>
        </div>
      )}

      {/* Após receber: recibo (sem valor fiscal) e NFC-e */}
      {recibo && (
        <div className="cartao mt-3 flex flex-wrap items-center gap-2 p-3 text-sm">
          <span className="text-texto-suave">Recebido {brl(recibo.total)}{recibo.troco > 0 ? ` · troco ${brl(recibo.troco)}` : ""}</span>
          <button
            type="button"
            onClick={() => { try { window.print(); } catch {} }}
            className="rounded-controle border border-borda-forte px-3 py-1 text-sm font-medium text-texto-suave hover:bg-superficie-suave dark:border-borda-forte"
          >
            <span className="inline-flex items-center gap-1.5"><Icone nome="cupom" tamanho={15} /> Imprimir recibo (sem valor fiscal)</span>
          </button>
        </div>
      )}
      {pagas.length > 0 && autoNaFila && (
        <p className="mt-3 rounded-cartao border border-emerald-300 bg-emerald-50 p-3 text-sm text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-300">
          <Icone nome="cupom" tamanho={14} className="mr-1.5" /> A nota sai sozinha em alguns minutos, sem imprimir. Se o cliente quiser o papel ou CPF, use lá em cima, em
          &quot;Notas saindo automaticamente&quot; — <b>Emitir e imprimir</b>.
        </p>
      )}
      {pagas.length > 0 && !autoNaFila && <EmitirNotaCaixa comandas={pagas} autoIds={autoIds} juntas recebimentoId={recebimentoId} />}

      {/* Cupom de recebimento (só na impressão — térmica) */}
      {recibo && (
        <div className="cupom-caixa">
          <div style={{ textAlign: "center", fontWeight: "bold", fontSize: "14pt" }}>BRASA — Recebimento</div>
          <div>{recibo.quando}</div>
          <div style={{ borderTop: "1px dashed #000", margin: "2mm 0" }} />
          {recibo.itens.map((i) => (
            <div key={i.numero} style={{ display: "flex", justifyContent: "space-between" }}>
              <span>Comanda #{i.numero}</span>
              <span>{brl(i.total)}</span>
            </div>
          ))}
          <div style={{ borderTop: "1px dashed #000", margin: "2mm 0" }} />
          {recibo.servico > 0 && (
            <div style={{ display: "flex", justifyContent: "space-between" }}>
              <span>Serviço incluso</span>
              <span>{brl(recibo.servico)}</span>
            </div>
          )}
          {recibo.servicoTirado > 0 && <div>Serviço não cobrado</div>}
          {(recibo.desconto > 0 || recibo.acrescimo > 0) && (
            <div style={{ display: "flex", justifyContent: "space-between" }}>
              <span>Subtotal</span>
              <span>{brl(recibo.subtotal)}</span>
            </div>
          )}
          {recibo.desconto > 0 && (
            <div style={{ display: "flex", justifyContent: "space-between" }}>
              <span>Desconto</span>
              <span>− {brl(recibo.desconto)}</span>
            </div>
          )}
          {recibo.acrescimo > 0 && (
            <div style={{ display: "flex", justifyContent: "space-between" }}>
              <span>Acréscimo</span>
              <span>+ {brl(recibo.acrescimo)}</span>
            </div>
          )}
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: "16pt", fontWeight: "bold" }}>
            <span>TOTAL</span>
            <span>{brl(recibo.total)}</span>
          </div>
          <div style={{ marginTop: "2mm" }}>
            {recibo.pagamentos.map((p) => (
              <div key={p.forma} style={{ display: "flex", justifyContent: "space-between" }}>
                <span>{p.forma}</span>
                <span>{brl(p.valor)}</span>
              </div>
            ))}
            {recibo.troco > 0 && (
              <div style={{ display: "flex", justifyContent: "space-between", fontWeight: "bold" }}>
                <span>Troco</span>
                <span>{brl(recibo.troco)}</span>
              </div>
            )}
          </div>
          <div style={{ textAlign: "center", marginTop: "3mm" }}>Obrigado! Volte sempre.</div>
        </div>
      )}
      <style>{`
        .cupom-caixa { display: none; }
        @media print {
          @page { size: 72mm auto; margin: 0; }
          html, body { margin: 0 !important; background: #fff !important; }
          body * { visibility: hidden; }
          .cupom-caixa, .cupom-caixa * { visibility: visible; color: #000 !important; }
          .cupom-caixa {
            display: block; position: absolute; left: 0; top: 0;
            width: 72mm; box-sizing: border-box; padding: 3mm 3mm;
            font-family: 'Courier New', monospace; font-size: 11pt; line-height: 1.3;
          }
        }
      `}</style>
    </div>
    </>
  );
}
