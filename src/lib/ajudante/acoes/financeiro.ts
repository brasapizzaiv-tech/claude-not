// Ações do FINANCEIRO, só do conector do Claude (pedido do Rafael, 19/12/2026,
// para os donos): categorias do DRE (criar, mudar, desativar, excluir) e contas a
// pagar (lançar, corrigir, marcar como paga, excluir). Como as outras, só
// PREPARAM; quem grava é o clique do dono em Confirmar.
//
// Nenhuma move dinheiro: "marcar como paga" só registra. Continuam de fora o
// caixa, o cofre, as notas fiscais e as receitas. Conta que veio de nota só é
// marcada como paga; corrigir é na nota. Conta ligada ao extrato, à semana da
// equipe, ao cofre, ao caixa ou a um pedido não muda de valor nem é excluída.

import { alternarPago, corrigirLancamento, criarLancamento, excluirLancamento, pagarVarias } from "@/app/(painel)/financeiro/actions";
import { alternarCategoriaDre, criarCategoriaDre, excluirCategoriaDre, renomearCategoriaDre } from "@/app/(painel)/financeiro/categorias/actions";
import { agruparContas, type LinhaConta } from "@/lib/contas-agrupar";
import { TIPOS_PAGAMENTO } from "@/lib/financeiro";
import { createClient } from "@/lib/supabase/server";
import type { ContextoFerramenta, Db } from "../ferramentas/tipos";
import { acharCategoria, brData, brl, categoriaDoSistema, conferirCategoria, conferirConta, conferirCorrecao, conferirTroca, lerCodigos, lerDiaPago, PARTES, type CategoriaDre, type Correcao } from "./financeiro-core";
import { formData, type Acao } from "./tipos";

async function categorias(db: Db, empresaId: string): Promise<CategoriaDre[]> {
  const { data, error } = await db.from("dre_categorias").select("id, tipo, grupo, nome, ativo").eq("empresa_id", empresaId).order("ordem").order("nome").limit(1000);
  if (error) throw new Error("Não consegui ler as categorias agora. Tente de novo.");
  return (data as CategoriaDre[] | null) ?? [];
}

const SELECT_CONTA =
  "id, nota_id, grupo_id, pedido_id, data, emissao, lancamento_em, descricao, valor, vencimento, pago, pago_em, banco, forma_pagamento, origem, ajuste, categoria_id, dre_categorias(nome, tipo), fornecedores(nome)";

type Conta = LinhaConta & { ids: string[] };

/** A conta pelo código, do jeito da tela: boleto de nota vem com todas as partes. */
async function lerConta(db: Db, ctx: ContextoFerramenta, codigo: string): Promise<Conta> {
  const falha = "Não consegui ler a conta agora. Tente de novo.";
  const { data, error } = await db.from("lancamentos").select(SELECT_CONTA).eq("empresa_id", ctx.empresaId).eq("id", codigo).maybeSingle();
  if (error) throw new Error(falha);
  const uma = data as unknown as LinhaConta | null;
  if (!uma || uma.dre_categorias?.tipo === "receita") throw new Error("Não achei essa conta. Consulte contas_a_pagar de novo e use o código de lá.");
  let linhas = [uma];
  if (uma.origem === "nota" && uma.nota_id) {
    const q = db.from("lancamentos").select(SELECT_CONTA).eq("empresa_id", ctx.empresaId);
    const r = await (uma.grupo_id ? q.eq("grupo_id", uma.grupo_id) : q.eq("nota_id", uma.nota_id)).limit(1000);
    if (r.error) throw new Error(falha);
    linhas = r.data as unknown as LinhaConta[];
  }
  const conta = agruparContas(linhas).find((c) => c.ids?.includes(codigo));
  if (!conta?.ids) throw new Error(falha);
  return { ...conta, ids: conta.ids };
}

const LIGACOES = [
  ["transacoes_banco", "lancamento_id", "ao extrato do banco"],
  ["semana_pagamentos", "lancamento_id", "ao pagamento da semana da equipe"],
  ["pedidos", "pago_lancamento_id", "a um pedido de compra"],
  ["pdv_caixa_mov", "lancamento_id", "ao caixa"],
  ["cofre_movimentos", "lancamento_id", "ao cofre"],
] as const;

