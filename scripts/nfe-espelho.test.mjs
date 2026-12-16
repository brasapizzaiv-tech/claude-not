// Arquivo XML da nota de compra (migration 0365): ler o espelho, a chave e o
// nome do arquivo. Tudo inventado. node --test scripts/nfe-espelho.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { MAX_XML_NOTA, chaveDoXml, chaveEmGrupos, documentoBR, ehChaveDeAcesso, lerEspelho, nomeDoArquivoXml, textoXml, xmlGuardavel } from "../src/lib/nfe-espelho.ts";

const CHAVE = "43261211222333000144550010000012341000012345";

const item = (n, extra = "") => `<det nItem="${n}"><prod><cProd>A${n}</cProd><cEAN>SEM GTIN</cEAN><xProd>COXAO MOLE RESF &amp; LIMPO ${n}</xProd><NCM>02013000</NCM><CFOP>5102</CFOP><uCom>KG</uCom><qCom>25.5000</qCom><vUnCom>40.1234</vUnCom><vProd>1023.15</vProd>${extra}</prod><imposto><ICMS><ICMS10><vBC>1023.15</vBC><vICMS>122.78</vICMS><vBCST>1200.00</vBCST><vICMSST>21.22</vICMSST></ICMS10></ICMS><IPI><IPITrib><vIPI>3.00</vIPI></IPITrib></IPI></imposto><infAdProd>Lote 7</infAdProd></det>`;

const nota = (miolo = "") => `<?xml version="1.0" encoding="UTF-8"?><nfeProc versao="4.00" xmlns="http://www.portalfiscal.inf.br/nfe"><NFe><infNFe versao="4.00" Id="NFe${CHAVE}">
<ide><cUF>43</cUF><natOp>VENDA DE MERCADORIA</natOp><mod>55</mod><serie>1</serie><nNF>1234</nNF><dhEmi>2026-12-09T08:15:00-03:00</dhEmi><dhSaiEnt>2026-12-10T06:00:00-03:00</dhSaiEnt><tpNF>1</tpNF><tpAmb>1</tpAmb></ide>
<emit><CNPJ>11222333000144</CNPJ><xNome>FRIGORIFICO DE MENTIRA LTDA</xNome><xFant>Frigo Teste</xFant><enderEmit><xLgr>Rua das Flores</xLgr><nro>100</nro><xCpl>Galpao 2</xCpl><xBairro>Centro</xBairro><xMun>Cidade Exemplo</xMun><UF>RS</UF><CEP>93900000</CEP><fone>5133334444</fone></enderEmit><IE>1234567890</IE><IEST>999</IEST></emit>
<dest><CNPJ>55666777000188</CNPJ><xNome>RESTAURANTE DE TESTE LTDA</xNome><enderDest><xLgr>Av. Principal</xLgr><nro>50</nro><xBairro>Vila</xBairro><xMun>Outra Cidade</xMun><UF>RS</UF><CEP>93901000</CEP></enderDest><IE>0987654321</IE></dest>
${item(1)}${item(2, "<vDesc>10.00</vDesc>")}
<total><ICMSTot><vBC>2046.30</vBC><vICMS>245.56</vICMS><vBCST>2400.00</vBCST><vST>42.44</vST><vFCPST>1.00</vFCPST><vProd>2046.30</vProd><vFrete>15.00</vFrete><vSeg>0.00</vSeg><vDesc>10.00</vDesc><vIPI>6.00</vIPI><vOutro>2.50</vOutro><vNF>2103.24</vNF></ICMSTot></total>
<transp><modFrete>0</modFrete><transporta><CNPJ>99888777000166</CNPJ><xNome>TRANSPORTES TESTE</xNome></transporta><veicTransp><placa>ABC1D23</placa><UF>RS</UF></veicTransp><vol><qVol>3</qVol><esp>CAIXA</esp><pesoL>51.000</pesoL><pesoB>53.500</pesoB></vol></transp>
<cobr><fat><nFat>1234</nFat><vOrig>2103.24</vOrig></fat><dup><nDup>001</nDup><dVenc>2026-12-14</dVenc><vDup>1051.62</vDup></dup><dup><nDup>002</nDup><dVenc>2026-12-16</dVenc><vDup>1051.62</vDup></dup></cobr>
<pag><detPag><tPag>15</tPag><vPag>2103.24</vPag></detPag></pag>
<infAdic><infAdFisco>Fisco: teste</infAdFisco><infCpl>Pedido 77 &lt;urgente&gt;   entregar cedo</infCpl></infAdic>${miolo}
</infNFe></NFe><protNFe versao="4.00"><infProt><tpAmb>1</tpAmb><chNFe>${CHAVE}</chNFe><dhRecbto>2026-12-09T08:16:10-03:00</dhRecbto><nProt>143260000123456</nProt><cStat>100</cStat></infProt></protNFe></nfeProc>`;

