import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
registerHooks({ resolve: (s, c, n) => n(/^\.{1,2}\/[\w/-]+$/.test(s) ? `${s}.ts` : s, c) });
const t = await import("../src/lib/colaboradores-tela.ts");
const { filtrarClientes, compraDeFora } = await import("../src/lib/clientes-tela.ts");

const p = (o) => ({ id: o.nome, ativo: true, token: "t", pin: "1", turno: "dia", vinculo: "freelance", folga: null, ...o });

test("app: sem link, sem PIN, pronto", () => {
  assert.equal(t.situacaoApp({ token: null, pin: null }).chave, "sem-link");
  assert.equal(t.situacaoApp({ token: "a", pin: null }).chave, "sem-pin");
  assert.equal(t.situacaoApp({ token: "a", pin: "b" }).chave, "pronto");
});
test("o que faz no app, resumido", () => {
  assert.equal(t.resumoNoApp({}), "Só o básico");
  assert.equal(t.resumoNoApp({ checklist_setores: [] }), "Só o básico");
  assert.equal(t.resumoNoApp({ faz_garcom: true }), "Garçom");
  assert.equal(t.resumoNoApp({ faz_contagem: true, faz_etiquetas: true }), "Contagem e etiquetas");
  assert.equal(t.resumoNoApp({ faz_garcom: true, faz_recepcao: true, faz_cofre: true, checklist_setores: ["x"] }), "Garçom, recepção e mais 2");
});
test("dias por extenso", () => {
  for (const [d, r] of [[[2, 3, 4, 5, 6], "ter a sáb"], [[6, 5, 4], "qui a sáb"], [[1, 3], "seg e qua"], [[0, 5, 6], "sex a dom"], [[1, 2], "seg e ter"], [[1, 3, 5], "seg, qua e sex"], [[4], "qui"], [[], ""], [null, ""]])
    assert.equal(t.diasPorExtenso(d), r);
});
test("escala: um grupo, dois grupos e fora", () => {
  assert.equal(t.gruposDaEscala(null), "Fora da escala");
  assert.equal(t.gruposDaEscala({ grupo: "salao", grupo2: null }), "Salão pizzaria");
  assert.equal(t.gruposDaEscala({ grupo: "almoco", grupo2: "salao" }), "Almoço (buffet) e Salão pizzaria");
});
test("vínculo e valor", () => {
  assert.equal(t.resumoVinculo(p({ nome: "a", valor_dia: 70 })), "Free R$ 70");
  assert.equal(t.resumoVinculo(p({ nome: "a", valor_dia: null })), "Free");
  assert.equal(t.resumoVinculo(p({ nome: "a", vinculo: "clt" })), "CLT");
  assert.equal(t.resumoVinculo(p({ nome: "a", turno: "ambos", vinculo: "clt", vinculo_noite: "freelance", valor_noite: 100 })), "CLT de dia, free R$ 100 de noite");
  assert.equal(t.resumoVinculo(p({ nome: "a", turno: "ambos", vinculo: "clt", vinculo_noite: "clt" })), "CLT");
  assert.equal(t.resumoVinculo(p({ nome: "a", bate_ponto: true, valor_dia: 70 })), "CLT", "quem bate ponto é CLT de dia");
  assert.equal(t.resumoVinculo(p({ nome: "a", turno: "proprietario" })), "");
});
test("filtros: situação, turno e busca sem acento pela função", () => {
  const l = [p({ nome: "Ana", funcao: "Garçom", turno: "ambos" }), p({ nome: "Bia", token: null, pin: null, turno: "noite" }), p({ nome: "Caio", pin: null }), p({ nome: "Davi", ativo: false, token: null, desligado_em: "2026-01-01" }), p({ nome: "Eva", ativo: false, token: null, desligado_em: "2026-05-01" })];
  const nomes = (o) => t.filtrarColaboradores(l, { situacao: "ativos", busca: "", turno: "", ...o }).map((c) => c.nome).join();
  assert.equal(nomes({}), "Ana,Bia,Caio");
  assert.equal(nomes({ situacao: "sem-link" }), "Bia", "desligado sem link não entra");
  assert.equal(nomes({ situacao: "sem-pin" }), "Caio");
  assert.equal(nomes({ situacao: "desligados" }), "Eva,Davi");
  assert.equal(nomes({ turno: "noite" }), "Ana,Bia");
  assert.equal(nomes({ busca: " garcom " }), "Ana");
  assert.equal(t.contar(l, "desligados"), 2);
  assert.deepEqual(l.map((c) => c.nome).join(), "Ana,Bia,Caio,Davi,Eva", "não muda a lista de quem chamou");
});
test("aniversariantes pelo dia, com o ano desconhecido no meio", () => {
  const l = [p({ nome: "Hugo", nascimento: "1980-12-30" }), p({ nome: "Ana", nascimento: "1900-12-14" }), p({ nome: "Bia", nascimento: "1990-11-01" }), p({ nome: "Fora", nascimento: "1990-12-02", ativo: false })];
  assert.deepEqual(t.aniversariantesDoMes(l, 12), [{ nome: "Ana", dia: "14/12" }, { nome: "Hugo", dia: "30/12" }]);
});

const c = (o) => ({ id: o.nome, cpf_cnpj: null, telefone: null, ...o });
test("clientes: nome sem acento, telefone com ou sem pontuação, documento", () => {
  const l = [c({ nome: "João Exemplo", telefone: "(51) 90000-1234" }), c({ nome: "Empresa Exemplo", cpf_cnpj: "00.000.000/0001-00", sem_beneficios: true }), c({ nome: "Ana" })];
  const f = (busca, filtro = "todos") => filtrarClientes(l, { busca, filtro, saldoDe: (id) => (id === "Ana" ? 5 : 0) }).map((x) => x.nome).join();
  assert.equal(f("joao"), "João Exemplo");
  assert.equal(f("90000-1234"), "João Exemplo");
  assert.equal(f("519000"), "João Exemplo");
  assert.equal(f("00000000000100"), "Empresa Exemplo", "CNPJ só com números");
  assert.equal(f("00.000.000/0001"), "Empresa Exemplo");
  assert.equal(f("123"), "", "três números é pouco para procurar em telefone");
  assert.equal(f("", "cashback"), "Ana");
  assert.equal(f("", "sem"), "Empresa Exemplo");
  assert.equal(f("ana", "sem"), "");
});
test("compras de antes do sistema", () => {
  assert.equal(compraDeFora(undefined), "");
  assert.equal(compraDeFora({ pedidos: 0, total: 0, ultima: null }), "");
  assert.equal(compraDeFora({ pedidos: 1, total: 10, ultima: "2026-10-28" }), "1 pedido, em 28/10/2026");
  assert.equal(compraDeFora({ pedidos: 2, total: 10, ultima: "2026-10-27" }), "2 pedidos, último em 27/10/2026");
  assert.equal(compraDeFora({ pedidos: 2, total: 10, ultima: null }), "2 pedidos");
});