/** A que a conta está presa (extrato, semana, pedido, caixa, cofre), ou null. */
async function presaA(db: Db, ctx: ContextoFerramenta, ids: string[]): Promise<string | null> {
  const r = await Promise.all(
    LIGACOES.map(([tabela, coluna]) => db.from(tabela).select("id", { count: "exact", head: true }).eq("empresa_id", ctx.empresaId).in(coluna, ids)),
  );
  if (r.some((x) => x.error || x.count == null)) throw new Error("Não consegui conferir as ligações da conta agora. Tente de novo.");
  const i = r.findIndex((x) => (x.count ?? 0) > 0);
  return i < 0 ? null : LIGACOES[i][2];
}

const nomeConta = (c: LinhaConta) => (c.descricao || c.fornecedores?.nome || "sem descrição").slice(0, 90);
const linhaConta = (c: LinhaConta) => `${nomeConta(c)}: ${brl(Number(c.valor))}${c.vencimento ? `, vence ${brData(c.vencimento)}` : ", sem vencimento"}`;

/** Desfazer o pagamento: só de conta lançada, de nota ou de pedido, e solta. */
async function podeReabrir(db: Db, ctx: ContextoFerramenta, c: Conta) {
  if (!c.pago) throw new Error(`"${nomeConta(c)}" já está em aberto.`);
  if (!["manual", "nota", "pedido"].includes(c.origem)) throw new Error(`"${nomeConta(c)}" saiu do caixa ou do cofre e não volta para em aberto por aqui.`);
  const presa = await presaA(db, ctx, c.ids);
  if (presa) throw new Error(`"${nomeConta(c)}" está ligada ${presa}. Desfaça por lá.`);
}

/** Excluir: só conta lançada à mão, em aberto e solta. */
async function podeExcluir(db: Db, ctx: ContextoFerramenta, c: Conta) {
  if (c.origem !== "manual") throw new Error("Só dá para excluir conta lançada à mão. A que veio de nota, pedido, caixa ou cofre se resolve na tela de origem.");
  if (c.pago) throw new Error("Essa conta está paga. Volte ela para em aberto antes de excluir.");
  const presa = await presaA(db, ctx, c.ids);
  if (presa) throw new Error(`Essa conta está ligada ${presa}. Desfaça por lá antes.`);
}

const criarCategoria: Acao = {
  nome: "acao_criar_categoria_financeira",
  descricao:
    "Prepara uma CATEGORIA NOVA do financeiro (tela Categorias do DRE), onde as despesas são lançadas. Antes, veja em " +
    "categorias_financeiras se já existe uma que serve: o normal é usar a que existe. Precisa do nome e do grupo. " +
    "Não cria categoria de receita e não apaga nem muda nenhuma.",
  telas: ["/financeiro"],
  parametros: {
    type: "object",
    properties: {
      nome: { type: "string", description: "Nome da categoria (até 60 letras). Ex.: \"Produção de vídeos\"." },
      grupo: { type: "string", description: "Grupo em que ela entra, de preferência um que já existe. Ex.: \"Marketing\"." },
      parte_do_dre: { type: "string", enum: Object.keys(PARTES), description: "Só quando o grupo é novo: em que parte do DRE ele entra." },
    },
    required: ["nome", "grupo"],
    additionalProperties: false,
  },
  async preparar(db, args, ctx) {
    const c = conferirCategoria(args, await categorias(db, ctx.empresaId));
    const detalhes = [`Nome: ${c.nome}`, `Grupo: ${c.grupo}${c.grupoNovo ? " (grupo novo)" : ""}`, `No DRE: ${PARTES[c.tipo]}`];
    if (c.parecidas.length) detalhes.push(`Atenção: já existe parecida: ${c.parecidas.join(", ")}.`);
    return { resumo: `Criar a categoria "${c.nome}" no grupo ${c.grupo}.`, detalhes, dados: { nome: c.nome, grupo: c.grupo, tipo: c.tipo } };
  },
  async executar(d) {
    const r = await criarCategoriaDre(formData({ nome: String(d.nome), grupo: String(d.grupo), tipo: String(d.tipo) }));
    if (!r.ok) throw new Error(r.mensagem);
    return `Categoria "${String(d.nome)}" criada no grupo ${String(d.grupo)}.`;
  },
};

