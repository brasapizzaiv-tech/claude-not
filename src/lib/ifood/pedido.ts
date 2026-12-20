// Lê o pedido que o iFood devolve em GET /order/v1.0/orders/{id} e monta o
// que o Delivery daqui precisa: cliente, endereço, linhas com preço, taxa,
// desconto, como foi (ou vai ser) pago. Sem banco nem rede: tem teste
// (scripts/ifood-pedido.test.mjs).
//
// Os valores são os do iFood: aqui nada é recalculado pelo cardápio da casa.
// O total daqui fecha com o `total.orderAmount` de lá (o que o cliente paga),
// menos quando a entrega é do iFood: aí a taxa de entrega é dele e fica fora.

export type OpcaoIfood = {
  name?: string; groupName?: string; quantity?: number; unitPrice?: number; addition?: number; price?: number; externalCode?: string;
  customization?: { name?: string; quantity?: number }[];
  customizations?: { name?: string; quantity?: number }[];
};
export type ItemIfood = {
  index?: number; id?: string; uniqueId?: string; externalCode?: string; name?: string; quantity?: number; unit?: string;
  unitPrice?: number; price?: number; optionsPrice?: number; totalPrice?: number; observations?: string; options?: OpcaoIfood[];
};
export type BeneficioIfood = {
  value?: number; target?: string; targetId?: string;
  sponsorshipValues?: { name?: string; value?: number; description?: string }[];
  campaign?: { name?: string };
};
export type MetodoIfood = {
  value?: number; type?: string; method?: string; prepaid?: boolean;
  card?: { brand?: string }; cash?: { changeFor?: number }; wallet?: { name?: string };
};
export type PedidoIfood = {
  id?: string; displayId?: string; createdAt?: string; orderType?: string; orderTiming?: string; salesChannel?: string;
  preparationStartDateTime?: string; isTest?: boolean; extraInfo?: string;
  merchant?: { id?: string; name?: string };
  customer?: {
    name?: string; documentNumber?: string; documentType?: string; ordersCountOnMerchant?: number;
    phone?: { number?: string; localizer?: string; localizerExpiration?: string };
  };
  items?: ItemIfood[];
  benefits?: BeneficioIfood[];
  additionalFees?: { type?: string; description?: string; value?: number }[];
  total?: { subTotal?: number; deliveryFee?: number; benefits?: number; additionalFees?: number; orderAmount?: number };
  payments?: { prepaid?: number; pending?: number; methods?: MetodoIfood[] };
  delivery?: {
    mode?: string; description?: string; deliveredBy?: string; pickupCode?: string; deliveryDateTime?: string; observations?: string;
    deliveryAddress?: {
      streetName?: string; streetNumber?: string; formattedAddress?: string; neighborhood?: string; complement?: string; reference?: string;
      postalCode?: string; city?: string; state?: string; coordinates?: { latitude?: number; longitude?: number };
    };
  };
  takeout?: { mode?: string; takeoutDateTime?: string; observations?: string };
  dineIn?: { deliveryDateTime?: string };
  schedule?: { deliveryDateTimeStart?: string; deliveryDateTimeEnd?: string };
};

/** Forma do que foi pago pelo aplicativo do iFood (o dinheiro vem no repasse dele). */
export const FORMA_IFOOD = "iFood";

export type LinhaIfood = { descricao: string; qtd: number; preco: number; codigoPdv: string | null };
export type CupomIfood = { valor: number; alvo: string; ifood: number; loja: number; outros: number; descricao: string | null };
export type PagamentoIfood = { metodo: string; nome: string; online: boolean; valor: number; bandeira: string | null; trocoPara: number | null };

