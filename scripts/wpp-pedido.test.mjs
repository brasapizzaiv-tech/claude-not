// Pedido pela conversa (etapa 4 da atendente): regras puras de src/lib/wpp-pedido.ts.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  acharNome, horariosPerto, lerHorario, lerPedidoIA, montarBlocoPedir, montarParaPedido, montarResumo, normNome, pareceSim, esperaSim, resolverItens, linhaDaEntrega, textosDoPedidoCriado, ESQUEMA_PEDIDO, FRASE_CONFIRMA, PEDE_SIM,
} from "../src/lib/wpp-pedido.ts";
import { instrucoesAtendente, decidirEnvio, montarConversa, MAX_ENVIOS_DIA, MAX_ENVIOS_DIA_PEDIDO } from "../src/lib/wpp-atendente.ts";

const TRAD = {
  id: "trad", nome: "Marmita Tradicional", preco: 37,
  escolhas: [
    { id: "g-pratos", titulo: "Pratos quentes", papel: "pratos", min: 1, max: 4, repete: true, opcoes: [{ id: "arroz-b", nome: "Arroz branco", preco: 0 }, { id: "arroz-i", nome: "Arroz integral", preco: 0 }, { id: "feijao", nome: "Feijão", preco: 0 }, { id: "massa", nome: "Massa caseira", preco: 0 }, { id: "batata", nome: "Batata frita", preco: 0 }] },
    { id: "g-carne", titulo: "Carne", papel: "carnes", min: 0, max: 1, repete: true, opcoes: [{ id: "frango", nome: "Frango grelhado", preco: 0 }, { id: "bife", nome: "Bife acebolado", preco: 0 }] },
    { id: "g-salada", titulo: "Salada", papel: "outras", min: 0, max: 1, repete: false, opcoes: [{ id: "salada", nome: "SALADA: Beterraba e cenoura ralada", preco: 0 }] },
    { id: "g-adic", titulo: "Adicionais", papel: "outras", min: 0, max: 2, repete: true, opcoes: [{ id: "ad-batata", nome: "Batata Frita", preco: 6 }, { id: "ad-romana", nome: "Frango à Romana", preco: 9 }] },
  ],
};
const DIA = {
  id: "dia", nome: "Marmita do Dia", preco: 27,
  escolhas: [
    { id: "d-pratos", titulo: "Pratos quentes", papel: "pratos", min: 2, max: 4, repete: false, opcoes: [{ id: "d-arroz", nome: "Arroz branco", preco: 0 }, { id: "d-feijao", nome: "Feijão", preco: 0 }, { id: "d-aipim", nome: "Aipim cozido", preco: 0 }] },
    { id: "d-carne", titulo: "Carne", papel: "carnes", min: 0, max: 1, repete: false, opcoes: [{ id: "d-frango", nome: "Frango grelhado", preco: 0 }] },
  ],
};
const COCA = { id: "coca", nome: "Coca-Cola lata", preco: 7, escolhas: [] };
const PRODUTOS = [TRAD, DIA, COCA];
const item = (o) => ({ produto: "Marmita Tradicional", qtd: 1, pratos: [], carnes: [], outras: [], obs: "", ...o });

test("nomes: igual sem acento e caixa; o único que contém; dois que contêm viram dúvida", () => {
  assert.equal(normNome("SALADA: Beterraba e Cenoura"), "salada beterraba e cenoura");
  assert.deepEqual(acharNome(TRAD.escolhas[0].opcoes, "feijao"), { um: TRAD.escolhas[0].opcoes[2] });
  assert.equal(acharNome(TRAD.escolhas[1].opcoes, "frango").um.id, "frango");
  assert.equal(acharNome(TRAD.escolhas[1].opcoes, "Bifes acebolados").um.id, "bife", "plural não atrapalha");
  assert.deepEqual(acharNome(TRAD.escolhas[0].opcoes, "arroz").varios.map((o) => o.id), ["arroz-b", "arroz-i"]);
  assert.equal(acharNome(TRAD.escolhas[0].opcoes, "lasanha"), null);
  assert.equal(acharNome(TRAD.escolhas[0].opcoes, "  "), null);
  assert.equal(acharNome(PRODUTOS, "marmita tradicional").um.id, "trad");
  assert.ok("varios" in acharNome(PRODUTOS, "marmita"), "só 'marmita' não escolhe uma");
});