const lancarConta: Acao = {
  nome: "acao_lancar_conta",
  descricao:
    "Prepara o lançamento de uma CONTA A PAGAR (despesa) no financeiro. Ela entra EM ABERTO: não paga nada e não marca como paga. " +
    "Precisa de descrição, valor, vencimento e categoria (veja os nomes em categorias_financeiras); se faltar algum, pergunte, não invente. " +
    "Se a conta veio de nota fiscal ou de pedido de compra, NÃO use: ela entra pela nota, e lançar aqui contaria duas vezes. " +
    "Uma conta por vez.",
  telas: ["/financeiro"],
  parametros: {
    type: "object",
    properties: {
      descricao: { type: "string", description: "O que é e de quem (até 120 letras). Ex.: \"Agência de anúncios, dezembro\"." },
      valor: { type: "number", description: "Valor em reais, com ponto nos centavos. Ex.: 1250.5. No parcelado, o valor TOTAL; no mensal fixo, o de cada mês." },
      vencimento: { type: "string", description: "AAAA-MM-DD. Repetindo, o vencimento da primeira." },
      categoria: { type: "string", description: "Nome da categoria, como em categorias_financeiras." },
      mes_da_despesa: { type: "string", description: "AAAA-MM: mês em que a despesa aconteceu (é por ele que entra no DRE). Opcional; sem ele, o mês de hoje." },
      forma_pagamento: { type: "string", enum: [...TIPOS_PAGAMENTO], description: "Opcional." },
      repeticao: { type: "string", enum: ["nenhuma", "parcelado", "fixo"], description: "parcelado = divide o total em parcelas mensais; fixo = o mesmo valor todo mês." },
      vezes: { type: "integer", description: "Em quantas vezes, de 2 a 24. Só com repetição." },
    },
    required: ["descricao", "valor", "vencimento", "categoria"],
    additionalProperties: false,
  },
  async preparar(db, args, ctx) {
    const c = conferirConta(args, ctx.hoje, TIPOS_PAGAMENTO);
    const cat = acharCategoria(args.categoria, await categorias(db, ctx.empresaId));
    const { data: iguais, error } = await db.from("lancamentos").select("descricao, pago").eq("empresa_id", ctx.empresaId)
      .eq("vencimento", c.vencimento).eq("valor", c.valor).limit(5);
    if (error) throw new Error("Não consegui conferir as contas agora. Tente de novo.");
    const detalhes = [
      `Descrição: ${c.descricao}`,
      c.repeticao === "parcelado" ? `Valor: ${brl(c.valor)} no total, em ${c.vezes} parcelas mensais`
        : c.repeticao === "fixo" ? `Valor: ${brl(c.valor)} por mês, ${c.vezes} meses (${brl(c.valor * c.vezes)} ao todo)` : `Valor: ${brl(c.valor)}`,
      `${c.repeticao === "nenhuma" ? "Vence" : "Primeira vence"} em ${brData(c.vencimento)}${c.vencimento < ctx.hoje ? " (já passou)" : ""}`,
      `Categoria: ${cat.nome} (${cat.grupo})`,
      `Mês da despesa no DRE: ${c.competencia.slice(5)}/${c.competencia.slice(0, 4)}`,
      ...(c.forma ? [`Forma de pagamento: ${c.forma}`] : []),
      "Entra em aberto: não marca como paga.",
    ];
    const n = (iguais ?? []).length;
    if (n) detalhes.push(`ATENÇÃO: já tem ${n === 1 ? "uma conta" : `${n} contas`} com este valor e vencimento. Confira se não é a mesma.`);
    return {
      resumo: `Lançar a conta "${c.descricao}", ${brl(c.valor)}${c.repeticao === "parcelado" ? ` em ${c.vezes}x` : c.repeticao === "fixo" ? ` por mês, ${c.vezes} vezes` : ""}, vencendo em ${brData(c.vencimento)}.`,
      detalhes,
      dados: { ...c, categoria_id: cat.id, categoria: cat.nome },
    };
  },
  async executar(d, ctx) {
    const r = await criarLancamento(formData({
      competencia: String(d.competencia), categoria_id: String(d.categoria_id), descricao: String(d.descricao),
      valor: Number(d.valor).toFixed(2).replace(".", ","), vencimento: String(d.vencimento), lancamento_em: ctx.hoje,
      forma_pagamento: (d.forma as string | null) ?? null, repeticao: String(d.repeticao), vezes: Number(d.vezes), frequencia: "mensal",
    }));
    if (!r.ok) throw new Error(r.mensagem);
    return `Conta "${String(d.descricao)}" lançada em ${String(d.categoria)}, ${brl(Number(d.valor))}, vencendo em ${brData(String(d.vencimento))}. Está em aberto.`;
  },
};

