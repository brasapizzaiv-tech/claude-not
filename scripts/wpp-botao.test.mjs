// Testes da campanha com botão de resposta (src/lib/wpp-botao.ts, migration 0357).
import { test } from "node:test";
import assert from "node:assert/strict";
import { textoDoBotao, usaCupomSemCupom, cupomValendo, horaDoLembrete, horasLembrete, limparBotao, sugestaoResposta, sugestaoLembrete, RESPOSTA_CUPOM_ENCERRADO } from "../src/lib/wpp-botao.ts";

const link = "https://exemplo.com/pedir?c=1&cupom=VOLTA";
const h = (n) => new Date(Date.UTC(2026, 11, 12, 20) + n * 3600000).toISOString();
const agora = (n) => Date.parse(h(n));

test("troca nome (só o primeiro, com maiúscula), cupom e link", () => {
  assert.equal(textoDoBotao("Oi {nome}! Cupom *{cupom}*\n{link}", { nome: "maria DA silva", cupom: "VOLTA", link }), `Oi Maria! Cupom *VOLTA*\n${link}`);
});

test("sem nome no cadastro não sobra vírgula nem espaço", () => {
  assert.equal(textoDoBotao("Oi {nome}! Peça: {link}", { nome: null, cupom: null, link }), `Oi! Peça: ${link}`);
  assert.equal(textoDoBotao("Oi, {nome}, tudo bem?", { nome: "  ", cupom: null, link }), "Oi, tudo bem?");
});

test("as sugestões da tela saem inteiras, com e sem cupom", () => {
  for (const comCupom of [true, false]) {
    for (const s of [sugestaoResposta(comCupom), sugestaoLembrete(comCupom), RESPOSTA_CUPOM_ENCERRADO]) {
      const t = textoDoBotao(s, { nome: "Ana", cupom: "VOLTA", link });
      assert.ok(!/[{}]/.test(t), t);
      assert.ok(t.includes(link));
    }
    assert.equal(usaCupomSemCupom(sugestaoResposta(comCupom), comCupom ? "VOLTA" : null), false);
  }
});

test("avisa quando o texto pede cupom e a campanha não tem", () => {
  assert.equal(usaCupomSemCupom("use {cupom}", null), true);
  assert.equal(usaCupomSemCupom("use {CUPOM}", ""), true);
  assert.equal(usaCupomSemCupom("use {cupom}", "VOLTA"), false);
  assert.equal(usaCupomSemCupom("sem nada", null), false);
});

test("cupom valendo: ativo, dentro da validade e com uso sobrando", () => {
  const c = { ativo: true, validade: "2026-12-13", max_usos: 10, usos: 9 };
  assert.equal(cupomValendo(c, "2026-12-13"), true); // vale até o fim do dia da validade
  assert.equal(cupomValendo(c, "2026-12-14"), false);
  assert.equal(cupomValendo({ ...c, usos: 10 }, "2026-12-13"), false);
  assert.equal(cupomValendo({ ...c, ativo: false }, "2026-12-13"), false);
  assert.equal(cupomValendo({ ativo: true, validade: null, max_usos: null, usos: 500 }, "2030-01-01"), true);
  assert.equal(cupomValendo(null, "2026-12-13"), false);
});

test("lembrete: cedo antes das horas, na hora depois, nunca com a janela fechada", () => {
  const base = { tocouEm: h(0), ultimaMensagemEm: null, horas: 20 };
  assert.equal(horaDoLembrete({ ...base, agora: agora(19.9) }), "cedo");
  assert.equal(horaDoLembrete({ ...base, agora: agora(20) }), "agora");
  assert.equal(horaDoLembrete({ ...base, agora: agora(23.4) }), "agora");
  assert.equal(horaDoLembrete({ ...base, agora: agora(23.5) }), "fechou");
  assert.equal(horaDoLembrete({ ...base, agora: agora(30) }), "fechou");
});

test("lembrete: mensagem do cliente depois do toque estica a janela", () => {
  const base = { tocouEm: h(0), ultimaMensagemEm: h(10), horas: 20 };
  assert.equal(horaDoLembrete({ ...base, agora: agora(25) }), "agora");
  assert.equal(horaDoLembrete({ ...base, agora: agora(33.5) }), "fechou");
  // mensagem ANTES do toque não encurta nada
  assert.equal(horaDoLembrete({ tocouEm: h(0), ultimaMensagemEm: h(-30), horas: 20, agora: agora(21) }), "agora");
});

test("horas do lembrete: de 1 a 23, senão 20", () => {
  assert.equal(horasLembrete("3"), 3);
  assert.equal(horasLembrete(23), 23);
  assert.equal(horasLembrete(24), 20);
  assert.equal(horasLembrete(0), 20);
  assert.equal(horasLembrete("abc"), 20);
});

test("botão: uma linha, até 25 letras", () => {
  assert.equal(limparBotao("  Quero   meu\ncupom "), "Quero meu cupom");
  assert.equal(limparBotao("x".repeat(40)).length, 25);
  assert.equal(limparBotao(null), "");
});

test("botão de sair da lista não é botão de resposta", async () => {
  const { pedeSair, botoesDeResposta } = await import("../src/lib/wpp-botao.ts");
  assert.equal(pedeSair("Parar promoções"), true);
  assert.equal(pedeSair(" SAIR. "), true);
  assert.equal(pedeSair("Quero meu cupom"), false);
  assert.deepEqual(botoesDeResposta(["Quero meu cupom", "Parar promoções", " "]), ["Quero meu cupom"]);
  assert.deepEqual(botoesDeResposta(null), []);
});
