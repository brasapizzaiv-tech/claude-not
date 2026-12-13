"use client";

import { Icone } from "@/components/icone";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { criarPedidoDelivery, buscarClientePorTelefone, buscarClientePorNome, calcularEntrega, editarPedidoDelivery, conferirCupomPainel, enderecosDoCliente } from "../actions";
import type { EnderecoCliente } from "@/lib/cliente-enderecos";
import { EnderecosDoCliente } from "./enderecos-cliente";
import { BotaoAcao } from "@/components/enviar";
import { descontoDoCupom, type CupomAplicado } from "@/lib/cupom";
import {
  PizzaModal, ComboModal, brl, novoUid,
  type Item, type Grupo, type Opcao, type PizzaData, type CartLine, type PizzaInicial, lerPizzaDaDescricao,
} from "@/components/delivery-pedido-ui";
import { tipoDe, type FormaOpcao } from "@/lib/formas-pagamento";
import { aplicarPromoTele, promoVale, type PromoTele } from "@/lib/delivery-areas";
import { cidadeDaLista, cidadePrincipal } from "@/lib/delivery-cidades";

const ORIGENS: [string, string][] = [["whatsapp", "WhatsApp"], ["instagram", "Instagram"], ["telefone", "Telefone"], ["balcao", "Balcão"]];

const numTxt = (n: number) => (n ? String(n).replace(".", ",") : "");
const r2 = (n: number) => Math.round(n * 100) / 100;

type Endereco = { logradouro: string; numero: string; complemento: string; bairro: string; cidade: string; referencia: string; cep: string };
// O que decide a taxa: rua, número, bairro e cidade (complemento e referência não).
const chaveDe = (e: Endereco) => [e.logradouro, e.numero, e.bairro, e.cidade].map((x) => (x || "").trim().toLowerCase()).join("|");

/** Pedido já lançado, aberto pra editar (itens e endereço — 27/11/2026). */
export type EditarPedido = {
  id: string;
  numero: number | null;
  nome: string;
  telefone: string;
  clienteId: string | null;
  tipo: "entrega" | "retirada";
  end: { logradouro: string; numero: string; complemento: string; bairro: string; cidade: string; referencia: string; cep: string };
  taxa: number;
  /** Por que a taxa gravada é essa (ex.: "Entrega grátis — almoço"). */
  taxaMotivo?: string | null;
  /** Ponto e área já gravados no pedido (do cálculo de quando foi lançado). */
  geo?: { km: number | null; lat: number; lng: number; areaId: string | null; areaNome: string | null } | null;
  /** Desconto dado à mão (sem a parte do cupom). */
  desconto: number;
  descMotivo: string;
  /** Cupom que já está no pedido. */
  cupom?: CupomAplicado | null;
  forma: string;
  troco: number | null;
  obs: string;
  pago: boolean;
  /** Cliente ainda vai pagar o Pix do app: o total não pode mudar. */
  pixEsperando?: boolean;
  /** Horário marcado (AAAA-MM-DDTHH:MM, SP) ou vazio = pra agora. */
  agendar?: string;
  /** Itens que já estão no pedido: dá pra mudar a quantidade ou tirar. */
  existentes: { id: string; descricao: string; qtd: number; preco: number }[];
  /** Pagamento dividido já combinado. */
  pagamentos?: { forma: string; valor: number }[] | null;
};

