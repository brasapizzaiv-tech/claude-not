import { test } from "node:test";
import assert from "node:assert/strict";
import { assinaturaConfere } from "../src/lib/ifood/assinatura.ts";
import { lerPedidoIfood, proximoStatus, passosParaIfood, temCodigoEntrega, pedeCodigoEntrega, tentouCodigoEntrega, limparCodigoEntrega, codigoConfere } from "../src/lib/ifood/pedido.ts";

// Vetor de teste da documentação do iFood (Validação de assinatura).
const CORPO = '{"code":"PLC","createdAt":"2023-02-20T18:19:03.20162269Z","fullCode":"PLACED","id":"a38ba215-f949-4b2c-982a-0582a9d0c10e","merchantId":"cad65e8f-6fc6-438a-b159-e64a902a6b9a","orderId":"2c97e104-35ed-4c18-85d7-854a40b6b9e3"}';
const ASSINATURA = "6f9ed23a7b505a3b6907c5f6eb2ad1b056fbf35a643d365a9a072ed7aabca153";

test("assinatura: o vetor da documentação confere", () => {
  assert.equal(assinaturaConfere("dummysecret", CORPO, ASSINATURA), true);
  assert.equal(assinaturaConfere("dummysecret", Buffer.from(CORPO), ASSINATURA.toUpperCase()), true);
});
test("assinatura: corpo mexido, segredo errado ou sem cabeçalho são recusados", () => {
  assert.equal(assinaturaConfere("dummysecret", CORPO.replace("PLC", "CFM"), ASSINATURA), false);
  assert.equal(assinaturaConfere("outro", CORPO, ASSINATURA), false);
  assert.equal(assinaturaConfere("dummysecret", CORPO + " ", ASSINATURA), false);
  assert.equal(assinaturaConfere("dummysecret", CORPO, null), false);
  assert.equal(assinaturaConfere("dummysecret", CORPO, "abc"), false);
  assert.equal(assinaturaConfere("", CORPO, ASSINATURA), false);
});

const base = {
  id: "ped-1", displayId: "4821", orderType: "DELIVERY", orderTiming: "IMMEDIATE", salesChannel: "IFOOD",
  customer: { name: "Cliente Teste", phone: { number: "0800 700 3050", localizer: "61602667" }, ordersCountOnMerchant: 3 },
  items: [
    { index: 1, name: "Pizza Grande", externalCode: "2331", quantity: 2, unit: "UN", unitPrice: 10, price: 20, optionsPrice: 4, totalPrice: 24, observations: "Retirar cebola",
      options: [{ name: "Borda catupiry", quantity: 2, unitPrice: 2, price: 4 }] },
    { index: 2, name: "Refrigerante 2L", quantity: 1, unit: "UN", unitPrice: 12, price: 12, optionsPrice: 0, totalPrice: 12 },
  ],
  total: { subTotal: 36, deliveryFee: 7, benefits: 0, additionalFees: 0, orderAmount: 43 },
  payments: { prepaid: 43, pending: 0, methods: [{ value: 43, type: "ONLINE", method: "CREDIT", card: { brand: "VISA" }, prepaid: true }] },
  delivery: { deliveredBy: "MERCHANT", pickupCode: "1234", observations: "Portão azul",
    deliveryAddress: { streetName: "Ramal Bujari", streetNumber: "100", neighborhood: "Bujari", city: "Bujari", postalCode: "00000000", complement: "Casa", reference: "Perto da praça", coordinates: { latitude: -9.8, longitude: -67.9 } } },
};

test("pedido pago no app, entrega da loja", () => {
  const p = lerPedidoIfood(base);
  assert.equal(p.tipo, "entrega");
  assert.equal(p.numero, "4821");
  assert.equal(p.linhas.length, 2);
  assert.deepEqual(p.linhas[0], { descricao: "Pizza Grande\n+ 2x Borda catupiry\nObs: Retirar cebola", qtd: 2, preco: 12, codigoPdv: "2331" });
  assert.equal(p.subtotal, 36);
  assert.equal(p.taxa, 7);
  assert.equal(p.total, 43);
  assert.equal(p.pagoOnline, 43);
  assert.equal(p.aCobrar, 0);
  assert.equal(p.formaPagamento, "iFood");
  assert.equal(p.partes, null);
  assert.equal(p.endereco.cep, "");
  assert.equal(p.endereco.bairro, "Bujari");
  assert.equal(p.resumo.entregaPor, "loja");
  assert.equal(p.resumo.codigoColeta, "1234");
  assert.equal(p.resumo.localizador, "61602667");
  assert.equal(p.resumo.pagamentos[0].bandeira, "VISA");
  assert.equal(p.resumo.obsEntrega, "Portão azul");
});