test("itens: marmita vira combo com as opções certas; item simples vira item", () => {
  const r = resolverItens([
    item({ pratos: ["Arroz branco", "feijão", "Arroz branco"], carnes: ["frango"], outras: ["salada", "Batata Frita"], obs: "sem cebola" }),
    { produto: "coca", qtd: 2, pratos: [], carnes: [], outras: [], obs: "" },
  ], PRODUTOS);
  assert.equal(r.ok, true);
  assert.deepEqual(r.linhas[0], { kind: "combo", itemId: "trad", opcaoIds: ["arroz-b", "feijao", "arroz-b", "frango", "salada", "ad-batata"], qtd: 1, obs: "sem cebola" });
  assert.deepEqual(r.linhas[1], { kind: "item", itemId: "coca", qtd: 2 });
  assert.deepEqual(r.itens[0].partes, [
    { titulo: "Pratos quentes", nomes: ["2× Arroz branco", "Feijão"] }, { titulo: "Carne", nomes: ["Frango grelhado"] },
    { titulo: "Salada", nomes: ["SALADA: Beterraba e cenoura ralada"] }, { titulo: "Adicionais", nomes: ["Batata Frita (+R$ 6,00, já no preço)"] },
  ]);
});

test("itens: 'batata frita' em pratos é o prato; em outras é o adicional pago", () => {
  const prato = resolverItens([item({ pratos: ["batata frita"] })], PRODUTOS);
  assert.deepEqual(prato.linhas[0].opcaoIds, ["batata"]);
  const adicional = resolverItens([item({ pratos: ["feijão"], outras: ["batata frita"] })], PRODUTOS);
  assert.deepEqual(adicional.linhas[0].opcaoIds, ["feijao", "ad-batata"]);
  // A IA pôs a carne no campo dos pratos: acha no grupo certo.
  const trocado = resolverItens([item({ pratos: ["feijão", "bife acebolado"] })], PRODUTOS);
  assert.deepEqual(trocado.linhas[0].opcaoIds, ["feijao", "bife"]);
});

test("itens: fora da regra volta como pergunta pronta para o cliente, sem pedido", () => {
  const msg = (itens) => { const r = resolverItens(itens, PRODUTOS); assert.equal(r.ok, false); return r.mensagem; };
  assert.match(msg([]), /o que você quer pedir/);
  assert.match(msg([item({ produto: "Pizza grande" })]), /Não consigo anotar "Pizza grande" por aqui/);
  assert.match(msg([item({ produto: "marmita", pratos: ["feijão"] })]), /pode ser Marmita Tradicional ou Marmita do Dia/);
  assert.match(msg([item({ pratos: ["arroz", "feijão"] })]), /"arroz" pode ser Arroz branco ou Arroz integral/);
  assert.match(msg([item({ pratos: ["lasanha"] })]), /não tem "lasanha"\. Tem: Arroz branco, Arroz integral, Feijão, Massa caseira, Batata frita\./);
  assert.match(msg([item({ carnes: ["frango"] })]), /falta escolher pratos quentes \(de 1 a 4\)/);
  assert.match(msg([item({ pratos: ["arroz branco", "arroz integral", "feijão", "massa", "arroz branco"] })]), /de 1 a 4 em pratos quentes, e você escolheu 5\. Qual fica de fora\?/);
  assert.match(msg([item({ pratos: ["feijão"], carnes: ["frango", "bife"] })]), /até 1 em carne, e você escolheu 2/);
  assert.match(msg([item({ produto: "Marmita do Dia", pratos: ["feijão"] })]), /Marmita do Dia falta escolher pratos quentes \(de 2 a 4\)/);
});

test("itens: grupo que não repete ignora a repetição; quantidade fica entre 1 e 20", () => {
  const r = resolverItens([item({ produto: "Marmita do Dia", qtd: 99, pratos: ["feijão", "feijão", "arroz branco"] })], PRODUTOS);
  assert.deepEqual(r.linhas[0].opcaoIds, ["d-feijao", "d-arroz"]);
  assert.equal(r.linhas[0].qtd, 20);
});