test("espelho: cabeçalho, emitente, destinatário, itens, valores, cobrança, frete e observações", () => {
  const e = lerEspelho(nota());
  assert.ok(e);
  assert.equal(e.chave, CHAVE);
  assert.deepEqual([e.modelo, e.numero, e.serie, e.natureza, e.tipo], ["55", "1234", "1", "VENDA DE MERCADORIA", "1"]);
  assert.deepEqual([e.emissao, e.emissaoHora, e.saida], ["2026-12-09", "08:15", "2026-12-10"]);
  assert.deepEqual([e.protocolo, e.autorizadaEm, e.homologacao], ["143260000123456", "2026-12-09", false]);

  assert.equal(e.emitente.nome, "FRIGORIFICO DE MENTIRA LTDA");
  assert.equal(e.emitente.fantasia, "Frigo Teste");
  assert.equal(e.emitente.documento, "11222333000144");
  assert.equal(e.emitente.ie, "1234567890", "IE não se confunde com IEST");
  assert.equal(e.emitente.endereco, "Rua das Flores, 100 · Galpao 2 · Centro");
  assert.deepEqual([e.emitente.cidade, e.emitente.cep, e.emitente.fone], ["Cidade Exemplo/RS", "93900-000", "5133334444"]);
  assert.equal(e.destinatario.nome, "RESTAURANTE DE TESTE LTDA", "o nome do destinatário não vem do emitente");
  assert.equal(e.destinatario.documento, "55666777000188");
  assert.equal(e.destinatario.endereco, "Av. Principal, 50 · Vila");

  assert.equal(e.itens.length, 2);
  assert.deepEqual(e.itens[0], { n: 1, codigo: "A1", descricao: "COXAO MOLE RESF & LIMPO 1", ncm: "02013000", cfop: "5102", unidade: "KG", qtd: 25.5, valorUnit: 40.1234, valorProdutos: 1023.15, desconto: 0, icmsSt: 21.22, ipi: 3, obs: "Lote 7" });
  assert.equal(e.itens[1].desconto, 10);
  assert.equal(e.itens[1].n, 2);

  assert.deepEqual(e.totais, { produtos: 2046.3, frete: 15, seguro: 0, desconto: 10, outras: 2.5, ipi: 6, baseIcms: 2046.3, icms: 245.56, baseSt: 2400, icmsSt: 42.44, fcpSt: 1, nota: 2103.24 });
  assert.deepEqual(e.duplicatas, [
    { numero: "001", vencimento: "2026-12-14", valor: 1051.62 },
    { numero: "002", vencimento: "2026-12-16", valor: 1051.62 },
  ]);
  assert.deepEqual(e.pagamentos, [{ forma: "Boleto", valor: 2103.24 }]);
  assert.deepEqual(e.frete, { por: "Por conta de quem vendeu (CIF)", transportadora: "TRANSPORTES TESTE", documento: "99888777000166", placa: "ABC1D23", volumes: "3", especie: "CAIXA", pesoLiquido: 51, pesoBruto: 53.5 });
  assert.equal(e.obs, "Pedido 77 <urgente> entregar cedo", "tira as entidades e junta os espaços");
  assert.equal(e.obsFisco, "Fisco: teste");
});

test("espelho: nota sem protocolo, sem cobrança, de teste, forma desconhecida e arquivo que não é nota", () => {
  const semProt = nota().replace(/<protNFe[\s\S]*<\/protNFe>/, "");
  const e = lerEspelho(semProt);
  assert.deepEqual([e.protocolo, e.autorizadaEm], ["", null]);

  const pelada = nota().replace(/<cobr>[\s\S]*<\/cobr>/, "").replace(/<transp>[\s\S]*<\/transp>/, "").replace("<tPag>15</tPag>", "<tPag>77</tPag>").replace("<tpAmb>1</tpAmb></ide>", "<tpAmb>2</tpAmb></ide>");
  const p = lerEspelho(pelada);
  assert.deepEqual(p.duplicatas, []);
  assert.equal(p.pagamentos[0].forma, "Outra forma (código 77)");
  assert.equal(p.frete.por, "");
  assert.equal(p.frete.transportadora, "");
  assert.equal(p.homologacao, true);

  assert.equal(lerEspelho("<html>não é nota</html>"), null);
  assert.equal(lerEspelho(""), null);
});

test("chave, nome do arquivo e o que dá para guardar", () => {
  assert.equal(chaveDoXml(nota()), CHAVE);
  assert.equal(chaveDoXml("<resNFe><chNFe>" + CHAVE + "</chNFe></resNFe>"), "", "resumo da SEFAZ não é a nota");
  assert.equal(nomeDoArquivoXml(CHAVE), `NFe${CHAVE}.xml`);
  assert.equal(nomeDoArquivoXml("123"), "nota.xml");
  assert.equal(nomeDoArquivoXml('"; rm -rf'), "nota.xml", "nada de fora entra no nome do arquivo");
  assert.equal(chaveEmGrupos(CHAVE), "4326 1211 2223 3300 0144 5500 1000 0012 3410 0001 2345");
  assert.equal(ehChaveDeAcesso(CHAVE), true);
  assert.equal(ehChaveDeAcesso("RASCUNHO-2026-12-09-abc"), false);
  assert.equal(ehChaveDeAcesso(null), false);

  assert.equal(xmlGuardavel(nota()), true);
  assert.equal(xmlGuardavel(""), false);
  assert.equal(xmlGuardavel("<html></html>"), false);
  assert.equal(xmlGuardavel(nota("<x>" + "a".repeat(MAX_XML_NOTA) + "</x>")), false, "arquivo grande demais não é guardado");
});

test("textos e documentos", () => {
  assert.equal(textoXml("  A &amp; B &#233; &#xE9; <![CDATA[x < y]]>  "), "A & B é é x < y");
  assert.equal(textoXml("&amp;lt;"), "&lt;", "não desfaz a entidade duas vezes");
  assert.equal(documentoBR("11222333000144"), "11.222.333/0001-44");
  assert.equal(documentoBR("12345678901"), "123.456.789-01");
  assert.equal(documentoBR(""), "");
});
