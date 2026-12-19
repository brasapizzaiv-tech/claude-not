// Regras das ações do FINANCEIRO (categorias e contas a pagar), sem
// banco e sem import: testadas em scripts/financeiro-acoes.test.mjs. Quem lê o
// banco e chama as telas é o financeiro.ts.

export type CategoriaDre = { id: string; tipo: string; grupo: string; nome: string; ativo: boolean };

/** Onde a categoria entra no DRE. Receita e dedução ficam só na tela. */
export const PARTES: Record<string, string> = {
  cmv: "CMV (compras)", cmo: "CMO variável", tarifa: "Tarifas", despesa_fixa: "Despesas fixas",
  financeira: "Despesas financeiras", imposto: "Impostos", nao_operacional: "Não operacional",
};

export const semAcento = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim().replace(/\s+/g, " ");
export const brl = (n: number) => `R$ ${n.toFixed(2).replace(".", ",").replace(/\B(?=(\d{3})+(?=,))/g, ".")}`;
export const brData = (iso: string) => iso.split("-").reverse().join("/");

const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");
const dataCerta = (s: string) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(`${s}T12:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
};
/** Categorias que o sistema procura pelo NOME (nota, boleto, semana da equipe,
 *  entregadores, consumo dos sócios): mudar o nome ou desativar quebra o
 *  lançamento automático, então o conector não mexe. */
const DO_SISTEMA = /^(compras \(pedidos\)|despesas bancarias|consumo dos socios|outras despesas com pessoal|entregad.*|.*eventual.*diarista.*)$/;
export const categoriaDoSistema = (nome: string) => DO_SISTEMA.test(semAcento(nome));

const nomes = (cs: CategoriaDre[]) => cs.slice(0, 12).map((c) => `"${c.nome}"`).join(", ");

/** Confere o pedido de categoria nova contra as que já existem. */
export function conferirCategoria(args: Record<string, unknown>, todas: CategoriaDre[]): { nome: string; grupo: string; tipo: string; grupoNovo: boolean; parecidas: string[] } {
  const nome = str(args.nome).replace(/\s+/g, " ");
  if (nome.length < 2) throw new Error("Falta informar o nome da categoria.");
  if (nome.length > 60) throw new Error("O nome da categoria está comprido demais: no máximo 60 letras.");
  const n = semAcento(nome);
  const despesas = todas.filter((c) => PARTES[c.tipo]);
  const ativas = despesas.filter((c) => c.ativo);

  // "Marketing" já é um grupo: criar outra categoria com o nome dele só confunde.
  const doGrupo = ativas.filter((c) => semAcento(c.grupo) === n);
  if (doGrupo.length) throw new Error(`"${doGrupo[0].grupo}" já existe como grupo, com as categorias ${nomes(doGrupo)}. Use uma delas, ou diga o nome da categoria nova que falta nesse grupo.`);
  const igual = despesas.find((c) => semAcento(c.nome) === n);
  if (igual) throw new Error(`A categoria "${igual.nome}" já existe no grupo ${igual.grupo}${igual.ativo ? ". Use essa mesma." : ", desativada. Reative na tela Categorias do DRE em vez de criar outra."}`);

  const pedido = str(args.grupo).replace(/\s+/g, " ");
  if (!pedido) throw new Error("Falta informar o grupo da categoria (ex.: Marketing, Administrativas, Manutenção).");
  if (pedido.length > 40) throw new Error("O nome do grupo está comprido demais: no máximo 40 letras.");
  const irma = despesas.find((c) => semAcento(c.grupo) === semAcento(pedido));
  const parte = str(args.parte_do_dre);
  if (!irma && !PARTES[parte]) throw new Error(`O grupo "${pedido}" ainda não existe. Diga em que parte do DRE ele entra (${Object.keys(PARTES).join(", ")}) ou use um grupo que já existe: ${[...new Set(ativas.map((c) => c.grupo))].join(", ")}.`);
  const parecidas = ativas.filter((c) => { const x = semAcento(c.nome); return x.includes(n) || n.includes(x); }).map((c) => c.nome).slice(0, 5);
  return { nome, grupo: irma?.grupo ?? pedido, tipo: irma?.tipo ?? parte, grupoNovo: !irma, parecidas };
}

/** A categoria pelo nome: igual primeiro; senão a única que contém o pedaço. */
export function acharCategoria(termo: unknown, todas: CategoriaDre[]): CategoriaDre {
  const t = semAcento(str(termo));
  if (!t) throw new Error("Falta informar a categoria da conta.");
  const ativas = todas.filter((c) => c.ativo && PARTES[c.tipo]);
  const iguais = ativas.filter((c) => semAcento(c.nome) === t);
  const achadas = iguais.length ? iguais : ativas.filter((c) => semAcento(c.nome).includes(t));
  if (achadas.length === 1) return achadas[0];
  if (achadas.length > 1) throw new Error(`Mais de uma categoria combina com "${str(termo)}": ${achadas.slice(0, 8).map((c) => `"${c.nome}" (${c.grupo})`).join(", ")}. Diga qual.`);
  const doGrupo = ativas.filter((c) => semAcento(c.grupo).includes(t));
  if (doGrupo.length) throw new Error(`"${doGrupo[0].grupo}" é um grupo. Escolha a categoria dentro dele: ${nomes(doGrupo)}.`);
  throw new Error(`Não achei a categoria "${str(termo)}". Veja a lista em categorias_financeiras.`);
}

export type ContaPedida = {
  descricao: string; valor: number; vencimento: string; competencia: string;
  forma: string | null; repeticao: "nenhuma" | "parcelado" | "fixo"; vezes: number;
};

function lerValor(v: unknown): number {
  const valor = typeof v === "number" ? Math.round(v * 100) / 100 : NaN;
  if (!(valor > 0)) throw new Error("O valor precisa ser maior que zero.");
  if (valor > 200_000) throw new Error("Valor acima de R$ 200.000,00: faça direto na tela do Financeiro.");
  return valor;
}
function lerVencimento(v: unknown, hoje: string): string {
  const s = str(v);
  if (!dataCerta(s)) throw new Error("Falta o vencimento, uma data de verdade no formato AAAA-MM-DD.");
  const dias = (Date.parse(s) - Date.parse(hoje)) / 86400000;
  if (dias > 730 || dias < -365) throw new Error(`O vencimento ${brData(s)} está longe demais de hoje. Confira o ano.`);
  return s;
}
function lerMes(s: string): string {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(s)) throw new Error("O mês da despesa precisa estar no formato AAAA-MM.");
  return s;
}

/** Códigos das contas (o campo codigo de contas_a_pagar). */
export function lerCodigos(v: unknown, maximo = 8): string[] {
  const lista = [...new Set((Array.isArray(v) ? v : [v]).map((x) => str(x).toLowerCase()).filter(Boolean))];
  if (!lista.length) throw new Error("Falta o código da conta. Ele vem em contas_a_pagar.");
  if (lista.length > maximo) throw new Error(`No máximo ${maximo} contas por vez.`);
  if (lista.some((c) => !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(c))) throw new Error("Código de conta errado. Use o campo codigo de contas_a_pagar.");
  return lista;
}

/** Dia em que a conta foi paga: hoje, se não disser; nunca no futuro. */
export function lerDiaPago(v: unknown, hoje: string): string {
  const s = str(v) || hoje;
  if (!dataCerta(s)) throw new Error("O dia do pagamento precisa ser uma data de verdade no formato AAAA-MM-DD.");
  if (s > hoje) throw new Error("O dia do pagamento está no futuro. Marque como paga só depois de pagar.");
  if ((Date.parse(hoje) - Date.parse(s)) / 86400000 > 365) throw new Error("O dia do pagamento tem mais de um ano. Confira o ano.");
  return s;
}

export type ContaAtual = { descricao: string | null; valor: number; vencimento: string | null; data: string | null; categoria_id: string | null };
export type Correcao = { descricao?: string; valor?: number; vencimento?: string; data?: string; categoria_id?: string };

/** Só o que muda de verdade, com o antes e o depois escritos. */
export function conferirCorrecao(args: Record<string, unknown>, atual: ContaAtual, cats: CategoriaDre[], hoje: string): { muda: Correcao; antesDepois: string[] } {
  const muda: Correcao = {};
  const antesDepois: string[] = [];
  const tem = (k: string) => args[k] != null && args[k] !== "";
  if (tem("descricao")) {
    const d = str(args.descricao).replace(/\s+/g, " ");
    if (d.length < 2 || d.length > 120) throw new Error("A descrição precisa ter de 2 a 120 letras.");
    if (d !== atual.descricao) { muda.descricao = d; antesDepois.push(`Descrição: ${(atual.descricao ?? "(vazia)").slice(0, 60)} → ${d}`); }
  }
  if (tem("valor")) {
    const v = lerValor(args.valor);
    if (v !== Number(atual.valor)) { muda.valor = v; antesDepois.push(`Valor: ${brl(Number(atual.valor))} → ${brl(v)}`); }
  }
  if (tem("vencimento")) {
    const v = lerVencimento(args.vencimento, hoje);
    if (v !== atual.vencimento) { muda.vencimento = v; antesDepois.push(`Vencimento: ${atual.vencimento ? brData(atual.vencimento) : "(sem)"} → ${brData(v)}`); }
  }
  const mesAtual = (atual.data ?? "").slice(0, 7);
  if (tem("mes_da_despesa")) {
    const m = lerMes(str(args.mes_da_despesa));
    if (m !== mesAtual) { muda.data = `${m}-01`; antesDepois.push(`Mês no DRE: ${mesAtual.split("-").reverse().join("/") || "(sem)"} → ${m.split("-").reverse().join("/")}`); }
  }
  if (tem("categoria")) {
    const c = acharCategoria(args.categoria, cats);
    if (c.id !== atual.categoria_id) { muda.categoria_id = c.id; antesDepois.push(`Categoria: ${cats.find((x) => x.id === atual.categoria_id)?.nome ?? "(sem)"} → ${c.nome} (${c.grupo})`); }
  }
  if (!antesDepois.length) throw new Error("Nada mudaria: a conta já está assim, ou faltou dizer o que corrigir.");
  return { muda, antesDepois };
}

/** Confere a troca de nome ou de grupo de uma categoria. */
export function conferirTroca(cat: CategoriaDre, args: Record<string, unknown>, todas: CategoriaDre[]): { nome: string; grupo: string } {
  const nome = str(args.novo_nome).replace(/\s+/g, " ") || cat.nome;
  const pedido = str(args.novo_grupo).replace(/\s+/g, " ") || cat.grupo;
  if (nome.length < 2 || nome.length > 60) throw new Error("O nome da categoria precisa ter de 2 a 60 letras.");
  if (pedido.length > 40) throw new Error("O nome do grupo está comprido demais: no máximo 40 letras.");
  const igual = todas.find((c) => c.id !== cat.id && PARTES[c.tipo] && semAcento(c.nome) === semAcento(nome));
  if (igual) throw new Error(`Já existe a categoria "${igual.nome}" no grupo ${igual.grupo}.`);
  const irma = todas.find((c) => c.id !== cat.id && semAcento(c.grupo) === semAcento(pedido));
  if (irma && irma.tipo !== cat.tipo) throw new Error(`O grupo ${irma.grupo} fica em outra parte do DRE. Mudar a parte mexeria nos meses já fechados; crie uma categoria nova lá.`);
  const grupo = irma?.grupo ?? pedido;
  if (nome === cat.nome && grupo === cat.grupo) throw new Error("Nada mudaria: diga o nome novo ou o grupo novo.");
  return { nome, grupo };
}

/** Confere os dados da conta. Ela nasce sempre EM ABERTO. */
export function conferirConta(args: Record<string, unknown>, hoje: string, formas: readonly string[]): ContaPedida {
  const descricao = str(args.descricao).replace(/\s+/g, " ");
  if (descricao.length < 2) throw new Error("Falta informar a descrição da conta.");
  if (descricao.length > 120) throw new Error("A descrição está comprida demais: no máximo 120 letras.");
  const valor = lerValor(args.valor);
  const vencimento = lerVencimento(args.vencimento, hoje);
  const competencia = lerMes(str(args.mes_da_despesa) || hoje.slice(0, 7));
  const pedida = str(args.forma_pagamento);
  const forma = pedida ? formas.find((f) => semAcento(f) === semAcento(pedida)) ?? null : null;
  if (pedida && !forma) throw new Error(`Forma de pagamento "${pedida}" não existe. Use uma destas: ${formas.join(", ")}.`);
  const repeticao = args.repeticao === "parcelado" || args.repeticao === "fixo" ? args.repeticao : "nenhuma";
  const vezes = repeticao === "nenhuma" ? 1 : Number(args.vezes);
  if (repeticao !== "nenhuma" && (!Number.isInteger(vezes) || vezes < 2 || vezes > 24)) throw new Error("Diga em quantas vezes, de 2 a 24.");
  return { descricao, valor, vencimento, competencia, forma, repeticao, vezes };
}
