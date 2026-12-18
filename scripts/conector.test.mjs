// Testes do conector do Claude (migration 0367): regras do login (OAuth) e o
// protocolo (MCP), sem banco. Rode: node --test scripts/conector.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { enderecoDeVolta, lerPedido, lerRegistro, nomeDoCliente, novoSegredo, origemConfiavel, pkceConfere, resumo, voltaPermitida } from "../src/lib/conector/oauth.ts";
import { buscarNoManual, responderCorpo, tituloDa } from "../src/lib/conector/mcp-core.ts";
import { MANUAL } from "../src/lib/ajudante/manual.ts";

const CLAUDE = "https://claude.ai/api/mcp/auth_callback";
const verificador = "a".repeat(43) + "-._~xyz";
const desafio = createHash("sha256").update(verificador).digest("base64url");

test("só o Claude recebe o login de volta", () => {
  assert.equal(voltaPermitida(CLAUDE), true);
  assert.equal(voltaPermitida("https://claude.com/api/mcp/auth_callback"), true);
  assert.equal(voltaPermitida("http://localhost:53122/callback"), true, "Claude Code no computador");
  assert.equal(voltaPermitida("http://127.0.0.1:8080/callback"), true);
  assert.equal(voltaPermitida("https://golpe.com/api/mcp/auth_callback"), false);
  assert.equal(voltaPermitida("http://localhost:1/outra"), false);
  assert.equal(voltaPermitida("https://localhost/callback"), false);
  assert.equal(voltaPermitida("http://user:x@localhost/callback"), false);
  assert.equal(nomeDoCliente(CLAUDE), "Claude");
  assert.equal(nomeDoCliente("http://localhost:5/callback"), "Claude Code (neste computador)");
});

test("registro automático do Claude", () => {
  assert.deepEqual(lerRegistro({ client_name: "Claude", redirect_uris: [CLAUDE] }), { ok: true, nome: "Claude", uris: [CLAUDE] });
  assert.equal(lerRegistro({ redirect_uris: ["https://golpe.com/cb"] }).ok, false);
  assert.equal(lerRegistro({ redirect_uris: [] }).ok, false);
  assert.equal(lerRegistro({ redirect_uris: [CLAUDE], token_endpoint_auth_method: "client_secret_basic" }).ok, false);
  assert.equal(lerRegistro([1]).ok, false);
});

test("pedido do Permitir", () => {
  const base = { client_id: "mtc_x", redirect_uri: CLAUDE, response_type: "code", code_challenge: desafio, code_challenge_method: "S256", state: "abc" };
  const ok = lerPedido(base, [CLAUDE]);
  assert.equal(ok.tipo, "ok");
  assert.equal(lerPedido(base, null).tipo, "parar", "cliente desconhecido");
  assert.equal(lerPedido({ ...base, redirect_uri: "https://golpe.com/cb" }, [CLAUDE, "https://golpe.com/cb"]).tipo, "parar");
  assert.equal(lerPedido({ ...base, code_challenge_method: "plain" }, [CLAUDE]).tipo, "voltar");
  assert.equal(lerPedido({ ...base, response_type: "token" }, [CLAUDE]).tipo, "voltar");
  const volta = enderecoDeVolta(CLAUDE, { code: "c1", state: "abc", iss: null });
  assert.equal(volta, `${CLAUDE}?code=c1&state=abc`);
});

test("PKCE e segredos", () => {
  assert.equal(pkceConfere(verificador, desafio), true);
  assert.equal(pkceConfere(verificador + "x", desafio), false);
  assert.equal(pkceConfere("curto", desafio), false);
  const s = novoSegredo("mtat");
  assert.match(s, /^mtat_[A-Za-z0-9_-]{43}$/);
  assert.equal(resumo(s).length, 64);
  assert.notEqual(resumo(s), s);
});