test("horário: aceita os jeitos de escrever; o que não entende vira null", () => {
  assert.equal(lerHorario(""), ""); assert.equal(lerHorario("agora"), ""); assert.equal(lerHorario("Para agora"), "");
  assert.equal(lerHorario("12:30"), "12:30"); assert.equal(lerHorario("12h30"), "12:30"); assert.equal(lerHorario("12h"), "12:00");
  assert.equal(lerHorario("1230"), "12:30"); assert.equal(lerHorario("9"), "09:00"); assert.equal(lerHorario("12 horas"), "12:00");
  assert.equal(lerHorario("meio-dia"), null); assert.equal(lerHorario("25:00"), null); assert.equal(lerHorario("12:75"), null);
  assert.deepEqual(horariosPerto(["11:00", "11:15", "11:30", "12:00", "12:15", "13:00"], "12:10", 3), ["11:30", "12:00", "12:15"]);
});

test("SIM: só mensagem curta de aceite, sem mudança nem dúvida", () => {
  for (const t of ["sim", "Sim!", "SIM", "s", "ss", "isso", "pode", "Pode sim", "pode confirmar", "confirma", "confirmo", "ok", "Ok, obrigado", "fechado", "certinho", "tá certo", "👍", "✅", "isso mesmo", "perfeito", "manda"]) {
    assert.equal(pareceSim(t), true, t);
  }
  for (const t of ["não", "nao", "n", "sim, mas troca o feijão por massa", "ok mas sem feijão", "sim e uma coca", "sim, e mais uma marmita", "tira o arroz", "espera", "cancela", "quanto fica a entrega?", "pode trocar a carne?", "sim também quero uma coca", "", "obrigado", "quero",
    "sim ".repeat(30), "falta a salada", "tá errado o endereço", "que horas chega?"]) {
    assert.equal(pareceSim(t), false, t);
  }
});

test("o SIM só vale depois de uma mensagem da loja que pediu o SIM", () => {
  assert.equal(esperaSim(FRASE_CONFIRMA), true);
  assert.equal(esperaSim(PEDE_SIM), true);
  assert.equal(esperaSim("Em média 35 minutos. Se estiver tudo certo, responda *SIM* para eu confirmar."), true);
  assert.equal(esperaSim("Em média 35 minutos."), false);
  assert.equal(esperaSim("Pedido *nº 12* anotado ✅"), false);
  assert.equal(esperaSim(null), false);
});

const PROPOSTA = {
  entrada: {}, linhas: [], nome: "Ana", tipo: "entrega",
  itens: [{ qtd: 1, nome: "Marmita Tradicional", preco: 43, obs: "sem cebola", partes: [{ titulo: "Pratos quentes", nomes: ["Arroz branco", "Feijão"] }, { titulo: "Carne", nomes: ["Frango grelhado"] }] }, { qtd: 2, nome: "Coca-Cola lata", preco: 7, obs: "", partes: [] }],
  endereco: { logradouro: "Rua das Flores", numero: "120", complemento: "ap 3", bairro: "Centro", cidade: "Ivoti", referencia: "portão azul" },
  subtotal: 57, taxa: 6, taxaMotivo: null, total: 63, forma: "Dinheiro", formaRotulo: "Dinheiro", pix: false, trocoPara: 100, agendadoPara: null, quando: "agora (entrega em média em 40 min)",
};

