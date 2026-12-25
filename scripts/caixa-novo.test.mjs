import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

// Os arquivos do sistema importam sem ".ts"; o node direto precisa da extensão.
registerHooks({ resolve: (s, c, n) => n(/^\.\/[\w-]+$/.test(s) ? `${s}.ts` : s, c) });
const { documentoCompleto, haQuanto, lerNotaDinheiro, notaDaForma, procurarComandas, redondosAcima, separarFormas } = await import("../src/lib/caixa-novo.ts");

const c = (numero, mesa = "", contaPedidaEm = null) => ({ id: String(numero), numero, mesa, contaPedidaEm });
const nums = (l) => l.map((x) => x.numero);
const F = (nome, tipo) => ({ nome, tipo });
const FORMAS = [F("Dinheiro", "dinheiro"), F("Pix", "pix"), F("Pix na máquina", "pix_maquina"), F("Crédito", "credito"), F("Débito", "debito"), F("Vale refeição", "vale"), F("Cortesia", "cortesia"), F("Saldo cliente", "saldo"), F("Compra da equipe", "equipe")];

test("quem pediu a conta vem primeiro, o pedido mais antigo na frente", () => {
  const l = [c(5), c(9, "", "2026-12-20T20:10:00Z"), c(3), c(7, "", "2026-12-20T20:05:00Z")];
  assert.deepEqual(nums(procurarComandas(l, "")), [7, 9, 3, 5]);
  assert.deepEqual(nums(procurarComandas(l, "", true)), [7, 9]);
});

test("o número exato vem antes de tudo, até de quem pediu a conta", () => {
  const l = [c(321), c(120, "", "2026-12-20T20:10:00Z"), c(12), c(1), c(40, "Mesa 12")];
  assert.deepEqual(nums(procurarComandas(l, "12")), [12, 120, 40]);
  assert.equal(procurarComandas(l, "1")[0].numero, 1);
  assert.deepEqual(nums(procurarComandas(l, "mesa 12")), [40]);
  assert.deepEqual(procurarComandas(l, "xyz"), []);
});

test("há quanto tempo", () => {
  const agora = Date.parse("2026-12-20T20:00:00Z");
  assert.equal(haQuanto("2026-12-20T19:59:40Z", agora), "agora");
  assert.equal(haQuanto("2026-12-20T19:25:00Z", agora), "há 35 min");
  assert.equal(haQuanto("2026-12-20T18:40:00Z", agora), "há 1h20");
  assert.equal(haQuanto("2026-12-17T18:40:00Z", agora), "há 3 dias");
  assert.equal(haQuanto(null, agora), "");
});

test("dois valores redondos acima do total", () => {
  assert.deepEqual(redondosAcima(84.3), [90, 100]);
  assert.deepEqual(redondosAcima(45), [50, 100]);
  assert.deepEqual(redondosAcima(12.5), [20, 50]);
  assert.deepEqual(redondosAcima(130), [140, 150]);
  assert.deepEqual(redondosAcima(293.43), [300, 350]);
  assert.deepEqual(redondosAcima(50), [60, 100]);
  assert.deepEqual(redondosAcima(0), []);
  for (let v = 1; v < 60000; v += 37) { const r = redondosAcima(v / 100); assert.equal(r.length, 2); assert.ok(r[0] > v / 100 && r[1] > r[0]); }
});

test("as cinco à vista e o resto em Outras, sem sumir nenhuma", () => {
  const { aVista, outras } = separarFormas(FORMAS);
  assert.deepEqual(aVista.map((f) => f.nome), ["Crédito", "Débito", "Dinheiro", "Pix na máquina", "Vale refeição"]);
  assert.equal(aVista.length + outras.length, FORMAS.length);
  const sem = FORMAS.filter((f) => f.nome !== "Pix na máquina");
  assert.deepEqual(separarFormas(sem).aVista.map((f) => f.nome), ["Crédito", "Débito", "Dinheiro", "Vale refeição", "Pix"]);
});

test("nota: dinheiro sem nada marcado até a configuração; Pix e cartão na automática", () => {
  const base = { pagas: [], formas: FORMAS, nfceAuto: true, notaDinheiro: null };
  assert.deepEqual(notaDaForma({ ...base, forma: "Dinheiro" }), { opcoes: ["sem", "semcpf", "cpf"], padrao: null });
  assert.equal(notaDaForma({ ...base, forma: "Dinheiro", notaDinheiro: "semcpf" }).padrao, "semcpf");
  assert.deepEqual(notaDaForma({ ...base, forma: "Crédito" }), { opcoes: ["auto", "semcpf", "cpf"], padrao: "auto" });
  assert.equal(notaDaForma({ ...base, forma: "Crédito", nfceAuto: false }).padrao, null);
  assert.equal(notaDaForma({ ...base, forma: "Dinheiro", pagas: ["Débito"] }).padrao, "auto");
  assert.equal(notaDaForma({ ...base, forma: "Cortesia" }).padrao, "sem");
  assert.equal(notaDaForma({ ...base, forma: "Saldo cliente" }).padrao, "sem");
  assert.equal(notaDaForma({ ...base, forma: null }).padrao, null);
  assert.equal(lerNotaDinheiro({ caixa_nota_dinheiro: "auto" }), null);
  assert.equal(lerNotaDinheiro({ caixa_nota_dinheiro: "cpf" }), "cpf");
});

test("documento completo", () => {
  assert.ok(documentoCompleto("000.000.000-00"));
  assert.ok(documentoCompleto("00.000.000/0000-00"));
  assert.ok(!documentoCompleto("123"));
});