const CODIGO = { type: "string", description: "Código da conta, do campo codigo em contas_a_pagar." };

const marcarPaga: Acao = {
  nome: "acao_marcar_conta_paga",
  descricao:
    "Prepara a baixa de uma ou mais contas a pagar: marcar como PAGA, ou voltar para EM ABERTO se foi marcada por engano. Só registra no " +
    "sistema: NÃO paga, não faz Pix e não move dinheiro. Use só quando a pessoa disser que já pagou. Pegue os códigos em contas_a_pagar.",
  telas: ["/financeiro/contas"],
  parametros: {
    type: "object",
    properties: {
      codigos: { type: "array", items: { type: "string" }, minItems: 1, maxItems: 8, description: "Códigos das contas (campo codigo de contas_a_pagar), até 8." },
      situacao: { type: "string", enum: ["paga", "em_aberto"], description: "paga (padrão) ou em_aberto, para desfazer." },
      dia_do_pagamento: { type: "string", description: "AAAA-MM-DD em que foi paga. Sem ele, hoje. Pergunte se não souber." },
    },
    required: ["codigos"],
    additionalProperties: false,
  },
  async preparar(db, args, ctx) {
    const reabrir = args.situacao === "em_aberto";
    const contas: Conta[] = [];
    for (const codigo of lerCodigos(args.codigos)) {
      if (contas.some((c) => c.ids.includes(codigo))) continue;
      const c = await lerConta(db, ctx, codigo);
      if (reabrir) await podeReabrir(db, ctx, c);
      else if (c.pago) throw new Error(`"${nomeConta(c)}" já está paga.`);
      contas.push(c);
    }
    const dia = reabrir ? null : lerDiaPago(args.dia_do_pagamento, ctx.hoje);
    const total = brl(contas.reduce((s, c) => s + Number(c.valor), 0));
    const quais = contas.length === 1 ? `a conta "${nomeConta(contas[0])}"` : `${contas.length} contas`;
    return {
      resumo: reabrir ? `Voltar ${quais} para em aberto, ${total}.` : `Marcar ${quais} como paga${contas.length > 1 ? "s" : ""} em ${brData(dia as string)}, ${total}.`,
      detalhes: [
        ...contas.map(linhaConta),
        `Total: ${total}`,
        reabrir ? "Volta para Contas a pagar, sem a data do pagamento." : "Só registra no sistema. Não paga nem move dinheiro.",
      ],
      dados: { ids: contas.flatMap((c) => c.ids), codigos: contas.map((c) => c.id), total, dia, reabrir },
    };
  },
  async executar(d, ctx) {
    const ids = d.ids as string[];
    if (!d.reabrir) {
      const r = await pagarVarias(ids, String(d.dia));
      if (!r.ok) throw new Error(r.mensagem);
      if (!r.quantidade) throw new Error("Nada mudou: essas contas já estavam pagas.");
      return `Marcado como pago em ${brData(String(d.dia))}: ${String(d.total)}.`;
    }
    const db = (await createClient()) as unknown as Db;
    for (const codigo of d.codigos as string[]) await podeReabrir(db, ctx, await lerConta(db, ctx, codigo));
    const r = await alternarPago(formData({ ids: ids.join(","), pago: "false" }));
    if (!r.ok) throw new Error(r.mensagem);
    // Confere se foram todas antes de dizer que deu certo.
    const { count, error } = await db.from("lancamentos").select("id", { count: "exact", head: true }).eq("empresa_id", ctx.empresaId).in("id", ids).eq("pago", false);
    if (error || count !== ids.length) throw new Error("Não consegui confirmar a mudança. Confira em Contas a pagar.");
    return `Voltou para em aberto: ${String(d.total)}.`;
  },
};

