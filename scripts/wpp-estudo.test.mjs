// Testes do estudo das conversas antigas do WhatsApp (src/lib/wpp-estudo.ts, migration 0360).
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  textosDeTransmissao, montarTrocas, mascarar, textoDaTroca, prepararEstudo, lerProposta, montarPedidoDoResumo, custoEstudo,
  instrucoesLeitura, instrucoesResumo, chaveTexto, JANELA_RESPOSTA_MS, semMeioEmoji,
} from "../src/lib/wpp-estudo.ts";
import { montarConhecimento } from "../src/lib/wpp-atendente.ts";

const H = 3600_000, MIN = 60_000;
const T0 = Date.UTC(2026, 10, 14, 22, 0, 0); // 14/11/2026 19:00 em São Paulo
const cli = (fone, min, texto, tipo = "text") => ({ telefone: fone, direcao: "entrada", tipo, texto, em: T0 + min * MIN });
const loja = (fone, min, texto, tipo = "text") => ({ telefone: fone, direcao: "saida", tipo, texto, em: T0 + min * MIN });
const CARDAPIO = "Bom dia! Cardápio de hoje: arroz, feijão, bife acebolado, massa ao sugo e salada. Peça pelo link.";

test("troca = o cliente escreve e a loja responde; várias mensagens seguidas viram uma só", () => {
  const t = montarTrocas([
    cli("A", 0, "Oi"), cli("A", 1, "tem  rodízio hoje?"), loja("A", 3, "Oi! Tem sim"), loja("A", 4, "Das 18:30 às 22:00"),
    cli("A", 6, "quero reservar"), loja("A", 8, "Pra quantas pessoas?"),
  ]);
  assert.equal(t.length, 2);
  assert.deepEqual([t[0].cliente, t[0].loja, t[0].antes], ["Oi\ntem rodízio hoje?", "Oi! Tem sim\nDas 18:30 às 22:00", null]);
  assert.deepEqual([t[1].cliente, t[1].loja, t[1].antes], ["quero reservar", "Pra quantas pessoas?", "Das 18:30 às 22:00"]);
  assert.equal(t[0].em, T0);
});

test("o que a loja manda sem o cliente ter escrito não é resposta, mas dá sentido ao 'sim' seguinte", () => {
  const t = montarTrocas([loja("A", 0, "Oi, seu pedido saiu pra entrega. Chegou tudo certo?"), cli("A", 20, "sim, obrigado"), loja("A", 21, "Que bom! Bom apetite")]);
  assert.equal(t.length, 1);
  assert.equal(t[0].antes, "Oi, seu pedido saiu pra entrega. Chegou tudo certo?");
  // Só mensagem da loja, ou pergunta sem resposta: nenhuma troca.
  assert.equal(montarTrocas([loja("B", 0, "Promoção hoje"), loja("B", 5, "Aproveite")]).length, 0);
  assert.equal(montarTrocas([cli("C", 0, "alguém aí?")]).length, 0);
});

test("resposta só vale até 12 h depois; depois disso a loja puxou outro assunto", () => {
  const dentro = montarTrocas([cli("A", 0, "tem buffet amanhã?"), loja("A", 11 * 60, "Tem sim, das 11:30 às 14:00")]);
  assert.equal(dentro.length, 1);
  const fora = montarTrocas([cli("A", 0, "tem buffet amanhã?"), loja("A", 13 * 60, "Bom dia! Hoje tem feijoada")]);
  assert.equal(fora.length, 0);
  // Respondeu na hora e voltou a escrever no dia seguinte: a troca fica só com a resposta.
  const volta = montarTrocas([cli("A", 0, "tem buffet?"), loja("A", 2, "Tem sim"), loja("A", 30 * 60, "Bom dia! Hoje tem feijoada"), cli("A", 30 * 60 + 5, "quero"), loja("A", 30 * 60 + 6, "Anotado")]);
  assert.deepEqual(volta.map((x) => [x.cliente, x.loja, x.antes]), [["tem buffet?", "Tem sim", null], ["quero", "Anotado", "Bom dia! Hoje tem feijoada"]]);
  assert.equal(JANELA_RESPOSTA_MS, 12 * H);
});

