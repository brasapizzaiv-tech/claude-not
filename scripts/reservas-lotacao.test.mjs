import test from "node:test";
import assert from "node:assert/strict";
import { turnosCheios, montarReservasCheias } from "../src/lib/reservas-lotacao.ts";
import { montarConhecimento, instrucoesAtendente } from "../src/lib/wpp-atendente.ts";

const LIM = [{ turno: "Almoço", max_reservas: 30, max_pessoas: 120 }, { turno: "Rodízio", max_reservas: 3, max_pessoas: 95 }];
const r = (data, turno, pessoas) => ({ data, turno, pessoas });

test("reservas: turno fechado sem motivo e turno no limite contam como lotado", () => {
  const c = turnosCheios(LIM, [{ data: "2026-12-19", turno: "Rodízio", motivo: null }, { data: "2026-12-19", turno: "Rodízio", motivo: "LOTADO" }],
    [r("2026-12-19", "Rodízio", 131), r("2027-01-08", "Rodízio", 95), r("2027-01-09", "Rodízio", 2), r("2027-01-09", "Rodízio", 2), r("2027-01-09", "Rodízio", 2), r("2027-01-15", "Rodízio", 40)]);
  assert.deepEqual(c.map((x) => [x.data, x.estado]), [["2026-12-19", "lotado"], ["2027-01-08", "lotado"], ["2027-01-09", "lotado"]]);
});

test("reservas: com motivo é fechado; sobrando pouco diz o maior grupo que cabe; dia todo vale pelos dois turnos", () => {
  const c = turnosCheios(LIM, [{ data: "2027-01-08", turno: "Rodízio", motivo: "Evento da firma" }, { data: "2027-01-09", turno: "Dia todo", motivo: null }],
    [r("2027-01-09", "Almoço", 200), r("2027-01-15", "Rodízio", 85)]);
  assert.deepEqual(c, [
    { data: "2027-01-08", turno: "Rodízio", estado: "fechado", motivo: "Evento da firma" },
    { data: "2027-01-09", turno: "Dia todo", estado: "lotado" },
    { data: "2027-01-15", turno: "Rodízio", estado: "quase", cabem: 10 },
  ]);
});

test("reservas: o bloco diz amanhã, o dia da semana e o turno; sem agenda lida não há bloco", () => {
  const t = montarReservasCheias([{ data: "2026-12-19", turno: "Rodízio", estado: "lotado" }, { data: "2027-01-15", turno: "Rodízio", estado: "quase", cabem: 10 }], "2026-12-18");
  assert.match(t, /- amanhã \(sábado, 19\/12\), noite \(rodízio\): reservas LOTADAS\./);
  assert.match(t, /- sexta, 15\/01, noite \(rodízio\): quase lotado; ainda cabe reserva para grupo de até 10 pessoas\. Para grupo maior, está LOTADO\./);
  assert.match(montarReservasCheias([], "2026-12-18"), /Nenhum dia lotado/);
  assert.equal(montarReservasCheias(null, "2026-12-18"), "");
  const casa = { nome: "Brasa", endereco: null, link: "x", deliveryLigado: true, turnos: [], pedidoMinimo: 0, tempos: { entrega: 50, retirada: 30 }, cidades: [], taxa: { modo: "area", areas: [] }, aviso: null, cardapio: [], pizzas: null, daCasa: null };
  assert.match(montarConhecimento({ ...casa, reservas: t }), /Reservas: dias sem lugar/);
  assert.doesNotMatch(montarConhecimento(casa), /Reservas: dias sem lugar/);
});

test("reservas: a regra manda dizer lotado e por ordem de chegada, sem o link e sem garantir mesa", () => {
  for (const anotaPedido of [false, true]) {
    const t = instrucoesAtendente("Brasa", { anotaPedido });
    assert.match(t, /procure esse dia no bloco "Reservas: dias sem lugar"/);
    assert.match(t, /não mande o link e não peça nome nem quantidade/);
    assert.match(t, /estão todas lotadas\. Teremos algumas mesas por ordem de chegada/);
    assert.match(t, /Não garanta mesa/);
  }
});