export function NovoPedido({
  itens, categorias, comComplemento, pizza, complementos, cfg, formas, promosTele, editar,
}: {
  itens: Item[];
  categorias: string[];
  comComplemento: string[];
  pizza: PizzaData;
  complementos: { grupos: Grupo[]; opcoes: Opcao[] };
  cfg: { taxaBase: number; precoKm: number; tempoPreparo: number; porArea: boolean; cidades: string[] };
  formas: FormaOpcao[];
  promosTele: PromoTele[];
  editar?: EditarPedido;
}) {
  const router = useRouter();
  const [proc, start] = useTransition();
  const [aba, setAba] = useState(categorias[0] ?? "");
  const [busca, setBusca] = useState("");
  const [cart, setCart] = useState<CartLine[]>([]);
  // Editando: os itens que já estavam (quantidade nova; 0 = tirar).
  const [existentes, setExistentes] = useState(() => editar?.existentes ?? []);

  // cliente / entrega
  const [nome, setNome] = useState(editar?.nome ?? "");
  const [telefone, setTelefone] = useState(editar?.telefone ?? "");
  const [clienteId, setClienteId] = useState<string | null>(editar?.clienteId ?? null);
  const [sugestoes, setSugestoes] = useState<Awaited<ReturnType<typeof buscarClientePorTelefone>>>([]);
  // Endereços de entrega do cliente escolhido (0356): com mais de um, a tela
  // mostra todos pra escolher com um toque. Editando, busca os do cliente do pedido.
  const [enderecosCliente, setEnderecosCliente] = useState<EnderecoCliente[]>([]);
  useEffect(() => {
    if (!editar?.clienteId) return;
    let vivo = true;
    enderecosDoCliente(editar.clienteId).then((l) => { if (vivo) setEnderecosCliente(l); }).catch(() => {});
    return () => { vivo = false; };
  }, [editar?.clienteId]);
  const [tipo, setTipo] = useState<"entrega" | "retirada">(editar?.tipo ?? "entrega");
  const [end, setEnd] = useState(editar?.end ?? { logradouro: "", numero: "", complemento: "", bairro: "", cidade: cidadePrincipal(cfg.cidades), referencia: "", cep: "" });
  // Cobrança por área: a taxa nasce vazia e vem do endereço (antes nascia com a
  // "taxa base" da cobrança por distância, que nem estava valendo, e o total
  // aparecia errado até alguém apertar calcular).
  const [taxa, setTaxa] = useState<string>(editar ? numTxt(editar.taxa) : cfg.porArea ? "" : String(cfg.taxaBase || ""));
  // chave = o endereço que foi calculado: mudou o endereço, o ponto não vale mais.
  // Editando: começa com o ponto e a área que o pedido já tem.
  const [geo, setGeo] = useState<{ chave: string; km: number | null; lat: number; lng: number; aprox: boolean; fora: boolean; areaId: string | null; areaNome: string | null } | null>(
    () => (editar?.geo ? { chave: chaveDe(editar.end), ...editar.geo, aprox: false, fora: false } : null),
  );
  const [calcMsg, setCalcMsg] = useState<{ chave: string; texto: string; ruim: boolean } | null>(
    () => (editar?.geo?.areaNome ? { chave: chaveDe(editar.end), texto: `Área ${editar.geo.areaNome}`, ruim: false } : null),
  );
  const [calculando, setCalculando] = useState(false);
  // A taxa do campo é o preço cheio (a promoção da tele ainda entra)? Pedido
  // novo: sempre, é o servidor que aplica ao criar. Editando: quando a taxa
  // gravada não tem promoção nela (sem motivo), ou depois de calcular de novo;
  // a que já tem promoção (ex.: metade do preço) não leva desconto duas vezes.
  // O que se escreve à mão ao editar vale como está.
  const [taxaCheia, setTaxaCheia] = useState(!editar || (!editar.taxaMotivo && editar.taxa > 0));
  // Promoção tem dia e hora: a tela confere de novo a cada meio minuto.
  const [agora, setAgora] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setAgora(Date.now()), 30000);
    return () => clearInterval(t);
  }, []);
  const [desconto, setDesconto] = useState(editar ? numTxt(editar.desconto) : "");
  const [descMotivo, setDescMotivo] = useState(editar?.descMotivo ?? "");
  // Cupom (12/12/2026): o desconto dele é calculado sobre os itens e soma com
  // o desconto dado à mão. O servidor confere tudo de novo ao salvar.
  const [cupom, setCupom] = useState<CupomAplicado | null>(editar?.cupom ?? null);
  const [cupomTxt, setCupomTxt] = useState("");
  const [cupomErro, setCupomErro] = useState<string | null>(null);
  // Editando pedido que ficou sem forma (ex.: aceito sem o Pix): continua sem
  // forma até escolher (antes virava "Dinheiro" calado ao salvar).
  const [forma, setForma] = useState(editar ? editar.forma || "" : (formas[0]?.nome ?? "Dinheiro"));
  const [trocoPara, setTrocoPara] = useState(editar?.troco ? numTxt(editar.troco) : "");
  const [agendar, setAgendar] = useState(editar?.agendar ?? ""); // "YYYY-MM-DDTHH:MM" (horário de SP) ou vazio
  const [origem, setOrigem] = useState<string>("whatsapp");
  const [obs, setObs] = useState(editar?.obs ?? "");
  // Cliente vai pagar em duas formas (ex.: parte em dinheiro, o resto no cartão).
  const [dividirOn, setDividirOn] = useState(() => !!editar?.pagamentos);
  const [valor1, setValor1] = useState(() => (editar?.pagamentos?.[0]?.valor ? numTxt(editar.pagamentos[0].valor) : ""));
  const [forma2, setForma2] = useState(() => editar?.pagamentos?.[1]?.forma ?? "");
  const [erro, setErro] = useState<string | null>(null);
  // Forma do pedido que não está na lista (ex.: "Pix online"): continua escolhível.
  const formasLista = editar?.forma && !formas.some((f) => f.nome === editar.forma) ? [...formas, { nome: editar.forma } as FormaOpcao] : formas;

  const comComplSet = useMemo(() => new Set(comComplemento), [comComplemento]);
  const gruposDe = (itemId: string) => complementos.grupos.filter((g) => g.item_id === itemId);
  const opcoesDe = (grupoId: string) => complementos.opcoes.filter((o) => o.grupo_id === grupoId);

  const visiveis = useMemo(() => {
    const q = busca.trim().toLowerCase();
    return itens.filter((i) => (!q ? i.categoria === aba : i.nome.toLowerCase().includes(q)));
  }, [itens, aba, busca]);

  const subtotal = cart.reduce((s, l) => s + l.preco * l.qtd, 0) + existentes.reduce((s, l) => s + l.preco * l.qtd, 0);
  function setQtdExistente(id: string, q: number) { setExistentes((e) => e.map((l) => (l.id === id ? { ...l, qtd: Math.max(0, q) } : l))); }
  // Quantidade original (o "Voltar" devolve ela; item por kg, ex.: 0,452, não
  // anda de 1 em 1 — só tira ou volta inteiro; revisão 29/11/2026).
  const qtdOriginal = new Map((editar?.existentes ?? []).map((l) => [l.id, l.qtd]));
  const porKg = (id: string) => !Number.isInteger(qtdOriginal.get(id) ?? 1);
  const temItens = cart.length > 0 || existentes.some((l) => l.qtd > 0);
  const taxaN = tipo === "retirada" ? 0 : Number(taxa.replace(",", ".")) || 0;
  const descN = Number(desconto.replace(",", ".")) || 0;
  const cupomDesc = cupom ? descontoDoCupom(cupom, r2(subtotal)) : 0;
  // Pedido já pago (ou com o Pix do app esperando): o total não pode mudar.
  const totalTravado = !!editar?.pago || !!editar?.pixEsperando;
  async function aplicarCupom() {
    setCupomErro(null);
    try {
      const r = await conferirCupomPainel(cupomTxt, { telefone, clienteId: clienteId ?? null, subtotal: r2(subtotal), pedidoId: editar?.id ?? null });
      if (r.ok) { setCupom(r.cupom); setCupomTxt(""); }
      else setCupomErro(r.mensagem);
    } catch {
      setCupomErro("Não consegui conferir o cupom. Confira a internet e tente de novo.");
    }
  }
  // Tele grátis / desconto na tele: a MESMA conta que o servidor faz ao salvar
  // (aplicarPromoTele), pra tela já mostrar o valor que o cliente vai pagar.
  const chaveEnd = chaveDe(end);
  const geoAtual = geo && geo.chave === chaveEnd ? geo : null;
  const promoLigada = tipo === "entrega" && taxaCheia && !editar?.pago && !editar?.pixEsperando;
  const ctxTele = { areaId: geoAtual?.areaId ?? null, subtotal: r2(subtotal), agora };
  const tele = promoLigada && taxaN > 0 ? aplicarPromoTele(taxaN, promosTele, ctxTele) : null;
  const promoTele = tele?.promo ?? null;
  const taxaFinal = promoTele && tele ? tele.taxa : taxaN;
  const nomeTele = promoTele ? (promoTele.tipo === "gratis" ? "Tele grátis" : "Desconto na tele") : "";
  // Promoção que vale hoje pra este endereço, mas o pedido ainda não chegou no mínimo.
  const quaseTele = promoLigada && taxaN > 0 && !promoTele
    ? promosTele
      .filter((p) => p.pedido_minimo != null && subtotal < p.pedido_minimo && promoVale(p, { ...ctxTele, subtotal: Number.MAX_SAFE_INTEGER }))
      .sort((a, b) => Number(a.pedido_minimo) - Number(b.pedido_minimo))[0] ?? null
    : null;
  const total = r2(subtotal + taxaFinal - descN - cupomDesc);
  // Editando sem mexer na taxa: ela continua com o motivo gravado (ex.: "Entrega grátis — almoço").
  const motivoGravado = editar && !taxaCheia && taxaN === editar.taxa ? editar.taxaMotivo ?? "" : "";
  const faltaCalcular = !editar && cfg.porArea && tipo === "entrega" && !taxa.trim() && !geoAtual;
  const trocoN = tipoDe(forma, formas) === "dinheiro" ? Number(trocoPara.replace(",", ".")) || 0 : 0;
  const valor1N = Number(valor1.replace(",", ".")) || 0;
  const forma2Ok = forma2 && forma2 !== forma ? forma2 : (formasLista.find((f) => f.nome !== forma && !["saldo", "equipe"].includes(f.tipo))?.nome ?? "");
  const divisaoEnvio = dividirOn && forma2Ok && valor1N > 0 && valor1N < total ? { forma2: forma2Ok, valor1: valor1N } : null;

  // ---- modais ----
  const [pzOpen, setPzOpen] = useState(false);
  const [comboItem, setComboItem] = useState<Item | null>(null);
  // Editar pizza: do carrinho (uid) ou uma que já estava no pedido (existenteId).
  const [pzEditar, setPzEditar] = useState<{ uid?: string; existenteId?: string; inicial: PizzaInicial } | null>(null);
  function salvarPizzaEditada(l: CartLine) {
    const ed = pzEditar;
    setPzEditar(null);
    if (!ed) return;
    if (ed.uid) {
      setCart((c) => c.map((x) => (x.uid === ed.uid ? { ...l, uid: x.uid, qtd: x.qtd } : x)));
    } else if (ed.existenteId) {
      // A que estava sai (uma unidade) e a nova entra no lugar.
      const atual = existentes.find((x) => x.id === ed.existenteId);
      if (atual) setQtdExistente(atual.id, atual.qtd - 1);
      addLinha(l);
    }
  }

  function addLinha(l: CartLine) { setCart((c) => [...c, l]); }
  function setQtd(uid: string, q: number) { setCart((c) => c.map((l) => (l.uid === uid ? { ...l, qtd: q } : l)).filter((l) => l.qtd > 0)); }
  // Observação por item (sai embaixo do item na comanda da cozinha).
  function setObsLinha(uid: string, v: string) { setCart((c) => c.map((l) => (l.uid === uid ? { ...l, payload: { ...l.payload, obs: v || undefined } } : l))); }

  function clicarItem(i: Item) {
    if (comComplSet.has(i.id) && gruposDe(i.id).length) { setComboItem(i); return; }
    addLinha({ uid: novoUid(), descricao: i.nome, preco: i.preco, qtd: 1, payload: { kind: "item", itemId: i.id, qtd: 1 } });
  }

  // Telefone completo que não está no cadastro: avisa que vai cadastrar.
  const [semCadastro, setSemCadastro] = useState(false);
  async function buscarCliente(v: string) {
    setTelefone(v); setClienteId(null); setSemCadastro(false); setEnderecosCliente([]);
    const digs = v.replace(/\D/g, "");
    if (digs.length >= 4) {
      const achados = await buscarClientePorTelefone(digs);
      setSugestoes(achados);
      setSemCadastro(digs.length >= 10 && achados.length === 0);
    } else setSugestoes([]);
  }
  function escolherCliente(c: Awaited<ReturnType<typeof buscarClientePorTelefone>>[number]) {
    setClienteId(c.id); setNome(c.nome); setTelefone(c.telefone ?? "");
    setEnderecosCliente(c.enderecos ?? []);
    const doCadastro = { logradouro: c.logradouro ?? "", numero: c.numero ?? "", complemento: c.complemento ?? "", bairro: c.bairro ?? "", cidade: cidadeDaLista(cfg.cidades, c.municipio) ?? (c.municipio || cidadePrincipal(cfg.cidades)), referencia: "", cep: c.cep ?? "" };
    setEnd(doCadastro);
    setSugestoes([]); setSemCadastro(false); setSugestoesNome([]);
    // Endereço do cadastro: a taxa (e a tele grátis) já aparece, sem apertar nada.
    if (tipo === "entrega") calcularSeMudou(doCadastro);
  }

  // Um toque num dos endereços do cliente: preenche e já calcula a taxa.
  function usarEnderecoDoCliente(e: EnderecoCliente) {
    const novo = {
      logradouro: e.logradouro, numero: e.numero ?? "", complemento: e.complemento ?? "", bairro: e.bairro ?? "",
      cidade: cidadeDaLista(cfg.cidades, e.municipio) ?? (e.municipio || cidadePrincipal(cfg.cidades)), referencia: e.referencia ?? "", cep: e.cep ?? "",
    };
    setEnd(novo);
    if (tipo === "entrega") calcularSeMudou(novo);
  }

  // Busca pelo nome também (04/12/2026): quem não lembra o telefone do cliente.
  const [sugestoesNome, setSugestoesNome] = useState<Awaited<ReturnType<typeof buscarClientePorNome>>>([]);
  const buscaNomeSeq = useRef(0);
  function digitarNome(v: string) {
    setNome(v);
    if (editar || clienteId) return;
    const seq = ++buscaNomeSeq.current;
    if (v.trim().length < 3) { setSugestoesNome([]); return; }
    setTimeout(async () => {
      if (seq !== buscaNomeSeq.current) return;
      const r = await buscarClientePorNome(v);
      if (seq === buscaNomeSeq.current) setSugestoesNome(r);
    }, 300);
  }

  // Taxa pelo endereço. Calcula SOZINHA ao sair de um campo do endereço (ou ao
  // escolher o cliente do cadastro) quando tem rua e número: pedido do Rafael,
  // 07/12/2026. Antes dependia de apertar "calcular", e sem a área a tela não
  // sabia da tele grátis: a taxa só sumia depois de criar o pedido.
  const tentada = useRef(editar ? chaveDe(editar.end) : ""); // último endereço calculado (deu certo ou não)
  const calcSeq = useRef(0);
  const emCurso = useRef<{ chave: string; p: Promise<boolean> } | null>(null);
  /** Devolve se a taxa saiu (false = endereço não achado, fora da área ou sem internet). */
  function calcularTaxa(alvo: Endereco = end): Promise<boolean> {
    if (!alvo.logradouro.trim()) { setCalcMsg({ chave: chaveDe(alvo), texto: "Preencha a rua primeiro.", ruim: true }); return Promise.resolve(false); }
    const chave = chaveDe(alvo);
    if (emCurso.current?.chave === chave) return emCurso.current.p;
    const seq = ++calcSeq.current;
    tentada.current = chave;
    setCalculando(true); setCalcMsg(null);
    const p = (async () => {
      let r: Awaited<ReturnType<typeof calcularEntrega>>;
      try {
        r = await calcularEntrega({ logradouro: alvo.logradouro, numero: alvo.numero, bairro: alvo.bairro, cidade: alvo.cidade, cep: alvo.cep });
      } catch {
        r = { ok: false, mensagem: "Não consegui calcular a taxa. Confira a internet e toque em Calcular taxa de entrega." };
      }
      if (seq !== calcSeq.current) return false; // o endereço mudou no meio: vale o cálculo mais novo
      emCurso.current = null;
      setCalculando(false);
      if (r.ok) {
        setGeo({ chave, km: r.distanciaKm, lat: r.lat, lng: r.lng, aprox: r.aproximado, fora: r.foraDeArea, areaId: r.areaId ?? null, areaNome: r.areaNome ?? null });
        if (r.foraDeArea) {
          setTaxa(""); setTaxaCheia(!editar);
          setCalcMsg({ chave, texto: "Fora das áreas de entrega. Se for entregar, combine a taxa e escreva no campo Taxa entrega.", ruim: true });
          return false;
        } else {
          setTaxa(numTxt(r.taxa)); setTaxaCheia(true);
          setCalcMsg({ chave, texto: r.areaNome ? `Área ${r.areaNome}` : `${r.distanciaKm} km${r.aproximado ? " (aprox.)" : ""}`, ruim: false });
          return true;
        }
      }
      setGeo(null);
      setCalcMsg({ chave, texto: r.mensagem ?? "Não consegui calcular a taxa.", ruim: true });
      return false;
    })();
    emCurso.current = { chave, p };
    return p;
  }
  // Só gasta uma consulta ao mapa quando o endereço está completo e mudou.
  function calcularSeMudou(alvo: Endereco = end) {
    if (!alvo.logradouro.trim() || !alvo.numero.trim()) return;
    if (chaveDe(alvo) === tentada.current) return;
    void calcularTaxa(alvo);
  }
  const campoEndereco = {
    onBlur: () => { if (tipo === "entrega") calcularSeMudou(); },
    onKeyDown: (e: React.KeyboardEvent<HTMLInputElement>) => { if (e.key === "Enter" && tipo === "entrega") calcularSeMudou(); },
  };

  async function finalizar() {
    if (!temItens) { setErro("Adicione itens ao pedido."); return; }
    if (!nome.trim()) { setErro("Informe o nome do cliente."); return; }
    // Endereço completo que ainda não passou pelo mapa (ou está passando agora,
    // porque o clique veio direto do campo): calcula antes e PARA, pra quem
    // atende ver o total certo antes de confirmar com o cliente.
    if (tipo === "entrega" && (emCurso.current || (end.logradouro.trim() && end.numero.trim() && chaveEnd !== tentada.current))) {
      setErro(null);
      const saiu = await (emCurso.current?.p ?? calcularTaxa());
      const botao = editar ? "Salvar alterações" : "Criar pedido";
      setErro(saiu
        ? `Calculei a entrega agora. Confira a taxa e o total e toque de novo em ${botao}.`
        : `Não consegui calcular a taxa desse endereço (veja o aviso no endereço). Confira a taxa e toque de novo em ${botao}.`);
      return;
    }
    if (dividirOn && !divisaoEnvio) { setErro(`Pagamento dividido: preencha quanto vai em ${forma} (menos que o total) e escolha a outra forma.`); return; }
    setErro(null);
    if (editar) {
      start(async () => {
        const r = await editarPedidoDelivery(editar.id, {
          nome, tipo,
          endereco: tipo === "entrega" ? end : null,
          geo: geoAtual ? { distanciaKm: geoAtual.km, lat: geoAtual.lat, lng: geoAtual.lng, areaId: geoAtual.areaId, areaNome: geoAtual.areaNome } : null,
          // taxaCheia: a taxa foi calculada de novo, o servidor aplica a tele grátis.
          taxaEntrega: taxaN, taxaCheia: promoLigada, desconto: descN, descontoMotivo: descN > 0 ? descMotivo : "", cupom: cupom?.codigo ?? null,
          formaPagamento: forma, trocoPara: trocoN || null,
          observacao: obs,
          divisao: divisaoEnvio,
          agendadoPara: agendar ? new Date(agendar + ":00-03:00").toISOString() : null,
          existentes: existentes.map((l) => ({ id: l.id, qtd: l.qtd })),
          novos: cart.map((l) => ({ ...l.payload, qtd: l.qtd })),
        });
        if (r.ok) router.push(`/delivery/${editar.id}`);
        else setErro(r.mensagem);
      });
      return;
    }
    start(async () => {
      const r = await criarPedidoDelivery({
        clienteId, nome, telefone, tipo,
        endereco: tipo === "entrega" ? end : undefined,
        distanciaKm: geoAtual?.km ?? null, lat: geoAtual?.lat ?? null, lng: geoAtual?.lng ?? null,
        areaId: geoAtual?.areaId ?? null, areaNome: geoAtual?.areaNome ?? null,
        taxaEntrega: taxaN, desconto: descN, descontoMotivo: descMotivo, cupom: cupom?.codigo ?? null,
        formaPagamento: forma, trocoPara: trocoN || null,
        agendadoPara: agendar ? new Date(agendar + ":00-03:00").toISOString() : null,
        origem: origem as "app" | "whatsapp" | "instagram" | "telefone" | "balcao",
        observacao: obs,
        divisao: divisaoEnvio,
        itens: cart.map((l) => ({ ...l.payload, qtd: l.qtd })),
      });
      if (r.ok) router.push("/delivery");
      else setErro(("mensagem" in r && r.mensagem) || "Não foi possível criar o pedido.");
    });
  }

  return (
    // Altura da tela menos a fileira de abas do Delivery (~70px, Etapa 3 dos
    // menus): o "Criar pedido" continua à vista sem rolar a página.
    <div className="flex h-[calc(100dvh-5rem)] gap-3 p-3 pt-2">
      {/* Cardápio */}
      <div className="flex flex-1 flex-col overflow-hidden rounded-cartao bg-painel-cartao">
        <div className="flex items-center gap-2 border-b border-borda p-3">
          <Link href={editar ? `/delivery/${editar.id}` : "/delivery"} className="btn-mini">← Voltar</Link>
          <h1 className="text-lg font-bold">{editar ? `Editar pedido nº ${editar.numero ?? "—"}` : "Novo pedido"}</h1>
          <input aria-label="Buscar produto" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar produto..." className="campo ml-auto w-64" />
        </div>
        {!busca && (
          <div className="flex flex-wrap gap-1.5 border-b border-borda p-2">
            {pizza.tamanhos.length > 0 && (
              <button onClick={() => setPzOpen(true)} className="rounded-controle bg-orange-500/10 px-3 py-1.5 text-sm font-bold text-orange-600"><span className="inline-flex items-center gap-1.5"><Icone nome="pizza" tamanho={14} /> Montar pizza</span></button>
            )}
            {categorias.map((c) => (
              <button key={c} onClick={() => setAba(c)} className={`rounded-controle px-3 py-1.5 text-sm font-medium ${aba === c ? "bg-superficie-suave" : "text-texto-suave"}`}>{c}</button>
            ))}
          </div>
        )}
        <div className="grid flex-1 grid-cols-2 content-start gap-2 overflow-y-auto p-3 sm:grid-cols-3 lg:grid-cols-4">
          {visiveis.map((i) => (
            <button key={i.id} onClick={() => clicarItem(i)} className="flex min-h-[72px] flex-col justify-between cartao p-2.5 text-left hover:bg-superficie-suave">
              <span className="text-sm font-medium leading-tight">{i.nome}{comComplSet.has(i.id) && <Icone nome="ajustes" tamanho={12} className="ml-1 text-texto-fraco" />}</span>
              <span className="text-sm text-ok-texto">{i.a_partir != null ? `a partir de ${brl(i.a_partir)}` : i.preco > 0 ? brl(i.preco) : "—"}</span>
            </button>
          ))}
          {visiveis.length === 0 && <p className="col-span-full py-10 text-center text-sm text-texto-suave">Nenhum produto com esse nome nesta categoria. Tente outra palavra ou outra categoria.</p>}
        </div>
      </div>

      {/* Pedido / cliente / pagamento */}
      <div className="flex w-96 shrink-0 flex-col overflow-hidden rounded-cartao bg-painel-cartao">
        <div className="flex-1 space-y-3 overflow-y-auto p-3">
          {/* Cliente */}
          <div className="relative">
            <label className="text-xs font-semibold text-texto-suave">Telefone</label>
            {/* Editando: o telefone se troca no próprio pedido ("Corrigir telefone"). */}
            <input aria-label="(51) 9." value={telefone} onChange={(e) => buscarCliente(e.target.value)} readOnly={!!editar} placeholder="(51) 9...." className={`campo w-full ${editar ? "opacity-60" : ""}`} />
            {sugestoes.length > 0 && (
              <div className="absolute z-10 mt-1 w-full rounded-controle border border-borda bg-painel-cartao dark:border-borda-forte">
                {sugestoes.map((s) => (
                  <button key={s.id} onClick={() => escolherCliente(s)} className="block w-full px-3 py-2 text-left text-sm hover:bg-superficie-suave">
                    <div className="font-medium">{s.nome}</div>
                    <div className="text-xs text-texto-suave">{s.telefone} · {s.bairro ?? "sem bairro"}</div>
                  </button>
                ))}
              </div>
            )}
            {!editar && clienteId && <p className="mt-1 text-xs text-ok-texto">Cliente do cadastro: nome e endereço preenchidos.</p>}
            {!editar && semCadastro && !clienteId && (
              <p className="mt-1.5"><span className="pilula">Cliente novo</span> <span className="text-xs text-texto-suave">Escreva o nome: ele fica cadastrado ao criar o pedido.</span></p>
            )}
          </div>
          <div className="relative">
            <label className="text-xs font-semibold text-texto-suave">Nome</label>
            <input aria-label="Nome do cliente" value={nome} onChange={(e) => digitarNome(e.target.value)} onBlur={() => setTimeout(() => setSugestoesNome([]), 200)} placeholder={editar ? "Nome do cliente" : "Nome do cliente (também busca no cadastro)"} className="campo w-full" />
            {sugestoesNome.length > 0 && (
              <div className="absolute z-10 mt-1 w-full rounded-controle border border-borda bg-painel-cartao dark:border-borda-forte">
                {sugestoesNome.map((s) => (
                  <button key={s.id} onClick={() => escolherCliente(s)} className="block min-h-11 w-full px-3 py-2 text-left text-sm hover:bg-superficie-suave">
                    <div className="font-medium">{s.nome}</div>
                    <div className="text-xs text-texto-suave">{s.telefone ?? "sem telefone"} · {s.bairro ?? "sem bairro"}</div>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Tipo */}
          <div className="grid grid-cols-2 gap-2">
            <button onClick={() => { setTipo("entrega"); calcularSeMudou(); }} className={`rounded-controle border py-2 text-sm font-semibold ${tipo === "entrega" ? "border-emerald-500 bg-emerald-500/10 text-ok-texto" : "border-borda text-texto-suave "}`}><span className="inline-flex items-center justify-center gap-1.5"><Icone nome="entrega" tamanho={14} /> Entrega</span></button>
            <button onClick={() => setTipo("retirada")} className={`rounded-controle border py-2 text-sm font-semibold ${tipo === "retirada" ? "border-emerald-500 bg-emerald-500/10 text-ok-texto" : "border-borda text-texto-suave "}`}><span className="inline-flex items-center justify-center gap-1.5"><Icone nome="loja" tamanho={14} /> Retirada</span></button>
          </div>

          {/* Endereço */}
          {tipo === "entrega" && (
            <div className="space-y-2 rounded-cartao bg-superficie-suave p-2">
              <EnderecosDoCliente lista={enderecosCliente} nome={nome} atual={end} aoEscolher={usarEnderecoDoCliente} />
              <div className="grid grid-cols-3 gap-2">
                <input aria-label="Rua" value={end.logradouro} onChange={(e) => setEnd({ ...end, logradouro: e.target.value })} {...campoEndereco} placeholder="Rua" className="col-span-2 rounded-controle border border-borda-forte bg-transparent px-2 py-1.5 text-sm " />
                <input aria-label="Nº" value={end.numero} onChange={(e) => setEnd({ ...end, numero: e.target.value })} {...campoEndereco} placeholder="Nº" className="rounded-controle border border-borda-forte bg-transparent px-2 py-1.5 text-sm " />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <input aria-label="Bairro" value={end.bairro} onChange={(e) => setEnd({ ...end, bairro: e.target.value })} {...campoEndereco} placeholder="Bairro" className="rounded-controle border border-borda-forte bg-transparent px-2 py-1.5 text-sm " />
                {cfg.cidades.length > 0 ? (
                  // Cidades da Config: escolher em vez de escrever (o pedido de Lindolfo Collor saía como Ivoti).
                  <select aria-label="Cidade" value={end.cidade} onChange={(e) => { const novo = { ...end, cidade: e.target.value }; setEnd(novo); calcularSeMudou(novo); }} className="rounded-controle border border-borda-forte bg-painel-cartao px-2 py-1.5 text-sm">
                    {!end.cidade && <option value="">Cidade</option>}
                    {(end.cidade && !cidadeDaLista(cfg.cidades, end.cidade) ? [...cfg.cidades, end.cidade] : cfg.cidades).map((c) => <option key={c} value={c}>{c}</option>)}
                  </select>
                ) : (
                  <input aria-label="Cidade" value={end.cidade} onChange={(e) => setEnd({ ...end, cidade: e.target.value })} {...campoEndereco} placeholder="Cidade" className="rounded-controle border border-borda-forte bg-transparent px-2 py-1.5 text-sm " />
                )}
              </div>
              <input aria-label="Complemento (apto, casa...)" value={end.complemento} onChange={(e) => setEnd({ ...end, complemento: e.target.value })} placeholder="Complemento (apto, casa...)" className="w-full rounded-controle border border-borda-forte bg-transparent px-2 py-1.5 text-sm " />
              <input aria-label="Ponto de referência" value={end.referencia} onChange={(e) => setEnd({ ...end, referencia: e.target.value })} placeholder="Ponto de referência" className="w-full rounded-controle border border-borda-forte bg-transparent px-2 py-1.5 text-sm " />
              {/* Um botão só (eram dois): a taxa calcula sozinha; este é pra repetir ou pra endereço sem número. */}
              <button type="button" onClick={() => void calcularTaxa()} disabled={calculando} className="btn-mini w-full">{calculando ? "Calculando a taxa..." : <><Icone nome="local" tamanho={14} /> {geoAtual ? "Calcular a taxa de novo" : "Calcular taxa de entrega"}</>}</button>
              <div aria-live="polite">
                {calcMsg && calcMsg.chave === chaveEnd ? (
                  <p className={`text-xs ${calcMsg.ruim ? "text-urgente-texto" : "text-texto-suave"}`}>
                    {calcMsg.texto}
                    {geoAtual && !geoAtual.fora && taxaN > 0 && <> · taxa <b className="font-numero text-texto">{brl(taxaN)}</b></>}
                    {promoTele && tele && <> <span className="pilula pilula-ok ml-1">{nomeTele}</span> {promoTele.nome}{tele.taxa > 0 ? `: fica ${brl(tele.taxa)}` : ""}</>}
                    {geoAtual && (
                      <>
                        {" · "}
                        <a href={`https://www.google.com/maps/search/?api=1&query=${geoAtual.lat},${geoAtual.lng}`} target="_blank" rel="noreferrer" className="link">conferir no mapa</a>
                      </>
                    )}
                  </p>
                ) : !calculando && !geoAtual && (
                  <p className="text-xs text-texto-fraco">A taxa aparece sozinha quando a rua e o número estão preenchidos.</p>
                )}
              </div>
            </div>
          )}

          {/* Itens */}
          <div>
            <div className="mb-1 text-xs font-semibold text-texto-suave">Itens</div>
            {/* Editando: o que já estava no pedido. Pra trocar o sabor da pizza, tire e monte de novo. */}
            {existentes.length > 0 && (
              <div className="mb-1.5 space-y-1.5">
                {existentes.map((l) => (
                  <div key={l.id} className={`flex items-start justify-between gap-2 rounded-controle border border-borda p-2 ${l.qtd === 0 ? "opacity-50" : ""}`}>
                    <div className="min-w-0 flex-1">
                      <div className={`whitespace-pre-line text-sm font-medium leading-tight ${l.qtd === 0 ? "line-through" : ""}`}>{l.descricao}</div>
                      <div className="text-xs text-ok-texto">{l.qtd === 0 ? "vai sair do pedido" : brl(l.preco * l.qtd)}</div>
                    </div>
                    {l.qtd > 0 && lerPizzaDaDescricao(l.descricao, pizza) && (
                      <button type="button" onClick={() => setPzEditar({ existenteId: l.id, inicial: lerPizzaDaDescricao(l.descricao, pizza)! })} className="btn-mini shrink-0">Editar</button>
                    )}
                    {l.qtd === 0 ? (
                      <button onClick={() => setQtdExistente(l.id, qtdOriginal.get(l.id) ?? 1)} className="btn-mini">Voltar</button>
                    ) : porKg(l.id) ? (
                      <div className="flex items-center gap-1.5">
                        <span className="text-sm font-bold">{l.qtd.toLocaleString("pt-BR", { maximumFractionDigits: 3 })} kg</span>
                        <button onClick={() => setQtdExistente(l.id, 0)} className="h-6 w-6 rounded border border-borda-forte"><Icone nome="lixeira" tamanho={13} titulo="Tirar do pedido" /></button>
                      </div>
                    ) : (
                      <div className="flex items-center gap-1.5">
                        <button onClick={() => setQtdExistente(l.id, l.qtd - 1)} className="h-6 w-6 rounded border border-borda-forte">{l.qtd === 1 ? <Icone nome="lixeira" tamanho={13} titulo="Tirar do pedido" /> : "−"}</button>
                        <span className="w-4 text-center text-sm font-bold">{l.qtd}</span>
                        <button aria-label="Mais um" onClick={() => setQtdExistente(l.id, l.qtd + 1)} className="h-6 w-6 rounded border border-borda-forte text-ok-texto">+</button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
            {cart.length === 0 && existentes.length > 0 ? null : cart.length === 0 ? (
              <p className="rounded-controle border border-dashed border-borda-forte py-4 text-center text-sm text-texto-fraco">Toque nos produtos</p>
            ) : (
              <div className="space-y-1.5">
                {cart.map((l) => (
                  <div key={l.uid} className="flex items-start justify-between gap-2 rounded-controle border border-borda p-2">
                    <div className="min-w-0 flex-1">
                      {/* A observação aparece (e se edita) no campo de baixo, não no texto. */}
                      <div className="whitespace-pre-line text-sm font-medium leading-tight">{l.descricao.replace(/\nObs: [\s\S]*$/, "")}</div>
                      <div className="text-xs text-ok-texto">{brl(l.preco * l.qtd)}</div>
                      <input
                        aria-label={`Observação de ${l.descricao.split("\n")[0]}`}
                        value={l.payload.obs ?? ""}
                        onChange={(e) => setObsLinha(l.uid, e.target.value)}
                        maxLength={200}
                        placeholder="Observação deste item (ex.: sem cebola)"
                        className="campo mt-1.5 w-full text-xs"
                      />
                    </div>
                    {l.payload.kind === "pizza" && (
                      <button type="button" onClick={() => { const p = l.payload; if (p.kind === "pizza") setPzEditar({ uid: l.uid, inicial: { tamanhoId: p.tamanhoId, saborIds: p.saborIds, bordaId: p.bordaId, obs: p.obs } }); }} className="btn-mini shrink-0">Editar</button>
                    )}
                    <div className="flex items-center gap-1.5">
                      <button onClick={() => setQtd(l.uid, l.qtd - 1)} className="h-6 w-6 rounded border border-borda-forte">{l.qtd === 1 ? <Icone nome="lixeira" tamanho={13} titulo="Tirar do pedido" /> : "−"}</button>
                      <span className="w-4 text-center text-sm font-bold">{l.qtd}</span>
                      <button aria-label="Mais um" onClick={() => setQtd(l.uid, l.qtd + 1)} className="h-6 w-6 rounded border border-borda-forte text-ok-texto">+</button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Pagamento */}
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-xs font-semibold text-texto-suave">Forma</label>
              <select value={forma} onChange={(e) => setForma(e.target.value)} className="campo w-full px-2">
                {editar && !editar.forma && <option value="">Escolher na hora de receber</option>}
                {formasLista.map((f) => <option key={f.nome} value={f.nome}>{f.nome}</option>)}
              </select>
            </div>
            {!editar && (
              <div>
                <label className="text-xs font-semibold text-texto-suave">Origem</label>
                <select value={origem} onChange={(e) => setOrigem(e.target.value)} className="campo w-full px-2">
                  {ORIGENS.map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </select>
              </div>
            )}
          </div>
          {editar?.pago && <p className="rounded-controle bg-destaque px-2 py-1.5 text-xs text-texto">Pedido já pago: dá pra trocar itens e endereço, mas o total não pode mudar.</p>}
          <label className="flex min-h-11 items-center gap-2 text-xs font-semibold text-texto-suave">
            <input type="checkbox" checked={dividirOn} onChange={(e) => setDividirOn(e.target.checked)} className="h-5 w-5 accent-orange-600" />
            Cliente vai pagar em duas formas
          </label>
          {dividirOn && (
            <div className="space-y-2 rounded-controle bg-superficie-suave p-2 text-sm">
              <label className="flex items-center gap-2 text-texto-suave">Em {forma}: R$
                <input aria-label={`Valor em ${forma}`} value={valor1} onChange={(e) => setValor1(e.target.value)} inputMode="decimal" placeholder="0,00" className="campo w-28 font-numero" />
              </label>
              <div className="flex flex-wrap items-center gap-2 text-texto-suave">
                Resto <b className="font-numero text-texto">{brl(Math.max(0, Math.round((total - valor1N) * 100) / 100))}</b> em
                <select aria-label="Forma do resto" value={forma2Ok} onChange={(e) => setForma2(e.target.value)} className="campo w-auto px-2">
                  {formasLista.filter((f) => f.nome !== forma && !["saldo", "equipe"].includes(f.tipo)).map((f) => <option key={f.nome} value={f.nome}>{f.nome}</option>)}
                </select>
              </div>
            </div>
          )}
          {forma === "Dinheiro" && (
            <input aria-label="Troco para quanto? (opcional)" value={trocoPara} onChange={(e) => setTrocoPara(e.target.value)} inputMode="decimal" placeholder="Troco para quanto? (opcional)" className="campo w-full" />
          )}
          <div>
            <label htmlFor="agendar" className="flex items-center gap-1.5 text-xs font-semibold text-texto-suave"><Icone nome="agenda" tamanho={13} /> {tipo === "retirada" ? "Horário de retirada" : "Horário de entrega"} (vazio = pra agora)</label>
            <div className="flex gap-2">
              <input id="agendar" type="datetime-local" value={agendar} onChange={(e) => setAgendar(e.target.value)} className="campo min-w-0 flex-1" />
              {agendar && <button type="button" onClick={() => setAgendar("")} className="btn-mini">Pra agora</button>}
            </div>
            {editar && (editar.agendar ?? "") !== agendar && (
              <p className="mt-1 text-xs text-texto-suave">Se o pedido já foi pra cozinha, ao salvar sai o papel de novo com o horário certo.</p>
            )}
          </div>
          <div className="grid grid-cols-2 gap-2">
            {tipo === "entrega" && (
              <div>
                <label htmlFor="taxa-entrega" className="text-xs font-semibold text-texto-suave">Taxa entrega</label>
                {/* Editando, o que se escreve à mão vale como está (sem promoção por cima). */}
                <input id="taxa-entrega" value={taxa} onChange={(e) => { setTaxa(e.target.value); if (editar) setTaxaCheia(false); }} inputMode="decimal" placeholder={calculando ? "calculando..." : "0,00"} className="campo w-full" />
              </div>
            )}
            <div>
              <label className="text-xs font-semibold text-texto-suave">Desconto</label>
              <input value={desconto} onChange={(e) => setDesconto(e.target.value)} inputMode="decimal" placeholder="0,00" className="campo w-full" />
            </div>
          </div>
          <div>
            <label htmlFor="cupom-codigo" className="text-xs font-semibold text-texto-suave">Cupom</label>
            {cupom ? (
              <div className="flex items-center justify-between gap-2 rounded-controle bg-superficie-suave px-3 py-1.5 text-sm text-texto">
                <span><b>{cupom.codigo}</b> · {cupom.tipo === "percent" ? `${String(cupom.valor).replace(".", ",")}%` : brl(cupom.valor)} <span className="text-texto-suave">(− {brl(cupomDesc)})</span></span>
                {!totalTravado && <button type="button" onClick={() => { setCupom(null); setCupomErro(null); }} className="btn-mini shrink-0">Tirar cupom</button>}
              </div>
            ) : totalTravado ? (
              <p className="text-xs text-texto-suave">Pedido já pago (ou com o Pix esperando): não dá pra pôr cupom.</p>
            ) : (
              <div className="flex gap-2">
                <input
                  id="cupom-codigo" value={cupomTxt} autoCapitalize="characters" autoComplete="off" placeholder="Código do cupom" className="campo w-full"
                  onChange={(e) => { setCupomTxt(e.target.value.toUpperCase()); setCupomErro(null); }}
                  onKeyDown={(e) => { if (e.key === "Enter" && cupomTxt.trim()) { e.preventDefault(); void aplicarCupom(); } }}
                />
                <BotaoAcao aoClicar={aplicarCupom} disabled={!cupomTxt.trim()} className="btn-secundario shrink-0">Aplicar</BotaoAcao>
              </div>
            )}
            {cupomErro && <p role="alert" className="mt-1 text-xs text-urgente-texto">{cupomErro}</p>}
            {cupom && cupom.minimo != null && subtotal < cupom.minimo && (
              <p role="alert" className="mt-1 text-xs text-urgente-texto">O cupom {cupom.codigo} vale só pra pedidos a partir de {brl(cupom.minimo)} em itens. Do jeito que está, o pedido não salva.</p>
            )}
          </div>
          {promoTele && tele && (
            <p className="text-xs text-texto-suave"><span className="pilula pilula-ok mr-1">{nomeTele}</span>{promoTele.nome}: {tele.taxa > 0 ? `a entrega fica ${brl(tele.taxa)} (era ${brl(taxaN)})` : `os ${brl(taxaN)} da entrega não são cobrados`}.</p>
          )}
          {quaseTele && (
            <p className="text-xs text-texto-suave">Faltam <b className="font-numero text-texto">{brl(r2(Number(quaseTele.pedido_minimo) - subtotal))}</b> em itens para {quaseTele.tipo === "gratis" ? "a tele sair grátis" : "o desconto na tele"} ({quaseTele.nome}).</p>
          )}
          {descN > 0 && (
            <input aria-label="Motivo do desconto" value={descMotivo} onChange={(e) => setDescMotivo(e.target.value)} placeholder="Motivo do desconto" className="campo w-full" />
          )}
          <textarea aria-label="Observação (opcional)" value={obs} onChange={(e) => setObs(e.target.value)} placeholder="Observação (opcional)" rows={2} className="campo w-full" />
        </div>

        {/* Rodapé */}
        <div className="border-t border-borda p-3">
          <div className="mb-1 flex justify-between text-sm text-texto-suave"><span>Subtotal</span><span>{brl(subtotal)}</span></div>
          {tipo === "entrega" && (
            <div className="mb-1 flex justify-between gap-2 text-sm text-texto-suave">
              <span>Taxa{promoTele ? ` · ${promoTele.nome}` : motivoGravado ? ` · ${motivoGravado}` : ""}</span>
              {promoTele && tele ? (
                <span><s className="mr-1.5 text-texto-fraco">{brl(taxaN)}</s><b className="text-ok-texto">{tele.taxa > 0 ? brl(tele.taxa) : "Grátis"}</b></span>
              ) : (
                <span>{calculando ? "calculando..." : faltaCalcular ? "a calcular" : brl(taxaN)}</span>
              )}
            </div>
          )}
          {descN > 0 && <div className="mb-1 flex justify-between text-sm text-rose-500"><span>Desconto</span><span>− {brl(descN)}</span></div>}
          {cupom && cupomDesc > 0 && <div className="mb-1 flex justify-between text-sm text-rose-500"><span>Cupom {cupom.codigo}</span><span>− {brl(cupomDesc)}</span></div>}
          <div className="mb-2 flex justify-between text-lg font-bold"><span>Total</span><span>{brl(total)}</span></div>
          {forma === "Dinheiro" && trocoN > total && <div className="mb-2 flex justify-between text-sm text-aviso-texto"><span>Troco</span><span>{brl(Math.round((trocoN - total) * 100) / 100)}</span></div>}
          {erro && <p role="alert" className="mb-2 text-sm text-urgente-texto">{erro}</p>}
          <button onClick={finalizar} disabled={proc} className="w-full rounded-cartao bg-texto py-3 text-base font-bold text-fundo disabled:opacity-50">{proc ? (editar ? "Salvando..." : "Criando...") : <span className="inline-flex items-center justify-center gap-2"><Icone nome="certo" tamanho={17} /> {editar ? "Salvar alterações" : "Criar pedido"}</span>}</button>
        </div>
      </div>

      {pzOpen && <PizzaModal comObs pizza={pizza} onClose={() => setPzOpen(false)} onAdd={(l) => { addLinha(l); setPzOpen(false); }} />}
      {pzEditar && <PizzaModal comObs pizza={pizza} inicial={pzEditar.inicial} onClose={() => setPzEditar(null)} onAdd={salvarPizzaEditada} />}
      {comboItem && <ComboModal comObs item={comboItem} grupos={gruposDe(comboItem.id)} opcoesDe={opcoesDe} onClose={() => setComboItem(null)} onAdd={(l) => { addLinha(l); setComboItem(null); }} />}
    </div>
  );
}