test("mídia vira uma linha, mensagem que a Meta não entrega é ignorada, resposta só com foto não conta", () => {
  const t = montarTrocas([
    cli("A", 0, "[media_placeholder]", "media_placeholder"), cli("A", 1, "[media_placeholder]", "media_placeholder"), cli("A", 2, "[errors]", "errors"),
    loja("A", 3, "[errors]", "errors"), loja("A", 4, "Recebi o comprovante, obrigada!"),
  ]);
  assert.deepEqual([t[0].cliente, t[0].loja], ["[foto, áudio ou arquivo]", "Recebi o comprovante, obrigada!"]);
  assert.equal(montarTrocas([cli("B", 0, "manda o cardápio"), loja("B", 1, "[media_placeholder]", "media_placeholder")]).length, 0);
});

test("lista de transmissão sai; resposta padrão (o mesmo texto depois de uma pergunta) fica e conta os usos", () => {
  const msgs = [];
  // O cardápio do dia foi pra 6 pessoas sem ninguém ter perguntado; uma delas tinha escrito 1 h antes.
  for (const f of ["A", "B", "C", "D", "E", "F"]) msgs.push(loja(f, 0, CARDAPIO));
  msgs.push(cli("G", -60, "vocês abrem hoje?"), loja("G", -58, "Abrimos sim!"), loja("G", 0, CARDAPIO));
  // A resposta padrão do rodízio foi usada 5 vezes, sempre depois de pergunta.
  const PADRAO = "Nosso rodízio de pizzas é sexta e sábado, a partir das 18:30. Quer que eu reserve uma mesa?";
  for (const f of ["H", "I", "J", "K", "L"]) msgs.push(cli(f, 10, "como funciona o rodízio?"), loja(f, 12, PADRAO));
  const tr = textosDeTransmissao(msgs);
  assert.deepEqual([...tr], [chaveTexto(CARDAPIO)]);
  const trocas = montarTrocas(msgs, tr);
  assert.equal(trocas.length, 6);
  assert.ok(trocas.every((t) => !t.loja.includes("Cardápio de hoje")));
  assert.deepEqual(trocas.filter((t) => t.loja === PADRAO).map((t) => t.usos), [5, 5, 5, 5, 5]);
  assert.match(textoDaTroca(trocas.find((t) => t.loja === PADRAO), 1), /a loja respondeu exatamente isto em 5 conversas/);
  // Texto curto repetido ("Bom dia!") nunca é tratado como transmissão.
  assert.equal(textosDeTransmissao(["A", "B", "C", "D", "E", "F"].map((f) => loja(f, 0, "Bom dia!"))).size, 0);
});

test("esconde telefone, documento, e-mail e chave; deixa preço, hora e data", () => {
  assert.equal(mascarar("me liga no (51) 99999-1234 ou 51 3563 1234"), "me liga no [telefone] ou [telefone]");
  assert.equal(mascarar("+55 51 99999 1234 / 5551999991234 / 99999-1234"), "[telefone] / [telefone] / [telefone]");
  assert.equal(mascarar("CPF 123.456.789-09 e CNPJ 12.345.678/0001-90"), "CPF [documento] e CNPJ [documento]");
  assert.equal(mascarar("manda pra fulano.silva+pix@exemplo.com.br"), "manda pra [e-mail]");
  assert.equal(mascarar("chave 123e4567-e89b-12d3-a456-426614174000"), "chave [chave]");
  assert.equal(mascarar("código 00020126580014brgov 12345678901234567890"), "código 00020126580014brgov [número]");
  const fica = "Rodízio R$ 59,90 por pessoa, sexta 13/12/2026 das 18:30 às 22:00, mesa pra 12, pizzas de 35, 40 e 45 cm, pedido 1234, R$ 1.250,00";
  assert.equal(mascarar(fica), fica);
});

