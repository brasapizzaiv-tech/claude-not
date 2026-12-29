import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
registerHooks({ resolve: (s, c, n) => n(/^\.{1,2}\/[\w/-]+$/.test(s) ? `${s}.ts` : s, c) });
const T = await import("../src/lib/campanhas-tela.ts");
const limpo = (x) => x.replace(/\u00a0/g, " ");

test("para quem, dias e horários", () => {
  assert.equal(T.publicoEmTexto({ tipo: "inativos", dias: 30 }), "Quem não compra há mais de 30 dias");
  assert.equal(T.publicoEmTexto({ tipo: "frequentes", min: 5 }), "Quem já comprou 5 vezes ou mais");
  assert.equal(T.publicoEmTexto(null), "Todos os clientes com WhatsApp");
  assert.equal(T.diasEmTexto([1, 2, 3, 4, 5, 6]), "seg a sáb");
  assert.equal(T.diasEmTexto([0, 6, 5]), "sex a dom", "domingo fecha a semana");
  assert.equal(T.diasEmTexto([3, 1]), "seg e qua");
  assert.equal(T.diasEmTexto([1, 3, 5]), "seg, qua e sex");
  assert.equal(T.diasEmTexto([0, 1, 2, 3, 4, 5, 6]), "todos os dias");
  assert.equal(T.faixaDeHora("10:00:00", "19:30"), "10h às 19h30");
  assert.equal(T.quando("2026-12-18T13:02:00Z"), "18/12, 10h02");
  assert.equal(T.quando("2026-12-18T03:00:00Z"), "18/12, 0h");
});

test("etiqueta do envio", () => {
  assert.equal(limpo(T.situacaoDoEnvio({ status: "lida", erro: null }, 84).nome), "Comprou R$ 84,00");
  assert.equal(T.situacaoDoEnvio({ status: "lida", erro: null }, null).nome, "Leu");
  assert.equal(T.situacaoDoEnvio({ status: "falha", erro: "x" }, null).tom, "urgente");
  assert.equal(T.situacaoDoEnvio({ status: "pulada", erro: "Guardada: passou do teto da campanha" }, null).nome, "Ficou fora do limite");
  assert.equal(T.situacaoDoEnvio({ status: "pulada", erro: null }, null).nome, "Não enviada");
});

test("previsão de quantas saem, em quantos dias e quanto custa", () => {
  assert.deepEqual(T.previsao(412, null, 250, 0.36), { saem: 412, dias: 2, custo: 148.32 });
  assert.deepEqual(T.previsao(412, 100, 250, null), { saem: 100, dias: 1, custo: null });
  assert.equal(T.previsao(null, 100, 250, 1), null);
});

test("o que falta em cada passo da campanha nova", () => {
  const r = { nome: "Sexta", tipo: "todos", dias: "", min: "", modelo: "m", pedeImagem: false, imagemUrl: null, cupomFaltando: false, horasLembrete: null, diasSemana: [5], horaIni: "10:00", horaFim: "19:00", teto: "" };
  for (const p of [0, 1, 2, 3]) assert.equal(T.faltaNoPasso(p, r), null);
  assert.match(T.faltaNoPasso(0, { ...r, nome: " " }), /nome/);
  assert.match(T.faltaNoPasso(0, { ...r, tipo: "inativos" }), /dias/);
  assert.match(T.faltaNoPasso(0, { ...r, tipo: "frequentes", min: "0" }), /compras/);
  assert.match(T.faltaNoPasso(1, { ...r, modelo: "" }), /modelo/);
  assert.match(T.faltaNoPasso(1, { ...r, pedeImagem: true }), /imagem/);
  assert.match(T.faltaNoPasso(1, { ...r, cupomFaltando: true }), /cupom/);
  assert.match(T.faltaNoPasso(1, { ...r, horasLembrete: "24" }), /23 horas/);
  assert.match(T.faltaNoPasso(2, { ...r, diasSemana: [] }), /dia da semana/);
  assert.match(T.faltaNoPasso(2, { ...r, teto: "0" }), /limite/);
});