test("dinheiro na entrega com troco", () => {
  const p = lerPedidoIfood({ ...base, payments: { prepaid: 0, pending: 43, methods: [{ value: 43, type: "OFFLINE", method: "CASH", cash: { changeFor: 50 } }] } });
  assert.equal(p.formaPagamento, "Dinheiro");
  assert.equal(p.aCobrar, 43);
  assert.equal(p.pagoOnline, 0);
  assert.equal(p.trocoPara, 50);
});

test("cupom dividido entre iFood e loja vira desconto, com quem paga", () => {
  const p = lerPedidoIfood({
    ...base,
    benefits: [{ value: 10, target: "CART", sponsorshipValues: [{ name: "IFOOD", value: 4 }, { name: "MERCHANT", value: 6 }] }],
    total: { subTotal: 36, deliveryFee: 7, benefits: 10, additionalFees: 0, orderAmount: 33 },
    payments: { prepaid: 33, pending: 0, methods: [{ value: 33, type: "ONLINE", method: "PIX" }] },
  });
  assert.equal(p.desconto, 10);
  assert.equal(p.total, 33);
  assert.equal(p.descontoMotivo, "Cupom iFood (iFood paga R$ 4,00, loja paga R$ 6,00)");
  assert.deepEqual(p.resumo.cupons[0], { valor: 10, alvo: "CART", ifood: 4, loja: 6, outros: 0, descricao: null });
});

test("cupom de entrega grátis abate a taxa, não o pedido", () => {
  const p = lerPedidoIfood({
    ...base,
    benefits: [{ value: 7, target: "DELIVERY_FEE", sponsorshipValues: [{ name: "MERCHANT", value: 7 }] }],
    total: { subTotal: 36, deliveryFee: 7, benefits: 7, additionalFees: 0, orderAmount: 36 },
    payments: { prepaid: 36, pending: 0, methods: [{ value: 36, type: "ONLINE", method: "CREDIT" }] },
  });
  assert.equal(p.taxa, 0);
  assert.equal(p.desconto, 0);
  assert.equal(p.total, 36);
});

test("entrega do iFood: a taxa de entrega fica fora da conta da casa", () => {
  const p = lerPedidoIfood({ ...base, delivery: { ...base.delivery, deliveredBy: "IFOOD" } });
  assert.equal(p.taxa, 0);
  assert.equal(p.total, 36);
  assert.equal(p.pagoOnline, 36);
  assert.equal(p.resumo.entregaPor, "ifood");
  assert.equal(p.resumo.taxaEntregaIfood, 7);
});

test("retirada agendada", () => {
  const p = lerPedidoIfood({
    ...base, orderType: "TAKEOUT", orderTiming: "SCHEDULED", delivery: undefined,
    takeout: { mode: "DEFAULT", takeoutDateTime: "2026-12-10T22:00:00Z" },
    schedule: { deliveryDateTimeStart: "2026-12-10T22:00:00Z", deliveryDateTimeEnd: "2026-12-10T22:30:00Z" },
    total: { subTotal: 36, deliveryFee: 0, benefits: 0, additionalFees: 0, orderAmount: 36 },
    payments: { prepaid: 36, pending: 0, methods: [{ value: 36, type: "ONLINE", method: "CREDIT" }] },
  });
  assert.equal(p.tipo, "retirada");
  assert.equal(p.endereco, null);
  assert.equal(p.taxa, 0);
  assert.equal(p.agendadoPara, "2026-12-10T22:00:00Z");
  assert.equal(p.resumo.entregaPor, null);
});

test("preço que não fecha na divisão vira uma linha só com o total", () => {
  const p = lerPedidoIfood({ ...base, items: [{ name: "Combo", quantity: 3, unit: "UN", totalPrice: 10 }], total: { subTotal: 10, deliveryFee: 0 }, payments: { prepaid: 10, methods: [] } });
  assert.deepEqual(p.linhas[0], { descricao: "3x Combo", qtd: 1, preco: 10, codigoPdv: null });
  assert.equal(p.subtotal, 10);
});

