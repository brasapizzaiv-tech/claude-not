// Espelho da nota de compra: lê o XML guardado (nota_xml, migration 0365) e
// devolve tudo o que a folha "Ver a nota" mostra. Sem dependências (testado em
// scripts/nfe-espelho.test.mjs). O documento com validade continua sendo o XML:
// o espelho é só para ler e imprimir.

/** Maior XML que o sistema guarda (uma NF-e comum tem de 10 a 60 KB). */
export const MAX_XML_NOTA = 3 * 1024 * 1024;

const escapa = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Miolo da primeira tag `<t ...>...</t>` (aceita atributos; não confunde `<IE>` com `<IEST>`). */
function bloco(x: string, t: string): string {
  const m = x.match(new RegExp(`<${escapa(t)}(?:\\s[^>]*)?>([\\s\\S]*?)</${escapa(t)}>`));
  return m ? m[1] : "";
}

function blocos(x: string, t: string): string[] {
  return x.match(new RegExp(`<${escapa(t)}(?:\\s[^>]*)?>[\\s\\S]*?</${escapa(t)}>`, "g")) ?? [];
}

/** Texto de dentro do XML: tira as entidades (&amp; vira &). */
export function textoXml(s: string): string {
  return (s || "")
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&#x([0-9a-f]+);/gi, (_, h: string) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d: string) => String.fromCodePoint(Number(d)))
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();
}

const txt = (x: string, t: string) => textoXml(bloco(x, t));
const num = (x: string, t: string) => Number(bloco(x, t).trim()) || 0;
const digitos = (s: string) => (s || "").replace(/\D/g, "");

/** A chave de acesso (44 números) de dentro do XML, ou "" quando não é NF-e. */
export function chaveDoXml(xml: string): string {
  return ((xml || "").match(/<infNFe[^>]*\bId="NFe(\d{44})"/) || [])[1] ?? "";
}

/** O XML serve para guardar? (é NF-e, tem a chave e não é grande demais) */
export function xmlGuardavel(xml: string): boolean {
  if (typeof xml !== "string" || xml.length === 0 || xml.length > MAX_XML_NOTA) return false;
  return chaveDoXml(xml).length === 44;
}

/** Nome do arquivo que a pessoa baixa. */
export function nomeDoArquivoXml(chave: string): string {
  const c = digitos(chave);
  return c.length === 44 ? `NFe${c}.xml` : "nota.xml";
}

/** 4321 0612 ... (a chave em grupos de 4, como vem impressa na nota). */
export function chaveEmGrupos(chave: string): string {
  return digitos(chave).replace(/(\d{4})(?=\d)/g, "$1 ");
}

/** A chave do banco é mesmo uma chave de acesso? (rascunho à mão não tem) */
export function ehChaveDeAcesso(chave: string | null | undefined): boolean {
  return /^\d{44}$/.test(chave ?? "");
}

/** CNPJ ou CPF com pontos; o que não for nenhum dos dois volta como veio. */
export function documentoBR(doc: string): string {
  const d = digitos(doc);
  if (d.length === 14) return d.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, "$1.$2.$3/$4-$5");
  if (d.length === 11) return d.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, "$1.$2.$3-$4");
  return doc || "";
}

export type PessoaNfe = {
  nome: string;
  fantasia: string;
  documento: string; // CNPJ ou CPF, só números
  ie: string;
  endereco: string; // rua, número, complemento, bairro
  cidade: string; // Cidade/UF
  cep: string;
  fone: string;
};

export type ItemEspelho = {
  n: number;
  codigo: string;
  descricao: string;
  ncm: string;
  cfop: string;
  unidade: string;
  qtd: number;
  valorUnit: number;
  valorProdutos: number;
  desconto: number;
  icmsSt: number;
  ipi: number;
  obs: string;
};

export type EspelhoNfe = {
  chave: string;
  modelo: string;
  numero: string;
  serie: string;
  natureza: string;
  /** "0" entrada, "1" saída (do ponto de vista de quem emitiu). */
  tipo: string;
  emissao: string | null; // AAAA-MM-DD
  emissaoHora: string | null; // HH:MM
  saida: string | null;
  protocolo: string;
  autorizadaEm: string | null; // AAAA-MM-DD
  /** Homologação = nota de teste, sem valor. */
  homologacao: boolean;
  emitente: PessoaNfe;
  destinatario: PessoaNfe;
  itens: ItemEspelho[];
  totais: {
    produtos: number;
    frete: number;
    seguro: number;
    desconto: number;
    outras: number;
    ipi: number;
    baseIcms: number;
    icms: number;
    baseSt: number;
    icmsSt: number;
    fcpSt: number;
    nota: number;
  };
  duplicatas: { numero: string; vencimento: string | null; valor: number }[];
  pagamentos: { forma: string; valor: number }[];
  frete: { por: string; transportadora: string; documento: string; placa: string; volumes: string; especie: string; pesoLiquido: number; pesoBruto: number };
  obs: string;
  obsFisco: string;
};

const FORMAS: Record<string, string> = {
  "01": "Dinheiro",
  "02": "Cheque",
  "03": "Cartão de crédito",
  "04": "Cartão de débito",
  "05": "Crédito da loja",
  "10": "Vale-alimentação",
  "11": "Vale-refeição",
  "12": "Vale-presente",
  "13": "Vale-combustível",
  "14": "Duplicata",
  "15": "Boleto",
  "16": "Depósito bancário",
  "17": "Pix",
  "18": "Transferência ou carteira digital",
  "19": "Programa de fidelidade",
  "20": "Pix",
  "90": "Sem pagamento",
  "99": "Outros",
};

