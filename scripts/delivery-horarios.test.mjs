// Testes dos horários/agendamento do delivery (src/lib/delivery-horarios.ts).
// Rode: node --test scripts/delivery-horarios.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { HORARIOS_PADRAO, equipeFora, estadoDelivery, lembrarCarrinho, slotsAgendamento, lerConfigHorarios, hhmmDe, situacaoDosPedidos, textoAbertura, turnoAberto } from "../src/lib/delivery-horarios.ts";

const sp = (iso, hhmm) => Date.parse(`${iso}T${hhmm}:00-03:00`);
const cfg = HORARIOS_PADRAO;
// 2026-09-14 = segunda · 15 terça · 16 quarta · 18 sexta · 19 sábado · 20 domingo

test("segunda 12:00 → almoço livre, fecha 13:20", () => {
  const e = estadoDelivery(cfg, sp("2026-09-14", "12:00"));
  assert.equal(e.livre, true); assert.equal(e.turnoLivre.id, "almoco"); assert.equal(e.fechaEm, "13:20");
});
test("segunda 10:00 → fechado, agendamento do almoço já aberto, abre hoje às 11:15", () => {
  const e = estadoDelivery(cfg, sp("2026-09-14", "10:00"));
  assert.equal(e.livre, false); assert.equal(e.agendamentoAberto, true); assert.equal(e.proximaAbertura.texto, "hoje às 11:15");
});
test("segunda 08:00 → agendamento ainda fechado", () => {
  assert.equal(estadoDelivery(cfg, sp("2026-09-14", "08:00")).agendamentoAberto, false);
});
test("segunda 19:00 → sem noite na segunda; próxima abertura amanhã às 11:15", () => {
  const e = estadoDelivery(cfg, sp("2026-09-14", "19:00"));
  assert.equal(e.livre, false); assert.equal(e.proximaAbertura.texto, "amanhã às 11:15");
});
test("sexta 19:00 → noite livre (a noite é só sexta e sábado)", () => {
  const e = estadoDelivery(cfg, sp("2026-09-18", "19:00"));
  assert.equal(e.livre, true); assert.equal(e.turnoLivre.id, "noite"); assert.equal(e.fechaEm, "22:00");
});
test("quarta 22:00 → fechou (22:00 não entra); próxima amanhã às 11:15", () => {
  const e = estadoDelivery(cfg, sp("2026-09-16", "22:00"));
  assert.equal(e.livre, false); assert.equal(e.proximaAbertura.texto, "amanhã às 11:15");
});
test("domingo → fechado o dia todo; abre amanhã (segunda) às 11:15", () => {
  const e = estadoDelivery(cfg, sp("2026-09-20", "12:00"));
  assert.equal(e.livre, false); assert.equal(e.agendamentoAberto, false); assert.equal(e.proximaAbertura.texto, "amanhã às 11:15");
});
test("sábado 23:00 → próxima abertura segunda (pula domingo)", () => {
  assert.equal(estadoDelivery(cfg, sp("2026-09-19", "23:00")).proximaAbertura.texto, "segunda às 11:15");
});

test("slots: segunda 09:00 → almoço 11:15..13:20 de 15 em 15 (9 horários), nada de noite", () => {
  const s = slotsAgendamento(cfg, sp("2026-09-14", "09:00"));
  assert.deepEqual(s.map((x) => x.label), ["11:15", "11:30", "11:45", "12:00", "12:15", "12:30", "12:45", "13:00", "13:15"]);
  assert.ok(s.every((x) => x.turno === "Almoço"));
});
test("slots: respeita a antecedência de 30 min (segunda 12:00 → a partir de 12:30)", () => {
  const s = slotsAgendamento(cfg, sp("2026-09-14", "12:00"));
  assert.deepEqual(s.map((x) => x.label), ["12:30", "12:45", "13:00", "13:15"]);
});
test("slots: sexta 16:00 → só a noite (almoço já passou), 18:30..22:00", () => {
  const s = slotsAgendamento(cfg, sp("2026-09-18", "16:00"));
  assert.equal(s[0].label, "18:30"); assert.equal(s[s.length - 1].label, "22:00"); assert.equal(s.length, 15);
});
test("slots: quarta 14:00 → noite ainda não abriu o agendamento (15:00) → vazio", () => {
  assert.equal(slotsAgendamento(cfg, sp("2026-09-16", "14:00")).length, 0);
});
test("slot em ISO bate com o horário de SP", () => {
  const s = slotsAgendamento(cfg, sp("2026-09-14", "09:00"))[0];
  assert.equal(hhmmDe(Date.parse(s.iso)), "11:15");
});
test("config: jsonb vazio vira padrão; intervalo/mínimo respeitados", () => {
  assert.deepEqual(lerConfigHorarios(null), HORARIOS_PADRAO);
  const c = lerConfigHorarios({ horarios: { intervaloMin: 30, pedidoMinimo: 40, turnos: [{ id: "x", nome: "X", dias: [1], agendaAbre: "08:00", livreAbre: "10:00", livreFecha: "11:00" }] } });
  assert.equal(c.intervaloMin, 30); assert.equal(c.pedidoMinimo, 40); assert.equal(c.turnos.length, 1);
  assert.deepEqual(slotsAgendamento(c, sp("2026-09-14", "08:30")).map((x) => x.label), ["10:00", "10:30", "11:00"]);
});

