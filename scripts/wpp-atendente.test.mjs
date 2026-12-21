// Testes da atendente (IA) do WhatsApp: modo silencioso (migration 0358) e
// resposta automática com correções do dono (0361). src/lib/wpp-atendente.ts.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  vezesPendentes, contaComoMensagem, textoDaMensagem, diasPorExtenso, montarConhecimento, montarConversa,
  instrucoesAtendente, juntarPorPreco, lerRascunho, custoAtendente, resumoRascunhos, perguntaDaVez, respostasDaEquipe, ESQUEMA_ATENDENTE, ASSUNTOS,
  decidirEnvio, montarCorrecoes, montarCardapioDoDia, lerAssuntosLiberados, lerModoIA, ASSUNTOS_SEGUROS, MAX_ENVIOS_DIA, MAX_CORRECOES,
  montarRefazer, MAX_EXPLICACAO, QUIETO_RESPONDE_MS, conversaEmAndamento, tirarCumprimentoRepetido, textosAutomaticos, comAutomaticas,
  avisoEquipeFora, recadoEquipe, garantirAvisoFechado, primeiroNome, quandoNoLink,
} from "../src/lib/wpp-atendente.ts";

// Sábado 13/12/2026, 19:00 em São Paulo = 22:00 UTC.
const BASE = Date.UTC(2026, 11, 12, 22, 0, 0);
const min = (n) => BASE + n * 60_000;
let seq = 0;
const cli = (em, texto, tipo = "text") => ({ id: `m${++seq}`, direcao: "entrada", texto, tipo, em });
const loja = (em, texto, modelo = null) => ({ id: `m${++seq}`, direcao: "saida", texto, tipo: null, em, modelo });

test("mensagens seguidas do cliente viram uma vez só, depois de 90 s de silêncio", () => {
  const msgs = [cli(min(0), "oi"), cli(min(0.5), "vocês entregam no centro?")];
  assert.equal(vezesPendentes(msgs, { depoisDe: 0, agora: min(1) }).length, 0, "ainda pode estar digitando");
  const v = vezesPendentes(msgs, { depoisDe: 0, agora: min(3) });
  assert.equal(v.length, 1);
  assert.deepEqual(v[0].mensagens.map((m) => m.texto), ["oi", "vocês entregam no centro?"]);
  assert.equal(v[0].ultima.texto, "vocês entregam no centro?");
  assert.equal(perguntaDaVez(v[0]), "oi\nvocês entregam no centro?");
});

test("resposta da loja fecha a vez na hora e a IA não vê o que veio depois", () => {
  const msgs = [cli(min(0), "qual o horário?"), loja(min(1), "abrimos 18:30"), cli(min(2), "e a taxa pro centro?")];
  const v = vezesPendentes(msgs, { depoisDe: 0, agora: min(2.2) });
  assert.equal(v.length, 1, "a segunda ainda está no tempo de digitar");
  assert.equal(v[0].mensagens[0].texto, "qual o horário?");
  assert.equal(v[0].contexto.length, 0, "a resposta da loja veio depois: fica de fora");
  const v2 = vezesPendentes(msgs, { depoisDe: 0, agora: min(5) });
  assert.equal(v2.length, 2);
  assert.deepEqual(v2[1].contexto.map((m) => m.texto), ["qual o horário?", "abrimos 18:30"]);
});

test("mais de 10 min sem escrever abre outra vez; o que já tem rascunho não volta", () => {
  const msgs = [cli(min(0), "oi"), cli(min(15), "tem rodízio hoje?")];
  const v = vezesPendentes(msgs, { depoisDe: 0, agora: min(20) });
  assert.deepEqual(v.map((x) => x.mensagens[0].texto), ["oi", "tem rodízio hoje?"]);
  const depois = vezesPendentes(msgs, { depoisDe: min(0), agora: min(20) });
  assert.deepEqual(depois.map((x) => x.mensagens[0].texto), ["tem rodízio hoje?"]);
  assert.equal(vezesPendentes(msgs, { depoisDe: min(15), agora: min(20) }).length, 0);
});

test("vez velha demais, reação e toque em botão de campanha não viram rascunho", () => {
  assert.equal(vezesPendentes([cli(min(0), "oi")], { depoisDe: 0, agora: min(7 * 60) }).length, 0, "passou de 6 h");
  assert.equal(vezesPendentes([cli(min(0), "👍", "reaction"), cli(min(0), "x", "revoke"), cli(min(0), "", "sticker")], { depoisDe: 0, agora: min(5) }).length, 0);
  assert.equal(vezesPendentes([cli(min(0), "Quero meu cupom", "button")], { depoisDe: 0, agora: min(5) }).length, 0);
  // Botão seguido de pergunta escrita: aí vale.
  assert.equal(vezesPendentes([cli(min(0), "Quero meu cupom", "button"), cli(min(1), "vale pra pizza?")], { depoisDe: 0, agora: min(5) }).length, 1);
  assert.equal(contaComoMensagem({ direcao: "entrada", tipo: "audio" }), true);
  assert.equal(contaComoMensagem({ direcao: "saida", tipo: "text" }), false);
});

test("foto e áudio chegam pra IA como aviso, não como texto", () => {
  assert.equal(textoDaMensagem({ texto: "[image]", tipo: "image" }), "[o cliente mandou uma foto]");
  assert.equal(textoDaMensagem({ texto: "[audio]", tipo: "audio" }), "[o cliente mandou um áudio]");
  assert.equal(textoDaMensagem({ texto: "  oi  ", tipo: "text" }), "oi");
  assert.equal(textoDaMensagem({ texto: "oi", tipo: null }), "oi");
});

test("dias por extenso", () => {
  assert.equal(diasPorExtenso([1, 2, 3, 4, 5, 6]), "seg a sáb");
  assert.equal(diasPorExtenso([5, 6]), "sex e sáb");
  assert.equal(diasPorExtenso([2, 4, 6]), "ter, qui e sáb");
  assert.equal(diasPorExtenso([0, 1, 2, 3, 4, 5, 6]), "todos os dias");
  assert.equal(diasPorExtenso([3]), "qua");
  assert.equal(diasPorExtenso([]), "nenhum dia");
});

const CASA = {
  nome: "Brasa", endereco: "Rua Exemplo, 100", link: "https://exemplo.com/pedir", deliveryLigado: true,
  turnos: [{ nome: "Almoço", dias: [1, 2, 3, 4, 5, 6], agendaAbre: "08:30", livreAbre: "11:15", livreFecha: "13:20" }, { nome: "Noite", dias: [5, 6], agendaAbre: "15:00", livreAbre: "18:30", livreFecha: "22:00" }],
  pedidoMinimo: 25, tempos: { entrega: 50, retirada: 20 }, cidades: ["Ivoti"],
  taxa: { modo: "area", areas: [{ nome: "Centro", valor: 8 }, { nome: "Bairro Longe", valor: 14.5 }] },
  aviso: null,
  cardapio: [
    { categoria: "Lanches", quando: null, itens: [{ nome: "Xis salada", preco: 32, descricao: "Pão, bife e salada", quando: null, combo: false }, { nome: "Combo família", preco: 99.9, descricao: null, quando: "Sex, Sáb · 18:00–22:00", combo: true }] },
    { categoria: "Vazia", quando: null, itens: [] },
  ],
  pizzas: { quando: "Sex, Sáb · 18:30–22:00", ligadas: true, tamanhos: [{ nome: "Grande", fatias: 8, maxSabores: 2, de: 70, ate: 95 }, { nome: "Broto", fatias: 4, maxSabores: 1, de: 40, ate: 40 }], sabores: [{ precos: [70, 40], nomes: ["Calabresa"] }, { precos: [95, null], nomes: ["Camarão"] }], bordas: [{ precos: [15, null], nomes: ["Borda de Catupiry"] }], emFalta: ["Marguerita"] },
  daCasa: "Rodízio de pizzas sexta e sábado à noite: R$ 69,90 por pessoa.",
};