const FRETE: Record<string, string> = {
  "0": "Por conta de quem vendeu (CIF)",
  "1": "Por conta de quem comprou (FOB)",
  "2": "Por conta de terceiros",
  "3": "Transporte próprio de quem vendeu",
  "4": "Transporte próprio de quem comprou",
  "9": "Sem frete",
};

function pessoa(x: string, ender: string): PessoaNfe {
  const e = bloco(x, ender);
  const rua = [txt(e, "xLgr"), txt(e, "nro")].filter(Boolean).join(", ");
  const cidade = [txt(e, "xMun"), txt(e, "UF")].filter(Boolean).join("/");
  return {
    nome: txt(x, "xNome"),
    fantasia: txt(x, "xFant"),
    documento: digitos(bloco(x, "CNPJ")) || digitos(bloco(x, "CPF")),
    ie: txt(x, "IE"),
    endereco: [rua, txt(e, "xCpl"), txt(e, "xBairro")].filter(Boolean).join(" · "),
    cidade,
    cep: digitos(bloco(e, "CEP")).replace(/^(\d{5})(\d{3})$/, "$1-$2"),
    fone: digitos(bloco(e, "fone")),
  };
}

const dia = (s: string) => (/^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(0, 10) : null);
const hora = (s: string) => (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(s) ? s.slice(11, 16) : null);

/** Lê o XML da NF-e (nfeProc ou só a NFe). Devolve null quando não é NF-e. */
export function lerEspelho(xml: string): EspelhoNfe | null {
  const chave = chaveDoXml(xml);
  if (!chave) return null;
  const inf = bloco(xml, "infNFe");
  const ide = bloco(inf, "ide");
  const tot = bloco(bloco(inf, "total"), "ICMSTot");
  const transp = bloco(inf, "transp");
  const transporta = bloco(transp, "transporta");
  const vol = bloco(transp, "vol");
  const adic = bloco(inf, "infAdic");
  const prot = bloco(bloco(xml, "protNFe"), "infProt");
  const dhEmi = bloco(ide, "dhEmi").trim() || bloco(ide, "dEmi").trim();
  const dhSai = bloco(ide, "dhSaiEnt").trim() || bloco(ide, "dSaiEnt").trim();

  const itens: ItemEspelho[] = blocos(inf, "det").map((det, i) => {
    const prod = bloco(det, "prod");
    const n = Number((det.match(/^<det[^>]*\bnItem="(\d+)"/) || [])[1]) || i + 1;
    return {
      n,
      codigo: txt(prod, "cProd"),
      descricao: txt(prod, "xProd"),
      ncm: txt(prod, "NCM"),
      cfop: txt(prod, "CFOP"),
      unidade: txt(prod, "uCom"),
      qtd: num(prod, "qCom"),
      valorUnit: num(prod, "vUnCom"),
      valorProdutos: num(prod, "vProd"),
      desconto: num(prod, "vDesc"),
      icmsSt: num(det, "vICMSST"),
      ipi: num(det, "vIPI"),
      obs: txt(det, "infAdProd"),
    };
  });

  return {
    chave,
    modelo: txt(ide, "mod"),
    numero: txt(ide, "nNF"),
    serie: txt(ide, "serie"),
    natureza: txt(ide, "natOp"),
    tipo: txt(ide, "tpNF"),
    emissao: dia(dhEmi),
    emissaoHora: hora(dhEmi),
    saida: dia(dhSai),
    protocolo: txt(prot, "nProt"),
    autorizadaEm: dia(bloco(prot, "dhRecbto").trim()),
    homologacao: txt(ide, "tpAmb") === "2",
    emitente: pessoa(bloco(inf, "emit"), "enderEmit"),
    destinatario: pessoa(bloco(inf, "dest"), "enderDest"),
    itens,
    totais: {
      produtos: num(tot, "vProd"),
      frete: num(tot, "vFrete"),
      seguro: num(tot, "vSeg"),
      desconto: num(tot, "vDesc"),
      outras: num(tot, "vOutro"),
      ipi: num(tot, "vIPI"),
      baseIcms: num(tot, "vBC"),
      icms: num(tot, "vICMS"),
      baseSt: num(tot, "vBCST"),
      icmsSt: num(tot, "vST"),
      fcpSt: num(tot, "vFCPST"),
      nota: num(tot, "vNF"),
    },
    duplicatas: blocos(bloco(inf, "cobr"), "dup").map((d, i) => ({
      numero: txt(d, "nDup") || String(i + 1),
      vencimento: dia(bloco(d, "dVenc").trim()),
      valor: num(d, "vDup"),
    })),
    pagamentos: blocos(bloco(inf, "pag"), "detPag").map((p) => {
      const cod = txt(p, "tPag");
      return { forma: FORMAS[cod] ?? (cod ? `Outra forma (código ${cod})` : "Não informada"), valor: num(p, "vPag") };
    }),
    frete: {
      por: FRETE[txt(transp, "modFrete")] ?? "",
      transportadora: txt(transporta, "xNome"),
      documento: digitos(bloco(transporta, "CNPJ")) || digitos(bloco(transporta, "CPF")),
      placa: txt(bloco(transp, "veicTransp"), "placa"),
      volumes: txt(vol, "qVol"),
      especie: txt(vol, "esp"),
      pesoLiquido: num(vol, "pesoL"),
      pesoBruto: num(vol, "pesoB"),
    },
    obs: txt(adic, "infCpl"),
    obsFisco: txt(adic, "infAdFisco"),
  };
}
