"use client";

import { Icone, type NomeIcone } from "@/components/icone";
import { bate, buscarPizzas } from "@/lib/busca-cardapio";
import { dinheiroOuZero } from "@/lib/dinheiro";
import { FORMAS_PADRAO, iconeDoTipo, rotuloDa, tipoDe, type FormaOpcao } from "@/lib/formas-pagamento";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import QRCode from "qrcode";
import { enviarPedidoPublico, calcularEntregaPublico, meusPedidos, validarCupomPublico, verificarPixPedido, dadosClientePublico, saldoCashbackPublico, preferenciasPublico } from "./actions";
import {
  PizzaModal, ComboModal, brl, novoUid,
  type Item, type Grupo, type Opcao, type PizzaData, type CartLine,
} from "@/components/delivery-pedido-ui";
import type { CupomVitrine, VitrineApp } from "@/lib/vitrine";
import { registrarEventoVitrine, salvarCarrinhoPublico } from "./vitrine-actions";
import { ChaveDeOuro, CupomGatilho, DestaquesTopo, SheetQuerAdicionar, textoCupom } from "./vitrine-ui";
import { moedaBR } from "@/lib/format";
import { PIX_PRAZO_MIN } from "@/lib/delivery-pix-prazo";
import { cidadeLembrada, cidadePrincipal, precisaEscolherCidade } from "@/lib/delivery-cidades";
import { MeusEnderecos, type EnderecoApp } from "./meus-enderecos";

const VITRINE_VAZIA: VitrineApp = { destaques: [], sugestoesProduto: {}, sugestoesCarrinho: [], gatilhos: { boasVindas: null, parado: null, abandonado: null } };
const lerLS = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
const gravarLS = (k: string, v: string | null) => { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch { /* sem storage */ } };
const hojeLocal = () => new Date().toLocaleDateString("en-CA");
// (fora do componente por causa da regra de pureza do React)
const lerRelogio = () => Date.now();

// QR do Pix gerado na hora a partir do copia-e-cola.
function QrPix({ codigo }: { codigo: string }) {
  const [src, setSrc] = useState("");
  useEffect(() => {
    QRCode.toDataURL(codigo, { width: 260, margin: 1 }).then(setSrc).catch(() => {});
  }, [codigo]);
  if (!src) return null;
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={src} alt="QR Code Pix" className="mx-auto h-64 w-64 rounded-cartao bg-white p-2" />;
}
const STATUS_LABEL: Record<string, string> = {
  pendente: "Aguardando confirmação", aceito: "Confirmado", em_preparo: "Preparando",
  pronto: "Pronto", saiu: "Saiu pra entrega", entregue: "Entregue", cancelado: "Cancelado",
};

function FotoItem({ url, size = "h-20 w-24" }: { url?: string | null; size?: string }) {
  if (!url) return null;
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={url} alt="" loading="lazy" decoding="async" className={`${size} shrink-0 rounded-cartao object-cover`} />;
}

export type HorarioPedir = {
  livre: boolean;                 // pode pedir pra agora
  fechaEm: string | null;
  proximaAbertura: string | null; // "hoje às 18:30"
  quandoAbre: string | null;      // com o agendamento fechado: "dá pra agendar a partir de hoje às 08:30; sem agendar, a partir de hoje às 11:00"
  podeAgendar: boolean;
  aceitaPedido: boolean;          // um turno está aceitando pedido (agora ou agendado)
  slots: { iso: string; label: string; turno: string; lotado: boolean }[];
  pedidoMinimo: number;
  /** Antecedência mínima do agendamento (Config → Horários). */
  antecedenciaMin: number;
  /** Hora do servidor quando a página foi montada (ms). */
  agora: number;
};