const corrigirConta: Acao = {
  nome: "acao_corrigir_conta",
  descricao:
    "Prepara a correção de UMA conta lançada à mão, paga ou em aberto: categoria, descrição, valor, vencimento ou mês da despesa. Mande só o " +
    "que muda. Serve, por exemplo, para passar uma despesa para uma categoria de Marketing. Não muda se está paga nem o dia do pagamento. " +
    "Conta que veio de nota fiscal se corrige na tela da nota. Pegue o código em contas_a_pagar.",
  telas: ["/financeiro"],
  parametros: {
    type: "object",
    properties: {
      codigo: CODIGO,
      categoria: { type: "string", description: "Categoria nova, como em categorias_financeiras." },
      descricao: { type: "string", description: "Descrição nova (até 120 letras)." },
      valor: { type: "number", description: "Valor novo em reais, com ponto nos centavos." },
      vencimento: { type: "string", description: "Vencimento novo, AAAA-MM-DD." },
      mes_da_despesa: { type: "string", description: "AAAA-MM: mês novo no DRE." },
    },
    required: ["codigo"],
    additionalProperties: false,
  },
  async preparar(db, args, ctx) {
    const c = await lerConta(db, ctx, lerCodigos(args.codigo, 1)[0]);
    if (c.origem !== "manual") throw new Error("Só dá para corrigir conta lançada à mão. A que veio de nota, pedido, caixa ou cofre se corrige na tela de origem.");
    const { muda, antesDepois } = conferirCorrecao(args, c, await categorias(db, ctx.empresaId), ctx.hoje);
    if (muda.valor != null) {
      const presa = await presaA(db, ctx, c.ids);
      if (presa) throw new Error(`Essa conta está ligada ${presa}, então o valor não muda por aqui. As outras correções podem ser feitas.`);
    }
    return {
      resumo: `Corrigir a conta "${nomeConta(c)}", ${brl(Number(c.valor))}.`,
      detalhes: [linhaConta(c), c.pago ? "Está paga e continua paga." : "Está em aberto e continua em aberto.", ...antesDepois],
      dados: { id: c.id, muda, nome: nomeConta(c), mudancas: antesDepois },
    };
  },
  async executar(d, ctx) {
    const muda = d.muda as Correcao;
    if (muda.valor != null) {
      const presa = await presaA((await createClient()) as unknown as Db, ctx, [String(d.id)]);
      if (presa) throw new Error(`Essa conta foi ligada ${presa} depois do pedido. Nada mudou.`);
    }
    const r = await corrigirLancamento(String(d.id), muda);
    if (!r.ok) throw new Error(r.erro);
    return `Conta "${String(d.nome)}" corrigida. ${(d.mudancas as string[]).join("; ")}.`;
  },
};

const excluirConta: Acao = {
  nome: "acao_excluir_conta",
  descricao:
    "Prepara a EXCLUSÃO de uma conta lançada à mão que ainda está em aberto (ex.: lançada em dobro). Ela some de vez. " +
    "Conta paga ou que veio de nota, pedido, caixa ou cofre não pode. Para trocar dado errado, use acao_corrigir_conta. Uma por vez.",
  telas: ["/financeiro"],
  parametros: { type: "object", properties: { codigo: CODIGO }, required: ["codigo"], additionalProperties: false },
  async preparar(db, args, ctx) {
    const c = await lerConta(db, ctx, lerCodigos(args.codigo, 1)[0]);
    await podeExcluir(db, ctx, c);
    return {
      resumo: `EXCLUIR a conta "${nomeConta(c)}", ${brl(Number(c.valor))}.`,
      detalhes: [linhaConta(c), `Categoria: ${c.dre_categorias?.nome ?? "(sem)"}`, "Some de vez: não dá para desfazer."],
      dados: { id: c.id, nome: nomeConta(c), valor: Number(c.valor) },
    };
  },
  async executar(d, ctx) {
    // Confere tudo de novo: em 15 minutos alguém pode ter pago ou mudado a conta.
    const db = (await createClient()) as unknown as Db;
    const c = await lerConta(db, ctx, String(d.id));
    await podeExcluir(db, ctx, c);
    if (Number(c.valor) !== Number(d.valor)) throw new Error("A conta mudou depois do pedido. Nada foi excluído; peça de novo.");
    const r = await excluirLancamento(formData({ id: String(d.id) }));
    if (!r.ok) throw new Error(r.mensagem);
    return `Conta "${String(d.nome)}", ${brl(Number(d.valor))}, excluída.`;
  },
};

