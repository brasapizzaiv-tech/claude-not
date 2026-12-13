// Testes da atendente (IA) do WhatsApp em modo silencioso
// (src/lib/wpp-atendente.ts, migration 0358).
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  vezesPendentes, contaComoMensagem, textoDaMensagem, diasPorExtenso, montarConhecimento, montarConversa,
  instrucoesAtendente, lerRascunho, custoAtendente, resumoRascunhos, perguntaDaVez, respostasDaEquipe, ESQUEMA_ATENDENTE, ASSUNTOS,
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
  pizzas: { quando: "Sex, Sáb · 18:30–22:00", ligadas: true, tamanhos: [{ nome: "Grande", fatias: 8, maxSabores: 2, de: 70, ate: 95 }, { nome: "Broto", fatias: 4, maxSabores: 1, de: 40, ate: 40 }], sabores: ["Calabresa", "Marguerita"] },
  daCasa: "Rodízio de pizzas sexta e sábado à noite: R$ 69,90 por pessoa.",
};

test("o que a IA sabe: horários, taxa por área, cardápio, pizzas e o texto do dono", () => {
  const t = montarConhecimento(CASA);
  assert.match(t, /Link para pedir \(entrega e retirada no balcão\): https:\/\/exemplo\.com\/pedir/);
  assert.match(t, /- Almoço: seg a sáb, das 11:15 às 13:20 \(dá para agendar no mesmo dia a partir das 08:30\)/);
  assert.match(t, /- Noite: sex e sáb, das 18:30 às 22:00/);
  assert.match(t, /entrega em 50 min, retirada em 20 min/);
  assert.match(t, /Pedido mínimo: R\$ 25,00\./);
  assert.match(t, /Taxa de entrega por área: Centro R\$ 8,00; Bairro Longe R\$ 14,50\./);
  assert.match(t, /- Xis salada: R\$ 32,00 — Pão, bife e salada/);
  assert.match(t, /- Combo família: a partir de R\$ 99,90 \[combo: o preço muda com as escolhas; só Sex, Sáb · 18:00–22:00\]/);
  assert.doesNotMatch(t, /### Vazia/);
  assert.match(t, /### Pizzas \(só Sex, Sáb · 18:30–22:00\)/);
  assert.match(t, /- Grande \(8 fatias\), até 2 sabores: de R\$ 70,00 a R\$ 95,00, conforme o sabor/);
  assert.match(t, /- Broto \(4 fatias\), até 1 sabor: R\$ 40,00/);
  assert.match(t, /Sabores: Calabresa, Marguerita\./);
  assert.match(t, /Rodízio de pizzas sexta e sábado à noite: R\$ 69,90 por pessoa\./);
  assert.doesNotMatch(t, /DESLIGADOS/);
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
  assert.match(t, /Nome no WhatsApp: maria\n/);
  assert.doesNotMatch(t, /silva/);
  assert.match(t, /- Pedido nº 14 de 18:20; entrega; situação: saiu para entrega; previsão 19:10/);
  assert.match(t, /\[sex 11\/12 23:00\] Cliente: ontem pedi e veio certo/);
  assert.match(t, /\[18:50\] Loja \(mensagem automática do sistema, modelo "pedido_saiu"\)/);
  assert.match(t, /## Mensagens novas do cliente \(é a estas que você responde\)\n\[19:00\] Cliente: cadê meu pedido\?\n\[19:00\] Cliente: \[o cliente mandou uma foto\]/);
});

test("a conversa: sem pedido, sem nome, Pix esperando", () => {
  const [vez] = vezesPendentes([cli(min(0), "oi")], { depoisDe: 0, agora: min(3) });
  const t = montarConversa(vez, { nome: null, agora: min(3), situacao: "x", pedidos: [] });
  assert.match(t, /Nome no WhatsApp: \(sem nome\)/);
  assert.match(t, /Nenhum pedido deste telefone nos últimos 2 dias\./);
  assert.match(t, /\(nada nas últimas 24 horas\)/);
  const t2 = montarConversa(vez, { nome: "Ana", agora: min(3), situacao: "x", pedidos: [{ numero: null, status: "pendente", tipo: "retirada", em: min(-5), agendadoPara: min(60), previsaoEm: null, esperandoPix: true }] });
  assert.match(t2, /- Pedido de 18:55; retirada no balcão; situação: esperando o pagamento do Pix; agendado para 20:00/);
});

test("instruções levam o nome da casa e as três decisões", () => {
  const t = instrucoesAtendente("Brasa");
  assert.match(t, /atendente virtual do Brasa/);
  for (const a of ["\"responder\"", "\"chamar_pessoa\"", "\"nao_responder\"", "\"faltou\""]) assert.ok(t.includes(a), a);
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
  assert.deepEqual(r.geral, { total: 5, responderia: 3, chamaria: 1, quieta: 1, avaliadas: 3, boas: 2, pctBoas: 67 });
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
