import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

// Os arquivos do sistema importam sem ".ts" e com "@/"; o node direto precisa do caminho inteiro.
const LIB = new URL("../src/lib/", import.meta.url).href;
registerHooks({ resolve: (s, c, n) => n(s.startsWith("@/lib/") ? `${LIB}${s.slice(6)}.ts` : /^\.\/[\w-]+$/.test(s) ? `${s}.ts` : s, c) });
const { DELIVERY_PRONTO_SOME_SEG, DESFAZER_SEG, SEGURA_AVISO_SEG, separarDelivery } = await import("../src/lib/cozinha-delivery.ts");
const { contarFora, deliveryAtrasado, rodizioAtrasado, separarRodizio, toqueRepetido } = await import("../src/lib/cozinha-tablet.ts");

const AGORA = Date.parse("2026-12-26T21:00:00Z");
const ha = (min, seg = 0) => new Date(AGORA - min * 60000 - seg * 1000).toISOString();
const D = (id, mais = {}) => ({ id, numero: Number(id), nome: "Fulano", tipo: "entrega", status: "em_preparo", naCozinha: true, agendado_para: null, previsao_em: null, desde: ha(10), pronto_em: null, observacao: null, avisado: false, itens: [], ...mais });
const R = (id, mais = {}) => ({ id, mesa: 4, sabor: "Calabresa", tipo: "salgada", fracao: "inteira", quantidade: 1, observacao: null, status: "pendente", criado_em: ha(3), forno_em: null, pronto_em: null, garcom: null, ...mais });
const ids = (l) => l.map((p) => p.id);

test("delivery: quem entrou primeiro na cozinha fica em cima, não o menor número", () => {
  const { cozinha } = separarDelivery([D("1", { desde: ha(5) }), D("9", { desde: ha(30) }), D("4", { desde: ha(12) })], AGORA);
  assert.deepEqual(ids(cozinha), ["9", "4", "1"]);
});
test("delivery: agendados liberados no mesmo minuto seguem a hora combinada", () => {
  const { cozinha } = separarDelivery([
    D("7", { desde: ha(20, 5), agendado_para: ha(-60) }),
    D("8", { desde: ha(20, 1), agendado_para: ha(-15) }),
    D("3", { desde: ha(20, 3), agendado_para: ha(-15) }),
    D("5", { desde: ha(20, 2) }),
  ], AGORA);
  assert.deepEqual(ids(cozinha), ["3", "8", "7", "5"]);
});
test("delivery: pronto sai da cozinha na hora e fica 2 min em Prontos; agendado guardado vai pra mais tarde", () => {
  const r = separarDelivery([
    D("1"), D("2", { status: "pronto", pronto_em: ha(0, 30) }), D("3", { status: "pronto", pronto_em: ha(0, 5) }),
    D("4", { status: "pronto", pronto_em: ha(0, DELIVERY_PRONTO_SOME_SEG) }), D("5", { naCozinha: false, status: "aceito", agendado_para: ha(-90) }),
  ], AGORA);
  assert.deepEqual([ids(r.cozinha), ids(r.prontos), ids(r.depois)], [["1"], ["3", "2"], ["5"]]);
});
test("atraso: as mesmas regras de tempo de sempre", () => {
  assert.equal(deliveryAtrasado(D("1", { desde: ha(34) }), AGORA), false);
  assert.equal(deliveryAtrasado(D("1", { desde: ha(35) }), AGORA), true);
  assert.equal(deliveryAtrasado(D("1", { desde: ha(50), previsao_em: ha(-1) }), AGORA), false); // tem previsão: vale ela
  assert.equal(deliveryAtrasado(D("1", { desde: ha(2), agendado_para: ha(1) }), AGORA), true);
  assert.equal(rodizioAtrasado(R("1", { criado_em: ha(7) }), AGORA), false);
  assert.equal(rodizioAtrasado(R("1", { criado_em: ha(8) }), AGORA), true);
  assert.equal(rodizioAtrasado(R("1", { criado_em: ha(20), status: "forno" }), AGORA), false);
});
test("rodízio: mais antigo em cima, no forno não perde o lugar, pronto e cancelado saem", () => {
  const r = separarRodizio([
    R("a", { criado_em: ha(2) }), R("b", { criado_em: ha(9), status: "forno", forno_em: ha(1) }), R("c", { criado_em: ha(5) }),
    R("d", { status: "pronto", pronto_em: ha(1) }), R("e", { status: "pronto", pronto_em: ha(3) }), R("f", { status: "cancelado" }),
  ], AGORA);
  assert.deepEqual([ids(r.fila), ids(r.prontos)], [["b", "c", "a"], ["d"]]);
});
test("desfazer: o servidor segura o aviso por mais tempo do que a barra fica na tela", () => {
  assert.equal(DESFAZER_SEG, 10);
  assert.ok(SEGURA_AVISO_SEG > DESFAZER_SEG);
});
test("fora da vista: conta o que não dá pra ler nem tocar", () => {
  const c = (topo, fim) => ({ topo, fim });
  const lista = [c(0, 200), c(210, 410), c(420, 620), c(630, 830)];
  assert.deepEqual(contarFora(lista, 0, 900), { acima: 0, abaixo: 0, continua: false });
  assert.deepEqual(contarFora(lista, 0, 440), { acima: 0, abaixo: 2, continua: false }); // o 3º só mostra 20 px
  assert.deepEqual(contarFora(lista, 0, 700), { acima: 0, abaixo: 0, continua: true });  // o último está cortado
  assert.deepEqual(contarFora(lista, 400, 900), { acima: 2, abaixo: 0, continua: false });
  assert.deepEqual(contarFora([], 0, 500), { acima: 0, abaixo: 0, continua: false });
});
test("toque duplo: só ignora no mesmo lugar, em menos de 1 s e em OUTRO pedido", () => {
  const t = (pedido, x, y, em) => ({ pedido, x, y, em });
  const antes = t("r:1", 500, 300, 1000);
  assert.equal(toqueRepetido(antes, t("r:2", 505, 310, 1400)), true);
  assert.equal(toqueRepetido(antes, t("r:1", 505, 310, 1400)), false);
  assert.equal(toqueRepetido(antes, t("r:2", 505, 310, 2100)), false);
  assert.equal(toqueRepetido(antes, t("r:2", 505, 400, 1400)), false);
  assert.equal(toqueRepetido(null, antes), false);
});
