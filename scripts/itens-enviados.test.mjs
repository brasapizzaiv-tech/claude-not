import test from "node:test";
import assert from "node:assert/strict";
import { itensEnviados } from "../src/lib/fiscal/itens-enviados.ts";

const coca = { numero_item: "2", descricao: "Coca Cola Lata", quantidade_comercial: "2.0000", valor_unitario_comercial: "7.00", valor_bruto: "14.00", valor_desconto: "1.40", codigo_ncm: "22021000", cfop: "5405", icms_situacao_tributaria: "500", cest: "0301100", pis_situacao_tributaria: "49", cofins_situacao_tributaria: "49" };
const buffet = { numero_item: "1", descricao: "Buffet", quantidade_comercial: "0.4500", valor_unitario_comercial: "79.9000", valor_bruto: "35.96", codigo_ncm: "21069090", cfop: "5102", icms_situacao_tributaria: "102" };

test("guarda o que foi enviado, com os nomes que a nota avulsa ja usava", () => {
  const [b, c] = itensEnviados([buffet, coca], [{ itemId: null, perfilId: null }, { itemId: "abc", perfilId: "p1" }]);
  assert.deepEqual(c, { itemId: "abc", perfilId: "p1", descricao: "Coca Cola Lata", qtd: 2, valorUnit: 7, n: 2, valorBruto: 14, valorDesconto: 1.4, ncm: "22021000", cfop: "5405", csosn: "500", cest: "0301100", pisCst: "49", cofinsCst: "49", ibsCbsCst: null, cClassTrib: null });
  assert.equal(b.qtd, 0.45);
  assert.equal(b.cest, null);
  assert.equal(b.pisCst, null);
  assert.equal(b.valorDesconto, 0);
});
test("IBS/CBS so aparece quando for enviado de verdade", () => {
  const [c] = itensEnviados([{ ...coca, ibs_cbs_situacao_tributaria: "000", ibs_cbs_classificacao_tributaria: "000001" }], [{ itemId: null, perfilId: null }]);
  assert.equal(c.ibsCbsCst, "000");
  assert.equal(c.cClassTrib, "000001");
});
test("listas de tamanhos diferentes e erro, nao grava pela metade", () => {
  assert.throws(() => itensEnviados([coca], []));
});
