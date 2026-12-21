// Pesquisa e avisos do app das marmitas da Kern (21/12/2026).
import { registerHooks } from "node:module";
import { test } from "node:test";
import assert from "node:assert/strict";
import { createDecipheriv, createECDH, createPublicKey, hkdfSync, randomBytes, verify } from "node:crypto";
registerHooks({ resolve: (s, c, n) => n(/^\.\/[\w-]+$/.test(s) ? `${s}.ts` : s, c) });
const K = await import("../src/lib/kern-pesquisa.ts");
const W = await import("../src/lib/web-push.ts");

const dia = (p, pr, s = "Alface") => ({ pratos: p, proteinas: pr, salada: s });
const semana = (id) => ({ id, nome: id, dias: Object.fromEntries(["seg", "ter", "qua", "qui", "sex", "sab"].map((d) => [d, dia(["Arroz Branco", "Feijão", "Carreteiro"], ["Bife Acebolado"])])) });
const cfg = (x = {}) => ({ horaLimite: "08:30", horaAbertura: "14:00", horaEntrega: "11:00", bloqueios: [], feriados: [], excecoes: {}, colaboradores: [], cardapios: { semanas: ["s1", "s2", "s3", "s4"].map(semana), ativo: "s1", programacao: { "2026-12-21": "s4" } }, ...x });
const tipos = (c, data, hora, m = 30) => K.avisosDevidos(c, { data, hora }, m).map((a) => `${a.tipo} ${a.data}`);

test("avisos: abre às 14:00 da véspera e fecha 30 minutos antes", () => {
  assert.deepEqual(tipos(cfg(), "2026-12-21", "13:55"), []);
  assert.deepEqual(tipos(cfg(), "2026-12-21", "14:00"), ["abre 2026-12-22"]);
  assert.deepEqual(tipos(cfg(), "2026-12-22", "07:55"), []);
  assert.deepEqual(tipos(cfg(), "2026-12-22", "08:00"), ["fecha 2026-12-22"]);
  assert.deepEqual(tipos(cfg(), "2026-12-22", "08:28"), []);
  assert.deepEqual(tipos(cfg(), "2026-12-22", "08:00", 0), [], "0 desliga o de fechar");
});
test("avisos: sábado abre segunda; domingo não avisa nada", () => {
  assert.deepEqual(tipos(cfg(), "2026-12-19", "14:05"), ["abre 2026-12-21"]);
  assert.deepEqual(tipos(cfg(), "2026-12-20", "14:05"), []);
  assert.deepEqual(tipos(cfg(), "2026-12-20", "08:05"), []);
});
test("avisos: feriado não fecha nem abre, e a véspera já abre o dia seguinte a ele", () => {
  const c = cfg({ feriados: [{ data: "2026-12-25", motivo: "Natal" }] });
  assert.deepEqual(tipos(c, "2026-12-24", "14:00"), ["abre 2026-12-26"]);
  assert.deepEqual(tipos(c, "2026-12-25", "08:00"), []);
  assert.deepEqual(tipos(c, "2026-12-25", "14:00"), []);
});
test("avisos: sem cardápio publicado não avisa; se publicar até 3 h depois, avisa", () => {
  const vazio = cfg({ excecoes: { "2026-12-22": dia([], []) } });
  assert.deepEqual(tipos(vazio, "2026-12-21", "14:00"), []);
  assert.deepEqual(tipos(vazio, "2026-12-22", "08:00"), []);
  assert.deepEqual(tipos(cfg(), "2026-12-21", "16:55"), ["abre 2026-12-22"]);
  assert.deepEqual(tipos(cfg(), "2026-12-21", "17:00"), []);
});

test("pergunta: só marmita já entregue, a última, de até 7 dias e sem resposta", () => {
  const p = [{ id: "a", data: "2026-12-21" }, { id: "b", data: "2026-12-19" }];
  const ag = (data, hora) => ({ data, hora });
  assert.equal(K.marmitaParaAvaliar(p, new Set(), ag("2026-12-21", "10:59"), "11:00").id, "b");
  assert.equal(K.marmitaParaAvaliar(p, new Set(), ag("2026-12-21", "11:00"), "11:00").id, "a");
  assert.equal(K.marmitaParaAvaliar(p, new Set(["a"]), ag("2026-12-21", "20:00"), "11:00"), null, "não volta para a antiga");
  assert.equal(K.marmitaParaAvaliar(p, new Set(), ag("2026-12-29", "08:00"), "11:00"), null);
  assert.equal(K.marmitaParaAvaliar([], new Set(), ag("2026-12-21", "20:00"), "11:00"), null);
});
test("veio errado: da entrega até 14:00", () => {
  const a = (hora) => K.erradaAberta({ data: "2026-12-21", hora }, "11:00");
  assert.deepEqual(["10:59", "11:00", "13:59", "14:00"].map(a), [false, true, true, false]);
});