test("o que a IA sabe: horários, taxa por área, cardápio, pizzas e o texto do dono", () => {
  const t = montarConhecimento(CASA);
  assert.match(t, /Link para pedir \(entrega e retirada no balcão\): https:\/\/exemplo\.com\/pedir/);
  assert.match(t, /- Almoço: seg a sáb, pedido agendado a partir das 08:30; pedido para agora das 11:15 às 13:20/);
  assert.match(t, /- Noite: sex e sáb, pedido agendado a partir das [\d:]+; pedido para agora das 18:30 às 22:00/);
  assert.match(t, /entrega em 50 min, retirada em 20 min/);
  assert.match(t, /Pedido mínimo: R\$ 25,00\./);
  assert.match(t, /Taxa de entrega por área: Centro R\$ 8,00; Bairro Longe R\$ 14,50\./);
  assert.match(t, /- Xis salada: R\$ 32,00 — Pão, bife e salada/);
  assert.match(t, /- Combo família: a partir de R\$ 99,90 \[combo: o preço muda com as escolhas; só Sex, Sáb · 18:00–22:00\]/);
  assert.doesNotMatch(t, /### Vazia/);
  assert.match(t, /### Pizzas \(só Sex, Sáb · 18:30–22:00\)/);
  assert.match(t, /- Grande \(8 fatias\), até 2 sabores: de R\$ 70,00 a R\$ 95,00, conforme o sabor/);
  assert.match(t, /- Broto \(4 fatias\), até 1 sabor: R\$ 40,00/);
  assert.match(t, /Sabores, com o preço da pizza em cada tamanho:/);
  assert.match(t, /Rodízio de pizzas sexta e sábado à noite: R\$ 69,90 por pessoa\./);
  assert.doesNotMatch(t, /DESLIGADOS/);
});

test("promoção da entrega: a IA lê onde, quando e se vale agora; nas instruções, conta logo", () => {
  const promo = { tipo: "gratis", valor: 0, areas: [{ nome: "Centro", valor: 8 }], minimo: null, dias: [1, 2, 3, 4, 5, 6], ini: "08:00", fim: "13:39", vale: true };
  const t = montarConhecimento({ ...CASA, promosEntrega: [promo] });
  assert.match(t, /Promoção da entrega: entrega GRÁTIS na área Centro \(taxa normal R\$ 8,00\), seg a sáb, para quem pede das 08:00 às 13:39\. VALE AGORA\./);
  assert.match(montarConhecimento({ ...CASA, promosEntrega: [{ ...promo, areas: null, minimo: 60, dias: null, ini: null, fim: null, vale: false }] }), /entrega GRÁTIS em todas as áreas, em pedido a partir de R\$ 60,00\. Agora não está valendo\./);
  assert.ok(!montarConhecimento(CASA).includes("Promoção da entrega"));
  for (const anotaPedido of [true, false]) assert.match(instrucoesAtendente("Brasa", { anotaPedido }), /conte a promoção logo/);
});

test("o que a IA sabe: taxa pela distância, link desligado e nada escrito pelo dono", () => {
  const t = montarConhecimento({ ...CASA, deliveryLigado: false, taxa: { modo: "distancia", base: 6, porKm: 1.5, raioKm: 8 }, daCasa: "  ", pizzas: null, aviso: "Hoje sem entrega no interior" });
  assert.match(t, /ATENÇÃO: os pedidos pelo link estão DESLIGADOS/);
  assert.match(t, /Taxa de entrega pela distância: R\$ 6,00 de base mais R\$ 1,50 por km, até 8 km da loja\./);
  assert.match(t, /Aviso da loja no link hoje: Hoje sem entrega no interior/);
  assert.match(t, /O dono ainda não escreveu nada aqui/);
  assert.doesNotMatch(t, /### Pizzas/);
});

test("a conversa: agora, primeiro nome, pedidos e as mensagens novas separadas do que veio antes", () => {
  const msgs = [cli(min(-20 * 60), "ontem pedi e veio certo"), loja(min(-10), "Brasa | 123", "pedido_saiu"), cli(min(0), "cadê meu pedido?"), cli(min(0.2), "", "image")];
  const [antes, vez] = vezesPendentes(msgs, { depoisDe: 0, agora: min(3), validadeMs: 48 * 3600_000 });
  assert.equal(antes.mensagens[0].texto, "ontem pedi e veio certo");
  const t = montarConversa(vez, {
    nome: "maria da silva", agora: min(3), situacao: "O link está aceitando pedidos para agora, até as 22:00.",
    pedidos: [{ numero: "nº 14", status: "saiu", tipo: "entrega", em: min(-40), agendadoPara: null, previsaoEm: min(10), esperandoPix: false }],
  });
  assert.match(t, /## Agora\nsábado, 12\/12, 19:03\. O link está aceitando pedidos para agora, até as 22:00\./);
  assert.match(t, /Nome no WhatsApp: Maria\n/);
  assert.doesNotMatch(t, /silva/);
  assert.match(t, /- Pedido nº 14 de 18:20; entrega; situação: saiu para entrega; previsão 19:10/);
  assert.match(t, /\[sex 11\/12 23:00\] Cliente: ontem pedi e veio certo/);
  assert.match(t, /\[18:50\] Loja \(mensagem automática do sistema, modelo "pedido_saiu"\)/);
  assert.match(t, /## Mensagens novas do cliente \(é a estas que você responde\)\n\[19:00\] Cliente: cadê meu pedido\?\n\[19:00\] Cliente: \[o cliente mandou uma foto\]/);
});

test("a conversa: sem pedido, sem nome, Pix esperando", () => {
  const [vez] = vezesPendentes([cli(min(0), "oi")], { depoisDe: 0, agora: min(3) });
  const t = montarConversa(vez, { nome: null, agora: min(3), situacao: "x", pedidos: [] });
  assert.match(t, /Nome no WhatsApp: \(sem nome/);
  assert.match(t, /Nenhum pedido deste telefone nos últimos 2 dias\./);
  assert.match(t, /\(nada nas últimas 24 horas\)/);
  const t2 = montarConversa(vez, { nome: "Ana", agora: min(3), situacao: "x", pedidos: [{ numero: null, status: "pendente", tipo: "retirada", em: min(-5), agendadoPara: min(60), previsaoEm: null, esperandoPix: true }] });
  assert.match(t2, /- Pedido de 18:55; retirada no balcão; situação: esperando o pagamento do Pix; agendado para 20:00/);
});

test("instruções levam o nome da casa e as três decisões", () => {
  const t = instrucoesAtendente("Brasa");
  assert.match(t, /atendente virtual do Brasa/);
  for (const a of ["\"responder\"", "\"chamar_pessoa\"", "\"nao_responder\"", "\"faltou\""]) assert.ok(t.includes(a), a);
  assert.match(t, /responda sobre esse produto/, "produto que não tem hoje: fala do produto, não só da hora do link");
  assert.deepEqual(ESQUEMA_ATENDENTE.properties.assunto.enum, ASSUNTOS.map((a) => a.chave));
});

test("lê a resposta da IA e recusa o que não dá pra usar", () => {
  assert.deepEqual(lerRascunho('{"assunto":"horario","acao":"responder","resposta":" Abrimos às 18:30 ","faltou":""}'), { assunto: "horario", acao: "responder", resposta: "Abrimos às 18:30", faltou: "" });
  // Responder sem texto vira "chamar uma pessoa".
  assert.equal(lerRascunho('{"assunto":"horario","acao":"responder","resposta":"  ","faltou":"x"}').acao, "chamar_pessoa");
  // Ficar quieta nunca leva texto.
  assert.equal(lerRascunho('{"assunto":"conversa","acao":"nao_responder","resposta":"de nada!","faltou":""}').resposta, "");
  // Assunto fora da lista cai em "outro"; ação fora da lista não serve.
  assert.equal(lerRascunho('{"assunto":"inventado","acao":"chamar_pessoa","resposta":"Já chamo alguém","faltou":""}').assunto, "outro");
  assert.equal(lerRascunho('{"assunto":"horario","acao":"enviar","resposta":"x","faltou":""}'), null);
  assert.equal(lerRascunho("não é json"), null);
  assert.equal(lerRascunho("null"), null);
});

test("custo: Haiku 5.5 com e sem o trecho guardado", () => {
  assert.equal(custoAtendente({ entrada: 1_000_000, saida: 0, cacheLeitura: 0, cacheEscrita: 0 }), 0.1);
  assert.equal(custoAtendente({ entrada: 0, saida: 1_000_000, cacheLeitura: 0, cacheEscrita: 0 }), 0.5);
  // 8 mil tokens lidos do que ficou guardado + 400 novos + 150 de resposta.
  assert.equal(custoAtendente({ entrada: 400, saida: 150, cacheLeitura: 8000, cacheEscrita: 0 }), 0.0002);
  assert.equal(custoAtendente({ entrada: 400, saida: 150, cacheLeitura: 0, cacheEscrita: 8000 }), 0.00112);
});

test("resumo da tela: por ação, por assunto e a nota do dono", () => {
  const r = resumoRascunhos([
    { assunto: "horario", acao: "responder", avaliacao: "boa", erro: null },
    { assunto: "horario", acao: "responder", avaliacao: "ruim", erro: null },
    { assunto: "horario", acao: "responder", avaliacao: null, erro: null },
    { assunto: "reserva", acao: "chamar_pessoa", avaliacao: "boa", erro: null },
    { assunto: null, acao: "nao_responder", avaliacao: null, erro: null },
    { assunto: null, acao: null, avaliacao: null, erro: "a IA parou" },
  ]);
  assert.deepEqual(r.geral, { total: 5, responderia: 3, chamaria: 1, quieta: 1, avaliadas: 3, boas: 2, corrigidas: 0, enviadas: 0, pctBoas: 67 });
  assert.equal(r.erros, 1);
  assert.deepEqual(r.porAssunto.map((a) => [a.chave, a.total, a.pctBoas]), [["horario", 3, 50], ["reserva", 1, 100], ["outro", 1, null]]);
  assert.equal(resumoRascunhos([]).geral.pctBoas, null);
});

test("o que a equipe respondeu: só até o cliente escrever de novo, sem os avisos automáticos", () => {
  const msgs = [
    cli(min(0), "tem rodízio hoje?"), loja(min(1), "Tem sim!"), loja(min(1.5), "x | y", "pedido_confirmado"), cli(min(1.6), "👍", "reaction"),
    loja(min(2), "A partir das 18:30"), cli(min(4), "e o valor?"), loja(min(5), "R$ 69,90"), loja(min(400), "tarde demais"),
  ];
  assert.deepEqual(respostasDaEquipe(msgs, min(0)).map((m) => m.texto), ["Tem sim!", "A partir das 18:30"]);
  assert.deepEqual(respostasDaEquipe(msgs, min(4)).map((m) => m.texto), ["R$ 69,90"]);
  assert.deepEqual(respostasDaEquipe([cli(min(0), "oi"), cli(min(20), "alguém?")], min(0)), []);
});

// ---------------------------------------------------------------- resposta automática (0361)

const celular = (em, texto) => ({ id: `m${++seq}`, direcao: "saida", texto, tipo: null, em, modelo: null, origem: "celular" });
const daIA = (em, texto, espera = false) => ({ id: `m${++seq}`, direcao: "saida", texto, tipo: null, em, modelo: null, origem: "ia", espera });
const rasc = (acao = "responder", assunto = "horario", resposta = "Abrimos às 18:30.") => ({ acao, assunto, resposta });
/** Monta a decisão para a última vez da conversa, olhando em `agora`. */
function decide(msgs, agora, extra = {}) {
  const vezes = vezesPendentes(msgs, { depoisDe: 0, agora });
  const vez = extra.vez ?? vezes[vezes.length - 1];
  return decidirEnvio({ rascunho: extra.rascunho ?? rasc(), vez, conversa: extra.conversa ?? msgs, agora, assuntos: extra.assuntos ?? ASSUNTOS_SEGUROS, avisaEspera: extra.avisaEspera ?? false });
}

test("modo e assuntos: o que não reconhece vira desligado; nunca mexeu = os seguros", () => {
  assert.equal(lerModoIA("responde"), "responde");
  assert.equal(lerModoIA("silencioso"), "silencioso");
  assert.equal(lerModoIA("qualquer"), "desligado");
  assert.equal(lerModoIA(null), "desligado");
  assert.deepEqual(lerAssuntosLiberados(null), ASSUNTOS_SEGUROS);
  assert.deepEqual(lerAssuntosLiberados([]), [], "lista vazia é escolha do dono: nenhum assunto");
  assert.deepEqual(lerAssuntosLiberados(["reserva", "inventado", "horario"]), ["horario", "reserva"], "só os que existem, na ordem da casa");
  for (const perigoso of ["reclamacao", "situacao_pedido", "reserva", "cupom", "nao_cliente", "outro"]) assert.ok(!ASSUNTOS_SEGUROS.includes(perigoso), perigoso);
});

test("a vez sabe se ainda está aberta (a loja não respondeu depois)", () => {
  const msgs = [cli(min(0), "qual o horário?"), loja(min(1), "abrimos 18:30"), cli(min(20), "e a taxa?")];
  const v = vezesPendentes(msgs, { depoisDe: 0, agora: min(23) });
  assert.deepEqual(v.map((x) => x.aberta), [false, true]);
});

test("envia: assunto liberado, mensagem recente, ninguém respondeu", () => {
  const d = decide([cli(min(0), "que horas abre hoje?")], min(2));
  assert.deepEqual(d, { enviar: true, texto: "Abrimos às 18:30.", espera: false });
});

test("não envia: ficar quieta, assunto não liberado, sem texto", () => {
  const msgs = [cli(min(0), "quero reservar pra 10")];
  assert.deepEqual(decide(msgs, min(2), { rascunho: rasc("nao_responder", "conversa", "") }), { enviar: false, motivo: "" });
  const d = decide(msgs, min(2), { rascunho: rasc("responder", "reserva", "Claro!") });
  assert.equal(d.enviar, false);
  assert.match(d.motivo, /Reserva/);
  assert.equal(decide(msgs, min(2), { rascunho: rasc("responder", "horario", "  ") }).enviar, false);
  assert.equal(decide(msgs, min(2), { rascunho: rasc("responder", "horario"), assuntos: [] }).enviar, false, "dono tirou todos os assuntos");
});

test("não envia: a loja já respondeu ou o cliente escreveu de novo enquanto ela pensava", () => {
  const msgs = [cli(min(0), "que horas abre?")];
  const vez = vezesPendentes(msgs, { depoisDe: 0, agora: min(2) })[0];
  const respondeu = decide(msgs, min(2.5), { vez, conversa: [...msgs, celular(min(2.2), "18:30!")] });
  assert.equal(respondeu.enviar, false);
  assert.match(respondeu.motivo, /já tinha respondido/);
  const sistema = decide(msgs, min(2.5), { vez, conversa: [...msgs, loja(min(2.2), "Pedido recebido", "pedido_recebido")] });
  assert.equal(sistema.enviar, false, "aviso automático do sistema também é a loja falando");
  const denovo = decide(msgs, min(2.5), { vez, conversa: [...msgs, cli(min(2.3), "e hoje tem rodízio?")] });
  assert.equal(denovo.enviar, false);
  assert.match(denovo.motivo, /escreveu de novo/);
  // Vez fechada por resposta da loja (rascunho só pra comparar): nunca envia.
  const fechada = [cli(min(0), "que horas abre?"), celular(min(1), "18:30"), cli(min(30), "ok")];
  const v = vezesPendentes(fechada, { depoisDe: 0, agora: min(33) });
  assert.equal(decide(fechada, min(33), { vez: v[0] }).enviar, false);
});

test("não envia mensagem velha: ligar o interruptor não responde o que ficou pra trás", () => {
  const msgs = [cli(min(0), "que horas abre?")];
  assert.equal(decide(msgs, min(19)).enviar, true);
  const d = decide(msgs, min(21));
  assert.equal(d.enviar, false);
  assert.match(d.motivo, /20 minutos/);
});

test("fica quieta quando alguém da equipe está na conversa (celular na última hora)", () => {
  const msgs = [cli(min(0), "oi"), celular(min(1), "oi! em que posso ajudar?"), cli(min(15), "que horas fecha?")];
  const d = decide(msgs, min(17));
  assert.equal(d.enviar, false);
  assert.match(d.motivo, /equipe/);
  // Passou mais de uma hora da última resposta da equipe: ela volta a responder.
  const depois = [cli(min(0), "oi"), celular(min(1), "oi!"), cli(min(70), "que horas fecha?")];
  assert.equal(decide(depois, min(72)).enviar, true);
  // Resposta da própria atendente e aviso automático não são "equipe".
  const soIA = [cli(min(0), "oi"), daIA(min(2), "Oi! Sou a atendente virtual."), loja(min(3), "Pedido recebido", "pedido_recebido"), cli(min(15), "que horas fecha?")];
  assert.equal(decide(soIA, min(17)).enviar, true);
});

test("limite por cliente: não passa de 8 respostas automáticas em 24 horas", () => {
  const msgs = [];
  for (let i = 0; i < MAX_ENVIOS_DIA; i++) msgs.push(cli(min(i * 30), `pergunta ${i}`), daIA(min(i * 30 + 2), `resposta ${i}`));
  const ultima = min(MAX_ENVIOS_DIA * 30);
  msgs.push(cli(ultima, "mais uma"));
  const d = decide(msgs, ultima + 2 * 60_000);
  assert.equal(d.enviar, false);
  assert.match(d.motivo, /8 vezes/);
});

test("assunto para a equipe: só avisa o cliente se o dono ligou, e uma vez só", () => {
  const msgs = [cli(min(0), "meu pedido veio errado")];
  const r = rasc("chamar_pessoa", "reclamacao", "Vou chamar alguém da equipe.");
  const quieta = decide(msgs, min(2), { rascunho: r });
  assert.equal(quieta.enviar, false);
  assert.match(quieta.motivo, /equipe/);
  // Ligado: avisa mesmo com o assunto fora da lista (o aviso não responde nada).
  assert.deepEqual(decide(msgs, min(2), { rascunho: r, avisaEspera: true }), { enviar: true, texto: "Vou chamar alguém da equipe.", espera: true });
  // Já avisou e ninguém da equipe respondeu ainda: não repete.
  const insistiu = [...msgs, daIA(min(2), "Vou chamar alguém da equipe.", true), cli(min(10), "alô??")];
  const d = decide(insistiu, min(12), { rascunho: r, avisaEspera: true });
  assert.equal(d.enviar, false);
  assert.match(d.motivo, /já tinha avisado/);
});

test("o que a equipe respondeu não inclui o que a própria atendente mandou", () => {
  const msgs = [cli(min(0), "que horas abre?"), daIA(min(2), "Abrimos às 18:30."), celular(min(4), "hoje tem rodízio também!")];
  assert.deepEqual(respostasDaEquipe(msgs, min(0)).map((m) => m.texto), ["hoje tem rodízio também!"]);
});

test("a conversa mostra pra IA o que foi ela e o que foi a equipe", () => {
  const msgs = [cli(min(0), "oi"), daIA(min(2), "Oi! Sou a atendente virtual."), celular(min(4), "posso ajudar?"), cli(min(20), "que horas fecha?")];
  const v = vezesPendentes(msgs, { depoisDe: min(4), agora: min(23) });
  const t = montarConversa(v[0], { nome: null, agora: min(23), situacao: "", pedidos: [] });
  assert.match(t, /Loja \(você, a atendente virtual\): Oi! Sou a atendente virtual\./);
  assert.match(t, /Loja \(pessoa da equipe, pelo celular\): posso ajudar\?/);
});

test("correções do dono viram exemplos, cortadas e no máximo doze", () => {
  assert.equal(montarCorrecoes([]), "");
  assert.equal(montarCorrecoes([{ pergunta: "oi", resposta: "olá", corrigida: "   " }]), "", "correção vazia não entra");
  const t = montarCorrecoes([{ pergunta: "tem desconto no dinheiro?", resposta: "Sim, 5%.", corrigida: "Sim, 5% no dinheiro, só no salão." }, { pergunta: "ok", resposta: null, corrigida: "De nada!" }]);
  assert.match(t, /## Correções do dono/);
  assert.match(t, /Cliente: tem desconto no dinheiro\?/);
  assert.match(t, /Você tinha respondido: Sim, 5%\./);
  assert.match(t, /O dono corrigiu para: Sim, 5% no dinheiro, só no salão\./);
  assert.match(t, /Você tinha respondido: \(nada\)/);
  const muitas = Array.from({ length: 30 }, (_, i) => ({ pergunta: `p${i}`, resposta: "r", corrigida: "c".repeat(2000) }));
  const longo = montarCorrecoes(muitas);
  assert.equal((longo.match(/### Exemplo/g) ?? []).length, MAX_CORRECOES);
  assert.ok(longo.length < MAX_CORRECOES * 2000, "cada exemplo é cortado");
});

test("resumo: corrigida conta como avaliada (não como boa) e as enviadas são contadas", () => {
  const r = resumoRascunhos([
    { assunto: "horario", acao: "responder", avaliacao: "boa", erro: null, envio: "enviada" },
    { assunto: "horario", acao: "responder", avaliacao: "corrigida", erro: null, envio: "enviada" },
    { assunto: "horario", acao: "responder", avaliacao: null, erro: null, envio: "falhou" },
    { assunto: "reserva", acao: "chamar_pessoa", avaliacao: "ruim", erro: null, envio: null },
  ]);
  assert.equal(r.geral.avaliadas, 3);
  assert.equal(r.geral.boas, 1);
  assert.equal(r.geral.corrigidas, 1);
  assert.equal(r.geral.pctBoas, 33);
  assert.equal(r.geral.enviadas, 2);
});

// ---------------------------------------------------------------- cardápio do dia

test("cardápio do dia: buffet e marmitas separados, com a regra de escolha de cada marmita", () => {
  assert.equal(montarCardapioDoDia(undefined), "");
  assert.equal(montarCardapioDoDia([]), "", "casa sem cardápio do dia não ganha o bloco");
  const t = montarCardapioDoDia([
    { rotulo: "Hoje, domingo 13/12", buffet: null, marmitas: [] },
    {
      rotulo: "Amanhã, segunda-feira 14/12",
      buffet: { carnes: ["Frango grelhado", "Bife acebolado"], acompanhamentos: ["Arroz branco", "Feijão"], especial: ["Pastel de doce de leite"] },
      marmitas: [
        { nome: "Marmita Tradicional", preco: 37, carnes: ["Frango grelhado", "Bife acebolado"], maxCarnes: 1, pratos: ["Arroz branco", "Feijão", "Massa penne"], minPratos: 1, maxPratos: 4, extras: ["Deseja Salada", "Adicionais"] },
        { nome: "Marmita do Dia", preco: null, carnes: ["Frango grelhado"], maxCarnes: 2, pratos: ["Arroz branco"], minPratos: 0, maxPratos: 4, extras: [] },
      ],
    },
  ]);
  assert.match(t, /cardápios DIFERENTES/);
  assert.match(t, /### Hoje, domingo 13\/12\nSem cardápio publicado/);
  assert.match(t, /### Amanhã, segunda-feira 14\/12\nBuffet do restaurante \(salão\):\n- Carnes: Frango grelhado, Bife acebolado\.\n- Acompanhamentos: Arroz branco, Feijão\.\n- Especial do dia: Pastel de doce de leite\./);
  assert.match(t, /Marmita Tradicional \(R\$ 37,00\):\n- Pratos quentes, o cliente escolhe de 1 a 4: Arroz branco, Feijão, Massa penne\.\n- Carne, o cliente escolhe 1: Frango grelhado, Bife acebolado\.\n- No link ainda dá para escolher: Deseja Salada, Adicionais\./);
  assert.match(t, /Marmita do Dia:\n- Pratos quentes, o cliente escolhe até 4: Arroz branco\.\n- Carne, o cliente escolhe até 2: Frango grelhado\./);
  // Entra no que a IA sabe, antes das regras escritas pelo dono.
  const tudo = montarConhecimento({ ...CASA, doDia: [{ rotulo: "Hoje, segunda-feira 14/12", buffet: { carnes: ["Frango"], acompanhamentos: [], especial: [] }, marmitas: [] }] });
  assert.ok(tudo.indexOf("## Cardápio do dia") > 0 && tudo.indexOf("## Cardápio do dia") < tudo.indexOf("## Regras e informações da casa"));
  assert.match(tudo, /Marmitas: nenhuma com pratos definidos/);
  assert.ok(!montarConhecimento(CASA).includes("## Cardápio do dia"));
});

test("instruções: cardápio do dia separa buffet de marmita e não inventa dia sem publicação", () => {
  const t = instrucoesAtendente("Brasa");
  assert.match(t, /buffet do restaurante e as marmitas têm cardápios diferentes/);
  assert.match(t, /sem cardápio publicado/);
  assert.match(t, /Marmita se pede pelo link/);
});

test("pedido já feito: a IA lê os itens, o total e como vai pagar", async () => {
  const { valoresDoPedido } = await import("../src/lib/wpp-atendente.ts");
  const v = valoresDoPedido({ itens: [{ descricao: "Marmita Tradicional\n- Arroz branco\n- Feijão\nObs: sem cebola\n» cozinha", qtd: 1, preco_unit: 27 }], taxa: 0, desconto: 0.63, forma: "Dinheiro", partes: null, trocoPara: null, pago: false });
  assert.deepEqual(v.itens, ["1x Marmita Tradicional (Arroz branco, Feijão) R$ 27,00"]);
  assert.equal(v.total, 26.37);
  assert.equal(v.pagamento, "Dinheiro, ainda não pago");
  const [vez] = vezesPendentes([cli(min(0), "quanto deu?")], { depoisDe: 0, agora: min(3) });
  const ped = { numero: "nº 14", status: "em_preparo", tipo: "entrega", em: min(-20), agendadoPara: null, previsaoEm: null, esperandoPix: false };
  const t = montarConversa(vez, { nome: "Ana", agora: min(3), situacao: "x", pedidos: [{ ...ped, valores: v }] });
  assert.match(t, /- Pedido nº 14 de 18:40; entrega; situação: em preparo\n {2}Itens: 1x Marmita Tradicional \(Arroz branco, Feijão\) R\$ 27,00\n {2}Total: R\$ 26,37 \(itens R\$ 27,00; entrega sem taxa; desconto R\$ 0,63\)\. Pagamento: Dinheiro, ainda não pago\./);
  // Sem os valores, a IA é avisada (e passa para a equipe).
  assert.match(montarConversa(vez, { nome: "Ana", agora: min(3), situacao: "x", pedidos: [ped] }), /itens e valor deste pedido não disponíveis aqui/);
  // Taxa, troco, duas formas, pago, item por kg e retirada.
  const v2 = valoresDoPedido({ itens: [{ descricao: "Coca 2L", qtd: 2, preco_unit: 14 }, { descricao: "Buffet a KG", qtd: 0.45, preco_unit: 80 }], taxa: 7, desconto: 0, forma: "Dinheiro", partes: null, trocoPara: 100, pago: false });
  assert.deepEqual(v2.itens, ["2x Coca 2L R$ 28,00", "0,45 kg Buffet a KG R$ 36,00"]);
  assert.equal(v2.total, 71);
  assert.equal(v2.pagamento, "Dinheiro, troco para R$ 100,00, ainda não pago");
  assert.match(montarConversa(vez, { nome: "Ana", agora: min(3), situacao: "x", pedidos: [{ ...ped, valores: v2 }] }), /Total: R\$ 71,00 \(itens R\$ 64,00; taxa de entrega R\$ 7,00\)\./);
  const v3 = valoresDoPedido({ itens: [{ descricao: "Pizza", qtd: 1, preco_unit: 60 }], taxa: null, desconto: null, forma: "Pix online", partes: [{ forma: "Pix online", valor: 40 }, { forma: "Juntos Sicredi", valor: 20 }], trocoPara: null, pago: true });
  assert.equal(v3.pagamento, "já está pago (Pix online R$ 40,00 + Juntos Sicredi R$ 20,00)");
  assert.match(montarConversa(vez, { nome: "Ana", agora: min(3), situacao: "x", pedidos: [{ ...ped, tipo: "retirada", valores: v3 }] }), /Total: R\$ 60,00 \(itens R\$ 60,00\)\. Pagamento: já está pago/);
  assert.equal(valoresDoPedido({ itens: [], taxa: 0, desconto: 0, forma: "Pix", partes: null, trocoPara: null, pago: false }), null);
  // As instruções mandam usar o bloco para o valor e deixam a mudança do pedido com a equipe.
  for (const anotaPedido of [false, true]) {
    const i = instrucoesAtendente("Casa", { anotaPedido });
    assert.match(i, /Pedido já feito \(situação, o que veio nele, quanto deu/);
    assert.match(i, /Mudar um pedido já feito .* é com a equipe/);
  }
});
test("refazer: o dono explica o que estava errado e a IA recebe a pergunta, a resposta antiga, a equipe e a explicação", () => {
  // Cliente escreveu na segunda 14/12/2026 às 11:32; o dono revê no mesmo dia às 12:10 (São Paulo).
  const em = Date.UTC(2026, 11, 14, 14, 32, 0);
  const agora = Date.UTC(2026, 11, 14, 15, 10, 0);
  const t = montarRefazer({
    pergunta: "Bom dia! Gostaria de saber os valores em sexta à noite, pizza", em, agora, situacao: "O link está aceitando pedidos para agora, até as 14:00.",
    resposta: "As pizzas são só na sexta e no sábado. Mini R$ 18 a R$ 25.", equipe: ["Olá, bom dia", "  ", "O rodízio acontece em sextas e sábados à noite."],
    explicacao: "Ele queria saber do rodízio, não da pizza para entrega.",
  });
  assert.match(t, /^## Agora\nsegunda, 14\/12, 12:10\. O link está aceitando pedidos para agora, até as 14:00\./);
  assert.match(t, /Isto NÃO é um cliente escrevendo agora/);
  assert.match(t, /Nada é enviado ao cliente/);
  assert.match(t, /### O cliente escreveu \(hoje às 11:32\)\nBom dia! Gostaria de saber os valores em sexta à noite, pizza/);
  assert.match(t, /### Você tinha respondido\nAs pizzas são só na sexta e no sábado\. Mini R\$ 18 a R\$ 25\./);
  assert.match(t, /### Depois disso, a equipe respondeu assim pelo celular\n.*\n- Olá, bom dia\n- O rodízio acontece em sextas e sábados à noite\.\n/);
  assert.equal((t.match(/^- /gm) ?? []).length, 2 + 4, "linha vazia da equipe não entra (2 da equipe + 4 de como escrever)");
  assert.match(t, /### O dono explicou\nEle queria saber do rodízio, não da pizza para entrega\./);
  assert.match(t, /Siga a explicação do dono: ela vale mais que a sua resposta anterior/);
  assert.match(t, /Não fale do dono, da correção nem desta revisão/);
  assert.match(t, /Devolva "acao": "responder"/);
  assert.ok(t.indexOf("### O dono explicou") > t.indexOf("### Você tinha respondido"), "a explicação vem depois da resposta antiga");

  // Outro dia, sem resposta antiga e sem equipe; explicação e pergunta compridas são aparadas.
  const outro = montarRefazer({ pergunta: "x".repeat(3000), em: Date.UTC(2026, 11, 12, 22, 5, 0), agora, situacao: "", resposta: null, equipe: [], explicacao: "y".repeat(900) });
  assert.match(outro, /### O cliente escreveu \(sábado, 12\/12, às 19:05\)/);
  assert.match(outro, /### Você tinha respondido\n\(nada\)/);
  assert.doesNotMatch(outro, /a equipe respondeu assim/);
  assert.ok(!outro.includes("x".repeat(1501)), "pergunta aparada");
  assert.ok(outro.includes("y".repeat(MAX_EXPLICACAO)) && !outro.includes("y".repeat(MAX_EXPLICACAO + 1)), "explicação aparada no limite");
  assert.equal(MAX_EXPLICACAO, 500);
  // Mais de 5 respostas da equipe: só as 5 primeiras.
  const muitas = montarRefazer({ pergunta: "oi", em, agora, situacao: "", resposta: "olá", equipe: ["a1", "a2", "a3", "a4", "a5", "a6"], explicacao: "faltou o horário" });
  assert.ok(muitas.includes("- a5") && !muitas.includes("- a6"));
});

test("correções do dono: a explicação vai junto no exemplo, quando existe", () => {
  const t = montarCorrecoes([
    { pergunta: "valores sexta à noite, pizza", resposta: "Mini R$ 18.", corrigida: "O rodízio é sexta e sábado à noite.", explicacao: "  Ele queria o rodízio, não a entrega.  " },
    { pergunta: "tem estacionamento?", resposta: "Não sei.", corrigida: "Tem, na frente.", explicacao: null },
    { pergunta: "abre domingo?", resposta: "Sim.", corrigida: "Domingo só almoço.", explicacao: "   " },
  ]);
  assert.match(t, /### Exemplo 1\nCliente: valores sexta à noite, pizza\nVocê tinha respondido: Mini R\$ 18\.\nO dono explicou o que estava errado: Ele queria o rodízio, não a entrega\.\nO dono corrigiu para: O rodízio é sexta e sábado à noite\./);
  assert.equal((t.match(/O dono explicou o que estava errado/g) ?? []).length, 1, "sem explicação (ou em branco) a linha não aparece");
  assert.match(t, /### Exemplo 2\nCliente: tem estacionamento\?\nVocê tinha respondido: Não sei\.\nO dono corrigiu para: Tem, na frente\./);
});

// ------------------------------------------------ seguir a conversa (16/12/2026)

const iaMsg = (em, texto) => ({ ...loja(em, texto), origem: "ia" });
const conversa1612 = () => [
  cli(min(0), "oi"), iaMsg(min(1), "Oi, Rafael! Aqui é a atendente virtual do Brasa. Como posso ajudar? 😊"), cli(min(2), "qual o valor do rodizio?"),
];

test("respondendo de verdade: 7 s de silêncio bastam, e mensagens seguidas vão juntas", () => {
  const msgs = [cli(min(0), "oi"), cli(min(0) + 4_000, "qual o valor do rodízio?")];
  const op = { depoisDe: 0, quietoMs: QUIETO_RESPONDE_MS };
  assert.equal(vezesPendentes(msgs, { ...op, agora: min(0) + 8_000 }).length, 0, "4 s depois da última: espera");
  const v = vezesPendentes(msgs, { ...op, agora: min(0) + 12_000 });
  assert.equal(v.length, 1);
  assert.equal(v[0].mensagens.length, 2);
});

test("conversa em andamento: a IA é avisada de que não recomeça", () => {
  const [vez] = vezesPendentes(conversa1612(), { depoisDe: min(0), agora: min(4) });
  assert.equal(conversaEmAndamento(vez), true);
  assert.match(montarConversa(vez, { nome: "Rafael", agora: min(4), situacao: "x", pedidos: [] }), /já está em andamento[\s\S]*## Mensagens novas/);
  const [primeira] = vezesPendentes([cli(min(0), "oi")], { depoisDe: 0, agora: min(4) });
  assert.equal(conversaEmAndamento(primeira), false);
  assert.doesNotMatch(montarConversa(primeira, { nome: "Rafael", agora: min(4), situacao: "x", pedidos: [] }), /em andamento/);
  // Aviso automático de pedido não é conversa; resposta de ontem também não.
  const [aviso] = vezesPendentes([loja(min(0), "saiu", "pedido_saiu"), cli(min(2), "oi")], { depoisDe: 0, agora: min(4) });
  assert.equal(conversaEmAndamento(aviso), false);
  const [ontem] = vezesPendentes([iaMsg(min(-10 * 60), "Oi!"), cli(min(0), "tem marmita?")], { depoisDe: 0, agora: min(4) });
  assert.equal(conversaEmAndamento(ontem), false);
});

test("tira o cumprimento repetido, e só ele", () => {
  const [vez] = vezesPendentes(conversa1612(), { depoisDe: min(0), agora: min(4) });
  const t = (r) => tirarCumprimentoRepetido(r, vez);
  assert.equal(t("Oi, Rafael! O rodízio tem duas opções."), "O rodízio tem duas opções.");
  assert.equal(t("Oi Rafael! 😊 O rodízio custa *R$ 89,90*."), "O rodízio custa *R$ 89,90*.");
  assert.equal(t("Olá, boa noite! Tudo bem? o rodízio é na sexta."), "O rodízio é na sexta.");
  assert.equal(t("Boa noite, Ana! Temos sim."), "Temos sim.");
  assert.equal(t("Oi, sim! Temos rodízio."), "Sim! Temos rodízio.");
  assert.equal(t("Oi, temos sim, na sexta."), "Temos sim, na sexta.");
  assert.equal(t("O rodízio é na sexta. Boa noite!"), "O rodízio é na sexta. Boa noite!");
  assert.equal(t("Oitenta e nove reais."), "Oitenta e nove reais.");
  assert.equal(t("Oi, Rafael!"), "Oi, Rafael!");
  assert.equal(t(""), "");
});

test("cumprimento fica na primeira resposta e quando o cliente cumprimenta", () => {
  const r = "Oi, Rafael! Como posso ajudar?";
  const [primeira] = vezesPendentes([cli(min(0), "qual o valor?")], { depoisDe: 0, agora: min(4) });
  assert.equal(tirarCumprimentoRepetido(r, primeira), r);
  const [denovo] = vezesPendentes([...conversa1612().slice(0, 2), cli(min(60), "Boa noite, tem pizza?")], { depoisDe: min(0), agora: min(64) });
  assert.equal(tirarCumprimentoRepetido(r, denovo), r);
});

test("pergunta que ficou sem resposta porque o cliente escreveu mais vai marcada", () => {
  const msgs = [...conversa1612(), cli(min(2.2), "e tem estacionamento?")];
  const [vez] = vezesPendentes(msgs, { depoisDe: min(2), agora: min(4) });
  const t = montarConversa(vez, { nome: "Rafael", agora: min(4), situacao: "x", pedidos: [] });
  assert.match(t, /Cliente: oi\n/);
  assert.match(t, /Cliente \(a loja ainda não respondeu\): qual o valor do rodizio\?/);
  assert.match(instrucoesAtendente("Brasa"), /a loja ainda não respondeu/);
});

// --------------------------------- saudação automática do celular (16/12/2026)

const SAUDACAO = "Olá! Aqui é a Brasa Restaurante e Pizzaria. Agora nossos pedidos de delivery e retirada são feitos pelo nosso app: www.exemplo.com.br/pedir";
const cel = (em, texto) => ({ ...loja(em, texto), origem: "celular" });
const seg = (n) => BASE + n * 1000;
const decideReal = (conversa, agora) => {
  const marcada = comAutomaticas(conversa, textosAutomaticos([conversa]));
  const vez = vezesPendentes(marcada, { depoisDe: 0, agora, quietoMs: QUIETO_RESPONDE_MS }).pop();
  return { vez, r: vez && decidirEnvio({ rascunho: { assunto: "horario", acao: "responder", resposta: "Abrimos às 11h." }, vez, conversa: marcada, agora, assuntos: ["horario"], avisaEspera: true }) };
};

test("o caso de 16/12: a saudação do celular não cala a atendente", () => {
  const { vez, r } = decideReal([cli(seg(0), "Boa noite"), cel(seg(5), SAUDACAO), cli(seg(8), "qual o horário amanhã?")], seg(20));
  assert.equal(vez.mensagens.length, 2, "as duas mensagens juntas");
  assert.equal(r.enviar, true);
  const t = montarConversa(vez, { nome: "Ana", agora: seg(20), situacao: "x", pedidos: [] });
  assert.match(t, /## Saudação automática[\s\S]*Aqui é a Brasa[\s\S]*## Mensagens novas/);
  assert.doesNotMatch(t, /já está em andamento/);
});

test("a saudação gravada antes da mensagem do cliente também é reconhecida", () => {
  const { r } = decideReal([cel(seg(0), SAUDACAO), cli(seg(2), "vocês abrem amanhã?")], seg(20));
  assert.equal(r.enviar, true);
});

test("gente da equipe continua mandando: curta, demorada ou no meio da conversa", () => {
  const curta = decideReal([cli(seg(0), "oi"), cel(seg(4), "Boa noite, tudo bem?"), cli(seg(8), "abrem amanhã?")], seg(20));
  assert.equal(curta.r.enviar, false);
  const demorada = decideReal([cli(seg(0), "oi"), cel(seg(60), SAUDACAO), cli(seg(70), "abrem amanhã?")], seg(90));
  assert.equal(demorada.r.enviar, false);
  const noMeio = decideReal([cli(seg(0), "oi"), cel(seg(60), "Oi!"), cli(seg(100), "me manda o rodízio"), cel(seg(103), SAUDACAO), cli(seg(110), "abrem amanhã?")], seg(130));
  assert.equal(noMeio.r.enviar, false);
});

test("o mesmo texto já reconhecido numa conversa vale nas outras, e não aparece como resposta da equipe", () => {
  const textos = textosAutomaticos([[cli(seg(0), "oi"), cel(seg(1), SAUDACAO)]]);
  const outra = comAutomaticas([cli(seg(0), "oi"), cel(seg(40), SAUDACAO), cel(seg(50), "Já te respondo")], textos);
  assert.deepEqual(outra.map((m) => m.origem ?? null), [null, "automatica", "celular"]);
  assert.deepEqual(respostasDaEquipe(outra, seg(0)).map((m) => m.texto), ["Já te respondo"]);
});

test("loja vazia: o bloco Agora diz que não há ninguém e quando a casa abre", () => {
  assert.equal(avisoEquipeFora(null, "amanhã às 11:00"), "");
  assert.match(avisoEquipeFora("encerrou", "amanhã às 11:00"), /já FECHOU por hoje e não há mais ninguém da equipe.*abre de novo amanhã;/);
  assert.match(avisoEquipeFora("dia_fechado", "segunda, 04/01, às 11:00"), /FECHADA o dia todo.*segunda, 04\/01;/);
  assert.match(avisoEquipeFora("nao_abriu", null), /ainda não chegou/);
  const t = instrucoesAtendente("Brasa");
  assert.match(t, /estamos fechados e que a equipe não está presente/);
  assert.match(t, /nunca escreva "alguém da equipe continua o atendimento"/);
});

test("assunto para a equipe com a loja vazia sempre diz que estamos fechados", () => {
  const r = (resposta, acao = "chamar_pessoa") => ({ assunto: "reserva", acao, resposta, faltou: "" });
  const prometeu = r("Certo! Alguém da equipe continua o atendimento por aqui 😊");
  assert.equal(garantirAvisoFechado(prometeu, false), prometeu, "com gente na loja fica como está");
  assert.match(garantirAvisoFechado(prometeu, true).resposta, /continua o atendimento por aqui 😊\n\nAgora estamos fechados e a equipe não está presente\./);
  const jaDisse = r("Hoje já estamos fechados e a equipe não está mais aqui. Assim que a gente voltar, amanhã, alguém te responde.");
  assert.equal(garantirAvisoFechado(jaDisse, true), jaDisse, "não repete");
  assert.match(garantirAvisoFechado(r("A sua mesa ainda não está confirmada, a equipe vai ver."), true).resposta, /estamos fechados/, "'não está confirmada' não é aviso de fechado");
  const comum = r("O rodízio é sexta e sábado.", "responder");
  assert.equal(garantirAvisoFechado(comum, true), comum, "resposta normal não ganha aviso");
  assert.match(recadoEquipe(false), /alguém da equipe continuar/); assert.match(recadoEquipe(true), /Assim que a gente voltar/);
});

test("dias fechados da agenda de Feriados entram no que a IA sabe", () => {
  const casa = { nome: "Brasa", endereco: null, link: "x", deliveryLigado: true, turnos: [], pedidoMinimo: 0, tempos: { entrega: 50, retirada: 30 }, cidades: [], taxa: { modo: "area", areas: [] }, aviso: null, cardapio: [], pizzas: null, daCasa: null };
  assert.match(montarConhecimento({ ...casa, diasFechados: ["2026-12-25", "2026-12-28"] }), /a casa NÃO abre \(feriado ou recesso\).*25\/12, 28\/12\./);
  assert.doesNotMatch(montarConhecimento(casa), /NÃO abre/);
});

// Auditoria de 17/12/2026: os erros pequenos vistos nas respostas de verdade.
test("auditoria: só chama pelo nome quando parece nome", () => {
  for (const [de, para] of [["estefane ✨", "Estefane"], ["MARIA SILVA", "Maria"], ["João Pedro", "João"], ["💖 Ana", "Ana"], ["Em", ""], ["M.", ""], ["", ""], [null, ""], ["💖", ""], ["Loja do Zé", ""], ["AnaPaula", "AnaPaula"], ["rafa123", ""], ["~Bia~", "Bia"]])
    assert.equal(primeiroNome(de), para, String(de));
});
test("auditoria: o cardápio de hoje para de ser oferecido depois do almoço", () => {
  const dia = { rotulo: "Hoje, quarta-feira 16/12", buffet: { carnes: ["Peixe assado"], acompanhamentos: [], especial: [] }, marmitas: [] };
  assert.doesNotMatch(montarCardapioDoDia([dia]), /JÁ TERMINOU/);
  assert.match(montarCardapioDoDia([{ ...dia, passou: true }]), /O almoço de hoje JÁ TERMINOU/);
});
test("auditoria: 'evento fechado' e 'voltar a falar' não contam como aviso de casa fechada", () => {
  const r = (resposta) => ({ assunto: "reserva", acao: "chamar_pessoa", resposta, faltou: "" });
  for (const t of ["Para evento fechado, alguém da equipe continua por aqui.", "A equipe vai voltar a falar com você.", "Certo! Alguém da equipe continua o atendimento por aqui para fazer a reserva 😊"])
    assert.match(garantirAvisoFechado(r(t), true).resposta, /Agora estamos fechados/, t);
  for (const t of ["Hoje já estamos fechados. Amanhã alguém te responde.", "A casa está fechada hoje.", "Quando a equipe voltar, na segunda, alguém te responde.", "A equipe não está mais aqui hoje.", "Já fechamos por hoje."])
    assert.equal(garantirAvisoFechado(r(t), true).resposta, t, t);
});
test("auditoria: as instruções cobrem os deslizes encontrados", () => {
  for (const anotaPedido of [false, true]) {
    const t = instrucoesAtendente("Brasa", { anotaPedido });
    assert.match(t, /nunca ofereça fazer isso \("quer que eu reserve\?"/);
    assert.match(t, /Nunca diga por conta própria que há ou que não há vaga/);
    assert.match(t, /conta a partir da hora em que o pedido foi feito, não da saída/);
    assert.match(t, /traz uma pergunta ou um pedido do cliente nunca é "nao_responder"/);
    assert.match(t, /a partir de quando dá para pedir AGENDANDO/);
    assert.match(t, /é só perguntar, use "conversa"/);
  }
});

test("auditoria: pizza 'todos os dias' no cadastro vira sexta e sábado, que é quando o link abre à noite", () => {
  const turnos = [
    { nome: "Almoço", dias: [1, 2, 3, 4, 5, 6], agendaAbre: "08:30", livreAbre: "11:00", livreFecha: "13:20" },
    { nome: "Noite", dias: [5, 6], agendaAbre: "15:00", livreAbre: "19:00", livreFecha: "22:30" },
  ];
  const t = (ini, fim) => [{ ini, fim }];
  assert.equal(quandoNoLink({ dias: [], turnos: t("14:00", "23:59") }, turnos), "no turno Noite, sex e sáb");
  assert.equal(quandoNoLink({ dias: [3, 4, 5, 6], turnos: t("14:00", "23:59") }, turnos), "no turno Noite, sex e sáb");
  assert.equal(quandoNoLink({ dias: [1, 2, 3, 4, 5, 6], turnos: t("00:00", "13:30") }, turnos), "no turno Almoço, seg a sáb");
  assert.equal(quandoNoLink({ dias: [6], turnos: t("00:00", "14:00") }, turnos), "no turno Almoço, sáb", "Premium");
  assert.equal(quandoNoLink({ dias: [5, 6] }, turnos), "no turno Almoço, sex e sáb e no turno Noite, sex e sáb");
  assert.equal(quandoNoLink(null, turnos), null);
  assert.equal(quandoNoLink({ dias: [0, 1, 2, 3, 4, 5, 6], turnos: t("00:00", "23:59") }, turnos), null, "sempre que o link abre");
  assert.equal(quandoNoLink({ dias: [5], turnos: t("22:00", "02:00") }, turnos), "no turno Noite, sex", "passa da meia-noite");
  assert.match(quandoNoLink({ dias: [0] }, turnos), /não dá para pedir/);
});

test("pergunta aberta sobre funcionamento: salão e entrega, sem hora que já passou", () => {
  for (const anotaPedido of [false, true]) {
    const t = instrucoesAtendente("Brasa", { anotaPedido });
    assert.match(t, /estão atendendo hoje\?.*responda as duas coisas.*rodízio/);
    assert.match(t, /Se a pessoa já disse o que quer .* responda só aquilo/);
    assert.match(t, /O que já abriu não se anuncia como se ainda fosse abrir/);
  }
});

// 18/12/2026: a equipe mandou o cardápio em PDF e a atendente ficou muda uma hora.
test("arquivo, curtida ou foto solta da equipe não cala a atendente; texto e áudio calam", () => {
  const agora = Date.parse("2026-12-18T21:17:30-03:00");
  const decidir = (texto) => decidirEnvio({
    rascunho: { assunto: "cardapio", acao: "responder", resposta: "Tem sim!" }, vez: { ateEm: agora - 20_000, aberta: true }, agora, assuntos: ["cardapio"], avisaEspera: true,
    conversa: [{ id: "1", direcao: "saida", texto, tipo: null, em: agora - 4 * 60_000, modelo: null, origem: "celular" }, { id: "2", direcao: "entrada", texto: "Tem coca ?", tipo: "text", em: agora - 20_000, modelo: null }],
  });
  for (const t of ["[document]", "[reaction]", "[image]", "[sticker]"]) assert.equal(decidir(t).enviar, true, t);
  for (const t of ["sim, temos cocacola", "[audio]"]) assert.equal(decidir(t).enviar, false, t);
});

test("preço de sabor e de borda por tamanho, e o que está em falta", () => {
  const t = montarConhecimento(CASA);
  assert.match(t, /- Grande R\$ 70,00 \| Broto R\$ 40,00: Calabresa\./);
  assert.match(t, /- Grande R\$ 95,00: Camarão\./);
  assert.match(t, /- Grande \+R\$ 15,00: Borda de Catupiry\./);
  assert.match(t, /Sabores em falta hoje \(não tem\): Marguerita\./);
  assert.deepEqual(juntarPorPreco([{ nome: "A", precos: [1, 2] }, { nome: "B", precos: [3, null] }, { nome: "C", precos: [1, 2] }, { nome: "D", precos: [null, null] }]), [{ precos: [1, 2], nomes: ["A", "C"] }, { precos: [3, null], nomes: ["B"] }]);
});