test("resumo: itens com o valor, endereço, taxa, pagamento, total e o pedido de SIM", () => {
  const t = montarResumo(PROPOSTA);
  assert.match(t, /^Confere o seu pedido:\n\n\*1× Marmita Tradicional\*: R\$ 43,00\nPratos quentes: Arroz branco, Feijão\nCarne: Frango grelhado\nObs: sem cebola\n\n\*2× Coca-Cola lata\*: R\$ 14,00\n/);
  assert.match(t, /Entrega: Rua das Flores, 120 - ap 3 - Centro - Ivoti\nReferência: portão azul\nTaxa de entrega: R\$ 6,00\nPara: agora \(entrega em média em 40 min\)\nPagamento: Dinheiro \(troco para R\$ 100,00\)\n\n\*Total: R\$ 63,00\*\n\n/);
  assert.ok(t.endsWith(FRASE_CONFIRMA));
  assert.equal(esperaSim(t), true, "o resumo pede o SIM");
  const ret = montarResumo({ ...PROPOSTA, tipo: "retirada", endereco: null, taxa: 0, total: 57, trocoPara: null, formaRotulo: "Pix agora", quando: "hoje às 12:00" });
  assert.match(ret, /Retirada no balcão\nPara: hoje às 12:00\nPagamento: Pix agora\n\n\*Total: R\$ 57,00\*/);
  assert.ok(!ret.includes("Taxa de entrega"));
  assert.match(montarResumo({ ...PROPOSTA, taxa: 0, taxaMotivo: "Tele grátis hoje" }), /Taxa de entrega: grátis \(Tele grátis hoje\)/);
});

test("pedido criado: confirmação com número e total; com Pix, o código vai sozinho na segunda mensagem", () => {
  const base = { numero: "12", total: 63, valorPix: null, copiaECola: null, prazoMin: 15, pixFalhou: false, aceito: false, link: "https://x/pedir/acompanhar/abc" };
  const [um, ...resto] = textosDoPedidoCriado(base);
  assert.equal(resto.length, 0);
  assert.match(um, /Pedido \*nº 12\* anotado ✅\nTotal: \*R\$ 63,00\*\nA loja confirma em instantes/);
  assert.match(um, /Acompanhe: https:\/\/x\/pedir\/acompanhar\/abc$/);
  assert.match(textosDoPedidoCriado({ ...base, aceito: true })[0], /Já está com a cozinha\./);
  assert.match(textosDoPedidoCriado({ ...base, aceito: true, agendado: "hoje às 12:15" })[0], /Confirmado para hoje às 12:15\./);
  assert.match(textosDoPedidoCriado({ ...base, aceito: false, agendado: "hoje às 12:15" })[0], /A loja confirma em instantes/);
  const pix = textosDoPedidoCriado({ ...base, valorPix: 63, copiaECola: "00020126PIXCODE" });
  assert.equal(pix.length, 2);
  assert.match(pix[0], /pague o Pix de \*R\$ 63,00\* em até 15 minutos/);
  assert.equal(pix[1], "00020126PIXCODE");
  assert.match(textosDoPedidoCriado({ ...base, pixFalhou: true })[0], /Não consegui gerar o código do Pix agora/);
});

test("leitura do que a IA devolveu: limpa, limita e recusa o que não serve", () => {
  assert.equal(lerPedidoIA(null), null);
  assert.equal(lerPedidoIA({ passo: "inventado" }), null);
  const p = lerPedidoIA({ passo: "fechar", itens: [{ produto: " Marmita  Tradicional ", qtd: 0, pratos: ["Feijão", "", 3], carnes: "frango", outras: [], obs: "x".repeat(500) }, { produto: "" }, "lixo"], tipo: "delivery", rua: "Rua A", numero: 12, troco_para: "50", horario: "12:00", pagamento: "Pix online" });
  assert.equal(p.passo, "fechar");
  assert.equal(p.itens.length, 1);
  assert.deepEqual({ produto: p.itens[0].produto, qtd: p.itens[0].qtd, pratos: p.itens[0].pratos, carnes: p.itens[0].carnes }, { produto: "Marmita Tradicional", qtd: 1, pratos: ["Feijão", "3"], carnes: [] });
  assert.equal(p.itens[0].obs.length, 200);
  assert.equal(p.tipo, "", "tipo que não existe fica vazio");
  assert.equal(p.numero, "12"); assert.equal(p.trocoPara, 50); assert.equal(p.cidade, "");
  assert.equal(lerPedidoIA({ passo: "nenhum", troco_para: -3 }).trocoPara, 0);
  // O esquema da resposta pede todos os campos (saída estruturada).
  assert.deepEqual([...ESQUEMA_PEDIDO.required].sort(), Object.keys(ESQUEMA_PEDIDO.properties).sort());
});

