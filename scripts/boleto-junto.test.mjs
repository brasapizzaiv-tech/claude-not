// Um boleto que paga mais de uma nota (migration 0366): as contas e os textos,
// sem banco. node --test scripts/boleto-junto.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { custasDoBoleto, listaDeNotas, nomeDoBoletoJunto, notasDoMesmoBoleto, valorSugeridoDoBoleto } from "../src/lib/boleto-junto.ts";

const irma = (id, valor, extra = {}) => ({ id, numero: id, valor, valorBoleto: null, emissao: null, vencimento: null, situacao: "pendente", paga: false, junta: false, ...extra });
const ids = (l) => l.map((n) => n.id);

test("custas do boleto: sobra, falta e centavos", () => {
  assert.equal(custasDoBoleto(567.4, [{ valor: 320.28 }, { valor: 245.32 }]), 1.8);
  assert.equal(custasDoBoleto(560, [{ valor: 320.28 }, { valor: 245.32 }]), -5.6);
  assert.equal(custasDoBoleto(0.3, [{ valor: 0.1 }, { valor: 0.2 }]), 0);
});

test("o caso de 14/12: o valor do boleto das duas notas, digitado numa delas", () => {
  assert.deepEqual(ids(notasDoMesmoBoleto(567.4, { valor: 320.28 }, [irma("b", 245.32), irma("c", 330.09)])), ["b"]);
  // A outra já tinha recebido o mesmo valor.
  assert.deepEqual(ids(notasDoMesmoBoleto(567.4, { valor: 320.28 }, [irma("c", 244), irma("b", 245.32, { valorBoleto: 567.4 })])), ["b"]);
});

test("boleto de uma nota só não vira pergunta", () => {
  assert.deepEqual(notasDoMesmoBoleto(331.89, { valor: 330.09 }, [irma("b", 1), irma("c", 245)]), []);
  // Duas notas iguais, cada uma com o seu boleto de mesmo valor.
  assert.deepEqual(notasDoMesmoBoleto(440.8, { valor: 437.8 }, [irma("b", 437.8, { valorBoleto: 440.8 })]), []);
  // Desconto grande por devolução: não fecha com soma nenhuma.
  assert.deepEqual(notasDoMesmoBoleto(595.76, { valor: 777 }, [irma("b", 300)]), []);
  assert.deepEqual(notasDoMesmoBoleto(0, { valor: 10 }, [irma("b", 300)]), []);
  assert.deepEqual(notasDoMesmoBoleto(900, { valor: 100 }, []), []);
});

test("três notas, a que fecha mais perto ganha e nota já junta não conta", () => {
  assert.deepEqual(ids(notasDoMesmoBoleto(601.8, { valor: 100 }, [irma("b", 200), irma("c", 300), irma("d", 50)])), ["b", "c"]);
  assert.deepEqual(ids(notasDoMesmoBoleto(301.8, { valor: 100 }, [irma("b", 195), irma("c", 200)])), ["c"]);
  assert.deepEqual(notasDoMesmoBoleto(301.8, { valor: 100 }, [irma("c", 200, { junta: true })]), []);
});

test("textos: lista das notas e nome da conta junta", () => {
  assert.equal(listaDeNotas(["1"]), "NF 1");
  assert.equal(listaDeNotas(["1", "2"]), "NF 1 e NF 2");
  assert.equal(listaDeNotas(["1", null, "3"]), "NF 1, NF — e NF 3");
  assert.equal(nomeDoBoletoJunto(["NF 2 — FORNECEDOR X", "NF 1 — FORNECEDOR X", "NF 1 — FORNECEDOR X"]), "NF 1 + NF 2 — FORNECEDOR X");
  assert.equal(nomeDoBoletoJunto(["NF 1 — FORNECEDOR X", null]), "NF 1 — FORNECEDOR X");
  assert.equal(nomeDoBoletoJunto([]), "");
});

test("valor que a pergunta traz: repetido = o boleto inteiro; diferente = soma", () => {
  assert.equal(valorSugeridoDoBoleto([567.4, 567.4]), 567.4);
  assert.equal(valorSugeridoDoBoleto([271.27, 115.6]), 386.87);
  assert.equal(valorSugeridoDoBoleto([]), 0);
});