test("etapa só anda pra frente; cancelado vale sempre, menos depois de entregue", () => {
  assert.equal(proximoStatus("pendente", "aceito"), "aceito");
  assert.equal(proximoStatus("pronto", "aceito"), null);
  assert.equal(proximoStatus("aceito", "aceito"), null);
  assert.equal(proximoStatus("saiu", "cancelado"), "cancelado");
  assert.equal(proximoStatus("entregue", "cancelado"), null);
  assert.equal(proximoStatus("cancelado", "entregue"), null);
  assert.equal(proximoStatus("pendente", "entregue"), "entregue");
});

test("o que falta avisar ao iFood, na ordem", () => {
  const propria = { tipo: "entrega", entregaPor: "loja" };
  assert.deepEqual(passosParaIfood(null, "aceito", propria), [{ etapa: "aceito", acao: "confirm" }]);
  // o motoboy saiu direto de "aceito": o iFood recebe preparo, pronto e saiu
  assert.deepEqual(passosParaIfood("aceito", "saiu", propria).map((p) => p.acao), ["startPreparation", "readyToPickup", "dispatch"]);
  // entrega do iFood e retirada nunca despacham
  assert.deepEqual(passosParaIfood("pronto", "saiu", { tipo: "entrega", entregaPor: "ifood" }), [{ etapa: "saiu", acao: null }]);
  assert.deepEqual(passosParaIfood("pronto", "entregue", { tipo: "retirada", entregaPor: null }).map((p) => p.acao), [null, null]);
  // voltou a etapa aqui (pronto -> em preparo): nada a avisar
  assert.deepEqual(passosParaIfood("pronto", "em_preparo", propria), []);
  assert.deepEqual(passosParaIfood("saiu", "pendente", propria), []);
});

test("agendado guarda a hora de começar o preparo; pra agora guarda a previsão do iFood", () => {
  const agora = lerPedidoIfood({ ...base, delivery: { ...base.delivery, deliveryDateTime: "2026-12-08T15:40:00Z" } });
  assert.equal(agora.previsao, "2026-12-08T15:40:00Z");
  assert.equal(agora.agendadoPara, null);
  assert.equal(agora.resumo.preparoAPartirDe, null);
  const marcado = lerPedidoIfood({ ...base, orderTiming: "SCHEDULED", preparationStartDateTime: "2026-12-10T21:20:00Z", schedule: { deliveryDateTimeStart: "2026-12-10T22:00:00Z", deliveryDateTimeEnd: "2026-12-10T22:30:00Z" } });
  assert.equal(marcado.agendadoPara, "2026-12-10T22:00:00Z");
  assert.equal(marcado.resumo.preparoAPartirDe, "2026-12-10T21:20:00Z");
});

test("retirada com taxa de serviço do iFood paga no balcão: a taxa vira linha e entra no total", () => {
  const p = lerPedidoIfood({
    ...base, orderType: "TAKEOUT", delivery: undefined, takeout: { mode: "DEFAULT" },
    total: { subTotal: 36, deliveryFee: 0, benefits: 0, additionalFees: 0.99, orderAmount: 36.99 },
    payments: { prepaid: 0, pending: 36.99, methods: [{ value: 36.99, type: "OFFLINE", method: "CASH" }] },
  });
  assert.equal(p.taxa, 0);
  assert.equal(p.linhas.at(-1).descricao, "Taxa de serviço do iFood");
  assert.equal(p.subtotal, 36.99);
  assert.equal(p.total, 36.99);
  assert.equal(p.aCobrar, 36.99);
  assert.equal(p.formaPagamento, "Dinheiro");
});

test("entrega com taxa de serviço do iFood: continua dentro da taxa", () => {
  const p = lerPedidoIfood({ ...base, total: { ...base.total, additionalFees: 0.99, orderAmount: 43.99 }, payments: { prepaid: 43.99, pending: 0, methods: [{ value: 43.99, type: "ONLINE", method: "PIX" }] } });
  assert.equal(p.linhas.length, 2);
  assert.equal(p.taxa, 7.99);
  assert.equal(p.total, 43.99);
  assert.equal(p.aCobrar, 0);
});