const pedido = { id: "a", data: "2026-12-21", pratos: ["Arroz", "Arroz", "Carreteiro"], proteina: "Bife de Frango", salada: "Alface" };
test("avaliação: só aceita prato que a pessoa pediu e motivo da lista", () => {
  assert.deepEqual(K.lerAvaliacao({ nota: "boa", pratos: ["Arroz"], comentario: "x" }, pedido), { nota: "boa", pratos: [], motivos: [], comentario: null });
  assert.deepEqual(K.lerAvaliacao({ nota: "ruim", pratos: ["Bife de Frango", "Lasanha"], motivos: ["Fria", "<b>"], comentario: "  veio   fria " }, pedido), { nota: "ruim", pratos: ["Bife de Frango"], motivos: ["Fria"], comentario: "veio fria" });
  assert.ok(K.lerAvaliacao({ nota: "ruim", pratos: ["Lasanha"] }, pedido).erro);
  assert.ok(K.lerAvaliacao({ nota: "otima" }, pedido).erro);
  assert.ok(K.lerAvaliacao(null, pedido).erro);
  assert.ok(K.lerErrada({ tipo: "toString" }).erro, "nome herdado do objeto não vale");
  assert.equal(K.lerAvaliacao({ nota: "meio", pratos: ["Arroz"], comentario: "a".repeat(900) }, pedido).comentario.length, 300);
});
test("voto: até 5 de cada, sem repetir, sem prato de fora", () => {
  const op = ["A", "B", "C", "D", "E", "F"].map((nome) => ({ grupo: "x", nome }));
  assert.deepEqual(K.lerVoto({ mais: ["A", "A", "Z"], tira: ["A", "B"] }, op), { mais: ["A"], tira: ["B"], sugestao: null });
  assert.ok(K.lerVoto({ mais: ["A", "B", "C", "D", "E", "F"] }, op).erro);
  assert.ok(K.lerVoto({}, op).erro);
  assert.equal(K.lerVoto({ sugestao: "Lasanha" }, op).sugestao, "Lasanha");
});

test("prato escrito de dois jeitos é um só; frango e gado não se misturam", () => {
  const k = K.chavePrato;
  assert.equal(k("Bife de Gado ao Alho e Óleo"), k("Bife alho e óleo"));
  assert.equal(k("Bife gado acebolado"), k("Bife Acebolado"));
  assert.equal(k("Coxa de Frango Assada"), k("coxa assada"));
  assert.notEqual(k("Bife de frango acebolado"), k("Bife acebolado"));
  assert.notEqual(k("Penne ao molho branco"), k("Penne ao molho sugo"));
});
test("votação: tira o que vai todo dia, junta repetidos e agrupa", () => {
  const s = [{ id: "s1", nome: "", dias: { seg: dia(["Arroz Branco", "Feijão", "Massa caseira", "Bolinho de Arroz", "carreteiro"], ["Bife Acebolado"]), ter: dia(["Arroz", "Massa Caseira"], ["Bife de gado acebolado"]) } }];
  assert.deepEqual(K.opcoesDaVotacao(s).map((o) => `${o.grupo}: ${o.nome}`), ["Massas: Massa caseira", "Arroz: Carreteiro", "Batata, polenta e outros: Bolinho de arroz", "Carnes: Bife acebolado"]);
});
test("resumo: conta quem comeu e quem marcou, uma vez por marmita", () => {
  const peds = new Map([["a", pedido], ["b", { ...pedido, id: "b", pratos: ["Carreteiro"], proteina: "" }]]);
  const r = K.resumoPratos([{ pedido_id: "a", data: "2026-12-21", nota: "ruim", pratos: ["Carreteiro"], motivos: ["Fria"] }, { pedido_id: "b", data: "2026-12-21", nota: "boa", pratos: [], motivos: [] }, { pedido_id: "sumiu", data: "2026-12-21", nota: "ruim", pratos: ["X"], motivos: [] }], peds);
  assert.deepEqual(r, [{ nome: "Carreteiro", comeram: 2, queixas: 1, dias: ["2026-12-21"], motivo: "Fria" }]);
  const d = K.resumoDias([{ data: "1", nota: "boa" }, { data: "1", nota: "ruim" }, { data: "1", nota: "ruim" }, { data: "2", nota: "boa" }], ["1", "2"]);
  assert.equal(K.piorDia(d), "1");
  assert.equal(K.piorDia(K.resumoDias([], ["1"])), null);
});