/** O que fica guardado no pedido (delivery_pedidos.ifood) pra tela mostrar. */
export type ResumoIfood = {
  entregaPor: "ifood" | "loja" | null;
  codigoColeta: string | null;
  localizador: string | null;
  documento: string | null;
  pedidosNaLoja: number | null;
  cupons: CupomIfood[];
  pagamentos: PagamentoIfood[];
  /** Taxa de entrega que ficou com o iFood (entrega feita por ele). */
  taxaEntregaIfood: number;
  /** Taxas do iFood cobradas do cliente (ex.: pedido pequeno). */
  taxasIfood: number;
  modoEntrega: string | null;
  obsEntrega: string | null;
  canal: string | null;
  teste: boolean;
  janela: { de: string | null; ate: string | null } | null;
  /** Agendado: o iFood não aceita "começou o preparo" antes desta hora. */
  preparoAPartirDe: string | null;
};

export type PedidoLido = {
  ifoodId: string;
  numero: string;
  nome: string;
  telefone: string;
  tipo: "entrega" | "retirada";
  agendadoPara: string | null;
  /** Pedido pra agora: a hora que o iFood prometeu ao cliente. */
  previsao: string | null;
  endereco: { logradouro: string; numero: string; complemento: string; bairro: string; cidade: string; referencia: string; cep: string } | null;
  lat: number | null;
  lng: number | null;
  linhas: LinhaIfood[];
  subtotal: number;
  taxa: number;
  taxaMotivo: string | null;
  desconto: number;
  descontoMotivo: string | null;
  total: number;
  /** Já pago pelo app do iFood. */
  pagoOnline: number;
  /** A cobrar do cliente na entrega/retirada. */
  aCobrar: number;
  formaPagamento: string;
  partes: { forma: string; valor: number }[] | null;
  trocoPara: number | null;
  observacao: string | null;
  resumo: ResumoIfood;
};

const r2 = (n: number) => Math.round((Number(n) || 0) * 100) / 100;
const txt = (v: unknown, max = 200) => String(v ?? "").trim().slice(0, max);
const brl = (n: number) => `R$ ${r2(n).toFixed(2).replace(".", ",")}`;

const NOME_METODO: Record<string, string> = {
  CASH: "Dinheiro",
  CREDIT: "Cartão de crédito",
  DEBIT: "Cartão de débito",
  MEAL_VOUCHER: "Vale refeição",
  FOOD_VOUCHER: "Vale alimentação",
  GIFT_CARD: "Gift card",
  DIGITAL_WALLET: "Carteira digital",
  PIX: "Pix",
  OTHER: "Outro",
};

function linhaDoItem(it: ItemIfood): LinhaIfood | null {
  const nome = txt(it.name, 120);
  const quantidade = Number(it.quantity) || 0;
  if (!nome || quantidade <= 0) return null;
  const partes: string[] = [];
  for (const op of it.options ?? []) {
    const q = Number(op.quantity) || 1;
    const nomeOp = txt(op.name, 80);
    if (!nomeOp) continue;
    partes.push(`+ ${q > 1 ? `${q}x ` : ""}${nomeOp}`);
    for (const c of op.customization ?? op.customizations ?? []) {
      const nomeC = txt(c.name, 80);
      if (nomeC) partes.push(`   · ${(Number(c.quantity) || 1) > 1 ? `${c.quantity}x ` : ""}${nomeC}`);
    }
  }
  const obs = txt(it.observations, 300);
  if (obs) partes.push(`Obs: ${obs}`);
  // totalPrice = item + complementos, já vezes a quantidade.
  const totalItem = it.totalPrice != null ? r2(it.totalPrice) : r2((Number(it.price) || quantidade * (Number(it.unitPrice) || 0)) + (Number(it.optionsPrice) || 0));
  const unidade = (it.unit ?? "UN").toUpperCase();
  const inteiro = Number.isInteger(quantidade) && (unidade === "UN" || unidade === "");
  const porUm = r2(totalItem / quantidade);
  // O preço de um tem que fechar no centavo com o total do iFood; senão (peso,
  // ou divisão que não fecha) vira uma linha só com o total e a quantidade no nome.
  if (inteiro && Math.abs(r2(porUm * quantidade) - totalItem) < 0.005) {
    return { descricao: [nome, ...partes].join("\n"), qtd: quantidade, preco: porUm, codigoPdv: txt(it.externalCode, 60) || null };
  }
  const qtdTxt = inteiro ? `${quantidade}x ` : `${String(quantidade).replace(".", ",")} ${it.unit ?? ""} `.replace(/\s+/g, " ");
  return { descricao: [`${qtdTxt}${nome}`, ...partes].join("\n"), qtd: 1, preco: totalItem, codigoPdv: txt(it.externalCode, 60) || null };
}

