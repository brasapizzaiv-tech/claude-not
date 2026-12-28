import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
registerHooks({ resolve: (s, c, n) => n(/^\.{1,2}\/[\w/-]+$/.test(s) ? `${s}.ts` : s, c) });
const t = await import("../src/lib/reservas-tela.ts");

const SAB = "2027-01-30", QUA = "2027-01-27", DOM = "2027-01-31";
const LIM = [{ turno: "Almoço", max_reservas: 30, max_pessoas: 120, grupo_grande: 12 }, { turno: "Rodízio", max_reservas: 3, max_pessoas: 95, grupo_grande: 12 }];
const o = (data, turno, pessoas) => ({ data, turno, pessoas });

test("faixa: começa hoje e anda de 15 em 15 com o dia escolhido dentro", () => {
  assert.equal(t.inicioDaFaixa("2027-01-01", "2027-01-01"), "2027-01-01");
  assert.equal(t.inicioDaFaixa("2027-01-01", "2027-01-15"), "2027-01-01");
  assert.equal(t.inicioDaFaixa("2027-01-01", "2027-01-16"), "2027-01-16");
  assert.equal(t.inicioDaFaixa("2027-01-01", "2026-12-31"), "2026-12-17");
});

test("lugares: a mesma conta do site, por pessoas e por número de reservas", () => {
  const c = t.contaDoTurno([o(SAB, "Rodízio", 60), o(SAB, "Almoço", 9), o(QUA, "Rodízio", 9)], LIM, SAB, "Rodízio");
  assert.deepEqual([c.pessoas, c.reservas, c.lotado], [60, 1, false]);
  assert.equal(t.cabeMais(c, 35), true);
  assert.equal(t.cabeMais(c, 36), false);
  // Três reservas pequenas também fecham o turno.
  const n = t.contaDoTurno([1, 2, 3].map((p) => o(SAB, "Rodízio", p)), LIM, SAB, "Rodízio");
  assert.equal(n.lotado, true);
  assert.equal(t.cabeMais(n, 1), false);
  // Turno sem limite gravado usa o padrão do site.
  assert.equal(t.limiteDo([], "Almoço").max_pessoas, 120);
});

test("fechado: equipe, feriado, domingo e rodízio fora do dia", () => {
  const b = [{ id: "1", data: SAB, turno: "Rodízio", motivo: "casamento" }, { id: "2", data: QUA, turno: "Dia todo", motivo: null }];
  assert.equal(t.porQueFechado(SAB, "Rodízio", b, {}).texto, "Fechado por vocês: casamento");
  assert.equal(t.porQueFechado(SAB, "Rodízio", b, {}).bloqueio.id, "1");
  assert.equal(t.porQueFechado(SAB, "Almoço", b, {}), null);
  assert.equal(t.porQueFechado(SAB, null, b, {}), null); // só um turno fechado não fecha o dia
  assert.equal(t.porQueFechado(QUA, null, b, {}).texto, "Fechado por vocês");
  assert.equal(t.porQueFechado(SAB, "Almoço", [], { [SAB]: "Férias" }).texto, "Fechado: Férias");
  assert.equal(t.porQueFechado(SAB, "Almoço", [], { [SAB]: "Férias" }).bloqueio, undefined);
  assert.equal(t.porQueFechado(DOM, "Almoço", [], {}).texto, "Domingo não abre");
  assert.equal(t.porQueFechado(QUA, "Rodízio", [], {}).texto, "Só na sexta e no sábado");
  assert.equal(t.porQueFechado(QUA, "Almoço", [], {}), null);
});

test("faixa de dias: cheio perto do limite, fechado, vazio", () => {
  const f = t.faixaDeDias(QUA, [o(SAB, "Rodízio", 91)], LIM, [], { "2027-01-28": "Feriado" });
  assert.equal(f.length, 15);
  assert.deepEqual([f[0].semana, f[0].numero, f[0].pessoas, f[0].cheio, f[0].fechado], ["Qua", 27, 0, false, false]);
  assert.equal(f[1].fechado, true);
  assert.deepEqual([f[3].pessoas, f[3].cheio], [91, true]);
  assert.equal(f[4].fechado, true); // domingo
});

test("ordem: almoço, depois rodízio, por hora de chegada; sem hora vai pro fim", () => {
  const r = (id, turno, chegada, criado_em = "") => ({ id, turno, chegada, criado_em });
  const l = [r("d", "Rodízio", null), r("c", "Rodízio", "19h30", "2"), r("b", "Rodízio", "19h30", "1"), r("a", "Almoço", "11h45")];
  assert.deepEqual(l.sort(t.porChegada).map((x) => x.id), ["a", "b", "c", "d"]);
});

test("textos da reserva", () => {
  assert.equal(t.quemVai({ pessoas: 25, adultos: 24, criancas: 1 }), "24 adultos e 1 criança");
  assert.equal(t.quemVai({ pessoas: 1, adultos: null, criancas: 0 }), "1 adulto");
  assert.equal(t.notaDaReserva({ ocasiao: "Aniversário", observacao: " Perto da parede " }), "Aniversário. Perto da parede");
  assert.equal(t.notaDaReserva({ ocasiao: "Só uma reserva", observacao: null }), "");
  assert.equal(t.situacaoDa({ status: "aguardando", chegou_em: null }).texto, "Esperando mesa");
  assert.equal(t.situacaoDa({ status: "confirmada", chegou_em: "x" }).texto, "Chegou");
  assert.equal(t.situacaoDa({ status: "cancelada", chegou_em: "x" }).texto, "Cancelada");
  assert.equal(t.origemTexto({ origem: "site", canal: "anuncio_meta" }), "Site, pelo anúncio do Instagram");
  assert.equal(t.origemTexto({ origem: "interno" }), "Contato direto");
  assert.equal(t.diaLongo(SAB), "Sábado, 30/01");
  assert.equal(t.haQuanto("2027-01-01T12:00:00Z", Date.parse("2027-01-01T15:10:00Z")), "há 3 h");
});

test("WhatsApp: texto do turno, com o geral de reserva, e o 55 uma vez só", () => {
  const r = { nome: "Davi", telefone: "(51) 90000-0000", data: SAB, turno: "Almoço", pessoas: 4 };
  const m = { msg_confirmacao: "geral {nome}", msg_confirmacao__almoco: "{nome}, {data}, {turno}, {pessoas}" };
  const u = new URL(t.linkWhats(r, "confirmacao", m));
  assert.equal(u.searchParams.get("phone"), "5551900000000");
  assert.equal(u.searchParams.get("text"), "Davi, 30/01/2027, Almoço, 4");
  assert.equal(new URL(t.linkWhats({ ...r, turno: "Rodízio", telefone: "5551900000000" }, "confirmacao", m)).searchParams.get("text"), "geral Davi");
  assert.equal(new URL(t.linkWhats({ ...r, telefone: "5551900000000" }, "confirmacao", m)).searchParams.get("phone"), "5551900000000");
  // DDD 55 (Santa Maria) também começa com 55 e precisa do código do país.
  assert.equal(new URL(t.linkWhats({ ...r, telefone: "55 90000-0000" }, "confirmacao", m)).searchParams.get("phone"), "5555900000000");
});