// Dia marcado "Fechado" em Feriados (17/12/2026): 2026-12-25 cai numa sexta.
const FECHADOS = new Set(["2026-12-25", "2026-12-28", "2026-12-29", "2026-12-30", "2026-12-31", "2027-01-01", "2027-01-02"]);
test("feriado fechado: sexta 25/12 não aceita pedido nem agenda, e abre no sábado", () => {
  const t = sp("2026-12-25", "19:00");
  assert.equal(estadoDelivery(cfg, t).livre, true, "sem a lista, o dia da semana manda");
  const e = estadoDelivery(cfg, t, FECHADOS);
  assert.equal(e.livre, false); assert.equal(e.agendamentoAberto, false); assert.equal(e.fechadoHoje, true);
  assert.equal(e.proximaAbertura.texto, "amanhã às 11:15");
  assert.equal(slotsAgendamento(cfg, t, 0, FECHADOS).length, 0);
  assert.equal(estadoDelivery(cfg, sp("2026-12-24", "20:00"), FECHADOS).proximaAbertura.texto, "sábado às 11:15");
});
test("férias coletivas: a próxima abertura passa de uma semana e vai com a data", () => {
  assert.equal(estadoDelivery(cfg, sp("2026-12-26", "23:00"), FECHADOS).proximaAbertura.texto, "segunda, 04/01, às 11:15");
  assert.equal(estadoDelivery(cfg, sp("2026-12-30", "12:00"), FECHADOS).proximaAbertura.texto, "segunda às 11:15");
});
test("turno aberto: agendamento conta, fechado é null", () => {
  assert.equal(turnoAberto(cfg, sp("2026-09-14", "09:00")), "2026-09-14|almoco");
  assert.equal(turnoAberto(cfg, sp("2026-09-14", "13:10")), "2026-09-14|almoco");
  for (const h of ["07:00", "13:20", "20:00"]) assert.equal(turnoAberto(cfg, sp("2026-09-14", h)), null, h);
  assert.equal(turnoAberto(cfg, sp("2026-12-25", "12:00"), FECHADOS), null);
});
test("cupom do carrinho: só pra quem podia ter pedido e ainda pode", () => {
  const l = (dia, montou, agora, f) => lembrarCarrinho(cfg, sp(dia, montou), sp(dia, agora), f);
  assert.equal(l("2026-12-16", "19:55", "20:10"), false, "quarta à noite, casa fechada (o caso real)");
  assert.equal(l("2026-12-17", "07:24", "10:00"), false, "montou antes de abrir");
  assert.equal(l("2026-12-17", "12:30", "12:45"), true, "no meio do almoço");
  assert.equal(l("2026-12-17", "13:10", "13:25"), false, "o almoço fechou no caminho");
  assert.equal(l("2026-12-18", "13:10", "15:30"), false, "carrinho do almoço não vira cupom da noite");
  assert.equal(l("2026-12-18", "19:30", "19:45"), true, "sexta à noite");
  assert.equal(l("2026-12-25", "19:30", "19:45", FECHADOS), false, "feriado");
  assert.equal(l("2026-12-20", "12:00", "12:15"), false, "domingo");
});
test("equipe na loja: três horas antes de abrir até uma hora depois de fechar", () => {
  const e = (dia, h, f) => equipeFora(cfg, sp(dia, h), f);
  assert.equal(e("2026-12-16", "09:00"), null); assert.equal(e("2026-12-16", "12:00"), null); assert.equal(e("2026-12-16", "14:00"), null);
  assert.equal(e("2026-12-16", "21:12"), "encerrou", "quarta à noite");
  assert.equal(e("2026-12-16", "06:30"), "nao_abriu");
  assert.equal(e("2026-12-18", "15:00"), "intervalo"); assert.equal(e("2026-12-18", "17:00"), null); assert.equal(e("2026-12-18", "23:30"), "encerrou");
  assert.equal(e("2026-12-20", "12:00"), "dia_fechado", "domingo");
  assert.equal(e("2026-12-25", "12:00", FECHADOS), "dia_fechado", "Natal");
  assert.equal(equipeFora({ ...cfg, turnos: [] }, sp("2026-12-16", "21:12")), null, "sem horário cadastrado não inventa");
});

test("antes de o agendamento abrir: diz os dois horários (o caso das 8:16)", () => {
  const e = (dia, h, f) => estadoDelivery(cfg, sp(dia, h), f);
  const cedo = e("2026-12-17", "08:16");
  assert.equal(cedo.proximoAgendamento, "hoje às 08:30");
  assert.match(situacaoDosPedidos(cedo), /agendado .* abre hoje às 08:30; pedido para agora, sem horário marcado, abre hoje às 11:15/);
  assert.equal(textoAbertura(cedo), "dá pra agendar a partir de hoje às 08:30; sem agendar, a partir de hoje às 11:15");
  const aberto = e("2026-12-17", "09:00");
  assert.equal(aberto.proximoAgendamento, null);
  assert.match(situacaoDosPedidos(aberto), /JÁ PODE pedir pelo link neste momento, agendando.*só hoje às 11:15/);
  assert.equal(e("2026-12-18", "14:00").proximoAgendamento, "hoje às 15:00", "sexta à tarde: o agendamento da noite");
  assert.equal(e("2026-12-17", "20:00").proximoAgendamento, "amanhã às 08:30");
  assert.equal(e("2026-12-25", "10:00", FECHADOS).proximoAgendamento, "amanhã às 08:30", "pula o feriado");
  assert.match(situacaoDosPedidos(e("2026-12-17", "12:00")), /aceitando pedidos para agora, até as 13:20/);
  // Sexta 18/12, 20:42: ela disse "ou agendar a partir das 15h". O que já abriu não leva hora.
  for (const t of [situacaoDosPedidos(e("2026-12-18", "20:42")), situacaoDosPedidos(aberto)]) {
    assert.match(t, /já abriu: não diga ao cliente a hora/);
    assert.doesNotMatch(t, /15:00|08:30/);
  }
  assert.doesNotMatch(situacaoDosPedidos(cedo), /já abriu/);
});