const mudarCategoria: Acao = {
  nome: "acao_mudar_categoria_financeira",
  descricao:
    "Prepara uma mudança numa categoria de despesa que já existe: trocar o nome ou o grupo, desativar (some das listas, o histórico fica), " +
    "reativar ou excluir (só se nada usa). Não mexe em categoria de receita nem nas que o sistema usa sozinho. " +
    "O nome novo aparece também nos meses passados.",
  telas: ["/financeiro"],
  parametros: {
    type: "object",
    properties: {
      categoria: { type: "string", description: "Nome atual da categoria." },
      mudanca: { type: "string", enum: ["renomear", "desativar", "reativar", "excluir"], description: "renomear serve para o nome e para o grupo." },
      novo_nome: { type: "string", description: "Só em renomear." },
      novo_grupo: { type: "string", description: "Só em renomear: grupo para onde ela vai." },
    },
    required: ["categoria", "mudanca"],
    additionalProperties: false,
  },
  async preparar(db, args, ctx) {
    const todas = await categorias(db, ctx.empresaId);
    const mudanca = String(args.mudanca);
    if (!["renomear", "desativar", "reativar", "excluir"].includes(mudanca)) throw new Error("Diga se é para renomear, desativar, reativar ou excluir.");
    // acharCategoria só olha as ativas; reativar e excluir também valem para as desativadas.
    const alvo = mudanca === "reativar" ? todas.filter((c) => !c.ativo) : todas;
    const c = acharCategoria(args.categoria, mudanca === "reativar" || mudanca === "excluir" ? alvo.map((x) => ({ ...x, ativo: true })) : alvo);
    if (categoriaDoSistema(c.nome)) throw new Error(`"${c.nome}" é usada pelo sistema nos lançamentos automáticos e não muda por aqui.`);
    if (mudanca === "renomear") {
      const t = conferirTroca(c, args, todas);
      return {
        resumo: `Mudar a categoria "${c.nome}".`,
        detalhes: [
          ...(t.nome !== c.nome ? [`Nome: ${c.nome} → ${t.nome}`] : []),
          ...(t.grupo !== c.grupo ? [`Grupo: ${c.grupo} → ${t.grupo}`] : []),
          "Vale também para os meses passados.",
        ],
        dados: { mudanca, id: c.id, antes: c.nome, ...t },
      };
    }
    const texto =
      mudanca === "desativar" ? "Some das listas. O que já foi lançado continua no DRE."
        : mudanca === "reativar" ? "Volta para as listas."
          : "Some de vez. Se alguma conta, nota ou orçamento usa, o sistema não deixa.";
    return {
      resumo: `${mudanca[0].toUpperCase()}${mudanca.slice(1)} a categoria "${c.nome}".`,
      detalhes: [`${c.nome} (${c.grupo})`, texto],
      dados: { mudanca, id: c.id, antes: c.nome },
    };
  },
  async executar(d) {
    const id = String(d.id);
    const antes = String(d.antes);
    const r =
      d.mudanca === "renomear" ? await renomearCategoriaDre(id, String(d.nome), String(d.grupo))
        : d.mudanca === "excluir" ? await excluirCategoriaDre(id)
          : await alternarCategoriaDre(id, d.mudanca === "reativar");
    if (!r.ok) throw new Error(r.mensagem);
    if (d.mudanca === "renomear") return `Categoria "${antes}" agora é "${String(d.nome)}", no grupo ${String(d.grupo)}.`;
    return `Categoria "${antes}" ${d.mudanca === "excluir" ? "excluída" : d.mudanca === "reativar" ? "reativada" : "desativada"}.`;
  },
};

export const ACOES_FINANCEIRO: Acao[] = [criarCategoria, mudarCategoria, lancarConta, corrigirConta, marcarPaga, excluirConta];
