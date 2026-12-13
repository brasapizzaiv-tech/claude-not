// Testes da leitura do histórico antigo do WhatsApp (src/lib/wpp-historico.ts,
// migration 0359). Pacotes no formato da documentação da Meta lida em 13/12/2026.
import { test } from "node:test";
import assert from "node:assert/strict";
import { lerHistorico, textoHistorico, soMidia, estadoDepois, podePedirHistorico, ERRO_HISTORICO_RECUSADO } from "../src/lib/wpp-historico.ts";

const LOJA = "555100000000";
const pacote = (history, loja = LOJA) => ({ messaging_product: "whatsapp", metadata: { display_phone_number: loja, phone_number_id: "1" }, history });
const msg = (id, from, seg, extra = {}) => ({ from, id, timestamp: String(seg), type: "text", text: { body: `texto ${id}` }, history_context: { status: "read" }, ...extra });

test("separa o que o cliente escreveu do que a equipe respondeu", () => {
  const l = lerHistorico(pacote([{
    metadata: { phase: 1, chunk_order: 3, progress: 42 },
    threads: [
      { id: "5551999990001", context: { wa_id: "5551999990001" }, messages: [msg("a", "5551999990001", 1790000000), msg("b", LOJA, 1790000060, { history_context: { status: "delivered" } })] },
      { id: "5551988880002", messages: [msg("c", LOJA, 1790000100)] },
    ],
  }]));
  assert.deepEqual(l.mensagens.map((m) => [m.waId, m.telefone, m.direcao, m.situacao, m.fase]), [
    ["a", "5551999990001", "entrada", "read", 1], ["b", "5551999990001", "saida", "delivered", 1], ["c", "5551988880002", "saida", "read", 1],
  ]);
  assert.equal(l.mensagens[0].em, "2026-09-21T14:13:20.000Z");
  assert.equal(l.mensagens[0].texto, "texto a");
  assert.equal(l.progresso, 47, "fase 1 em 42% = 47% do todo");
  assert.equal(l.fim, false);
  assert.deepEqual(l.fases, [1]);
  assert.equal(l.recusado, false);
  assert.equal(l.puladas, 0);
});

test("vários pedaços no mesmo aviso: progresso é o maior e mensagem repetida entra uma vez", () => {
  const l = lerHistorico(pacote([
    { metadata: { phase: 0, chunk_order: 2, progress: 30 }, threads: [{ id: "5551999990001", messages: [msg("a", "5551999990001", 1790000000)] }] },
    { metadata: { phase: 0, chunk_order: 1, progress: 10 }, threads: [{ id: "5551999990001", messages: [msg("a", "5551999990001", 1790000000), msg("d", LOJA, 1790000500)] }] },
    { metadata: { phase: 2, chunk_order: 1, progress: 100 }, threads: [] },
  ]));
  assert.deepEqual(l.mensagens.map((m) => m.waId), ["a", "d"]);
  assert.equal(l.progresso, 100);
  assert.equal(l.fim, true);
  assert.deepEqual(l.fases, [0, 2]);
});

test("número da loja sem o 9, conversa sem telefone e mensagem quebrada", () => {
  // A loja aparece com 8 dígitos no fim iguais: é a loja.
  const l = lerHistorico(pacote([{ metadata: { phase: 0, chunk_order: 1, progress: 5 }, threads: [
    { id: "5551999990001", messages: [msg("a", "5551 0000-0000", 1790000000)] },
    // Sem id na conversa: o cliente é quem mandou; resposta da loja nessa conversa usa o user_id.
    { context: { user_id: "BR.123" }, messages: [msg("b", "5551977770003", 1790000000), msg("c", LOJA, 1790000010)] },
    { id: "5551999990001", messages: [{ from: LOJA, timestamp: "1790000000", type: "text" }, { from: LOJA, id: "e", type: "text" }, null] },
    // Sem telefone e sem user_id: resposta da loja não dá pra ligar a ninguém.
    { messages: [msg("f", LOJA, 1790000000)] },
  ] }], "5551900000000"));
  assert.deepEqual(l.mensagens.map((m) => [m.waId, m.telefone, m.direcao]), [["a", "5551999990001", "saida"], ["b", "5551977770003", "entrada"], ["c", "id:BR.123", "saida"]]);
  assert.equal(l.puladas, 4);
});

test("sem o número da loja no aviso: usa o do cadastro; sem nenhum, quem não é o cliente é a loja", () => {
  const hist = [{ metadata: { phase: 0, chunk_order: 1, progress: 1 }, threads: [{ id: "5551999990001", messages: [msg("a", "5551999990001", 1790000000), msg("b", LOJA, 1790000001)] }] }];
  const semMeta = { messaging_product: "whatsapp", history: hist };
  assert.deepEqual(lerHistorico(semMeta, "+55 51 0000-0000").mensagens.map((m) => m.direcao), ["entrada", "saida"]);
  assert.deepEqual(lerHistorico(semMeta, null).mensagens.map((m) => m.direcao), ["entrada", "saida"]);
});

