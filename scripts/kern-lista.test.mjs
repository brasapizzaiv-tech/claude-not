// Lista do Kern pelo WhatsApp (24/12/2026).
import { test } from "node:test";
import assert from "node:assert/strict";
const L = await import("../src/lib/kern-lista.ts");
const { gerarListaPdf } = await import("../src/lib/kern-lista-pdf.ts");

const d = (x) => ({ id: "a", nome: "Exemplo", telefone: "5551900000001", filial: "", ...x });
const agora = Date.parse("2026-12-26T11:36:00Z");

test("sai 5 min depois de fechar e para de tentar uma hora depois", () => {
  assert.equal(L.horaDaLista("08:30"), "08:35");
  assert.equal(L.horaDaLista("08:58"), "09:03");
  for (const [h, v] of [["08:30", false], ["08:34", false], ["08:35", true], ["09:35", true], ["09:36", false], ["14:00", false]]) assert.equal(L.horaDeMandar("08:30", h), v, h);
});
test("cada número recebe uma vez só; falha tenta até 3 vezes", () => {
  const est = (e) => ({ data: "2026-12-26", envios: { a: { em: "2026-12-26T11:35:00Z", vezes: 1, ...e } } });
  const falta = (e) => L.faltaMandar([d()], est(e), agora).length;
  assert.equal(L.faltaMandar([d()], { data: "x", envios: {} }, agora).length, 1);
  assert.equal(falta({ situacao: "foi" }), 0);
  assert.equal(falta({ situacao: "falhou", vezes: 2 }), 1);
  assert.equal(falta({ situacao: "falhou", vezes: 3 }), 0);
  assert.equal(falta({ situacao: "mandando" }), 0, "outra rodada está mandando agora");
  assert.equal(falta({ situacao: "mandando", em: "2026-12-26T11:31:00Z" }), 1, "caiu no meio: tenta de novo");
});
test("o que saiu ontem não conta hoje, e valor estragado não quebra", () => {
  const v = JSON.stringify({ data: "2026-12-25", envios: { a: { situacao: "foi" } } });
  assert.deepEqual(L.lerEstadoLista(v, "2026-12-26").envios, {});
  for (const x of [null, "", "[]", "x", "{}"]) { assert.deepEqual(L.lerConfigLista(x), { ligada: false, destinos: [] }); assert.deepEqual(L.lerEstadoLista(x, "d").envios, {}); }
});
test("filial: cada um só a sua, ou todas", () => {
  const p = [{ filial: "Centro" }, { filial: "Matriz" }, { filial: "Matriz" }];
  assert.equal(L.doDestino(p, d({ filial: "Matriz" })).length, 2);
  assert.equal(L.doDestino(p, d()).length, 3);
  assert.equal(L.resumoDaLista(p, ["Matriz", "Centro"]), "3 marmitas (Matriz 2, Centro 1)");
  assert.equal(L.resumoDaLista([{ filial: "CD" }], []), "1 marmita (CD 1)");
});
test("número novo: confere nome, telefone, filial e repetido", () => {
  const cfg = { ligada: false, destinos: [d()] }, f = ["Matriz"];
  assert.match(L.problemaDoDestino(cfg, { nome: " ", telefone: "5551900000002", filial: "" }, f), /De quem|de quem/);
  assert.match(L.problemaDoDestino(cfg, { nome: "B", telefone: null, filial: "" }, f), /DDD/);
  assert.match(L.problemaDoDestino(cfg, { nome: "B", telefone: "5551900000002", filial: "Outra" }, f), /filial/);
  assert.match(L.problemaDoDestino(cfg, { nome: "B", telefone: "5551900000001", filial: "Matriz" }, f), /já recebe/);
  assert.equal(L.problemaDoDestino(cfg, { nome: "B", telefone: "5551900000002", filial: "Matriz" }, f), null);
  assert.equal(L.telefoneCurto("5551900001234"), "(51) 9••••-1234");
});
test("PDF: uma folha por filial, e a filial grande continua na seguinte", async () => {
  const linhas = (n) => Array.from({ length: n }, (_, i) => ({ numero: i + 1, nome: `Pessoa Exemplo ${i + 1} de Nome Comprido da Silva`, matricula: "0001", marmita: "2× Arroz, Feijão, Massa + Frango à milanesa + salada" }));
  const pdf = await gerarListaPdf([{ filial: "Matriz", linhas: linhas(60) }, { filial: "Centro", linhas: linhas(3) }], { convenio: "Kern", dia: "sábado, 26/12", horaEntrega: "11:00" });
  const paginas = (pdf.toString("latin1").match(/\/Type \/Page\b/g) ?? []).length;
  assert.equal(pdf.subarray(0, 5).toString(), "%PDF-");
  assert.ok(paginas >= 3 && paginas <= 4, `páginas: ${paginas}`);
  if (process.env.SALVAR) (await import("node:fs")).writeFileSync(process.env.SALVAR, pdf);
});