// ---- Web Push ----
const RFC = {
  p256dh: "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4", auth: "BTBZMqHH6r4Tts7J_aSIgg",
  privada: "yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw", sal: "DGv6ra1nlYgDCS1FRnbzlw",
  corpo: "DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN",
};
test("aviso cifrado igual ao exemplo oficial (RFC 8291)", () => {
  assert.equal(W.cifrar("When I grow up, I want to be a watermelon", RFC, RFC).toString("base64url"), RFC.corpo);
});
test("o celular consegue abrir o aviso com acento, e a assinatura confere", () => {
  const cel = createECDH("prime256v1"); const pub = cel.generateKeys(); const auth = randomBytes(16);
  const c = W.cifrar("Pedidos abertos para terça", { p256dh: pub.toString("base64url"), auth: auth.toString("base64url") });
  const sal = c.subarray(0, 16), srv = c.subarray(21, 86), h = (k, s, i, n) => Buffer.from(hkdfSync("sha256", k, s, i, n));
  const ikm = h(cel.computeSecret(srv), auth, Buffer.concat([Buffer.from("WebPush: info\0"), pub, srv]), 32);
  const x = createDecipheriv("aes-128-gcm", h(ikm, sal, "Content-Encoding: aes128gcm\0", 16), h(ikm, sal, "Content-Encoding: nonce\0", 12));
  x.setAuthTag(c.subarray(-16));
  assert.equal(Buffer.concat([x.update(c.subarray(86, -16)), x.final()]).subarray(0, -1).toString("utf8"), "Pedidos abertos para terça");
  for (let i = 0; i < 40; i++) {
    const k = W.novaChaveVapid(); const p = Buffer.from(k.publica, "base64url");
    assert.equal(Buffer.from(k.privada, "base64url").length, 32);
    const [, jwt, chave] = W.autorizacao("https://fcm.googleapis.com/fcm/send/abc", k, "https://x.y").match(/^vapid t=(.+), k=(.+)$/);
    const [a, b, s] = jwt.split(".");
    const key = createPublicKey({ key: { kty: "EC", crv: "P-256", x: p.subarray(1, 33).toString("base64url"), y: p.subarray(33).toString("base64url") }, format: "jwk" });
    assert.ok(verify("sha256", Buffer.from(`${a}.${b}`), { key, dsaEncoding: "ieee-p1363" }, Buffer.from(s, "base64url")));
    assert.equal(JSON.parse(Buffer.from(b, "base64url")).aud, "https://fcm.googleapis.com");
    assert.equal(chave, k.publica);
  }
});
test("só aceita endereço de aviso de navegador", () => {
  for (const u of ["https://fcm.googleapis.com/fcm/send/x", "https://web.push.apple.com/QG", "https://updates.push.services.mozilla.com/wpush/v2/x", "https://wns2-par02p.notify.windows.com/w/?token=x"]) assert.equal(W.enderecoDeAviso(u), true, u);
  for (const u of ["http://fcm.googleapis.com/x", "https://fcm.googleapis.com.mau.com/x", "https://maupush.apple.com/x", "https://169.254.169.254/", "https://fcm.googleapis.com:8443/x", "https://a@fcm.googleapis.com/", "", "x"]) assert.equal(W.enderecoDeAviso(u), false, u);
});
test("foto da marmita errada: só JPEG de verdade e de tamanho razoável", () => {
  const j = (b) => "data:image/jpeg;base64," + b.toString("base64");
  const boa = Buffer.concat([Buffer.from([0xff, 0xd8]), Buffer.alloc(300, 7)]);
  assert.deepEqual(K.fotoDoEnvio(j(boa)), boa);
  for (const x of [undefined, null, 5, "", {}, "data:image/png;base64,AAAA", "data:text/html;base64," + boa.toString("base64"), j(Buffer.alloc(300, 7)), j(Buffer.from([0xff, 0xd8])), j(Buffer.concat([boa, Buffer.alloc(2_400_000)]))]) assert.equal(K.fotoDoEnvio(x), null);
});
