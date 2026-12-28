import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
registerHooks({ resolve: (s, c, n) => n(/^\.{1,2}\/[\w/-]+$/.test(s) ? `${s}.ts` : s, c) });
const t = await import("../src/lib/folgas-tela.ts");

const f = (id, o = {}) => ({ id, nome: `P${id}`, grupo: "salao", grupo2: null, dias: [5, 6], dias2: null, gerente: false, ativo: true, vinculo: "CLT", funcao: null, ...o });
const p = (id, quem, data, o = {}) => ({ id, funcionario_id: quem, data, status: "Aprovado", motivo: null, motivo_negativa: null, origem: "app", grupo_alvo: null, criado_em: "2027-01-01T12:00:00Z", ...o });
const SAB = "2027-01-30"; // sábado, longe do prazo
const base = (equipe, pedidos, o = {}) => ({
  equipe, pedidos, byId: new Map(equipe.map((x) => [x.id, x])), ajustes: {}, bloqueios: {}, hojeIso: "2027-01-02",
  limites: { salao: { 0: null, 5: 2, 6: 2 }, almoco: { 0: null, 5: 1, 6: 1 } }, ...o,
});

test("dia: fechado, travado, livre", () => {
  const b = base([f(1)], []);
  assert.deepEqual(t.situacaoDoDia(b, "2027-01-31"), { tipo: "fechado", texto: "Fechado" });
  assert.equal(t.situacaoDoDia({ ...b, bloqueios: { [SAB]: "evento" } }, SAB).texto, "Travado: evento");
  assert.equal(t.situacaoDoDia(b, SAB).tipo, "livre");
});

test("dia: falta uma vaga só avisa em grupo que já tem alguém", () => {
  // Almoço tem limite 1 e ninguém de folga: não aparece.
  assert.equal(t.situacaoDoDia(base([f(1)], [p(1, 1, SAB)]), SAB).texto, "Salão: 1 vaga");
});

test("dia: cheio conta quem espera resposta; negado não conta", () => {
  const e = [f(1), f(2)];
  assert.equal(t.situacaoDoDia(base(e, [p(1, 1, SAB), p(2, 2, SAB, { status: "Pendente" })]), SAB).texto, "Salão cheio");
  assert.equal(t.situacaoDoDia(base(e, [p(1, 1, SAB), p(2, 2, SAB, { status: "Negado" })]), SAB).texto, "Salão: 1 vaga");
  const todos = base([f(1, { grupo2: "almoco", dias2: [6] })], [p(1, 1, SAB)], { ajustes: { [SAB]: { salao: 1 } } });
  assert.equal(t.situacaoDoDia(todos, SAB).texto, "Tudo cheio");
});

test("pedido: vagas do grupo, passa do limite, mesmo dia, gerente e prazo", () => {
  const e = [f(1, { gerente: true }), f(2), f(3)];
  const pend = (id, q, d = SAB) => p(id, q, d, { status: "Pendente" });
  const livre = t.avaliarPedido(base(e, [p(1, 2, SAB), pend(2, 3)]), pend(2, 3));
  assert.equal(livre.passa, false);
  assert.deepEqual(livre.avisos.map((a) => a.texto), ["1 de 2 vagas usadas"]);
  const b = base(e, [p(1, 2, SAB), p(3, 3, SAB), pend(2, 1), pend(4, 2)]);
  const cheio = t.avaliarPedido(b, b.pedidos[2]);
  assert.equal(cheio.passa, true);
  assert.deepEqual(cheio.avisos.map((a) => a.texto), ["Passa do limite: 2 de 2 vagas usadas", "2 do mesmo grupo pediram esse dia", "Sem gerente na casa"]);
  assert.ok(t.avaliarPedido(base(e, []), pend(9, 2, "2027-01-09")).avisos.some((a) => a.texto === "Fora do prazo de 15 dias"));
  assert.equal(t.avaliarPedido(base(e, []), pend(9, 2, "2027-01-31")).avisos[0].texto, "O grupo não trabalha nesse dia");
  assert.equal(t.avaliarPedido(base(e, [], { ajustes: { [SAB]: { salao: 0 } } }), pend(9, 2)).avisos[0].texto, "Sem vaga de folga nesse dia");
});

test("pedido de dois turnos: vale o grupo mais apertado", () => {
  const e = [f(1, { grupo2: "almoco", dias2: [6] })];
  const r = t.avaliarPedido(base(e, []), p(1, 1, SAB, { status: "Pendente" }));
  assert.equal(r.avisos[0].texto, "0 de 1 vaga usada em Almoço");
  assert.equal(t.ondeFolga({ grupo_alvo: null }, e[0]), "Salão e Almoço, dia inteiro");
  assert.equal(t.ondeFolga({ grupo_alvo: "almoco" }, e[0]), "Almoço, dia");
  assert.equal(t.ondeFolga({ grupo_alvo: null }, f(2)), "Salão, noite");
});

test("quando pediu", () => {
  assert.equal(t.quandoPediu({ criado_em: "2026-12-27T10:00:00Z", origem: "app" }, "2027-01-02"), "Pediu há 6 dias.");
  assert.equal(t.quandoPediu({ criado_em: "2027-01-02T10:00:00Z", origem: "gestao" }, "2027-01-02"), "Lançada pela gestão hoje.");
  assert.equal(t.quandoPediu({ criado_em: null, origem: "app" }, "2027-01-02"), "");
});