test("só os domínios do sistema valem como endereço", () => {
  const marcas = ["brasarestaurante.com.br", "motelli.com.br"];
  assert.equal(origemConfiavel("www.brasarestaurante.com.br", "https", marcas, true), "https://www.brasarestaurante.com.br");
  assert.equal(origemConfiavel("beeis.motelli.com.br", "https", marcas, true), "https://beeis.motelli.com.br");
  assert.equal(origemConfiavel("brasa.vercel.app", "https", marcas, true), "https://brasa.vercel.app");
  assert.equal(origemConfiavel("golpe.com", "https", marcas, true), null);
  assert.equal(origemConfiavel("brasarestaurante.com.br.golpe.com", "https", marcas, true), null);
  assert.equal(origemConfiavel("localhost:3000", "http", marcas, true), null, "localhost só fora da produção");
  assert.equal(origemConfiavel("localhost:3000", "http", marcas, false), "http://localhost:3000");
  assert.equal(origemConfiavel("x/y", "https", marcas, true), null);
});

function ambiente(extra = {}) {
  const chamadas = [];
  return {
    chamadas,
    amb: {
      instrucoes: "teste",
      consultas: [
        { nome: "faturamento_periodo", titulo: "Faturamento", descricao: "d", parametros: { type: "object", properties: {} } },
        { nome: "acao_criar_lembrete", titulo: "Lembrete", descricao: "d", parametros: { type: "object", properties: {} }, acao: true },
      ],
      async executar(nome, args) {
        chamadas.push(nome);
        if (nome === "faturamento_periodo" && args.erro) throw new Error("Período grande demais.");
        return { nome, ok: true };
      },
      async liberarChamada() {
        return true;
      },
      ...extra,
    },
  };
}

test("protocolo: initialize, lista e chamada", async () => {
  const { amb, chamadas } = ambiente();
  const ini = await responderCorpo({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18" } }, amb);
  assert.equal(ini.result.protocolVersion, "2025-06-18");
  assert.equal(ini.result.serverInfo.name, "motelli");
  assert.equal(await responderCorpo({ jsonrpc: "2.0", method: "notifications/initialized" }, amb), null, "notificação = 202");

  const lista = await responderCorpo({ jsonrpc: "2.0", id: 2, method: "tools/list" }, amb);
  const [leitura, acao] = lista.result.tools;
  assert.equal(leitura.annotations.readOnlyHint, true);
  assert.equal(acao.annotations.readOnlyHint, false, "ação não se diz só leitura");

  const r = await responderCorpo({ jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "faturamento_periodo", arguments: {} } }, amb);
  assert.equal(r.result.isError, false);
  assert.deepEqual(JSON.parse(r.result.content[0].text), { nome: "faturamento_periodo", ok: true });

  const erro = await responderCorpo({ jsonrpc: "2.0", id: 4, method: "tools/call", params: { name: "faturamento_periodo", arguments: { erro: 1 } } }, amb);
  assert.equal(erro.result.isError, true);
  assert.equal(erro.result.content[0].text, "Período grande demais.");

  const fora = await responderCorpo({ jsonrpc: "2.0", id: 5, method: "tools/call", params: { name: "apagar_tudo", arguments: {} } }, amb);
  assert.equal(fora.result.isError, true);
  assert.deepEqual(chamadas, ["faturamento_periodo", "faturamento_periodo"], "o que não está na lista nem roda");

  const metodo = await responderCorpo({ jsonrpc: "2.0", id: 6, method: "nada" }, amb);
  assert.equal(metodo.error.code, -32601);
  const lote = await responderCorpo([{ jsonrpc: "2.0", id: 7, method: "ping" }, { jsonrpc: "2.0", method: "notifications/x" }], amb);
  assert.equal(lote.length, 1);
});

test("protocolo: limite de chamadas", async () => {
  const { amb, chamadas } = ambiente({ liberarChamada: async () => false });
  const r = await responderCorpo({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "faturamento_periodo", arguments: {} } }, amb);
  assert.equal(r.result.isError, true);
  assert.equal(chamadas.length, 0);
});

test("manual e títulos", () => {
  const partes = buscarNoManual(MANUAL, "fechar o caixa");
  assert.ok(partes.length > 0, "acha o caixa no manual");
  assert.ok(partes.reduce((s, p) => s + p.texto.length, 0) <= 14_000 + 20);
  assert.deepEqual(buscarNoManual(MANUAL, "de a"), []);
  assert.equal(tituloDa("contas_a_pagar"), "Contas a pagar");
  assert.equal(tituloDa("acao_criar_lembrete"), "Criar lembrete");
});
