// Administração das marmitas do Kern no painel (21/12/2026).
import { test } from "node:test";
import assert from "node:assert/strict";
const S = await import("../src/lib/marmitas-senha.ts");
const K = await import("../src/lib/kern-painel.ts");
const P = await import("../src/lib/kern-senha.ts");

const ana = { id: "u1", nome: "Exemplo", senha: S.hashSenha("amora-uva-1234") };
const ped = (x) => ({ id: "1", data: "2026-12-21", numero: 1, filial: "Matriz", colaboradorId: "", cliente: "Pessoa Exemplo", matricula: "", pratos: ["Arroz"], proteina: "", salada: "", origem: null, ...x });

test("sessão: vale até o prazo e só com o segredo certo", () => {
  const c = S.criarSessao(ana, "s", 1000);
  assert.equal(S.lerSessao(c, [ana], "s", 999)?.id, "u1");
  assert.equal(S.lerSessao(c, [ana], "s", 1000), null);
  assert.equal(S.lerSessao(c, [ana], "outro", 999), null);
});
test("sessão: trocar a senha ou excluir a pessoa derruba na hora", () => {
  const c = S.criarSessao(ana, "s", 1000);
  assert.equal(S.lerSessao(c, [{ ...ana, senha: S.hashSenha("nova-senha-1") }], "s", 1), null);
  assert.equal(S.lerSessao(c, [], "s", 1), null);
});
test("sessão: cookie mexido ou estranho não entra nem quebra", () => {
  const c = S.criarSessao(ana, "s", 1000), [id, , mac] = c.split(".");
  for (const x of [undefined, "", "a", "a.b", "...", `${id}.999999.${mac}`, `u2.1000.${mac}`, `${c}.x`, `${id}.NaN.${mac}`]) assert.equal(S.lerSessao(x, [ana, { ...ana, id: "u2" }], "s", 1), null, String(x));
});
test("senha gerada: fácil de ditar, com o tamanho mínimo e diferente a cada vez", () => {
  const v = Array.from({ length: 50 }, S.gerarSenha);
  for (const s of v) { assert.match(s, /^[a-z]+-[a-z]+-\d{4}$/); assert.ok(s.length >= P.SENHA_ESCOLHIDA_MIN); }
  assert.ok(new Set(v).size > 45);
});

test("senha escolhida: recusa as fáceis", () => {
  for (const s of ["", "12345678", "1234567890", "abcdefghij", "abc123", "aaaaaaaaaa1", "qwerty9281x", "zx1q2w3e4r", "ab12ab12ab12", "supermercadokern7", "K3rn-lojas-77", "m4rmit4-boas-7", "minhasenha82", "mariana-rh-82", "sosletrasaqui", "8203917465", "9876-gatoverde", "          a1"]) assert.ok(P.problemaDaSenha(s, "Mariana do RH"), s);
  assert.match(P.problemaDaSenha("curta1", "RH"), /10 caracteres/);
});
test("senha escolhida: aceita as boas, com acento, espaço e nome curto", () => {
  for (const s of ["girassol-ponte-82", "três gatos na lua 7", "Caderno&Verde47", "banana-roxa-58"]) assert.equal(P.problemaDaSenha(s, "Ana RH"), null, s);
});

test("pratos repetidos viram porções, sem separar por maiúscula", () => {
  assert.equal(K.textoPratos(["Arroz", "Feijão", "arroz "]), "2× Arroz, Feijão");
  assert.equal(K.textoPedido(ped({ pratos: ["Arroz"], proteina: "Bife", salada: "Alface" })), "Arroz + Bife + salada");
  assert.deepEqual(K.contar(["B", "A", "b", "C"]).map((x) => [x.nome, x.q]), [["B", 2], ["A", 1], ["C", 1]]);
});
test("andar nos dias pula o domingo", () => {
  assert.equal(K.outroDia("2026-12-21", -1), "2026-12-19");
  assert.equal(K.outroDia("2026-12-19", 1), "2026-12-21");
  assert.equal(K.outroDia("2026-12-31", 1), "2027-01-01");
});
test("dias fechados seguidos viram um período; motivo diferente não junta", () => {
  const d = (data, motivo, feriado = true) => ({ data, motivo, feriado });
  assert.deepEqual(K.juntarDias([d("2027-01-01", "Férias"), d("2026-12-25", "Natal"), d("2026-12-31", "Férias"), d("2027-01-02", "Férias", false)]).map((x) => [x.de, x.ate]), [["2026-12-25", "2026-12-25"], ["2026-12-31", "2027-01-01"], ["2027-01-02", "2027-01-02"]]);
});
test("relatório: a mesma pessoa em duas filiais é uma linha só, e o total fecha", () => {
  const f = [{ filial: "Matriz", quantidade: 3, porPessoa: [{ cliente: "Bia", matricula: "7", quantidade: 2 }, { cliente: "Ana", matricula: "", quantidade: 1 }] }, { filial: "CD", quantidade: 1, porPessoa: [{ cliente: "bia", matricula: "7", quantidade: 1 }] }];
  assert.deepEqual(K.porFuncionario(f).map((p) => [p.cliente, p.total]), [["Ana", 1], ["Bia", 3]]);
  const csv = K.planilhaRelatorio(f);
  assert.match(csv, /"Bia";"7";"2";"1";"3"/);
  assert.match(csv, /"TOTAL";"";"3";"1";"4"/);
});
test("planilha: nome que parece fórmula não executa no Excel", () => {
  const csv = K.planilhaRelatorio([{ filial: "A", quantidade: 1, porPessoa: [{ cliente: '=CMD("x")', matricula: "", quantidade: 1 }] }]);
  assert.match(csv, /"'=CMD\(""x""\)"/);
});
test("folha e etiqueta: ordem do número, uma folha por filial e nada de código no nome", () => {
  const c = { convenio: "Kern", dia: "2026-12-21", horaEntrega: "11:00" };
  const l = [ped({ numero: 2, cliente: "Dois" }), ped({ numero: 1, cliente: "<b>Um</b>" }), ped({ filial: "CD", numero: 1, cliente: "Outro" })];
  const h = K.folhaConferencia(l, c);
  assert.equal(h.match(/<section>/g).length, 2);
  assert.ok(h.indexOf("&lt;b&gt;Um") < h.indexOf("Dois") && !h.includes("<b>Um"));
  assert.ok(h.includes("1 marmita<") && h.includes("2 marmitas<") && h.includes("21/12/2026, segunda"));
  assert.equal(K.folhaEtiquetas(l, c).match(/class="e"/g).length, 3);
});