export function lerPedidoIfood(o: PedidoIfood): PedidoLido {
  const tipo: "entrega" | "retirada" = (o.orderType ?? "").toUpperCase() === "DELIVERY" ? "entrega" : "retirada";
  const porQuem = (o.delivery?.deliveredBy ?? "").toUpperCase();
  const entregaPor: ResumoIfood["entregaPor"] = tipo !== "entrega" ? null : porQuem === "IFOOD" ? "ifood" : "loja";

  const linhas = (o.items ?? []).map(linhaDoItem).filter((l): l is LinhaIfood => !!l);
  const subtotal = r2(linhas.reduce((s, l) => s + l.preco * l.qtd, 0));

  // Cupons: o que é da entrega abate a taxa; o resto é desconto do pedido.
  const cupons: CupomIfood[] = (o.benefits ?? []).map((b) => {
    const de = (nome: string) => r2((b.sponsorshipValues ?? []).filter((s) => (s.name ?? "").toUpperCase() === nome).reduce((s, x) => s + (Number(x.value) || 0), 0));
    const ifood = de("IFOOD");
    const loja = de("MERCHANT");
    const valor = r2(Number(b.value) || 0);
    return { valor, alvo: (b.target ?? "CART").toUpperCase(), ifood, loja, outros: r2(Math.max(0, valor - ifood - loja)), descricao: txt(b.campaign?.name, 80) || null };
  }).filter((c) => c.valor > 0);
  const cupomEntrega = r2(cupons.filter((c) => c.alvo === "DELIVERY_FEE").reduce((s, c) => s + c.valor, 0));
  const cuponsPedido = cupons.filter((c) => c.alvo !== "DELIVERY_FEE");
  const desconto = r2(Math.min(subtotal, cuponsPedido.reduce((s, c) => s + c.valor, 0)));

  const taxaCheia = r2(Number(o.total?.deliveryFee) || 0);
  const taxasIfood = r2(Number(o.total?.additionalFees) || (o.additionalFees ?? []).reduce((s, f) => s + (Number(f.value) || 0), 0));
  // Entrega do iFood: a taxa de entrega é dele, não entra na conta da casa.
  const taxaEntrega = tipo === "entrega" && entregaPor === "loja" ? r2(Math.max(0, taxaCheia - cupomEntrega)) : 0;
  // Retirada: as telas e a via não somam "taxa de entrega" em retirada, então a
  // taxa de serviço do iFood vai como uma linha do pedido (senão o total a
  // cobrar no balcão sairia sem ela).
  const taxaNaLinha = tipo === "retirada" && taxasIfood > 0;
  if (taxaNaLinha) linhas.push({ descricao: "Taxa de serviço do iFood", qtd: 1, preco: taxasIfood, codigoPdv: null });
  const taxa = r2(taxaEntrega + (taxaNaLinha ? 0 : taxasIfood));
  const motivosTaxa = [
    entregaPor === "loja" && cupomEntrega > 0 ? `cupom de entrega ${brl(cupomEntrega)}` : "",
    taxasIfood > 0 && !taxaNaLinha ? `inclui ${brl(taxasIfood)} de taxa do iFood` : "",
  ].filter(Boolean);

  const total = r2(subtotal + (taxaNaLinha ? taxasIfood : 0) + taxa - desconto);

  const pagamentos: PagamentoIfood[] = (o.payments?.methods ?? []).map((m) => {
    const metodo = (m.method ?? "OTHER").toUpperCase();
    const online = (m.type ?? "").toUpperCase() === "ONLINE" || m.prepaid === true;
    const troco = Number(m.cash?.changeFor) || 0;
    return {
      metodo,
      nome: NOME_METODO[metodo] ?? "Outro",
      online,
      valor: r2(Number(m.value) || 0),
      bandeira: txt(m.card?.brand ?? m.wallet?.name, 40) || null,
      trocoPara: troco > 0 ? r2(troco) : null,
    };
  });
  const pagoOnline = r2(Math.min(total, o.payments?.prepaid != null ? Number(o.payments.prepaid) || 0 : pagamentos.filter((p) => p.online).reduce((s, p) => s + p.valor, 0)));
  const aCobrar = r2(Math.max(0, total - pagoOnline));
  const naEntrega = pagamentos.filter((p) => !p.online);
  const formaNaEntrega = naEntrega[0]?.nome ?? "Dinheiro";
  let formaPagamento = FORMA_IFOOD;
  let partes: { forma: string; valor: number }[] | null = null;
  if (aCobrar > 0.005 && pagoOnline > 0.005) {
    partes = [{ forma: FORMA_IFOOD, valor: pagoOnline }, { forma: formaNaEntrega, valor: aCobrar }];
    formaPagamento = `${FORMA_IFOOD} + ${formaNaEntrega}`;
  } else if (aCobrar > 0.005) {
    formaPagamento = formaNaEntrega;
  }
  const trocoPara = naEntrega.find((p) => p.trocoPara)?.trocoPara ?? null;

  const descontoMotivo = cuponsPedido.length === 0 ? null : (() => {
    const ifood = r2(cuponsPedido.reduce((s, c) => s + c.ifood, 0));
    const loja = r2(cuponsPedido.reduce((s, c) => s + c.loja, 0));
    const outros = r2(cuponsPedido.reduce((s, c) => s + c.outros, 0));
    const quem = [ifood > 0 ? `iFood paga ${brl(ifood)}` : "", loja > 0 ? `loja paga ${brl(loja)}` : "", outros > 0 ? `outros ${brl(outros)}` : ""].filter(Boolean).join(", ");
    return `Cupom iFood${quem ? ` (${quem})` : ""}`.slice(0, 160);
  })();

  const end = o.delivery?.deliveryAddress;
  const agendado = (o.orderTiming ?? "").toUpperCase() === "SCHEDULED";
  const horaMarcada = o.schedule?.deliveryDateTimeStart ?? o.delivery?.deliveryDateTime ?? o.takeout?.takeoutDateTime ?? null;

  const obsPedido = [txt(o.extraInfo, 300), txt(o.takeout?.observations, 300)].filter(Boolean).join(" · ");

  return {
    ifoodId: txt(o.id, 80),
    numero: txt(o.displayId, 20),
    nome: txt(o.customer?.name, 80) || "Cliente iFood",
    telefone: txt(o.customer?.phone?.number, 30),
    tipo,
    agendadoPara: agendado && horaMarcada ? horaMarcada : null,
    previsao: o.delivery?.deliveryDateTime ?? o.takeout?.takeoutDateTime ?? null,
    endereco: tipo === "entrega" && end ? {
      logradouro: txt(end.streetName, 120),
      numero: txt(end.streetNumber, 20),
      complemento: txt(end.complement, 120),
      bairro: txt(end.neighborhood, 80),
      cidade: txt(end.city, 80),
      referencia: txt(end.reference, 160),
      cep: txt(end.postalCode, 12).replace(/\D/g, "").replace(/^0+$/, ""),
    } : null,
    lat: end?.coordinates?.latitude ?? null,
    lng: end?.coordinates?.longitude ?? null,
    linhas,
    subtotal: r2(subtotal + (taxaNaLinha ? taxasIfood : 0)),
    taxa,
    taxaMotivo: motivosTaxa.join("; ") || null,
    desconto,
    descontoMotivo,
    total,
    pagoOnline,
    aCobrar,
    formaPagamento,
    partes,
    trocoPara: aCobrar > 0.005 ? trocoPara : null,
    observacao: obsPedido || null,
    resumo: {
      entregaPor,
      codigoColeta: txt(o.delivery?.pickupCode, 20) || null,
      localizador: txt(o.customer?.phone?.localizer, 20) || null,
      documento: txt(o.customer?.documentNumber, 20) || null,
      pedidosNaLoja: o.customer?.ordersCountOnMerchant ?? null,
      cupons,
      pagamentos,
      taxaEntregaIfood: entregaPor === "ifood" ? taxaCheia : 0,
      taxasIfood,
      modoEntrega: txt(o.delivery?.description ?? o.delivery?.mode, 40) || null,
      obsEntrega: txt(o.delivery?.observations, 300) || null,
      canal: txt(o.salesChannel, 40) || null,
      teste: o.isTest === true,
      janela: o.schedule ? { de: o.schedule.deliveryDateTimeStart ?? null, ate: o.schedule.deliveryDateTimeEnd ?? null } : null,
      preparoAPartirDe: agendado ? o.preparationStartDateTime ?? null : null,
    },
  };
}

