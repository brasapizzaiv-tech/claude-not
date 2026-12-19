import { test } from "node:test";
import assert from "node:assert/strict";
import { acharCategoria, brl, categoriaDoSistema, conferirCategoria, conferirConta, conferirCorrecao, conferirTroca, lerCodigos, lerDiaPago } from "../src/lib/ajudante/acoes/financeiro-core.ts";

const c = (nome, grupo, tipo = "despesa_fixa", ativo = true) => ({ id: nome, nome, grupo, tipo, ativo });
const cats = [
  c("ADS Meta e Google", "Marketing"), c("Agência / Anúncios / Eventos", "Marketing"), c("Conta de Luz", "Utilidades Públicas"),
  c("Conta de Água", "Utilidades Públicas"), c("Brindes", "Marketing", "despesa_fixa", false), c("Dinheiro", "Receita Bruta", "receita"),
];
const formas = ["Pix", "Boleto"];
const conta = { descricao: "Agência", valor: 1250.5, vencimento: "2026-12-28" };

test("categoria: o grupo que existe manda na parte do DRE", () => {
  const r = conferirCategoria({ nome: " Produção  de vídeos ", grupo: "marketing" }, cats);
  assert.deepEqual([r.nome, r.grupo, r.tipo, r.grupoNovo], ["Produção de vídeos", "Marketing", "despesa_fixa", false]);
});
test("categoria: 'Marketing' já é grupo, então mostra as de dentro", () => {
  assert.throws(() => conferirCategoria({ nome: "MARKETING", grupo: "Administrativas" }, cats), /já existe como grupo.*ADS Meta/);
});
test("categoria: repetida, desativada, sem grupo e grupo novo", () => {
  assert.throws(() => conferirCategoria({ nome: "conta de agua", grupo: "Marketing" }, cats), /já existe no grupo Utilidades/);
  assert.throws(() => conferirCategoria({ nome: "Brindes", grupo: "Marketing" }, cats), /Reative/);
  assert.throws(() => conferirCategoria({ nome: "Rádio" }, cats), /grupo/);
  assert.throws(() => conferirCategoria({ nome: "Rádio", grupo: "Mídia" }, cats), /ainda não existe/);
  assert.throws(() => conferirCategoria({ nome: "Rádio", grupo: "Mídia", parte_do_dre: "receita" }, cats), /ainda não existe/);
  assert.equal(conferirCategoria({ nome: "Rádio", grupo: "Mídia", parte_do_dre: "despesa_fixa" }, cats).grupoNovo, true);
});
test("achar categoria: igual, pedaço, dúvida, grupo, receita", () => {
  assert.equal(acharCategoria("conta de luz", cats).nome, "Conta de Luz");
  assert.equal(acharCategoria("google", cats).nome, "ADS Meta e Google");
  assert.throws(() => acharCategoria("conta", cats), /Mais de uma/);
  assert.throws(() => acharCategoria("marketing", cats), /é um grupo/);
  assert.throws(() => acharCategoria("Brindes", cats), /Não achei/);
  assert.throws(() => acharCategoria("Dinheiro", cats), /Não achei/);
});
test("conta certa", () => {
  assert.deepEqual(conferirConta(conta, "2026-12-19", formas), { descricao: "Agência", valor: 1250.5, vencimento: "2026-12-28", competencia: "2026-12", forma: null, repeticao: "nenhuma", vezes: 1 });
  assert.equal(conferirConta({ ...conta, forma_pagamento: "pix", repeticao: "fixo", vezes: 6, mes_da_despesa: "2027-01" }, "2026-12-19", formas).forma, "Pix");
});
test("conta: o que falta ou está estranho vira frase", () => {
  for (const [muda, frase] of [
    [{ descricao: "" }, /descrição/], [{ valor: 0 }, /maior que zero/], [{ valor: "1250" }, /maior que zero/], [{ valor: 300000 }, /200\.000/],
    [{ vencimento: "2026-02-31" }, /vencimento/], [{ vencimento: "2062-12-28" }, /Confira o ano/], [{ forma_pagamento: "Cheque" }, /não existe/],
    [{ repeticao: "parcelado" }, /quantas vezes/], [{ repeticao: "fixo", vezes: 60 }, /2 a 24/], [{ mes_da_despesa: "12/2026" }, /AAAA-MM/],
  ]) assert.throws(() => conferirConta({ ...conta, ...muda }, "2026-12-19", formas), frase);
});
test("dinheiro escrito", () => { assert.equal(brl(1234567.5), "R$ 1.234.567,50"); assert.equal(brl(90), "R$ 90,00"); });

test("correção: só o que muda, com antes e depois", () => {
  const atual = { descricao: "Agência", valor: 100, vencimento: "2026-12-28", data: "2026-12-01", categoria_id: "Conta de Luz" };
  const r = conferirCorrecao({ categoria: "google", descricao: "Agência", valor: 120.5, mes_da_despesa: "2026-11" }, atual, cats, "2026-12-19");
  assert.deepEqual(r.muda, { valor: 120.5, data: "2026-11-01", categoria_id: "ADS Meta e Google" });
  assert.deepEqual(r.antesDepois, ["Valor: R$ 100,00 → R$ 120,50", "Mês no DRE: 12/2026 → 11/2026", "Categoria: Conta de Luz → ADS Meta e Google (Marketing)"]);
  assert.throws(() => conferirCorrecao({ valor: 100 }, atual, cats, "2026-12-19"), /Nada mudaria/);
  assert.throws(() => conferirCorrecao({ valor: 0 }, atual, cats, "2026-12-19"), /maior que zero/);
  assert.throws(() => conferirCorrecao({ categoria: "marketing" }, atual, cats, "2026-12-19"), /é um grupo/);
});
test("códigos e dia do pagamento", () => {
  const u = "00000000-0000-4000-8000-00000000000a";
  assert.deepEqual(lerCodigos([u, u.toUpperCase()]), [u]);
  assert.throws(() => lerCodigos([]), /Falta o código/);
  assert.throws(() => lerCodigos(["12"]), /errado/);
  assert.throws(() => lerCodigos(Array.from({ length: 9 }, (_, i) => u.slice(0, -1) + i)), /máximo 8/);
  assert.equal(lerDiaPago(undefined, "2026-12-19"), "2026-12-19");
  assert.throws(() => lerDiaPago("2026-12-20", "2026-12-19"), /futuro/);
  assert.throws(() => lerDiaPago("2025-12-01", "2026-12-19"), /Confira o ano/);
});
test("mudar categoria: repetida, outra parte do DRE e as do sistema", () => {
  const todas = [...cats, c("Juros", "Financeiras", "financeira")];
  assert.deepEqual(conferirTroca(cats[0], { novo_nome: "Anúncios pagos" }, todas), { nome: "Anúncios pagos", grupo: "Marketing" });
  assert.equal(conferirTroca(cats[0], { novo_grupo: "utilidades publicas" }, todas).grupo, "Utilidades Públicas");
  assert.throws(() => conferirTroca(cats[0], { novo_nome: "conta de luz" }, todas), /Já existe/);
  assert.throws(() => conferirTroca(cats[0], { novo_grupo: "Financeiras" }, todas), /outra parte do DRE/);
  assert.throws(() => conferirTroca(cats[0], {}, todas), /Nada mudaria/);
  for (const n of ["Compras (Pedidos)", "Despesas Bancárias", "CMO Eventual / Diaristas", "Entregadores", "Consumo dos sócios"]) assert.equal(categoriaDoSistema(n), true, n);
  assert.equal(categoriaDoSistema("ADS Meta e Google"), false);
});