test("o bloco do que ela pode anotar: marmitas com a regra e o campo de cada escolha, itens simples, pagamento, cidades", () => {
  const t = montarBlocoPedir({
    produtos: PRODUTOS, cidades: ["Ivoti", "Dois Irmãos"],
    formas: [{ nome: "Pix online", rotulo: "Pix agora", tipo: "pix", explica: "recebe o código aqui" }, { nome: "Dinheiro", rotulo: "Dinheiro", tipo: "dinheiro" }, { nome: "Cartão", rotulo: "Cartão na entrega", tipo: "cartao" }],
  });
  assert.match(t, /### Marmita Tradicional \(R\$ 37,00\)\n- Pratos quentes \(de 1 a 4, pode repetir; vai no campo "pratos"\): Arroz branco; Arroz integral; Feijão; Massa caseira; Batata frita\.\n- Carne \(até 1, pode repetir; vai no campo "carnes"\): Frango grelhado; Bife acebolado\./);
  assert.match(t, /- Adicionais \(até 2, pode repetir; vai no campo "outras"\): Batata Frita \(\+R\$ 6,00\); Frango à Romana \(\+R\$ 9,00\)\./);
  assert.match(t, /### Marmita do Dia \(R\$ 27,00\)\n- Pratos quentes \(de 2 a 4; vai no campo "pratos"\)/);
  assert.match(t, /### Itens sem escolha[^\n]*\nCoca-Cola lata\./);
  assert.match(t, /- Pix online \(diga ao cliente: "Pix agora"\): recebe o código aqui\n- Dinheiro\n- Cartão \(diga ao cliente: "Cartão na entrega"\)/);
  assert.match(t, /atende Ivoti, Dois Irmãos\. Pergunte a cidade/);
  assert.match(montarBlocoPedir({ produtos: [], formas: [], cidades: [] }), /não há nada que dê para anotar pela conversa/);
});

test("o bloco de agora do cliente: para já, horários, só retirada, endereços e resumo esperando", () => {
  const t = montarParaPedido({ paraJa: true, fechaEm: "13:30", tempoEntrega: 40, tempoRetirada: 20, horarios: ["12:00", "12:15"], soRetirada: true, enderecos: ["Rua A, 1 - Centro"], resumoEsperando: { hora: "11:42", total: 63 } });
  assert.match(t, /Para já: sim, até as 13:30 \(entrega em média 40 min; retirada em média 20 min\)\./);
  assert.match(t, /Horários de hoje para agendar: 12:00, 12:15\./);
  assert.match(t, /só com retirada/);
  assert.match(t, /já recebeu: 1\) Rua A, 1 - Centro/);
  assert.match(t, /Resumo esperando o SIM do cliente: enviado às 11:42, total R\$ 63,00\./);
  const f = montarParaPedido({ paraJa: false, fechaEm: null, tempoEntrega: 40, tempoRetirada: 20, horarios: [], soRetirada: false, enderecos: [], resumoEsperando: null });
  assert.match(f, /Para já: não/); assert.match(f, /agendar: nenhum\./); assert.match(f, /SIM do cliente: nenhum\./);
});

test("instruções: sem o interruptor o texto é o de sempre; com ele, ela anota e o sistema é quem soma e cria", () => {
  const antes = instrucoesAtendente("Brasa");
  assert.equal(instrucoesAtendente("Brasa", { anotaPedido: false }), antes);
  assert.match(antes, /Você não anota pedido na conversa/);
  assert.ok(!antes.includes("Anotando um pedido"));
  const com = instrucoesAtendente("Brasa", { anotaPedido: true });
  assert.ok(!com.includes("Você não anota pedido na conversa"));
  assert.match(com, /Você anota pedido pela conversa, mas só do que está no bloco "Pedido pela conversa"/);
  assert.match(com, /Nunca escreva o total do pedido, a taxa de entrega nem "pedido confirmado"/);
  assert.match(com, /"confirmar": a última mensagem da loja é o resumo/);
  assert.match(com, /termine com: "Se estiver tudo certo, responda \*SIM\* para eu confirmar\."/);
  assert.match(com, /Marmita e pizza você anota pela conversa/);
  assert.match(com, /"pedido": o que está em "Anotando um pedido"/);
});

test("o bloco do pedido entra na conversa antes das mensagens; o limite de respostas sobe só com o pedido ligado", () => {
  const vez = { deEm: 1, ateEm: 2, aberta: true, ultima: { id: "m1" }, contexto: [], mensagens: [{ id: "m1", direcao: "entrada", texto: "quero uma marmita", tipo: "text", em: Date.parse("2026-12-14T14:00:00Z") }] };
  const t = montarConversa(vez, { nome: "Ana", agora: Date.parse("2026-12-14T14:01:00Z"), situacao: "aberto", pedidos: [], paraPedido: "## Para anotar pedido agora\nPara já: sim." });
  assert.ok(t.indexOf("## Para anotar pedido agora") > 0 && t.indexOf("## Para anotar pedido agora") < t.indexOf("## Conversa até aqui"));
  assert.ok(!montarConversa(vez, { nome: "Ana", agora: Date.parse("2026-12-14T14:01:00Z"), situacao: "aberto", pedidos: [] }).includes("Para anotar pedido"));
  const agora = Date.parse("2026-12-14T14:05:00Z");
  const daIA = Array.from({ length: MAX_ENVIOS_DIA }, (_, i) => ({ id: `s${i}`, direcao: "saida", texto: "x", tipo: null, em: agora - 3600_000 - i * 1000, origem: "ia" }));
  const base = { rascunho: { assunto: "fazer_pedido", acao: "responder", resposta: "oi" }, vez: { ateEm: agora - 60_000, aberta: true }, conversa: daIA, agora, assuntos: ["fazer_pedido"], avisaEspera: false };
  assert.equal(decidirEnvio(base).enviar, false);
  assert.equal(decidirEnvio({ ...base, maxEnvios: MAX_ENVIOS_DIA_PEDIDO }).enviar, true);
});

// 18/12/2026: a cliente escolheu a pizza inteira pela conversa e a atendente só sabia mandar o link.
const op = (id, nome, preco) => ({ id, nome, preco });
const PIZZAS = [
  { id: "broto", nome: "Pizza Broto 25cm", maxSabores: 1, sabores: [op("cal", "Calabresa com Cebola", 62)], bordas: [] },
  { id: "grande", nome: "Pizza Grande 35cm", maxSabores: 3,
    sabores: [op("lom", "Lombo Canadense", 86), op("abx", "Lombo com Abacaxi", 86), op("4q", "Quatro Queijos", 86), op("fc", "Frango com Catupiry", 86), op("bac", "Bacon", 86)],
    bordas: [op("bc", "Borda de Catupiry", 15), op("bmc", "Borda Milho Catupiry", 15), op("bv", "Borda Vulcão Catupiry", 25)] },
];
const pizza = (o) => ({ produto: "Pizza Grande 35cm", qtd: 1, pratos: [], carnes: [], outras: [], sabores: [], borda: "", obs: "", ...o });

test("pizza pela conversa: tamanho, três sabores e borda viram a linha do pedido", () => {
  const r = resolverItens([pizza({ sabores: ["lombo canadense", "quatro queijos", "frango com catupiry"], borda: "borda de catupiry" }), item({ produto: "coca", pratos: [] })], PRODUTOS, PIZZAS);
  assert.equal(r.ok, true);
  assert.deepEqual(r.linhas[0], { kind: "pizza", tamanhoId: "grande", saborIds: ["lom", "4q", "fc"], bordaId: "bc", qtd: 1 });
  assert.equal(r.linhas[1].kind, "item");
  assert.deepEqual(r.itens[0].partes, [{ titulo: "Sabores", nomes: ["Lombo Canadense", "Quatro Queijos", "Frango com Catupiry"] }, { titulo: "Borda", nomes: ["Catupiry (+R$ 15,00, já no preço)"] }]);
  const g = resolverItens([pizza({ produto: "grande", sabores: ["Bacon"], borda: "catupiry", qtd: 2 })], PRODUTOS, PIZZAS);
  assert.deepEqual([g.linhas[0].bordaId, g.linhas[0].qtd], ["bc", 2]);
  for (const b of ["", "sem borda", "borda normal", "não"]) assert.equal(resolverItens([pizza({ sabores: ["Bacon"], borda: b })], PRODUTOS, PIZZAS).linhas[0].bordaId, null, b);
});

test("pizza pela conversa: na dúvida pergunta, nunca troca o sabor", () => {
  const msg = (o) => { const r = resolverItens([pizza(o)], PRODUTOS, PIZZAS); assert.equal(r.ok, false); return r.mensagem; };
  assert.match(msg({ produto: "pizza", sabores: ["Bacon"] }), /Qual o tamanho da pizza\? Temos Pizza Broto 25cm ou Pizza Grande 35cm/);
  assert.match(msg({}), /Quais sabores você quer na Pizza Grande 35cm\? Dá para escolher até 3/);
  assert.match(msg({ sabores: ["lombo"] }), /pode ser Lombo Canadense ou Lombo com Abacaxi/);
  assert.match(msg({ sabores: ["Frango com Bacon"] }), /não temos o sabor "Frango com Bacon"/, "não vira Bacon");
  assert.match(msg({ sabores: ["Lombo Canadense", "Bacon", "Quatro Queijos", "Frango com Catupiry"] }), /até 3 sabores, e você escolheu 4/);
  assert.match(msg({ sabores: ["Bacon"], borda: "cheddar" }), /Não temos a borda "cheddar".*Borda de Catupiry/);
  assert.match(msg({ produto: "Pizza Broto 25cm", sabores: ["calabresa"], borda: "catupiry" }), /não tem borda recheada/);
  // Fora do horário das pizzas a lista vem vazia: não anota.
  assert.match(resolverItens([pizza({ sabores: ["Bacon"] })], PRODUTOS).mensagem, /Não consigo anotar "Pizza Grande 35cm"/);
});

test("resumo guardado antes da pizza (sem sabores nem borda) continua valendo", () => {
  const { sabores: _s, borda: _b, ...velho } = pizza({ produto: "coca" });
  assert.equal(resolverItens([velho], PRODUTOS, PIZZAS).ok, true);
  assert.deepEqual([_s, _b], [[], ""]);
});

test("o bloco do pedido diz como anotar a pizza", () => {
  const t = montarBlocoPedir({ produtos: [], pizzas: PIZZAS, formas: [], cidades: [] });
  assert.match(t, /- Pizza Broto 25cm: 1 sabor, sem borda recheada\./);
  assert.match(t, /- Pizza Grande 35cm: de 1 a 3 sabores, borda recheada se o cliente quiser\./);
  assert.match(t, /O resto do cardápio \(combo e/);
});

// 21/12/2026: a cliente pediu duas carnes na Tradicional e a atendente insistiu em "só uma" e ofereceu outra marmita.
const HOJE = {
  id: "trad", nome: "Marmita Tradicional", preco: 37,
  escolhas: [
    { id: "g-pratos", titulo: "Pratos quentes", papel: "pratos", min: 1, max: 4, repete: true, opcoes: [op("arroz", "Arroz branco", 0), op("feijao", "Feijão", 0), op("pure", "Purê de batata", 0), op("massa", "Massa caseira", 0), op("lasanha", "Lasanha", 0)] },
    { id: "g-carne", titulo: "Carne", papel: "carnes", min: 0, max: 1, repete: true, opcoes: [op("grelhada", "Carne grelhada", 0), op("costelinha", "Costelinha suína assada", 0), op("laranja", "Frango com molho de laranja", 0)] },
    { id: "g-adic", titulo: "Adicionais", papel: "outras", min: 0, max: 2, repete: true, opcoes: [op("a-grelhada", "Carne Grelhada", 13), op("a-costelinha", "Costelinha Suína Assada", 9), op("a-arroz", "Arroz Branco", 5), op("a-pure", "Purê de Batata", 6)] },
  ],
};
test("segunda carne: vai como adicional e cobra a mais barata, em qualquer ordem", () => {
  for (const carnes of [["Carne grelhada", "Costelinha suína assada"], ["costelinha", "grelhada"]]) {
    const r = resolverItens([item({ pratos: ["arroz", "feijão", "purê", "massa"], carnes })], [HOJE]);
    assert.equal(r.ok, true);
    assert.deepEqual(r.linhas[0].opcaoIds, ["arroz", "feijao", "pure", "massa", "grelhada", "a-costelinha"]);
    assert.deepEqual(r.itens[0].partes.at(-1), { titulo: "Adicionais", nomes: ["Costelinha Suína Assada (+R$ 9,00, já no preço)"] });
  }
});
test("segunda carne: a que não é vendida como adicional fica sendo a da marmita; sem adicional nenhum, explica a regra", () => {
  const r = resolverItens([item({ pratos: ["arroz"], carnes: ["grelhada", "frango com molho de laranja"] })], [HOJE]);
  assert.deepEqual(r.linhas[0].opcaoIds, ["arroz", "laranja", "a-grelhada"]);
  assert.match(resolverItens([item({ pratos: ["arroz"], carnes: ["laranja", "laranja"] })], [HOJE]).mensagem, /até 1 em carne, e você escolheu 2/);
  // A IA já separou: fica como ela pôs.
  assert.deepEqual(resolverItens([item({ pratos: ["arroz"], carnes: ["costelinha"], outras: ["Carne Grelhada"] })], [HOJE]).linhas[0].opcaoIds, ["arroz", "costelinha", "a-grelhada"]);
  // Quatro carnes: três adicionais não cabem nos dois do grupo.
  assert.match(resolverItens([item({ pratos: ["arroz"], carnes: ["grelhada", "grelhada", "costelinha", "costelinha"] })], [HOJE]).mensagem, /até 2 em adicionais, e você escolheu 3/);
});
test("quinto prato quente: também entra como adicional quando existe", () => {
  const r = resolverItens([item({ pratos: ["arroz", "feijão", "purê", "massa", "lasanha"] })], [HOJE]);
  assert.deepEqual(r.linhas[0].opcaoIds, ["feijao", "pure", "massa", "lasanha", "a-arroz"]);
});
test("o bloco diz com o preço que a carne a mais pode, e onde não pode", () => {
  const t = montarBlocoPedir({ produtos: [HOJE, DIA], formas: [], cidades: [] });
  assert.match(t, /- Carne a mais: PODE, como adicional pago: Carne grelhada \+R\$ 13,00; Costelinha suína assada \+R\$ 9,00\. Já vem com 1;/);
  assert.match(t, /- Prato quente a mais: PODE, como adicional pago: Arroz branco \+R\$ 5,00; Purê de batata \+R\$ 6,00\./);
  assert.match(t, /- Carne a mais: esta marmita não tem \(quem quer mais carne pode pedir a Marmita Tradicional\)\./);
  const com = instrucoesAtendente("Brasa", { anotaPedido: true });
  assert.match(com, /Não pergunte qual fica como principal, não diga que só cabe uma e não ofereça outra marmita/);
});
test("valor da entrega no meio da conversa: grátis, com taxa, fora da área e sem achar", () => {
  const end = { rua: "Rua Tal", numero: "100" };
  const g = linhaDaEntrega(end, { tipo: "valor", taxa: 0 });
  assert.equal(g.linha, "Entrega em Rua Tal, 100: *grátis*");
  // A mesma entrega com a rua escrita de outro jeito não se repete.
  assert.ok(linhaDaEntrega({ rua: "R. Tal", numero: "100" }, { tipo: "valor", taxa: 0 }).linha.includes(g.chave));
  assert.equal(linhaDaEntrega(end, { tipo: "valor", taxa: 6, gratisAcimaDe: 60 }).linha, "Entrega em Rua Tal, 100: *R$ 6,00* (grátis em pedido a partir de R$ 60,00)");
  // Sem a cidade ainda: avisa com qual fez a conta, e não repete depois que ele confirma.
  const semCidade = linhaDaEntrega(end, { tipo: "valor", taxa: 0, seForEm: "Ivoti" }).linha;
  assert.equal(semCidade, "Entrega em Rua Tal, 100: *grátis*, se for em Ivoti");
  assert.ok(semCidade.includes(g.chave));
  assert.match(linhaDaEntrega(end, { tipo: "fora" }).linha, /fora da nossa área de entrega\. Se quiser, dá para retirar/);
  assert.match(linhaDaEntrega(end, { tipo: "nao_achei" }).linha, /não encontrei no mapa\. Me confirma a rua/);
});