// ---------- código de entrega (entrega da casa) ----------
//
// Na entrega da casa o cliente recebe no app do iFood um "código de entrega" e
// fala pro entregador na porta. Esse código NÃO vem no pedido (não confundir
// com o pickupCode, o "código de coleta" que o entregador DO IFOOD diz na
// loja): só o iFood sabe se confere, por POST /orders/{id}/verifyDeliveryCode.
// Conferido, o iFood conclui o pedido na hora; sem conferir, ele conclui
// sozinho umas 4 horas depois (documentação do iFood, lida em 12/12/2026).

/** O que fica em delivery_pedidos.ifood.entrega sobre o código do cliente. */
export type EntregaIfood = {
  /** O iFood confirmou o código nesta hora. */
  conferidoEm?: string | null;
  /** ifood = o próprio iFood avisou que o código foi conferido (evento DDCS). */
  conferidoPor?: "entregador" | "loja" | "ifood" | null;
  /**
   * Entregue sem conferir, e por quê: o cliente não tinha o código, o iFood não
   * respondeu, ou o app do entregador estava numa versão sem o campo.
   */
  semCodigo?: "cliente" | "ifood" | "app" | null;
  semCodigoEm?: string | null;
  /** Quantos códigos digitados o iFood recusou. */
  erradas?: number;
  /** Quantas vezes não deu pra conferir (iFood fora do ar ou sem responder). */
  semResposta?: number;
};

