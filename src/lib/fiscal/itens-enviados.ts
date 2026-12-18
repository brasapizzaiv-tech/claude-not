// O que foi mandado para a Focus em cada item da nota, guardado em
// nfce_emitidas.itens (pedido do Rafael, 18/12/2026). Lido do próprio payload
// da Focus, e não do perfil: se o perfil mudar depois, a nota antiga continua
// dizendo o que saiu nela. Sem import nenhum: testado em
// scripts/itens-enviados.test.mjs.

/** Os campos do item da Focus que interessam aqui (NFC-e e NF-e). */
export type ItemDaFocus = {
  numero_item: string;
  descricao: string;
  quantidade_comercial: string;
  valor_unitario_comercial: string;
  valor_bruto: string;
  valor_desconto?: string;
  codigo_ncm: string;
  cfop: string;
  icms_situacao_tributaria: string;
  cest?: string;
  pis_situacao_tributaria?: string;
  cofins_situacao_tributaria?: string;
  /** Ainda não enviados (calculadora desligada); ficam null até serem. */
  ibs_cbs_situacao_tributaria?: string;
  ibs_cbs_classificacao_tributaria?: string;
};

export type OrigemDoItem = { itemId: string | null; perfilId: string | null };

/** Uma linha de nfce_emitidas.itens. As 5 primeiras chaves são as que a nota
 *  avulsa já gravava (mesmos nomes), o resto é o fiscal enviado. */
export type ItemEnviado = {
  itemId: string | null;
  perfilId: string | null;
  descricao: string;
  qtd: number;
  valorUnit: number;
  n: number;
  valorBruto: number;
  valorDesconto: number;
  ncm: string;
  cfop: string;
  csosn: string;
  cest: string | null;
  pisCst: string | null;
  cofinsCst: string | null;
  ibsCbsCst: string | null;
  cClassTrib: string | null;
};

const num = (v: string | undefined) => (v ? Number(v) || 0 : 0);
const texto = (v: string | undefined) => (v && v.trim() ? v.trim() : null);

/** `origens[i]` é o item do cardápio e o perfil do `itens[i]` (mesma ordem). */
export function itensEnviados(itens: ItemDaFocus[], origens: OrigemDoItem[]): ItemEnviado[] {
  if (origens.length !== itens.length) throw new Error("itensEnviados: listas de tamanhos diferentes");
  return itens.map((it, i) => ({
    itemId: origens[i].itemId,
    perfilId: origens[i].perfilId,
    descricao: it.descricao,
    qtd: num(it.quantidade_comercial),
    valorUnit: num(it.valor_unitario_comercial),
    n: Number(it.numero_item),
    valorBruto: num(it.valor_bruto),
    valorDesconto: num(it.valor_desconto),
    ncm: it.codigo_ncm,
    cfop: it.cfop,
    csosn: it.icms_situacao_tributaria,
    cest: texto(it.cest),
    pisCst: texto(it.pis_situacao_tributaria),
    cofinsCst: texto(it.cofins_situacao_tributaria),
    ibsCbsCst: texto(it.ibs_cbs_situacao_tributaria),
    cClassTrib: texto(it.ibs_cbs_classificacao_tributaria),
  }));
}