export function PedirClient({
  itens, categorias, comComplemento, pizza, complementos, aberto, tempos, aviso, maisVendidos, pixAtivo, horario, taxaMinima = 0, cidades = [], formas = FORMAS_PADRAO.app,
  vitrine = VITRINE_VAZIA, soRetiradaAte = null,
}: {
  itens: Item[];
  categorias: string[];
  comComplemento: string[];
  pizza: PizzaData;
  complementos: { grupos: Grupo[]; opcoes: Opcao[] };
  aberto: boolean;
  /** Tempo prometido (topo do Delivery): retirada e entrega separados. */
  tempos: { entrega: number; retirada: number };
  /** Menor taxa de entrega, pelo jeito de cobrar escolhido (área mais barata ou taxa base). */
  taxaMinima?: number;
  /** Cidades onde o restaurante entrega (Config). Mais de uma = o cliente escolhe. */
  cidades?: string[];
  aviso: string | null;
  maisVendidos: string[];
  pixAtivo?: boolean;
  formas?: FormaOpcao[];
  horario: HorarioPedir;
  vitrine?: VitrineApp;
  /** Sem motoboy agora: só retirada até esta hora (ISO). */
  soRetiradaAte?: string | null;
}) {
  const [proc, start] = useTransition();
  const [fase, setFase] = useState<"menu" | "checkout" | "historico">("menu");
  // Etapa do finalizar: 1 pedido, 2 seus dados, 3 entrega/retirada, 4 pagamento.
  const [etapa, setEtapa] = useState(1);
  // Abre na aba das pizzas quando existem (é uma pizzaria); senão na 1ª categoria.
  const [aba, setAba] = useState(pizza.tamanhos.length > 0 ? "__pizzas__" : (categorias[0] ?? ""));
  const [busca, setBusca] = useState("");
  const [cart, setCart] = useState<CartLine[]>([]);

  const [nome, setNome] = useState("");
  const [telefone, setTelefone] = useState("");
  const [lembrado, setLembrado] = useState<string | null>(null); // "Endereço da última vez preenchido"
  // Endereços em que este cliente já recebeu (0356): com mais de um, escolhe com um toque.
  const [meusEnderecos, setMeusEnderecos] = useState<EnderecoApp[]>([]);
  const foneBuscado = useRef("");
  const [tipo, setTipo] = useState<"entrega" | "retirada">(soRetiradaAte ? "retirada" : "entrega");
  // Cidade: com mais de uma atendida nasce vazia e o cliente ESCOLHE (antes
  // vinha escrito "Ivoti" e quem mora em Lindolfo Collor não trocava: o pedido
  // saía com a área, a taxa e o endereço errados — 07/12/2026).
  const escolheCidade = precisaEscolherCidade(cidades);
  const cidadesRef = useRef(cidades); // lida no efeito do telefone sem virar dependência dele
  const [end, setEnd] = useState({ logradouro: "", numero: "", complemento: "", bairro: "", cidade: escolheCidade ? "" : cidadePrincipal(cidades), referencia: "", cep: "" });
  const [taxa, setTaxa] = useState<number | null>(null);
  const [calcMsg, setCalcMsg] = useState<string | null>(null);
  const [promoDica, setPromoDica] = useState<string | null>(null);
  // Promoções da tele que valem hoje nessa área: o total da tela já desconta
  // (antes mostrava a taxa cheia e o cliente achava que ia pagar — 27/11/2026).
  const [promosTele, setPromosTele] = useState<{ tipo: string; valor: number | string; pedido_minimo: number | string | null }[]>([]); // "Entrega grátis hoje acima de R$ 60"
  const [calculando, setCalculando] = useState(false);
  // Quando: "agora" (dentro do horário livre) ou "agendar" (horário exato).
  const [quando, setQuando] = useState<"agora" | "agendar">(aberto ? "agora" : "agendar");
  const [slotEscolhido, setSlot] = useState<string>("");
  // Agendar não fura a fila: o primeiro horário fica pelo menos o tempo de
  // entrega/retirada de hoje à frente (12/12/2026). O relógio anda sozinho.
  const [agoraMs, setAgoraMs] = useState(horario.agora);
  useEffect(() => {
    const t = setInterval(() => setAgoraMs(Date.now()), 30000);
    return () => clearInterval(t);
  }, []);
  const folgaAgendar = Math.max(horario.antecedenciaMin, tipo === "retirada" ? tempos.retirada : tempos.entrega);
  const slotsDoTipo = horario.slots.filter((s) => Date.parse(s.iso) >= agoraMs + folgaAgendar * 60000);
  // Trocou o tipo (ou o tempo passou) e o horário escolhido não vale mais: volta a pedir.
  const slot = slotsDoTipo.some((s) => s.iso === slotEscolhido) ? slotEscolhido : "";
  // Forma com código (ex.: Juntos Sicredi) não é botão: é o cupom, com valor e código.
  const formaVale = formas.find((f) => (f.pedeCodigo ?? "").trim()) ?? null;
  const formasPagar = formas.filter((f) => !(f.pedeCodigo ?? "").trim());
  const [forma, setForma] = useState(formasPagar[0]?.nome ?? "Dinheiro");
  const [valeOn, setValeOn] = useState(false);
  const [valeValor, setValeValor] = useState("");
  const [valeCodigo, setValeCodigo] = useState("");
  // Duas formas na entrega/retirada: quanto vai na 1ª e qual é a 2ª.
  const [duasOn, setDuasOn] = useState(false);
  const [valor1, setValor1] = useState("");
  const [forma2, setForma2] = useState("");
  const [trocoPara, setTrocoPara] = useState("");
  const [obs, setObs] = useState("");
  const [cupomCodigo, setCupomCodigo] = useState("");
  const [cupom, setCupom] = useState<{ codigo: string; tipo: "percent" | "valor"; valor: number; minimo: number | null } | null>(null);
  const [cupomMsg, setCupomMsg] = useState<string | null>(null);
  const [cupomProc, setCupomProc] = useState(false);
  // Cashback do cliente (achado pelo telefone) e se ele quer usar neste pedido.
  const [cashback, setCashback] = useState<Awaited<ReturnType<typeof saldoCashbackPublico>>>(null);
  const [usarCashback, setUsarCashback] = useState(true);
  const [histCashback, setHistCashback] = useState<Awaited<ReturnType<typeof saldoCashbackPublico>>>(null);
  // WhatsApp: aceite de promoções, aniversário (opcional) e campanha de origem.
  const [aceitaPromo, setAceitaPromo] = useState(false);
  const [promoMexeu, setPromoMexeu] = useState(false);
  const [nascimento, setNascimento] = useState("");
  const [temAniversario, setTemAniversario] = useState(false);
  const [campanhaId, setCampanhaId] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [feito, setFeito] = useState<{ id: string; numero?: number; pix?: { copiaECola: string; valor?: number } | null } | null>(null);
  const [pixPago, setPixPago] = useState(false);
  const [pixCopiado, setPixCopiado] = useState(false);
  const FORMAS_LISTA = formasPagar.map((f) => ({ id: f.nome, label: rotuloDa(f), icone: iconeDoTipo(f.tipo) }));
  const FORMAS = pixAtivo ? [{ id: "Pix online", label: "Pix agora", icone: "rapido" as NomeIcone }, ...FORMAS_LISTA] : FORMAS_LISTA;

  const [pzTamanho, setPzTamanho] = useState<string | null>(null);
  const [pzSabor, setPzSabor] = useState<string | null>(null);
  const [comboItem, setComboItem] = useState<Item | null>(null);

  // histórico
  const [histTel, setHistTel] = useState("");
  const [histLista, setHistLista] = useState<Awaited<ReturnType<typeof meusPedidos>> | null>(null);
  const [histBuscando, setHistBuscando] = useState(false);

  // ---------- Vitrine (migration 0236): sugestões e cupons dos gatilhos ----------
  const sessaoRef = useRef("");
  const [sugerir, setSugerir] = useState<Item[] | null>(null);
  type Gatilho = { tipo: "boas_vindas" | "parado" | "abandonado"; cupom: CupomVitrine; ate: number | null };
  const [gatilho, setGatilho] = useState<Gatilho | null>(null);
  const [cupomAte, setCupomAte] = useState<number | null>(null); // cupom "parado" vale até
  const carregouCarrinho = useRef(false);

  // Preenche nome/telefone salvos do último pedido (fora do corpo do effect
  // pra não causar render em cascata).
  useEffect(() => {
    const id = setTimeout(() => {
      try {
        const t = localStorage.getItem("pedir_tel") || "";
        const n = localStorage.getItem("pedir_nome") || "";
        if (t) { setTelefone(t); setHistTel(t); }
        if (n) setNome(n);
      } catch { /* sem storage */ }
      // Link de campanha: /pedir?c=<campanha>&cupom=CODIGO — guarda a campanha
      // e já aplica o cupom.
      try {
        const qs = new URLSearchParams(window.location.search);
        const c = qs.get("c");
        if (c && /^[0-9a-f-]{36}$/i.test(c)) setCampanhaId(c);
        const cod = (qs.get("cupom") || "").trim().toUpperCase();
        if (cod) {
          setCupomCodigo(cod);
          validarCupomPublico(cod).then((r) => {
            if (r.ok) {
              setCupom({ codigo: r.codigo, tipo: r.tipo, valor: r.valor, minimo: r.minimo });
              setCupomMsg(`Cupom ${r.codigo} aplicado: ${r.tipo === "percent" ? `${r.valor}% de desconto` : `${moedaBR(r.valor)} de desconto`}`);
            }
          }).catch(() => { /* sem rede */ });
        }
      } catch { /* sem URL */ }

      // Vitrine: sessão anônima (só pra contar quem abriu e chegou ao carrinho).
      let sess = lerLS("pedir_sessao") || "";
      if (!/^[a-z0-9]{16,40}$/.test(sess)) {
        sess = Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(36).padStart(2, "0")).join("").slice(0, 24);
        gravarLS("pedir_sessao", sess);
      }
      sessaoRef.current = sess;
      void registrarEventoVitrine(sess, "abriu").catch(() => {});

      // Carrinho que ficou no aparelho (fechou o app sem pedir).
      let largadoHaMin = 0;
      try {
        const salvo = JSON.parse(lerLS("pedir_carrinho") || "null") as { cart: CartLine[]; em: number; fechado?: boolean } | null;
        if (salvo?.cart?.length && Date.now() - salvo.em < 24 * 3600000) {
          // Numera de novo: o contador recomeça a cada abertura e o próximo item
          // nascia com o mesmo número de um destes (mexer em um mexia nos dois).
          setCart(salvo.cart.map((l) => ({ ...l, uid: novoUid() })));
          // Montado com a casa fechada: a pessoa não tinha como pedir, não é carrinho abandonado.
          if (!salvo.fechado) largadoHaMin = (Date.now() - salvo.em) / 60000;
        }
      } catch { /* carrinho inválido: ignora */ }
      carregouCarrinho.current = true;

      const jaTemCupom = !!(new URLSearchParams(window.location.search).get("cupom"));
      const ab = vitrine.gatilhos.abandonado;
      const bv = vitrine.gatilhos.boasVindas;
      if (!jaTemCupom && ab && largadoHaMin >= ab.minutos && lerLS("pedir_gat_abandonado") !== hojeLocal()) {
        setGatilho({ tipo: "abandonado", cupom: ab, ate: null });
        gravarLS("pedir_gat_abandonado", hojeLocal());
      } else if (!jaTemCupom && bv && !lerLS("pedir_visitou") && !lerLS("pedir_tel")) {
        setGatilho({ tipo: "boas_vindas", cupom: bv, ate: null });
      }
      gravarLS("pedir_visitou", "1");
    }, 0);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // O carrinho fica guardado no aparelho (base do "carrinho abandonado").
  useEffect(() => {
    if (!carregouCarrinho.current) return;
    gravarLS("pedir_carrinho", cart.length ? JSON.stringify({ cart, em: Date.now(), fechado: !horario.aceitaPedido }) : null);
  }, [cart, horario.aceitaPedido]);

  // "Ficou parado sem escolher": N minutos com o carrinho vazio no cardápio.
  useEffect(() => {
    const pa = vitrine.gatilhos.parado;
    if (!pa || cart.length > 0 || fase !== "menu" || cupom || gatilho || lerLS("pedir_gat_parado") === hojeLocal()) return;
    const t = setTimeout(() => {
      setGatilho({ tipo: "parado", cupom: pa, ate: Date.now() + pa.validadeMin * 60000 });
      gravarLS("pedir_gat_parado", hojeLocal());
    }, pa.minutos * 60000);
    return () => clearTimeout(t);
  }, [vitrine.gatilhos.parado, cart.length, fase, cupom, gatilho]);

  // Contagem: cupom mostrado.
  useEffect(() => {
    if (gatilho && sessaoRef.current) void registrarEventoVitrine(sessaoRef.current, "cupom_mostrado", gatilho.tipo).catch(() => {});
  }, [gatilho]);


  const comComplSet = useMemo(() => new Set(comComplemento), [comComplemento]);
  const gruposDe = (itemId: string) => complementos.grupos.filter((g) => g.item_id === itemId);
  const opcoesDe = (grupoId: string) => complementos.opcoes.filter((o) => o.grupo_id === grupoId);
  const itemDe = useMemo(() => new Map(itens.map((i) => [i.id, i])), [itens]);

  // Busca: só os itens que batem. Sem busca, o cardápio inteiro rola numa
  // página só, uma seção por categoria (pedido do Rafael, 28/10/2026).
  const visiveis = useMemo(() => itens.filter((i) => bate(i.nome, busca)), [itens, busca]);
  // A pizza não é item do cardápio: tem tamanho e sabor, procurados à parte.
  const pizzasBusca = useMemo(() => buscarPizzas(busca, pizza.tamanhos, pizza.sabores), [busca, pizza]);
  // Sabor tocado abre no tamanho pedido na busca; senão, no maior que tem preço pra ele.
  const menorPreco = (saborId: string) => Math.min(...pizza.saborPrecos.filter((p) => p.sabor_id === saborId && pizza.tamanhos.some((t) => t.id === p.tamanho_id)).map((p) => Number(p.preco)).filter((v) => v > 0));
  function abrirSabor(saborId: string, tamanhoId: string | null) {
    const tem = (t: string) => pizza.saborPrecos.some((p) => p.sabor_id === saborId && p.tamanho_id === t && Number(p.preco) > 0);
    const maior = [...pizza.tamanhos].sort((a, b) => (b.max_sabores ?? 1) - (a.max_sabores ?? 1)).find((t) => tem(t.id));
    setPzSabor(saborId);
    setPzTamanho((tamanhoId && tem(tamanhoId) ? tamanhoId : maior?.id) ?? pizza.tamanhos[0]?.id ?? null);
  }
  const porCategoria = useMemo(() => categorias.map((c) => ({ c, itens: itens.filter((i) => i.categoria === c) })).filter((s) => s.itens.length > 0), [itens, categorias]);

  // Barra de categorias: tocar leva até a seção; rolar a página acende a
  // categoria que está na tela (e a barra anda junto pra ela ficar visível).
  const secoes = useRef(new Map<string, HTMLElement>());
  const barraRef = useRef<HTMLDivElement>(null);
  const topoRef = useRef<HTMLDivElement>(null);
  const indoAte = useRef(0); // enquanto rola até a seção tocada, a rolagem não troca a categoria
  const altTopo = () => (topoRef.current?.getBoundingClientRect().height ?? 0) + 8;
  function irPara(c: string) {
    const el = secoes.current.get(c);
    setAba(c);
    if (!el) return;
    indoAte.current = Date.now() + 900;
    window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - altTopo(), behavior: "smooth" });
  }
  useEffect(() => {
    if (fase !== "menu" || busca) return;
    let quadro = 0;
    const olhar = () => {
      quadro = 0;
      if (Date.now() < indoAte.current) return;
      const limite = altTopo() + 4;
      let atual: string | null = null;
      for (const [c, el] of secoes.current) if (el.isConnected && el.getBoundingClientRect().top <= limite) atual = c;
      const primeira = secoes.current.keys().next().value ?? null;
      const nova = atual ?? primeira;
      if (nova) setAba((a) => (a === nova ? a : nova));
    };
    const rolou = () => { if (!quadro) quadro = requestAnimationFrame(olhar); };
    window.addEventListener("scroll", rolou, { passive: true });
    return () => { window.removeEventListener("scroll", rolou); if (quadro) cancelAnimationFrame(quadro); };
  }, [fase, busca]);
  useEffect(() => {
    const barra = barraRef.current;
    const chip = barra?.querySelector<HTMLElement>(`[data-cat="${CSS.escape(aba)}"]`);
    if (barra && chip) barra.scrollTo({ left: chip.offsetLeft - barra.clientWidth / 2 + chip.clientWidth / 2, behavior: "smooth" });
  }, [aba]);

  // menor preço de sabor por tamanho ("a partir de")
  const aPartirDe = useMemo(() => {
    const m = new Map<string, number>();
    for (const p of pizza.saborPrecos) {
      const cur = m.get(p.tamanho_id);
      if (cur == null || p.preco < cur) m.set(p.tamanho_id, p.preco);
    }
    return m;
  }, [pizza.saborPrecos]);

  const subtotal = cart.reduce((s, l) => s + l.preco * l.qtd, 0);
  const qtdItens = cart.reduce((s, l) => s + l.qtd, 0);
  const taxaCheia = tipo === "retirada" ? 0 : taxa ?? 0;
  const taxaN = taxaCheia > 0
    ? promosTele.reduce((m, p) => {
        if (p.pedido_minimo != null && subtotal < Number(p.pedido_minimo)) return m;
        const v = p.tipo === "gratis" ? 0 : p.tipo === "percent" ? taxaCheia * (1 - Number(p.valor) / 100) : Math.max(0, taxaCheia - Number(p.valor));
        return Math.min(m, Math.round(v * 100) / 100);
      }, taxaCheia)
    : taxaCheia;
  const descontoCupom = !cupom || (cupom.minimo != null && subtotal < cupom.minimo)
    ? 0
    : cupom.tipo === "percent"
      ? Math.round(subtotal * cupom.valor) / 100
      : Math.min(subtotal, cupom.valor);
  // Prévia do cashback usado (o servidor recalcula e tem a palavra final).
  const cashbackUsado = cashback && usarCashback && cashback.saldo > 0
    ? Math.round(Math.max(0, Math.min(cashback.saldo, cashback.maxResgate ?? Infinity, subtotal - descontoCupom)) * 100) / 100
    : 0;
  const total = Math.round((subtotal + taxaN - descontoCupom - cashbackUsado) * 100) / 100;
  // Pagamento: cupom com código (paga uma parte ou tudo) e duas formas.
  const lerValor = (t: string) => { return Math.max(0, Math.round(dinheiroOuZero(t) * 100) / 100); };
  const rotuloForma = (n: string) => FORMAS.find((f) => f.id === n)?.label ?? n;
  const usaVale = !!formaVale && valeOn && total > 0;
  const valeDigitado = usaVale ? lerValor(valeValor) : 0;
  const valeN = Math.min(valeDigitado, total);
  const restoVale = Math.round((total - valeN) * 100) / 100;
  const cobreTudo = usaVale && valeN > 0 && restoVale <= 0;
  const podeDuas = !usaVale && forma !== "Pix online" && formasPagar.length >= 2 && formasPagar.some((f) => f.nome === forma);
  const usaDuas = podeDuas && duasOn;
  const valor1N = usaDuas ? lerValor(valor1) : 0;
  const forma2Ef = forma2 && forma2 !== forma && formasPagar.some((f) => f.nome === forma2) ? forma2 : (formasPagar.find((f) => f.nome !== forma)?.nome ?? "");
  const temDinheiro = !cobreTudo && (tipoDe(forma, formas) === "dinheiro" || (usaDuas && tipoDe(forma2Ef, formas) === "dinheiro"));

  async function aplicarCupom() {
    if (!cupomCodigo.trim()) return;
    setCupomProc(true); setCupomMsg(null);
    const r = await validarCupomPublico(cupomCodigo);
    setCupomProc(false);
    if (r.ok) {
      setCupom({ codigo: r.codigo, tipo: r.tipo, valor: r.valor, minimo: r.minimo });
      setCupomMsg(`Cupom ${r.codigo}: ${r.tipo === "percent" ? `${r.valor}% de desconto` : `${moedaBR(r.valor)} de desconto`}${r.minimo != null ? ` (pedido mínimo ${moedaBR(r.minimo)})` : ""}`);
    } else {
      setCupom(null);
      setCupomMsg(r.mensagem);
    }
  }

  function addLinha(l: CartLine) { setCart((c) => [...c, l]); }
  // Adiciona o que o cliente escolheu e, se a vitrine tiver, oferece "Quer adicionar?".
  function addComSugestao(l: CartLine, categoria: string) {
    addLinha(l);
    const ids = vitrine.sugestoesProduto[categoria] ?? [];
    const noCarrinho = new Set(cart.map((x) => ("itemId" in x.payload ? x.payload.itemId : "")));
    const lista = ids.map((id) => itemDe.get(id)).filter((i): i is Item => !!i && !noCarrinho.has(i.id));
    if (lista.length) setSugerir(lista.slice(0, 4));
  }
  // Item sugerido: com complemento abre o montador; sem, entra direto.
  function addSugerido(i: Item) {
    if (comComplSet.has(i.id) && gruposDe(i.id).length) { setSugerir(null); setComboItem(i); return; }
    addLinha({ uid: novoUid(), descricao: i.nome, preco: i.preco, qtd: 1, payload: { kind: "item", itemId: i.id, qtd: 1 } });
  }
  function aplicarCupomVitrine(g: Gatilho) {
    setCupom({ codigo: g.cupom.codigo, tipo: g.cupom.tipo, valor: g.cupom.valor, minimo: g.cupom.minimo });
    setCupomCodigo(g.cupom.codigo);
    setCupomMsg(`Cupom ${g.cupom.codigo} aplicado: ${textoCupom(g.cupom)}${g.cupom.minimo != null ? ` em pedidos acima de ${brl(g.cupom.minimo)}` : ""}.`);
    setCupomAte(g.ate);
    setGatilho(null);
    if (g.tipo === "abandonado") { setEtapa(1); setFase("checkout"); }
  }
  function setQtd(uid: string, q: number) { setCart((c) => c.map((l) => (l.uid === uid ? { ...l, qtd: q } : l)).filter((l) => l.qtd > 0)); }
  function setObsLinha(uid: string, v: string) {
    setCart((c) => c.map((l) => (l.uid === uid ? { ...l, payload: { ...l.payload, obs: v || undefined } } : l)));
  }
  function clicarItem(i: Item) {
    if (comComplSet.has(i.id) && gruposDe(i.id).length) { setComboItem(i); return; }
    addComSugestao({ uid: novoUid(), descricao: i.nome, preco: i.preco, qtd: 1, payload: { kind: "item", itemId: i.id, qtd: 1 } }, i.categoria);
  }

  // A entrega calcula SOZINHA quando o endereço tem rua e número: ao sair do
  // campo, ao chegar na etapa da entrega com o endereço da última vez, ou ao
  // escolher "Entrega" (07/12/2026, igual ao painel). O botão continua pra
  // endereço sem número e pra repetir.
  const chaveDe = (e: typeof end) => [e.logradouro, e.numero, e.bairro, e.cidade].map((x) => (x || "").trim().toLowerCase()).join("|");
  const tentada = useRef(""); // último endereço que já foi ao mapa
  const calcSeq = useRef(0);  // cálculo que ainda vale (mexeu no endereço, o que estava a caminho é descartado)
  function mudarEndereco(parte: Partial<typeof end>) {
    calcSeq.current++;
    setEnd({ ...end, ...parte }); setTaxa(null); setCalcMsg(null); setPromoDica(null); setPromosTele([]); setCalculando(false);
  }
  function calcularSeMudou(alvo: typeof end = end) {
    if (!alvo.logradouro.trim() || !alvo.numero.trim() || !alvo.cidade.trim()) return;
    if (chaveDe(alvo) === tentada.current) return;
    void calcularTaxa(alvo);
  }
  async function calcularTaxa(alvo: typeof end = end) {
    if (!alvo.logradouro.trim()) { setCalcMsg("Preencha a rua primeiro."); return; }
    if (!alvo.cidade.trim()) { setCalcMsg("Escolha a cidade primeiro."); return; }
    const seq = ++calcSeq.current;
    tentada.current = chaveDe(alvo);
    setCalculando(true); setCalcMsg(null);
    let r: Awaited<ReturnType<typeof calcularEntregaPublico>>;
    try {
      r = await calcularEntregaPublico({ logradouro: alvo.logradouro, numero: alvo.numero, bairro: alvo.bairro, cidade: alvo.cidade, cep: alvo.cep });
    } catch {
      r = { ok: false, mensagem: "Não consegui calcular a entrega. Confira a internet e toque em Calcular entrega." };
    }
    if (seq !== calcSeq.current) return;
    setCalculando(false);
    if (r.ok) {
      if (r.foraDeArea) { setTaxa(null); setCalcMsg("Esse endereço fica fora da nossa área de entrega."); return; }
      setTaxa(r.taxa);
      const onde = r.areaNome ? r.areaNome : r.distanciaKm != null ? `${r.distanciaKm} km` : "";
      setCalcMsg(`Entrega: ${brl(r.taxa)}${onde ? ` (${onde})` : ""}${r.tempoMin ? ` · cerca de ${r.tempoMin} min` : ""}`);
      // Promoção da tele que pode valer hoje nessa área (o desconto real é aplicado ao enviar).
      const dicas = (r.promosHoje ?? []).map((pr) => {
        const oque = pr.tipo === "gratis" ? "Entrega grátis" : pr.tipo === "percent" ? `${pr.valor}% de desconto na entrega` : `${brl(Number(pr.valor))} de desconto na entrega`;
        return `${oque} hoje${pr.pedido_minimo != null ? ` em pedidos acima de ${brl(Number(pr.pedido_minimo))}` : ""}`;
      });
      setPromoDica(dicas.length ? dicas.join(" · ") : null);
      setPromosTele((r.promosHoje ?? []) as { tipo: string; valor: number | string; pedido_minimo: number | string | null }[]);
    } else {
      setTaxa(null);
      setCalcMsg(r.mensagem ?? "Não consegui calcular. Confira o endereço.");
    }
  }

  // Telefone completo → busca nome e último endereço e preenche o que estiver vazio.
  useEffect(() => {
    const fone = telefone.replace(/\D/g, "");
    if (fone.length < 10 || foneBuscado.current === fone) return;
    foneBuscado.current = fone;
    let vivo = true;
    (async () => {
      try {
        const [d, cb, pref] = await Promise.all([dadosClientePublico(fone), saldoCashbackPublico(fone), preferenciasPublico(fone)]);
        if (!vivo) return;
        setCashback(cb);
        if (pref?.aceita) setAceitaPromo((a) => a || true);
        setTemAniversario(!!pref?.temAniversario);
        if (!d) return;
        setNome((n) => n.trim() ? n : d.nome);
        setMeusEnderecos(d.enderecos ?? []);
        if (d.endereco) {
          // A cidade lembrada vale se ainda é uma das atendidas; senão o cliente escolhe.
          const cidade = cidadeLembrada(cidadesRef.current, d.endereco.cidade);
          setEnd((e) => e.logradouro.trim() ? e : { ...d.endereco!, cidade });
          setLembrado("Preenchi com o endereço do seu último pedido. Confira se ainda é esse.");
        }
      } catch { /* sem rede */ }
    })();
    return () => { vivo = false; };
  }, [telefone]);

  // "Só retirada" (sem motoboy agora): entrega só AGENDADA depois do fim do
  // turno — a mesma regra do servidor (entregaBloqueada). Antes o botão de
  // entrega ficava travado e não dava nem pra agendar pra noite (29/11/2026).
  function erroSoRetirada(): string | null {
    if (!soRetiradaAte || tipo !== "entrega" || lerRelogio() >= Date.parse(soRetiradaAte)) return null;
    if (quando === "agendar" && slot && Date.parse(slot) >= Date.parse(soRetiradaAte)) return null;
    return `Agora só retirada no balcão. Pra entrega, agende a partir das ${new Date(soRetiradaAte).toLocaleTimeString("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" })}.`;
  }

  function enviar() {
    setErro(null);
    { const e = erroSoRetirada(); if (e) { setErro(e); return; } }
    if (cart.length === 0) { setErro("Seu carrinho está vazio."); return; }
    if (!nome.trim()) { setErro("Informe seu nome."); return; }
    if (telefone.replace(/\D/g, "").length < 10) { setErro("Informe seu telefone com DDD."); return; }
    if (tipo === "entrega" && !end.logradouro.trim()) { setErro("Informe o endereço de entrega."); return; }
    if (tipo === "entrega" && !end.cidade.trim()) { setErro("Escolha a cidade da entrega."); return; }
    if (tipo === "entrega" && taxa == null) { setErro("Toque em \"Calcular entrega\" pra confirmar a taxa."); return; }
    if (horario.pedidoMinimo > 0 && subtotal < horario.pedidoMinimo) { setErro(`Pedido mínimo é ${brl(horario.pedidoMinimo)} (sem contar a entrega).`); return; }
    if (quando === "agendar" && !slot) { setErro("Escolha o horário do agendamento."); return; }
    if (quando === "agora" && !aberto) { setErro("Estamos fechados agora — agende um horário."); return; }
    if (cupom && cupomAte && lerRelogio() > cupomAte) {
      setCupom(null); setCupomAte(null);
      setCupomMsg(`O cupom ${cupom.codigo} valia só por alguns minutos e venceu. Confira o total antes de enviar.`);
      return;
    }
    if (usaVale) {
      if (!(valeDigitado > 0)) { setErro(`Informe o valor do cupom ${rotuloDa(formaVale!)}.`); return; }
      if (valeCodigo.trim().length < 3) { setErro(`Informe o ${(formaVale!.pedeCodigo ?? "código").toLowerCase()} do ${rotuloDa(formaVale!)}. Sem ele não dá pra usar o cupom.`); return; }
    }
    if (usaDuas) {
      if (!(valor1N > 0) || valor1N >= total) { setErro(`Informe quanto vai em ${rotuloForma(forma)}: mais que zero e menos que o total (${brl(total)}).`); return; }
      if (!forma2Ef) { setErro("Escolha a segunda forma de pagamento."); return; }
    }
    const trocoN = temDinheiro ? dinheiroOuZero(trocoPara) : 0;
    start(async () => {
      const r = await enviarPedidoPublico({
        nome, telefone, tipo,
        endereco: tipo === "entrega" ? end : undefined,
        formaPagamento: forma, trocoPara: trocoN || null,
        vale: usaVale ? { forma: formaVale!.nome, valor: valeDigitado, codigo: valeCodigo.trim() } : null,
        segunda: usaDuas ? { forma: forma2Ef, valor1: valor1N } : null,
        observacao: obs,
        cupom: cupom?.codigo ?? null,
        usarCashback: cashbackUsado > 0,
        aceitaPromocoes: aceitaPromo,
        promoMexeu,
        nascimento: nascimento || null,
        campanhaId,
        itens: cart.map((l) => ({ ...l.payload, qtd: l.qtd })),
        agendadoPara: quando === "agendar" ? slot : null,
      });
      if (r.ok) {
        try { localStorage.setItem("pedir_tel", telefone); localStorage.setItem("pedir_nome", nome); } catch { /* sem storage */ }
        setFeito({ id: r.id, numero: r.numero, pix: r.pix ?? null }); setPixPago(false); setCart([]);
      } else setErro(r.mensagem || "Não foi possível enviar. Tente de novo.");
    });
  }

  async function buscarHistorico() {
    if (histTel.replace(/\D/g, "").length < 10) { setHistLista([]); return; }
    setHistBuscando(true);
    const [lista, cb] = await Promise.all([meusPedidos(histTel), saldoCashbackPublico(histTel)]);
    setHistBuscando(false);
    setHistLista(lista);
    setHistCashback(cb);
  }

  // Vitrine: contar quem chegou ao carrinho e guardar o carrinho com telefone
  // (2 s depois de parar de digitar) pro WhatsApp de carrinho abandonado.
  useEffect(() => {
    if (fase === "checkout" && sessaoRef.current) void registrarEventoVitrine(sessaoRef.current, "carrinho").catch(() => {});
  }, [fase]);
  useEffect(() => {
    if (fase !== "checkout" || cart.length === 0 || telefone.replace(/\D/g, "").length < 10) return;
    const t = setTimeout(() => {
      const resumo = cart.map((l) => `${l.qtd > 1 ? `${l.qtd}× ` : ""}${l.descricao.split("\n")[0]}`).join(", ");
      void salvarCarrinhoPublico(telefone, resumo, subtotal).catch(() => {});
    }, 2000);
    return () => clearTimeout(t);
  }, [fase, cart, telefone, subtotal]);

  // Fica de olho no Pix: quando cair, confirma sozinho na tela.
  useEffect(() => {
    if (!feito?.pix || pixPago) return;
    const t = setInterval(async () => {
      try {
        const r = await verificarPixPedido(feito.id);
        if (r.ok && r.pago) setPixPago(true);
      } catch { /* tenta de novo */ }
    }, 4000);
    return () => clearInterval(t);
  }, [feito, pixPago]);

  // ---------- telas ----------
  if (feito) {
    return (
      <Casca onMeusPedidos={() => { setFeito(null); setFase("historico"); }}>
        <div className="px-5 py-14 text-center">
          <div className="mb-3 flex justify-center"><Icone nome="festa" tamanho={58} className="text-orange-500" /></div>
          <h1 className="text-2xl font-bold">Pedido enviado!</h1>
          <p className="mt-2 text-texto-suave">
            {feito.numero ? <>Seu pedido é o <b>nº {feito.numero}</b>. </> : null}
            O restaurante vai confirmar em instantes — {tipo === "retirada" ? `fica pronto pra retirar em ~${tempos.retirada} min.` : `tempo estimado de entrega: ~${tempos.entrega} min.`}
          </p>
          {feito.pix && !pixPago && (
            <div className="cartao mx-auto mt-6 max-w-sm p-5">
              <p className="mb-3 flex items-center justify-center gap-1.5 font-bold"><Icone nome="rapido" tamanho={14} /> Pague agora com Pix{feito.pix.valor ? <> · <span className="font-numero">{brl(feito.pix.valor)}</span></> : null}</p>
              <QrPix codigo={feito.pix.copiaECola} />
              <button
                onClick={() => {
                  try { navigator.clipboard.writeText(feito.pix!.copiaECola); setPixCopiado(true); setTimeout(() => setPixCopiado(false), 2500); } catch { /* sem clipboard */ }
                }}
                className="btn-secundario mt-3 w-full text-sm"
              >
                {pixCopiado ? <span className="inline-flex items-center justify-center gap-1.5"><Icone nome="ok" tamanho={14} /> Código copiado!</span> : <span className="inline-flex items-center justify-center gap-1.5"><Icone nome="copiar" tamanho={14} /> Copiar código Pix</span>}
              </button>
              <p className="mt-3 flex items-center justify-center gap-2 text-sm text-texto-suave">
                <span className="inline-block h-2 w-2 animate-pulse rounded-full bg-amber-500" />
                Aguardando o pagamento... confirma sozinho aqui.
              </p>
              <p className="mt-2 text-sm font-semibold text-texto">
                Pague em até {PIX_PRAZO_MIN} minutos. Depois disso o pedido é cancelado sozinho.
              </p>
            </div>
          )}
          {feito.pix && pixPago && (
            <div className="mx-auto mt-6 max-w-sm rounded-cartao bg-emerald-500/10 p-4 text-lg font-bold text-ok-texto">
              <span className="inline-flex items-center gap-1.5"><Icone nome="certo" tamanho={14} /> Pagamento confirmado! Seu pedido já está como PAGO.</span>
            </div>
          )}
          <a href={`/pedir/acompanhar/${feito.id}`} className="btn-principal mt-6 text-base">
            Acompanhar meu pedido →
          </a>
          <p className="mt-4 text-xs text-texto-fraco">Guarde esse link pra ver o andamento.</p>
        </div>
      </Casca>
    );
  }

  if (fase === "historico") {
    return (
      <Casca onMeusPedidos={() => setFase("menu")}>
        <div className="p-4">
          <button onClick={() => setFase("menu")} className="btn-mini mb-3">← Voltar pro cardápio</button>
          <h1 className="mb-3 flex items-center gap-2 text-xl font-bold"><Icone nome="lista" tamanho={19} /> Meus pedidos</h1>
          <div className="mb-4 flex gap-2">
            <input aria-label="Seu telefone com DDD" autoComplete="tel-national" type="tel" value={histTel} onChange={(e) => setHistTel(e.target.value)} inputMode="tel" placeholder="Seu telefone com DDD" className="flex-1 min-h-11 rounded-controle border border-borda bg-painel-cartao px-3 py-2.5 text-texto placeholder:text-texto-fraco " />
            <button onClick={buscarHistorico} disabled={histBuscando} className="btn-principal text-sm">{histBuscando ? "…" : "Buscar"}</button>
          </div>
          {histCashback && (
            <div className="cartao mb-4 p-4">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 font-bold"><Icone nome="presente" tamanho={17} /> Seu cashback</span>
                <span className="font-numero text-lg font-bold text-texto-marca">{brl(histCashback.saldo)}</span>
              </div>
              <p className="mt-1 text-xs text-texto-suave">
                Você ganha {String(histCashback.percentual).replace(".", ",")}% de volta em cada pedido entregue{histCashback.maxResgate != null ? ` e pode usar até ${brl(histCashback.maxResgate)} por pedido` : ""}.
                {histCashback.venceEm && histCashback.venceValor > 0 ? ` ${brl(histCashback.venceValor)} vencem em ${new Date(histCashback.venceEm).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })}.` : ""}
              </p>
            </div>
          )}
          {histLista !== null && (
            histLista.length === 0 ? <p className="py-8 text-center text-sm text-texto-fraco">Nenhum pedido deste telefone feito neste celular. Por segurança, seus pedidos aparecem só no aparelho de onde você pediu.</p> : (
              <div className="space-y-2">
                {histLista.map((h) => (
                  <a key={h.id} href={`/pedir/acompanhar/${h.id}`} className="cartao block p-4">
                    <div className="flex items-center justify-between">
                      <span className="font-bold">Pedido nº {h.numero ?? "—"}</span>
                      <span className="font-numero text-sm font-bold text-texto">{brl(h.total)}</span>
                    </div>
                    <div className="mt-0.5 flex items-center justify-between text-xs text-texto-suave">
                      <span>{new Date(h.criadoEm).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })} · {h.tipo === "retirada" ? "Retirada" : "Entrega"}</span>
                      <span>{STATUS_LABEL[h.status] ?? h.status}</span>
                    </div>
                  </a>
                ))}
              </div>
            )
          )}
        </div>
      </Casca>
    );
  }

  if (fase === "checkout") {
    const naoNoCarrinho = new Set(cart.map((x) => ("itemId" in x.payload ? x.payload.itemId : "")));
    const chaveDeOuro = vitrine.sugestoesCarrinho.map((id) => itemDe.get(id)).filter((i): i is Item => !!i && !naoNoCarrinho.has(i.id)).slice(0, 6);
    // Finalizar em ETAPAS (pedido do Rafael, 28/11/2026): pedido → seus dados →
    // entrega ou retirada → pagamento. Cada "Continuar" confere a etapa antes
    // de passar; o "Enviar" ainda confere tudo de novo.
    const ETAPAS: [number, string][] = [[1, "Pedido"], [2, "Seus dados"], [3, tipo === "retirada" ? "Retirada" : "Entrega"], [4, "Pagamento"]];
    const problemaDa = (n: number): string | null => {
      if (n === 1) {
        if (cart.length === 0) return "Seu carrinho está vazio.";
        if (horario.pedidoMinimo > 0 && subtotal < horario.pedidoMinimo) return `Pedido mínimo é ${brl(horario.pedidoMinimo)} (sem contar a entrega).`;
      }
      if (n === 2) {
        if (!nome.trim()) return "Informe seu nome.";
        if (telefone.replace(/\D/g, "").length < 10) return "Informe seu telefone com DDD.";
      }
      if (n === 3) {
        if (quando === "agendar" && !slot) return "Escolha o horário do agendamento.";
        if (quando === "agora" && !aberto) return "Estamos fechados agora — agende um horário.";
        { const e = erroSoRetirada(); if (e) return e; }
        if (tipo === "entrega" && !end.logradouro.trim()) return "Informe o endereço de entrega.";
        if (tipo === "entrega" && !end.cidade.trim()) return "Escolha a cidade da entrega.";
        if (tipo === "entrega" && taxa == null) return "Toque em \"Calcular entrega\" pra confirmar a taxa.";
      }
      return null;
    };
    const continuar = () => {
      // Entrega ainda sem valor, mas o endereço está completo: calcula em vez de
      // mandar o cliente achar o botão.
      if (etapa === 3 && tipo === "entrega" && taxa == null && end.logradouro.trim() && end.cidade.trim()) {
        if (calculando) { setErro("Calculando a entrega, só um instante."); return; }
        if (chaveDe(end) !== tentada.current) { void calcularTaxa(); setErro("Estou calculando a entrega. Confira o valor e toque em Continuar de novo."); return; }
      }
      const p = problemaDa(etapa);
      if (p) { setErro(p); return; }
      setErro(null);
      // Chegando na etapa da entrega com o endereço da última vez: já calcula.
      if (etapa === 2 && tipo === "entrega" && taxa == null) calcularSeMudou();
      setEtapa(etapa + 1);
      window.scrollTo({ top: 0 });
    };
    const voltar = () => { setErro(null); if (etapa === 1) setFase("menu"); else setEtapa(etapa - 1); window.scrollTo({ top: 0 }); };
    const titulo = "mb-3 font-numero text-2xl font-bold tracking-apertada text-texto";
    const campo = "w-full min-h-11 rounded-controle border border-borda bg-painel-cartao px-3 py-2.5 text-texto placeholder:text-texto-fraco";
    return (
      <Casca onMeusPedidos={() => setFase("historico")}>
        <div className="p-4 pb-48">
          <button onClick={voltar} className="btn-mini mb-2">← {etapa === 1 ? "Voltar pro cardápio" : "Voltar"}</button>

          {/* Onde o cliente está: 1 Pedido · 2 Seus dados · 3 Entrega · 4 Pagamento */}
          <ol className="mb-4 grid grid-cols-4 gap-1.5" aria-label="Etapas do pedido">
            {ETAPAS.map(([n, rot]) => {
              const feita = n < etapa;
              const atual = n === etapa;
              return (
                <li key={n}>
                  <button
                    onClick={() => { if (feita) { setErro(null); setEtapa(n); } }}
                    disabled={!feita}
                    aria-current={atual ? "step" : undefined}
                    className="flex w-full flex-col items-center gap-1 disabled:cursor-default"
                  >
                    <span className={`h-1.5 w-full rounded-full ${feita || atual ? "bg-primaria" : "bg-superficie-suave"}`} />
                    <span className={`text-mini font-semibold ${atual ? "text-texto" : feita ? "text-texto-marca" : "text-texto-fraco"}`}>{n}. {rot}</span>
                  </button>
                </li>
              );
            })}
          </ol>

          {etapa === 1 && (
            <>
              <h1 className={titulo}>Seu pedido</h1>
              <div className="mb-4 space-y-1.5">
                {cart.map((l) => (
                  <div key={l.uid} className="cartao p-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="whitespace-pre-line text-sm font-medium leading-tight">{l.descricao}</div>
                        <div className="font-numero text-xs font-semibold text-texto-suave">{brl(l.preco * l.qtd)}</div>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button onClick={() => setQtd(l.uid, l.qtd - 1)} aria-label="Um a menos" className="flex h-9 w-9 items-center justify-center rounded-mesa bg-superficie-suave text-texto-suave">{l.qtd === 1 ? <Icone nome="lixeira" tamanho={14} titulo="Tirar do pedido" /> : "−"}</button>
                        <span className="w-5 text-center font-bold">{l.qtd}</span>
                        <button onClick={() => setQtd(l.uid, l.qtd + 1)} aria-label="Mais um" className="h-9 w-9 rounded-mesa bg-destaque font-bold text-texto-marca-pilula">+</button>
                      </div>
                    </div>
                    <input aria-label="Observação deste item (ex.: sem cebola)"
                      value={l.payload.obs ?? ""}
                      onChange={(e) => setObsLinha(l.uid, e.target.value)}
                      maxLength={200}
                      placeholder="Observação deste item (ex.: sem cebola)"
                      className="mt-2 min-h-10 w-full rounded-mesa bg-painel-fundo px-3 text-xs text-texto placeholder:text-texto-fraco"
                    />
                  </div>
                ))}
                {cart.length === 0 && <p className="py-6 text-center text-sm text-texto-fraco">Carrinho vazio — volte pro cardápio.</p>}
              </div>
              <ChaveDeOuro itens={chaveDeOuro} onAdd={addSugerido} />
              <textarea aria-label="Alguma observação geral? (opcional)" value={obs} onChange={(e) => setObs(e.target.value)} placeholder="Alguma observação geral? (opcional)" rows={2} className={campo} />
            </>
          )}

          {etapa === 2 && (
            <>
              <h1 className={titulo}>Seus dados</h1>
              <div className="mb-4 space-y-2">
                <input aria-label="Seu nome" autoComplete="name" value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Seu nome" className={campo} />
                <input aria-label="Telefone com DDD (51 99999-9999)" autoComplete="tel-national" type="tel" value={telefone} onChange={(e) => setTelefone(e.target.value)} inputMode="tel" placeholder="Telefone com DDD (51 99999-9999)" className={campo} />
              </div>
              {/* Promoções pelo WhatsApp em destaque (antes ficava escondido no fim). */}
              <label className={`mb-3 flex cursor-pointer items-start gap-3 rounded-cartao p-4 ${aceitaPromo ? "bg-destaque shadow-[inset_0_0_0_2px_var(--marca-primaria)]" : "bg-destaque"}`}>
                <input type="checkbox" checked={aceitaPromo} onChange={(e) => { setAceitaPromo(e.target.checked); setPromoMexeu(true); }} className="mt-1 h-6 w-6 shrink-0" style={{ accentColor: "var(--marca-primaria)" }} />
                <span>
                  <span className="flex items-center gap-1.5 text-base font-bold text-texto"><Icone nome="presente" tamanho={18} className="text-texto-marca" /> Quero receber promoções e cupons</span>
                  <span className="mt-0.5 block text-sm text-texto-suave">Ofertas da semana e cupons de desconto direto no seu WhatsApp. Pode parar quando quiser respondendo SAIR.</span>
                </span>
              </label>
              {aceitaPromo && !temAniversario && (
                <label className="block text-sm">
                  <span className="text-xs text-texto-suave">Seu aniversário (opcional): no seu dia você ganha uma promoção</span>
                  <input type="date" autoComplete="bday" value={nascimento} onChange={(e) => setNascimento(e.target.value)} className={`mt-1 ${campo}`} />
                </label>
              )}
            </>
          )}

          {etapa === 3 && (
            <>
              <h1 className={titulo}>Como você quer receber?</h1>
              <div className="mb-4 grid grid-cols-2 gap-2">
                <button onClick={() => { setTipo("entrega"); if (soRetiradaAte && horario.podeAgendar) setQuando("agendar"); if (taxa == null) calcularSeMudou(); }} disabled={!!soRetiradaAte && !horario.podeAgendar} className={`min-h-11 rounded-controle py-2.5 font-semibold disabled:opacity-50 ${tipo === "entrega" ? "bg-destaque text-texto-marca-pilula shadow-[inset_0_0_0_2px_var(--marca-primaria)]" : "bg-painel-cartao text-texto-suave shadow-controle"}`}><span className="inline-flex items-center justify-center gap-1.5"><Icone nome="entrega" tamanho={15} /> Entrega</span><span className="block text-xs font-medium">{soRetiradaAte ? (horario.podeAgendar ? `só agendada, a partir das ${new Date(soRetiradaAte).toLocaleTimeString("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" })}` : "sem entrega agora") : `~${tempos.entrega} min`}</span></button>
                <button onClick={() => setTipo("retirada")} className={`min-h-11 rounded-controle py-2.5 font-semibold ${tipo === "retirada" ? "bg-destaque text-texto-marca-pilula shadow-[inset_0_0_0_2px_var(--marca-primaria)]" : "bg-painel-cartao text-texto-suave shadow-controle"}`}><span className="inline-flex items-center justify-center gap-1.5"><Icone nome="loja" tamanho={15} /> Retirar no balcão</span><span className="block text-xs font-medium">pronto em ~{tempos.retirada} min</span></button>
              </div>

              {tipo === "entrega" && (
                <div className="mb-4 space-y-2">
                  {lembrado && <p className="text-xs text-ok-texto">{lembrado}</p>}
                  <MeusEnderecos
                    lista={meusEnderecos} atual={end}
                    aoEscolher={(e) => {
                      const campos = { logradouro: e.logradouro, numero: e.numero, complemento: e.complemento, bairro: e.bairro, cidade: cidadeLembrada(cidades, e.cidade), referencia: e.referencia, cep: e.cep };
                      mudarEndereco(campos); calcularSeMudou(campos);
                    }}
                  />
                  <div className="grid grid-cols-3 gap-2">
                    <input aria-label="Rua" autoComplete="address-line1" value={end.logradouro} onChange={(e) => mudarEndereco({ logradouro: e.target.value })} onBlur={() => calcularSeMudou()} placeholder="Rua" className={`col-span-2 ${campo}`} />
                    <input aria-label="Nº" inputMode="numeric" autoComplete="off" value={end.numero} onChange={(e) => mudarEndereco({ numero: e.target.value })} onBlur={() => calcularSeMudou()} placeholder="Nº" className={campo} />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <input aria-label="Bairro" autoComplete="address-level3" value={end.bairro} onChange={(e) => mudarEndereco({ bairro: e.target.value })} onBlur={() => calcularSeMudou()} placeholder="Bairro" className={campo} />
                    {cidades.length > 0 ? (
                      <select aria-label="Cidade" autoComplete="address-level2" value={end.cidade} onChange={(e) => { mudarEndereco({ cidade: e.target.value }); calcularSeMudou({ ...end, cidade: e.target.value }); }} className={`${campo} ${end.cidade ? "" : "text-texto-fraco"}`}>
                        {!end.cidade && <option value="">Escolha a cidade</option>}
                        {cidades.map((c) => <option key={c} value={c}>{c}</option>)}
                      </select>
                    ) : (
                      <input aria-label="Cidade" autoComplete="address-level2" value={end.cidade} onChange={(e) => mudarEndereco({ cidade: e.target.value })} onBlur={() => calcularSeMudou()} placeholder="Cidade" className={campo} />
                    )}
                  </div>
                  <input aria-label="Complemento (apto, casa...)" autoComplete="address-line2" value={end.complemento} onChange={(e) => setEnd({ ...end, complemento: e.target.value })} placeholder="Complemento (apto, casa...)" className={campo} />
                  <input aria-label="Ponto de referência (opcional)" value={end.referencia} onChange={(e) => setEnd({ ...end, referencia: e.target.value })} placeholder="Ponto de referência (opcional)" className={campo} />
                  <button onClick={() => void calcularTaxa()} disabled={calculando} className="btn-secundario w-full text-sm">
                    {calculando ? "Calculando..." : <span className="inline-flex items-center justify-center gap-1.5"><Icone nome="local" tamanho={14} /> {taxa != null ? "Calcular de novo" : "Calcular entrega"}</span>}
                  </button>
                  <div aria-live="polite">
                    {calcMsg
                      ? <p className="text-sm text-texto-suave">{calcMsg}</p>
                      : !calculando && taxa == null && <p className="text-xs text-texto-fraco">O valor da entrega aparece sozinho quando a rua{escolheCidade ? ", o número e a cidade" : " e o número"} estão preenchidos.</p>}
                  </div>
                  {promoDica && (
                    <p className="flex items-center gap-1.5 text-sm font-semibold text-ok-texto">
                      <Icone nome="etiqueta" tamanho={14} /> {promoDica}
                    </p>
                  )}
                </div>
              )}

              <h2 className="mb-2 font-numero text-base font-bold text-texto">Pra quando?</h2>
              <div className="mb-2 grid grid-cols-2 gap-2">
                <button onClick={() => setQuando("agora")} disabled={!aberto} className={`min-h-11 rounded-controle py-2.5 font-semibold disabled:opacity-40 ${quando === "agora" ? "bg-destaque text-texto-marca-pilula shadow-[inset_0_0_0_2px_var(--marca-primaria)]" : "bg-painel-cartao text-texto-suave shadow-controle"}`}><Icone nome="rapido" tamanho={14} className="mr-1" /> Agora{aberto && horario.fechaEm ? <span className="block text-mini font-normal opacity-80">até {horario.fechaEm}</span> : !aberto ? <span className="block text-mini font-normal opacity-80">fechado</span> : null}</button>
                <button onClick={() => setQuando("agendar")} disabled={!horario.podeAgendar} className={`min-h-11 rounded-controle py-2.5 font-semibold disabled:opacity-40 ${quando === "agendar" ? "bg-destaque text-texto-marca-pilula shadow-[inset_0_0_0_2px_var(--marca-primaria)]" : "bg-painel-cartao text-texto-suave shadow-controle"}`}><Icone nome="agenda" tamanho={14} className="mr-1" /> Agendar{!horario.podeAgendar ? <span className="block text-mini font-normal opacity-80">indisponível</span> : null}</button>
              </div>
              {quando === "agendar" && horario.podeAgendar && (
                <div className="mb-4">
                  <select value={slot} onChange={(e) => setSlot(e.target.value)} className={campo}>
                    <option value="">Escolha o horário…</option>
                    {slotsDoTipo.map((s) => (
                      <option key={s.iso} value={s.iso} disabled={s.lotado}>{s.turno} · {s.label}{s.lotado ? " — lotado" : ""}</option>
                    ))}
                  </select>
                  <p className="mt-1 text-xs text-texto-suave">Horário em que o pedido {tipo === "entrega" ? "sai pra entrega" : "fica pronto pra retirar"}. {slotsDoTipo.length === 0
                    ? `Hoje não tem mais horário pra agendar ${tipo === "entrega" ? "a entrega" : "a retirada"}.`
                    : `Hoje ${tipo === "entrega" ? "a entrega" : "a retirada"} está em ~${folgaAgendar} min: os horários começam daí.`}</p>
                </div>
              )}
              {!aberto && !horario.podeAgendar && (
                <p className="mb-4 rounded-cartao bg-rose-500/10 px-3 py-2 text-sm text-rose-600">Estamos fechados{horario.quandoAbre ? `: ${horario.quandoAbre}` : ""}.</p>
              )}
            </>
          )}

          {etapa === 4 && (
            <>
              <h1 className={titulo}>Pagamento</h1>
              {/* Cupom com código (ex.: Juntos Sicredi): paga uma parte ou tudo; o código é obrigatório. */}
              {formaVale && (
                <div className={`mb-3 rounded-controle p-3 ${usaVale ? "bg-destaque" : "bg-painel-cartao shadow-controle"}`}>
                  <label className="flex min-h-11 cursor-pointer items-center gap-3">
                    <input type="checkbox" checked={valeOn} onChange={(e) => { setValeOn(e.target.checked); setErro(null); }} className="h-5 w-5" style={{ accentColor: "var(--marca-primaria)" }} />
                    <span className="text-sm font-bold text-texto">Tenho cupom {rotuloDa(formaVale)}</span>
                  </label>
                  {usaVale && (
                    <div className="mt-2 space-y-2">
                      <div className="grid grid-cols-[130px_1fr] gap-2">
                        <label className="block">
                          <span className="mb-1 block text-xs text-texto-suave">Valor do cupom (R$)</span>
                          <input value={valeValor} onChange={(e) => setValeValor(e.target.value)} inputMode="decimal" placeholder="0,00" className={`font-numero ${campo}`} />
                        </label>
                        <label className="block">
                          <span className="mb-1 block text-xs text-texto-suave">{formaVale.pedeCodigo} (obrigatório)</span>
                          <input value={valeCodigo} onChange={(e) => setValeCodigo(e.target.value.slice(0, 120))} autoComplete="off" autoCapitalize="characters" spellCheck={false} placeholder="Como está no cupom" className={campo} />
                        </label>
                      </div>
                      {valeN > 0 && (
                        <p className="text-sm text-texto">
                          {cobreTudo
                            ? <>O cupom paga o pedido todo.{valeDigitado > total + 0.009 ? " O que sobrar do cupom não vira troco." : ""}</>
                            : <>Cupom {brl(valeN)} · falta <b className="font-numero">{brl(restoVale)}</b>: escolha abaixo como pagar o resto.</>}
                        </p>
                      )}
                    </div>
                  )}
                </div>
              )}
              {!cobreTudo && (
                <>
                  <p className="mb-2 text-sm text-texto-suave">{usaVale ? "Como você paga o resto:" : tipo === "entrega" ? "Pague agora pelo Pix ou na entrega." : "Pague agora pelo Pix ou na retirada."}</p>
                  <div className="mb-3 grid grid-cols-3 gap-2">
                    {FORMAS.map((f) => (
                      <button key={f.id} onClick={() => setForma(f.id)} className={`min-h-11 rounded-controle px-1 py-2.5 text-xs font-semibold ${forma === f.id ? "bg-destaque text-texto-marca-pilula shadow-[inset_0_0_0_2px_var(--marca-primaria)]" : "bg-painel-cartao text-texto-suave shadow-controle"}`}>
                        <span className="inline-flex items-center justify-center gap-1"><Icone nome={f.icone} tamanho={13} /> {f.label}</span>
                      </button>
                    ))}
                  </div>
                  {/* Duas formas (só o que se paga na entrega/retirada): parte numa, o resto na outra. */}
                  {podeDuas && (
                    <div className={`mb-3 rounded-controle p-3 ${usaDuas ? "bg-superficie-suave" : ""}`}>
                      <label className="flex min-h-11 cursor-pointer items-center gap-3">
                        <input type="checkbox" checked={duasOn} onChange={(e) => { setDuasOn(e.target.checked); setErro(null); }} className="h-5 w-5" style={{ accentColor: "var(--marca-primaria)" }} />
                        <span className="text-sm text-texto">Pagar em duas formas (ex.: parte em dinheiro, parte no cartão)</span>
                      </label>
                      {usaDuas && (
                        <div className="mt-2 space-y-2 text-sm text-texto-suave">
                          <label className="flex flex-wrap items-center gap-2">Em {rotuloForma(forma)}: R$
                            <input aria-label={`Valor em ${rotuloForma(forma)}`} value={valor1} onChange={(e) => setValor1(e.target.value)} inputMode="decimal" placeholder="0,00" className={`!w-28 font-numero ${campo}`} />
                          </label>
                          <div className="flex flex-wrap items-center gap-2">
                            Resto <b className="font-numero text-texto">{brl(Math.max(0, Math.round((total - Math.min(valor1N, total)) * 100) / 100))}</b> em
                            <select aria-label="Forma do resto" value={forma2Ef} onChange={(e) => setForma2(e.target.value)} className={`!w-auto ${campo}`}>
                              {formasPagar.filter((f) => f.nome !== forma).map((f) => <option key={f.nome} value={f.nome}>{rotuloDa(f)}</option>)}
                            </select>
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                  {temDinheiro && (
                    <input aria-label="Troco para quanto? (opcional)" value={trocoPara} onChange={(e) => setTrocoPara(e.target.value)} inputMode="decimal" placeholder="Troco para quanto? (opcional)" className={`mb-3 ${campo}`} />
                  )}
                </>
              )}
              <div className="mb-3 flex gap-2">
                <input aria-label="Cupom de desconto" autoComplete="off" autoCapitalize="characters" value={cupomCodigo} onChange={(e) => { setCupomCodigo(e.target.value.toUpperCase()); }} placeholder="Cupom de desconto" className={`flex-1 uppercase ${campo}`} />
                <button onClick={aplicarCupom} disabled={cupomProc || !cupomCodigo.trim()} className="btn-secundario text-sm">{cupomProc ? "..." : "Aplicar"}</button>
              </div>
              {cupomMsg && <p className="mb-3 text-sm text-texto-suave">{cupomMsg}</p>}
              {cashback && cashback.saldo > 0 && (
                <label className="mb-3 flex cursor-pointer items-start gap-3 rounded-controle bg-destaque p-4">
                  <input type="checkbox" checked={usarCashback} onChange={(e) => setUsarCashback(e.target.checked)} className="mt-1 h-5 w-5" style={{ accentColor: "var(--marca-primaria)" }} />
                  <span className="text-sm">
                    <span className="font-bold">Usar meu cashback</span> — você tem {brl(cashback.saldo)}
                    {cashback.maxResgate != null && cashback.saldo > cashback.maxResgate ? ` (até ${brl(cashback.maxResgate)} por pedido)` : ""}.
                    {cashback.venceEm && cashback.venceValor > 0 ? <span className="block text-xs text-texto-suave">{brl(cashback.venceValor)} vencem em {new Date(cashback.venceEm).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })}.</span> : null}
                  </span>
                </label>
              )}
              {cashback && cashback.saldo <= 0 && (
                <p className="mb-3 flex items-center gap-1.5 text-xs text-texto-suave"><Icone nome="presente" tamanho={14} /> Este pedido te dá {String(cashback.percentual).replace(".", ",")}% de volta em cashback quando for entregue.</p>
              )}
              {/* Resumo do que foi escolhido nas etapas de antes (toca pra mudar). */}
              <div className="cartao mb-3 space-y-1 p-3 text-sm">
                <button onClick={() => setEtapa(2)} className="flex w-full justify-between text-left"><span className="text-texto-suave">Nome</span><span className="font-semibold text-texto">{nome} · {telefone}</span></button>
                <button onClick={() => setEtapa(3)} className="flex w-full justify-between gap-3 text-left"><span className="text-texto-suave">{tipo === "entrega" ? "Entrega" : "Retirada"}</span><span className="text-right font-semibold text-texto">{tipo === "entrega" ? [end.logradouro, end.numero].filter(Boolean).join(", ") : "no balcão"}{quando === "agendar" && slot ? ` · ${horario.slots.find((s) => s.iso === slot)?.label ?? ""}` : ""}</span></button>
              </div>
            </>
          )}
        </div>

        <div className="fixed inset-x-0 bottom-0 rounded-t-[24px] bg-painel-cartao p-4 shadow-cartao">
          <div className="mx-auto max-w-lg">
            <div className="mb-1 flex justify-between text-sm text-texto-suave"><span>Subtotal</span><span>{brl(subtotal)}</span></div>
            {etapa >= 3 && tipo === "entrega" && <div className="mb-1 flex justify-between text-sm text-texto-suave"><span>Entrega</span><span>{taxa == null ? "—" : taxaN < taxaCheia ? <>{taxaCheia > 0 && <span className="mr-1.5 text-texto-fraco line-through">{brl(taxaCheia)}</span>}<span className="font-semibold text-ok-texto">{taxaN === 0 ? "Grátis" : brl(taxaN)}</span></> : brl(taxaN)}</span></div>}
            {descontoCupom > 0 && <div className="mb-1 flex justify-between text-sm font-semibold text-ok-texto"><span>Cupom {cupom?.codigo}</span><span>− {brl(descontoCupom)}</span></div>}
            {cashbackUsado > 0 && <div className="mb-1 flex justify-between text-sm font-semibold text-ok-texto"><span>Cashback</span><span>− {brl(cashbackUsado)}</span></div>}
            <div className="mb-2 flex items-baseline justify-between"><span className="font-semibold text-texto">Total</span><span className="numero-grande text-[24px] text-texto">{brl(etapa >= 3 ? total : subtotal - descontoCupom - cashbackUsado)}</span></div>
            {erro && <p role="alert" className="mb-2 text-sm text-urgente-texto">{erro}</p>}
            {etapa === 1 && horario.pedidoMinimo > 0 && subtotal < horario.pedidoMinimo && cart.length > 0 && (
              <p className="mb-2 text-xs text-aviso-texto">Pedido mínimo {brl(horario.pedidoMinimo)} — faltam {brl(horario.pedidoMinimo - subtotal)}.</p>
            )}
            {etapa < 4 ? (
              <button onClick={continuar} disabled={cart.length === 0} className="btn-principal w-full text-base">Continuar →</button>
            ) : (
              <button onClick={enviar} disabled={proc || (!aberto && !horario.podeAgendar)} className="btn-principal w-full text-base">
                {proc ? "Enviando..." : !aberto && !horario.podeAgendar ? "Delivery fechado agora" : quando === "agendar" ? <span className="inline-flex items-center justify-center gap-1.5"><Icone nome="agenda" tamanho={17} /> Agendar pedido</span> : <span className="inline-flex items-center justify-center gap-1.5"><Icone nome="certo" tamanho={17} /> Enviar pedido</span>}
              </button>
            )}
          </div>
        </div>
      </Casca>
    );
  }

  // fase "menu"
  const cardItem = (i: Item) => {
    const noCarrinho = cart.filter((l) => l.payload.kind !== "pizza" && "itemId" in l.payload && l.payload.itemId === i.id).reduce((s, l) => s + l.qtd, 0);
    return (
      <button key={i.id} onClick={() => clicarItem(i)} className={`cartao flex w-full items-center justify-between gap-3 p-3.5 text-left ${noCarrinho > 0 ? "!bg-destaque shadow-[inset_0_0_0_2px_var(--marca-primaria)]" : ""}`}>
        <div className="min-w-0 flex-1">
          <div className="font-semibold leading-tight text-texto">{i.nome}{noCarrinho > 0 ? ` (${noCarrinho})` : ""}{comComplSet.has(i.id) && <Icone nome="ajustes" tamanho={12} className="ml-1 text-texto-fraco" />}</div>
          {i.descricao && <div className="mt-0.5 line-clamp-2 text-xs leading-tight text-texto-suave">{i.descricao}</div>}
          <div className="mt-1 flex items-center gap-1.5 font-numero text-sm font-bold text-texto">{i.preco_antigo != null && <span className="text-xs font-normal text-texto-fraco line-through">{brl(i.preco_antigo)}</span>}{i.a_partir != null ? `a partir de ${brl(i.a_partir)}` : i.preco > 0 ? brl(i.preco) : "consulte"}{i.preco_antigo != null && <span className="pilula pilula-urgente">promo</span>}</div>
        </div>
        {i.foto_url ? <FotoItem url={i.foto_url} /> : <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-mesa bg-primaria text-lg font-bold text-marca-sobre-primaria" aria-hidden>+</span>}
      </button>
    );
  };
  const cardTamanho = (t: (typeof pizza.tamanhos)[number]) => {
    const min = aPartirDe.get(t.id);
    return (
      <button key={t.id} onClick={() => setPzTamanho(t.id)} className="cartao flex w-full items-center justify-between p-4 text-left">
        <div>
          <div className="font-numero text-base font-bold text-texto">{t.nome}</div>
          <div className="text-xs text-texto-suave">{t.max_sabores} sabor{t.max_sabores > 1 ? "es" : ""}{t.fatias ? `, ${t.fatias} fatia${t.fatias > 1 ? "s" : ""}` : ""}</div>
          {min != null && <div className="mt-1 font-numero text-sm font-bold text-texto-marca">a partir de {brl(min)}</div>}
        </div>
        <Icone nome="pizza" tamanho={30} className="text-orange-500" />
      </button>
    );
  };
  const destaque = maisVendidos.map((id) => itemDe.get(id)).filter(Boolean) as Item[];
  const novidades = pizza.sabores.filter((s) => s.novo);
  const linhaInfo = [
    `entrega ~${tempos.entrega} · retirada ~${tempos.retirada} min`,
    taxaMinima > 0 ? `taxa a partir de ${brl(taxaMinima)}` : "retirada sem taxa",
    aberto && horario.fechaEm ? `aberto até ${horario.fechaEm}` : null,
  ].filter(Boolean).join(" · ");
  return (
    <Casca onMeusPedidos={() => setFase("historico")} linha={linhaInfo}>
      {!aberto && (
        <div className={`mx-3 mt-3 rounded-controle px-4 py-2.5 text-center text-sm font-semibold ${horario.podeAgendar ? "bg-info-fundo text-info-texto" : "bg-urgente-fundo text-urgente-texto"}`}>
          {horario.podeAgendar
            ? `Fechado agora${horario.proximaAbertura ? ` — abrimos ${horario.proximaAbertura}` : ""}. Mas você já pode AGENDAR seu pedido!`
            : `Estamos fechados${horario.quandoAbre ? `: ${horario.quandoAbre}` : " agora"}. Pode olhar o cardápio à vontade.`}
        </div>
      )}
      {aviso && (
        <div role="status" className="mx-3 mt-3 rounded-controle bg-destaque px-4 py-2.5 text-center text-sm font-semibold text-texto-marca-pilula">
            <span className="inline-flex items-center gap-1.5"><Icone nome="megafone" tamanho={14} /> {aviso}</span>
          </div>
      )}
      <div ref={topoRef} className="sticky top-0 z-10 bg-painel-fundo/95 px-3 pb-2 pt-3 backdrop-blur">
        <label className="flex h-[46px] items-center gap-2.5 rounded-controle bg-painel-cartao px-4 shadow-controle">
          <Icone nome="buscar" tamanho={18} className="shrink-0 text-texto-fraco" />
          <span className="sr-only">Buscar no cardápio</span>
          <input type="search" aria-label="Buscar no cardápio" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar pizza, lanche, bebida…" className="h-full min-w-0 flex-1 bg-transparent text-[15px] text-texto placeholder:text-texto-fraco" />
        </label>
        {!busca && (
          <div ref={barraRef} className="mt-2 flex gap-1.5 overflow-x-auto pb-1">
            {pizza.tamanhos.length > 0 && (
              <button data-cat="__pizzas__" onClick={() => irPara("__pizzas__")} aria-pressed={aba === "__pizzas__"} className={`min-h-11 shrink-0 rounded-full px-4 text-sm font-semibold ${aba === "__pizzas__" ? "bg-painel-foco-fundo text-painel-foco-texto" : "bg-painel-cartao text-texto shadow-controle"}`}><span className="inline-flex items-center justify-center gap-1.5"><Icone nome="pizza" tamanho={14} /> Pizzas</span></button>
            )}
            {porCategoria.map(({ c }) => (
              <button key={c} data-cat={c} onClick={() => irPara(c)} aria-pressed={aba === c} className={`min-h-11 shrink-0 rounded-full px-4 text-sm ${aba === c ? "bg-painel-foco-fundo font-semibold text-painel-foco-texto" : "bg-painel-cartao text-texto shadow-controle"}`}>{c}</button>
            ))}
          </div>
        )}
      </div>

      {!busca && <DestaquesTopo destaques={vitrine.destaques} itemDe={itemDe} onPedir={clicarItem} pizza={pizza} onPizza={(t, s) => { setPzSabor(s); setPzTamanho(t); }} />}

      {/* Novidades: os sabores marcados como "novo" no cardápio, com os
          ingredientes — é o que uma pizzaria tem pra mostrar na vitrine.
          Toca e abre o montador já com o sabor marcado. */}
      {!busca && novidades.length > 0 && (
        <div className="pt-3">
          <h2 className="flex items-center gap-1.5 px-3 font-numero text-lg font-bold text-texto"><Icone nome="pizza" tamanho={16} className="text-orange-500" /> Novidades</h2>
          <div className="flex gap-2 overflow-x-auto p-3">
            {novidades.map((s) => {
              const menor = Math.min(...pizza.saborPrecos.filter((p) => p.sabor_id === s.id && pizza.tamanhos.some((t) => t.id === p.tamanho_id && (t.max_sabores ?? 1) >= 1)).map((p) => Number(p.preco)).filter((v) => v > 0));
              const tamGrande = [...pizza.tamanhos].sort((a, b) => (b.max_sabores ?? 1) - (a.max_sabores ?? 1))[0];
              return (
                <button key={s.id} onClick={() => { setPzSabor(s.id); setPzTamanho(tamGrande?.id ?? pizza.tamanhos[0]?.id ?? null); }} className="cartao w-48 shrink-0 overflow-hidden text-left">
                  {s.foto_url ? <FotoItem url={s.foto_url} size="h-24 w-full" /> : <div className="flex h-24 w-full items-center justify-center" style={{ background: "color-mix(in srgb, var(--marca-primaria) 10%, transparent)" }}><Icone nome="pizza" tamanho={30} className="text-orange-500/70" /></div>}
                  <div className="p-2.5">
                    <div className="flex items-center gap-1.5 font-semibold leading-tight"><span className="truncate">{s.nome}</span><span className="shrink-0 rounded-full bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-emerald-500">novo</span></div>
                    {s.descricao && <div className="mt-1 line-clamp-2 text-xs leading-snug text-texto-suave">{s.descricao}</div>}
                    {Number.isFinite(menor) && <div className="mt-1.5 font-numero text-sm font-bold text-texto-marca">a partir de {brl(menor)}</div>}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Os mais vendidos */}
      {!busca && destaque.length > 0 && (
        <div className="pt-3">
          <h2 className="flex items-center gap-1.5 px-3 font-numero text-lg font-bold text-texto"><Icone nome="fogo" tamanho={16} className="text-orange-500" /> Os mais vendidos</h2>
          <div className="flex gap-2 overflow-x-auto p-3">
            {destaque.map((i) => (
              <button key={i.id} onClick={() => clicarItem(i)} className="cartao w-40 shrink-0 overflow-hidden text-left">
                {i.foto_url ? <FotoItem url={i.foto_url} size="h-24 w-full" /> : <div className="flex h-24 w-full items-center justify-center" style={{ background: "color-mix(in srgb, var(--marca-primaria) 10%, transparent)" }}><Icone nome={iconeDaCategoria(i.categoria)} tamanho={30} className="text-orange-500/70" /></div>}
                <div className="p-2">
                  <div className="truncate text-sm font-medium">{i.nome}</div>
                  <div className="font-numero text-sm font-bold text-texto">{i.preco_antigo != null && <span className="mr-1 text-xs font-normal text-texto-fraco line-through">{brl(i.preco_antigo)}</span>}{i.a_partir != null ? `a partir de ${brl(i.a_partir)}` : i.preco > 0 ? brl(i.preco) : "consulte"}</div>
                </div>
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="p-3 pb-28">
        {busca ? (
          <div className="space-y-2">
            {pizzasBusca.tamanhos.map(cardTamanho)}
            {pizzasBusca.sabores.map((s) => {
              const menor = menorPreco(s.id);
              return (
                <button key={s.id} onClick={() => abrirSabor(s.id, pizzasBusca.tamanhoId)} className="cartao flex w-full items-center justify-between gap-3 p-3.5 text-left">
                  <div className="min-w-0 flex-1">
                    <div className="font-semibold leading-tight text-texto">Pizza {s.nome}</div>
                    {s.descricao && <div className="mt-0.5 line-clamp-2 text-xs leading-tight text-texto-suave">{s.descricao}</div>}
                    {Number.isFinite(menor) && <div className="mt-1 font-numero text-sm font-bold text-texto">a partir de {brl(menor)}</div>}
                  </div>
                  {s.foto_url ? <FotoItem url={s.foto_url} /> : <Icone nome="pizza" tamanho={30} className="shrink-0 text-orange-500" />}
                </button>
              );
            })}
            {visiveis.map((i) => cardItem(i))}
            {visiveis.length + pizzasBusca.tamanhos.length + pizzasBusca.sabores.length === 0 && <p className="py-10 text-center text-sm text-texto-fraco">Nada encontrado.</p>}
          </div>
        ) : (
          <>
            {/* Pizzas por tamanho */}
            {pizza.tamanhos.length > 0 && (
              <section ref={(el) => { if (el) secoes.current.set("__pizzas__", el); else secoes.current.delete("__pizzas__"); }} className="space-y-2 pb-4">
                <h2 className="flex items-center gap-1.5 pt-1 font-numero text-lg font-bold text-texto"><Icone nome="pizza" tamanho={16} className="text-orange-500" /> Pizzas</h2>
                {pizza.tamanhos.map(cardTamanho)}
              </section>
            )}
            {porCategoria.map(({ c, itens: daCat }) => (
              <section key={c} ref={(el) => { if (el) secoes.current.set(c, el); else secoes.current.delete(c); }} className="space-y-2 pb-4">
                <h2 className="flex items-center gap-1.5 pt-1 font-numero text-lg font-bold text-texto"><Icone nome={iconeDaCategoria(c)} tamanho={16} className="text-orange-500" /> {c}</h2>
                {daCat.map((i) => cardItem(i))}
              </section>
            ))}
          </>
        )}
      </div>

      {qtdItens > 0 && (
        <div className="fixed inset-x-0 bottom-0 p-4">
          <div className="mx-auto max-w-lg">
            <button onClick={() => { setEtapa(1); setErro(null); setFase("checkout"); }} className="btn-principal w-full justify-between text-base">
              <span className="inline-flex items-center gap-1.5"><Icone nome="compras" tamanho={17} /> Ver pedido ({qtdItens})</span>
              <span className="font-numero">{brl(subtotal)}</span>
            </button>
          </div>
        </div>
      )}

      {pzTamanho && <PizzaModal pizza={pizza} tamanhoInicial={pzTamanho} saborInicial={pzSabor ?? undefined} comObs onClose={() => { setPzTamanho(null); setPzSabor(null); }} onAdd={(l) => { addComSugestao(l, "__pizzas__"); setPzTamanho(null); setPzSabor(null); }} />}
      {comboItem && <ComboModal item={comboItem} grupos={gruposDe(comboItem.id)} opcoesDe={opcoesDe} comObs onClose={() => setComboItem(null)} onAdd={(l) => { addComSugestao(l, comboItem.categoria); setComboItem(null); }} />}
      {sugerir && <SheetQuerAdicionar itens={sugerir} onAdd={(i) => { addSugerido(i); setSugerir((s) => (s ?? []).filter((x) => x.id !== i.id).length ? (s ?? []).filter((x) => x.id !== i.id) : null); }} onFechar={() => setSugerir(null)} />}
      {/* Cupom dos gatilhos — regras: nunca no checkout, nunca com cupom já
          aplicado, nunca com produto em promoção no carrinho. */}
      {gatilho && !cupom && !sugerir && !cart.some((l) => "itemId" in l.payload && itemDe.get(l.payload.itemId)?.preco_antigo != null) && (
        <CupomGatilho
          cupom={gatilho.cupom}
          rotulo={gatilho.tipo === "boas_vindas" ? "Um presente de boas-vindas" : gatilho.tipo === "parado" ? "Um presente pra decidir" : "Seu pedido ficou esperando"}
          titulo={`${textoCupom(gatilho.cupom)} no seu pedido`}
          texto={[
            gatilho.cupom.minimo != null ? `Pedidos acima de ${brl(gatilho.cupom.minimo)}.` : null,
            gatilho.tipo === "parado" ? "Vale pelos próximos minutos." : gatilho.tipo === "abandonado" ? "Seus itens continuam no carrinho." : "É só aplicar e escolher.",
          ].filter(Boolean).join(" ")}
          ate={gatilho.ate}
          botao={gatilho.tipo === "abandonado" ? "Aplicar e ver meu pedido" : "Aplicar e continuar escolhendo"}
          onAplicar={() => aplicarCupomVitrine(gatilho)}
          onFechar={() => setGatilho(null)}
        />
      )}
    </Casca>
  );
}

// Ícone de reserva por categoria, pra quando o item ainda não tem foto: um
// garfo genérico em tudo fazia o cardápio parecer vazio.
function iconeDaCategoria(cat: string | null | undefined): "pizza" | "bebida" | "bolo" | "salada" | "salao" {
  const c = (cat ?? "").toLowerCase();
  if (/pizza/.test(c)) return "pizza";
  if (/bebid|refri|suco|cervej|[aá]gua|drink|vinho|chop|energ|caf[eé]/.test(c)) return "bebida";
  if (/doce|sobremesa|bolo|torta|gelad|sorvete/.test(c)) return "bolo";
  if (/salad|vegan|legume|verdura/.test(c)) return "salada";
  return "salao";
}

function Casca({ children, onMeusPedidos, linha }: { children: React.ReactNode; onMeusPedidos?: () => void; linha?: string }) {
  return (
    <div className="min-h-screen bg-painel-fundo text-texto">
      <header className="px-4 pb-1 pt-4">
        <div className="mx-auto flex max-w-lg items-center gap-3">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-controle bg-marca-escuro font-numero text-lg font-bold text-primaria" aria-hidden>B</span>
          <div className="min-w-0 flex-1">
            <div className="truncate font-numero text-lg font-bold leading-tight tracking-apertada text-texto">Brasa Pizzaria e Restaurante</div>
            <div className="truncate text-xs text-texto-suave">{linha ?? "Peça online · entrega ou retirada"}</div>
          </div>
          {onMeusPedidos && (
            <button onClick={onMeusPedidos} className="btn-secundario !min-h-11 shrink-0 !px-3 text-xs"><Icone nome="lista" tamanho={14} /> Meus pedidos</button>
          )}
        </div>
      </header>
      <main className="mx-auto max-w-lg">{children}</main>
    </div>
  );
}