type PedidoDoCodigo = { origem?: unknown; ifood?: unknown };
const entregaDe = (p: PedidoDoCodigo) => ((p.ifood ?? null) as { entregaPor?: string | null; entrega?: EntregaIfood | null } | null);

/** Pedido do iFood que a casa entrega: é nele que existe o código do cliente. */
export function temCodigoEntrega(p: PedidoDoCodigo): boolean {
  return p.origem === "ifood" && entregaDe(p)?.entregaPor === "loja";
}

/** Falta conferir o código do cliente com o iFood (ainda não foi conferido). */
export function pedeCodigoEntrega(p: PedidoDoCodigo): boolean {
  return temCodigoEntrega(p) && !entregaDe(p)?.entrega?.conferidoEm;
}

/**
 * Já houve tentativa de conferir (código que o iFood recusou, ou iFood sem
 * responder)? O entregador só pode entregar sem código depois de tentar
 * (decisão do Rafael, 12/12/2026).
 */
export function tentouCodigoEntrega(p: PedidoDoCodigo): boolean {
  const e = entregaDe(p)?.entrega;
  return (Number(e?.erradas) || 0) + (Number(e?.semResposta) || 0) > 0;
}

/** O código como a pessoa digitou, só com os números (4 a 8). Null = não é um código. */
export function limparCodigoEntrega(texto: unknown): string | null {
  const so = String(texto ?? "").replace(/[\s.\-]/g, "");
  return /^\d{4,8}$/.test(so) ? so : null;
}