test("o texto da troca corta o que é comprido e mostra o dia da semana", () => {
  const t = { telefone: "5551999991234", em: T0, antes: "x".repeat(300), cliente: "c".repeat(900), loja: "l".repeat(900), usos: 1 };
  const s = textoDaTroca(t, 7);
  assert.match(s, /^### Troca 7 — sáb\. 14\/11\/2026 19:00\n/);
  assert.ok(!s.includes("5551999991234"), "o telefone da conversa nunca aparece");
  const [, antes, cliente, resposta] = s.split("\n");
  assert.deepEqual([antes.length, cliente.length, resposta.length], ["Loja, antes: ".length + 161, "Cliente: ".length + 401, "Loja: ".length + 651]);
});

test("a amostra: mais recentes de cada conversa, no máximo 2 respostas iguais, mesma conta toda vez", () => {
  const msgs = [];
  // Uma conversa com 10 trocas diferentes.
  for (let i = 0; i < 10; i++) msgs.push(cli("A", i * 100, `pergunta ${i}`), loja("A", i * 100 + 1, `resposta número ${i} da conversa A`));
  // 8 conversas com a mesma resposta.
  for (let i = 0; i < 8; i++) msgs.push(cli(`B${i}`, 2000 + i, "qual o horário?"), loja(`B${i}`, 2100 + i, "Abrimos de segunda a sábado, das 11:30 às 14:00."));
  const p = prepararEstudo(msgs);
  assert.equal(p.trocasNoTotal, 18);
  assert.equal(p.trocas, 4 + 2);
  assert.equal(p.conversas, 3);
  assert.equal(p.lotes.length, 1);
  assert.ok(p.lotes[0].includes("Loja: resposta número 9 da conversa A") && !p.lotes[0].includes("Loja: resposta número 5 da conversa A"));
  assert.match(p.lotes[0], /### Troca 1 — /);
  assert.match(p.lotes[0], /a loja respondeu exatamente isto em 8 conversas/);
  assert.deepEqual(prepararEstudo([...msgs].reverse()).lotes, p.lotes, "a ordem de chegada não muda a amostra");
  assert.deepEqual([p.de, p.ate], [T0 + 600 * MIN, T0 + 2007 * MIN]);
});

test("amostra grande demais é espalhada pelo período e dividida em partes", () => {
  const msgs = [];
  for (let i = 0; i < 400; i++) msgs.push(cli(`F${i}`, i * 60, `pergunta ${i} ${"a".repeat(80)}`), loja(`F${i}`, i * 60 + 2, `resposta ${i} ${"b".repeat(300)}`));
  const p = prepararEstudo(msgs, { letrasPorLote: 5000, maxLotes: 4 });
  assert.equal(p.trocasNoTotal, 400);
  assert.ok(p.trocas < 60 && p.trocas > 30, `amostra de ${p.trocas}`);
  assert.equal(p.lotes.length, 4);
  assert.ok(p.lotes.every((l) => l.length <= 5600), p.lotes.map((l) => l.length).join(","));
  // Pega do começo, do meio e do fim do período.
  const nums = [...p.lotes.join("\n").matchAll(/Cliente: pergunta (\d+) /g)].map((m) => Number(m[1]));
  assert.ok(nums[0] < 20 && nums[nums.length - 1] > 380 && nums.some((n) => n > 180 && n < 220));
  assert.equal(prepararEstudo([]).lotes.length, 0);
});

test("a resposta final da IA: texto e lista do que conferir", () => {
  const jeito = "Jeito de falar:\nCumprimente com \"Oi, tudo bem?\" e responda curto. ".repeat(3);
  const p = lerProposta(JSON.stringify({ jeito, conferir: ["  Rodízio a R$ 59,90,   visto em 10/2026. Ainda é esse valor? ", "", 5, "Buffet fecha às 14:00?"] }));
  assert.equal(p.jeito, jeito.trim());
  assert.deepEqual(p.conferir, ["Rodízio a R$ 59,90, visto em 10/2026. Ainda é esse valor?", "Buffet fecha às 14:00?"]);
  assert.equal(lerProposta("não é json"), null);
  assert.equal(lerProposta(JSON.stringify({ jeito: "curto", conferir: [] })), null);
  assert.equal(lerProposta(JSON.stringify({ conferir: [] })), null);
  assert.equal(lerProposta(JSON.stringify({ jeito: "x".repeat(20000), conferir: Array.from({ length: 40 }, (_, i) => `item ${i}`) })).jeito.length, 12000);
  assert.equal(lerProposta(JSON.stringify({ jeito: "x".repeat(200), conferir: Array.from({ length: 40 }, (_, i) => `item ${i}`) })).conferir.length, 25);
});

test("o pedido do resumo junta as partes na ordem; custo; instruções", () => {
  const s = montarPedidoDoResumo([{ lote: 1, notas: "notas B" }, { lote: 0, notas: " notas A " }], { trocas: 120, conversas: 80, de: T0, ate: T0 + 40 * 24 * H });
  assert.match(s, /^Foram lidas 120 trocas de 80 conversas de 11\/2026 a 12\/2026, em 2 partes\./);
  assert.ok(s.indexOf("# Anotações da parte 1\n\nnotas A") < s.indexOf("# Anotações da parte 2\n\nnotas B"));
  assert.equal(custoEstudo({ entrada: 1_000_000, saida: 100_000 }), 6);
  for (const t of [instrucoesLeitura("Brasa"), instrucoesResumo("Brasa")]) {
    assert.match(t, /Brasa/);
    assert.match(t, /Não escreva nome, telefone, endereço/);
  }
});

test("a atendente lê o jeito aprovado depois das regras do dono, e só quando existe", () => {
  const base = {
    nome: "Brasa", endereco: null, link: "https://exemplo/pedir", deliveryLigado: true, turnos: [], pedidoMinimo: 0, tempos: { entrega: 50, retirada: 25 },
    cidades: [], taxa: { modo: "area", areas: [] }, aviso: null, cardapio: [], pizzas: null, daCasa: "Rodízio: sexta e sábado.",
  };
  const sem = montarConhecimento(base);
  assert.ok(!sem.includes("Jeito da casa"));
  assert.equal(montarConhecimento({ ...base, jeito: "   " }), sem);
  const com = montarConhecimento({ ...base, jeito: "Cumprimente com \"Oi, tudo bem?\"." });
  assert.ok(com.startsWith(sem));
  assert.match(com, /## Jeito da casa[^\n]*\n[^\n]*vale o de cima\.\n\nCumprimente com "Oi, tudo bem\?"\.$/);
});

test("texto cortado no meio de um emoji não deixa metade solta (a IA recusava o pedido inteiro)", () => {
  // O corte de 400 letras cai entre as duas metades do emoji.
  const cliente = "a".repeat(399) + "😀 e continua";
  const s = textoDaTroca({ telefone: "A", em: T0, antes: "b".repeat(159) + "🍕 mais", cliente, loja: "c".repeat(649) + "🙂 fim", usos: 1 }, 1);
  assert.ok(s.isWellFormed(), "sem metade de emoji");
  assert.doesNotThrow(() => JSON.parse(JSON.stringify({ t: s })));
  assert.ok(!/\\ud[89a-f]/i.test(JSON.stringify(s)));
  // Mesmo tamanho de antes (as partes da amostra não mudam de lugar) e emoji inteiro continua.
  assert.equal(semMeioEmoji("ab\uD83D").length, 3);
  assert.equal(semMeioEmoji("ab\uD83D"), "ab ");
  assert.equal(semMeioEmoji("\uDE00ab"), " ab");
  assert.equal(semMeioEmoji("oi 😀🍕 tudo bem?"), "oi 😀🍕 tudo bem?");
});