test("o progresso é de cada fase: a fase 0 em 100% não é o fim (visto de verdade em 13/12/2026)", () => {
  const p = (fase, progresso) => lerHistorico(pacote([{ metadata: { phase: fase, chunk_order: 1, progress: progresso }, threads: [] }]));
  assert.deepEqual([p(0, 100).progresso, p(0, 100).fim], [33, false]);
  assert.deepEqual([p(1, 5).progresso, p(1, 94).progresso, p(1, 100).progresso, p(1, 100).fim], [35, 65, 67, false]);
  assert.deepEqual([p(2, 50).progresso, p(2, 100).progresso, p(2, 100).fim], [83, 100, true]);
  // Sem fase no pacote, o número vale pelo todo.
  const semFase = lerHistorico(pacote([{ metadata: { progress: 100 }, threads: [] }]));
  assert.deepEqual([semFase.progresso, semFase.fim], [100, true]);
  assert.equal(estadoDepois("pedido", { ...p(0, 100), mensagens: [{}] }), "recebendo");
  assert.equal(estadoDepois("recebendo", p(2, 100)), "completo");
});

test("a loja recusou compartilhar no celular", () => {
  const l = lerHistorico(pacote([{ errors: [{ code: ERRO_HISTORICO_RECUSADO, title: "History sync is turned off by the business from the WhatsApp Business App", message: "x", error_data: { details: "History sharing is turned off by the business" } }] }]));
  assert.equal(l.recusado, true);
  assert.equal(l.mensagens.length, 0);
  assert.match(l.erros[0], /^2593109: History sync is turned off/);
  const outro = lerHistorico(pacote([{ errors: [{ code: 131000, message: "Something went wrong" }] }]));
  assert.equal(outro.recusado, false);
  assert.deepEqual(outro.erros, ["131000: Something went wrong"]);
});

test("lixo não derruba a leitura", () => {
  for (const v of [null, undefined, "x", 5, [], {}, { history: "x" }, { history: [null, 3, { threads: "x" }, { threads: [null, { messages: "x" }] }] }]) {
    const l = lerHistorico(v);
    assert.equal(l.mensagens.length, 0);
    assert.equal(l.progresso, null);
  }
});

test("texto da mensagem: texto, botão, legenda da foto e o resto vira [tipo]", () => {
  assert.equal(textoHistorico({ type: "text", text: { body: "oi" } }), "oi");
  assert.equal(textoHistorico({ type: "button", button: { text: "Quero meu cupom" } }), "Quero meu cupom");
  assert.equal(textoHistorico({ type: "interactive", interactive: { button_reply: { title: "Sim" } } }), "Sim");
  assert.equal(textoHistorico({ type: "image", image: { caption: "o cardápio de hoje" } }), "o cardápio de hoje");
  assert.equal(textoHistorico({ type: "audio", audio: {} }), "[audio]");
  assert.equal(textoHistorico({ type: "edit", edit: { original_message_id: "x", message: { type: "text", text: { body: "texto corrigido" } } } }), "texto corrigido");
  assert.equal(textoHistorico({ type: "errors", errors: [{ code: 131051, title: "Message type unknown" }] }), "[errors]");
  assert.equal(textoHistorico({ type: "media_placeholder" }), "[media_placeholder]");
  assert.equal(textoHistorico({}), "[desconhecido]");
  assert.equal(textoHistorico({ type: "text", text: { body: "x".repeat(5000) } }).length, 4000);
});

test("aviso só de arquivos de mídia não é conversa", () => {
  assert.equal(soMidia({ messaging_product: "whatsapp", message_echoes: [{ id: "a", type: "image" }] }), true);
  assert.equal(soMidia({ messaging_product: "whatsapp", messages: [{ id: "a", type: "audio" }] }), true);
  assert.equal(soMidia(pacote([{ metadata: { phase: 0 }, threads: [] }])), false);
  assert.equal(soMidia({}), false);
});

test("em que pé fica o pedido depois de cada aviso", () => {
  const base = { progresso: null, fim: false, recusado: false, mensagens: [], erros: [] };
  assert.equal(estadoDepois("pedido", { ...base, progresso: 10, mensagens: [{}] }), "recebendo");
  assert.equal(estadoDepois("recebendo", { ...base, progresso: 100, fim: true }), "completo");
  assert.equal(estadoDepois("recebendo", { ...base, progresso: 33 }), "recebendo");
  assert.equal(estadoDepois("completo", { ...base, progresso: 40, mensagens: [{}] }), "completo", "pedaço atrasado não volta atrás");
  assert.equal(estadoDepois("pedido", { ...base, recusado: true, erros: ["x"] }), "recusado");
  assert.equal(estadoDepois("pedido", { ...base, erros: ["131000: x"] }), "erro");
  assert.equal(estadoDepois("pedido", base), "pedido");
  assert.equal(estadoDepois(null, base), null);
});

test("só dá pra pedir nas 24 h depois de conectar, e uma vez", () => {
  const agora = Date.UTC(2026, 11, 13, 18, 0, 0);
  const ha = (h) => new Date(agora - h * 3600_000).toISOString();
  assert.equal(podePedirHistorico(ha(1), null, agora), true);
  assert.equal(podePedirHistorico(ha(23.9), null, agora), true);
  assert.equal(podePedirHistorico(ha(24.1), null, agora), false);
  assert.equal(podePedirHistorico(ha(1), "pedido", agora), false);
  assert.equal(podePedirHistorico(ha(1), "completo", agora), false);
  assert.equal(podePedirHistorico(ha(1), "recusado", agora), false);
  assert.equal(podePedirHistorico(ha(1), "erro", agora), true, "a Meta recusou o pedido: pode tentar de novo");
  assert.equal(podePedirHistorico(null, null, agora), false);
});