// ---------- código de entrega (entrega da casa) ----------

const daCasa = { origem: "ifood", ifood: { entregaPor: "loja" } };

test("código de entrega: só pedido do iFood que a casa entrega tem", () => {
  assert.equal(temCodigoEntrega(daCasa), true);
  assert.equal(pedeCodigoEntrega(daCasa), true);
  // Entregador do iFood, retirada (entregaPor vazio), pedido do app da casa e pedido sem resumo: como sempre foi.
  assert.equal(pedeCodigoEntrega({ origem: "ifood", ifood: { entregaPor: "ifood" } }), false);
  assert.equal(pedeCodigoEntrega({ origem: "ifood", ifood: { entregaPor: null } }), false);
  assert.equal(pedeCodigoEntrega({ origem: "app", ifood: null }), false);
  assert.equal(pedeCodigoEntrega({ origem: "app", ifood: { entregaPor: "loja" } }), false);
  assert.equal(pedeCodigoEntrega({ origem: "ifood", ifood: null }), false);
  assert.equal(pedeCodigoEntrega({}), false);
});

test("código de entrega: conferido não pede de novo; errado e sem código continuam pedindo", () => {
  const conferido = { origem: "ifood", ifood: { entregaPor: "loja", entrega: { conferidoEm: "2026-12-12T23:10:00Z", conferidoPor: "entregador" } } };
  assert.equal(pedeCodigoEntrega(conferido), false);
  assert.equal(temCodigoEntrega(conferido), true);
  assert.equal(pedeCodigoEntrega({ origem: "ifood", ifood: { entregaPor: "loja", entrega: { erradas: 2 } } }), true);
  assert.equal(pedeCodigoEntrega({ origem: "ifood", ifood: { entregaPor: "loja", entrega: { semCodigo: "cliente" } } }), true);
});

test("código de entrega: o que foi digitado vira só números (4 a 8)", () => {
  assert.equal(limparCodigoEntrega("9999"), "9999");
  assert.equal(limparCodigoEntrega(" 65 43-21 "), "654321");
  assert.equal(limparCodigoEntrega("0042"), "0042");
  assert.equal(limparCodigoEntrega("123"), null);
  assert.equal(limparCodigoEntrega("123456789"), null);
  assert.equal(limparCodigoEntrega("12a4"), null);
  assert.equal(limparCodigoEntrega(""), null);
  assert.equal(limparCodigoEntrega(null), null);
});

test("código de entrega: a resposta do iFood (o guia diz valid, a referência diz success)", () => {
  assert.equal(codigoConfere({ valid: true }), true);
  assert.equal(codigoConfere({ success: true }), true);
  assert.equal(codigoConfere({ valid: false }), false);
  assert.equal(codigoConfere({ success: false }), false);
  // Só um "não" escrito é recusa; o que não dá pra entender é null (quem chama
  // olha os avisos do iFood antes de acusar o código).
  assert.equal(codigoConfere({ valid: "true" }), true);
  assert.equal(codigoConfere({ isValid: true }), true);
  assert.equal(codigoConfere({ success: "false" }), false);
  assert.equal(codigoConfere({}), null);
  assert.equal(codigoConfere(null), null);
  assert.equal(codigoConfere(""), null);
  assert.equal(codigoConfere({ outra: 1 }), null);
});

test("código de entrega: sem código só depois de uma tentativa (código recusado ou iFood sem responder)", () => {
  const com = (entrega) => ({ origem: "ifood", ifood: { entregaPor: "loja", entrega } });
  assert.equal(tentouCodigoEntrega(daCasa), false);
  assert.equal(tentouCodigoEntrega(com({})), false);
  assert.equal(tentouCodigoEntrega(com({ erradas: 0, semResposta: 0 })), false);
  assert.equal(tentouCodigoEntrega(com({ erradas: 1 })), true);
  assert.equal(tentouCodigoEntrega(com({ semResposta: 1 })), true);
  assert.equal(tentouCodigoEntrega(com({ erradas: 2, semResposta: 1 })), true);
  assert.equal(tentouCodigoEntrega({ origem: "ifood", ifood: null }), false);
});
