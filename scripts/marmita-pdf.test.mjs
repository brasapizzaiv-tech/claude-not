import test from "node:test";
import assert from "node:assert/strict";
import { gerarMarmitaPdf, letraDaMarmita } from "../src/lib/marmita-pdf.ts";

const CFG = { largura: 60, altura: 60, margem: 3, escala: 100, deslocX: 0, deslocY: 0 };
const base = { convenio: "Kern", data: "2026-12-18", horaEntrega: "11:00", filial: "Centro", numero: 2, cliente: "Maria Teste", matricula: null, pratos: ["Arroz"], proteina: "Frango", salada: null };
const cheia = { ...base, filial: "Matriz", numero: 28, cliente: "Maria Aparecida Teste dos Santos", pratos: ["Arroz branco", "Feijão", "Panqueca de frango", "Legumes na manteiga"], proteina: "Suíno barbecue", salada: "Mix de folhas verdes" };
const paginas = async (d) => ((await gerarMarmitaPdf(d, CFG)).toString("latin1").match(/\/Type \/Page\b(?!s)/g) ?? []).length;

test("marmita: pouco ou muito texto, a letra é a mesma e sai uma etiqueta só", async () => {
  assert.equal(letraDaMarmita(base, CFG), letraDaMarmita(cheia, CFG));
  assert.equal(await paginas(base), 1);
  assert.equal(await paginas(cheia), 1);
});

test("marmita: texto fora do comum diminui a letra em vez de abrir outra etiqueta", async () => {
  const demais = { ...cheia, cliente: "Maria Aparecida Teste dos Santos da Silva Oliveira de Albuquerque", pratos: Array.from({ length: 4 }, (_, i) => `Prato ${i} com um nome bem comprido, que quebra em duas linhas`) };
  assert.ok(letraDaMarmita(demais, CFG) < letraDaMarmita(base, CFG));
  assert.equal(await paginas(demais), 1);
});