/**
 * A resposta do iFood ao código: true = confere, false = não confere, null =
 * não deu pra entender. O guia dele mostra { "valid": true } e a referência da
 * API { "success": true }. No primeiro pedido de verdade com código (19/12/2026)
 * o sistema leu "não confere" e o iFood confirmou o código no mesmo segundo
 * (aviso DDCS): por isso só um "não" escrito conta como recusa, e quem chama
 * olha os avisos do iFood antes de dizer ao entregador que o código está errado.
 */
export function codigoConfere(resposta: unknown): boolean | null {
  if (!resposta || typeof resposta !== "object") return null;
  const r = resposta as Record<string, unknown>;
  const valores = ["valid", "success", "isValid", "validated"].map((k) => r[k]).filter((v) => v !== undefined);
  if (valores.some((v) => v === true || v === "true")) return true;
  if (valores.some((v) => v === false || v === "false")) return false;
  return null;
}

// ---------- eventos ----------

export type EventoIfood = {
  id?: string; code?: string; fullCode?: string; orderId?: string; merchantId?: string; createdAt?: string;
  metadata?: Record<string, unknown>; merchantIds?: string[];
};

/** Status daqui que cada evento do iFood representa (os demais não mudam a etapa). */
export const STATUS_DO_EVENTO: Record<string, "aceito" | "em_preparo" | "pronto" | "saiu" | "entregue" | "cancelado"> = {
  CFM: "aceito",
  PRS: "em_preparo",
  RTP: "pronto",
  DSP: "saiu",
  CON: "entregue",
  CAN: "cancelado",
};

const ORDEM_STATUS = ["pendente", "aceito", "em_preparo", "pronto", "saiu", "entregue"];

/**
 * Os eventos chegam repetidos e fora de ordem: a etapa só anda pra frente.
 * Cancelado vale a qualquer momento; pedido já cancelado ou entregue não muda.
 */
export function proximoStatus(atual: string, doEvento: string): string | null {
  if (atual === doEvento) return null;
  if (atual === "cancelado" || atual === "entregue") return null;
  if (doEvento === "cancelado") return "cancelado";
  const a = ORDEM_STATUS.indexOf(atual);
  const b = ORDEM_STATUS.indexOf(doEvento);
  if (a < 0 || b < 0) return null;
  return b > a ? doEvento : null;
}

/** Etapas daqui, na ordem em que acontecem. */
export const ETAPAS_PEDIDO = ORDEM_STATUS;

export type AcaoDaEtapa = "confirm" | "startPreparation" | "readyToPickup" | "dispatch";

/**
 * O que falta avisar ao iFood pra ele chegar na etapa `ate`, na ordem certa
 * (o iFood exige "pronto" antes de "saiu"). `acao` vazia = etapa que o iFood
 * não precisa saber: retirada e entrega do iFood nunca são despachadas por
 * aqui, e "entregue" quem conclui é o próprio iFood.
 */
export function passosParaIfood(
  jaAvisado: string | null | undefined,
  ate: string,
  pedido: { tipo: string; entregaPor: "ifood" | "loja" | null },
): { etapa: string; acao: AcaoDaEtapa | null }[] {
  const de = Math.max(0, ORDEM_STATUS.indexOf(jaAvisado ?? "pendente"));
  const para = ORDEM_STATUS.indexOf(ate);
  const passos: { etapa: string; acao: AcaoDaEtapa | null }[] = [];
  for (let i = de + 1; i <= para; i++) {
    const etapa = ORDEM_STATUS[i];
    const acao: AcaoDaEtapa | null =
      etapa === "aceito" ? "confirm"
      : etapa === "em_preparo" ? "startPreparation"
      : etapa === "pronto" ? "readyToPickup"
      : etapa === "saiu" && pedido.tipo === "entrega" && pedido.entregaPor === "loja" ? "dispatch"
      : null;
    passos.push({ etapa, acao });
  }
  return passos;
}
