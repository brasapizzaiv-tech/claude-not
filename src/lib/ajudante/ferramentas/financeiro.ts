// Consultas do FINANCEIRO: contas a pagar, resultado do mês (DRE) e fechamentos
// de caixa. Usadas pelo conector do Claude (só o dono), NÃO pelo Ajudante do
// painel — por isso ficam fora de FERRAMENTAS (index.ts). Só leitura; cada uma
// refaz a MESMA conta da tela indicada no comentário.
import { buscarTodasOuErro } from "@/lib/supabase/todas";
import { calcularDre } from "@/lib/dre-calculo";
import { agruparContas, type LinhaConta } from "@/lib/contas-agrupar";
import { periodo, intervaloUtc, r2, type Ferramenta } from "./tipos";

const TZ = "America/Sao_Paulo";
const RE_DATA = "^\\d{4}-\\d{2}-\\d{2}$";
const reData = /^\d{4}-\d{2}-\d{2}$/;

const somarDias = (dia: string, n: number) => {
  const [a, m, d] = dia.split("-").map(Number);
  return new Date(Date.UTC(a, m - 1, d + n)).toISOString().slice(0, 10);
};
const diasEntre = (de: string, ate: string) => (Date.parse(`${ate}T12:00:00Z`) - Date.parse(`${de}T12:00:00Z`)) / 86400000 + 1;
const diaSP = (iso: string) => new Date(iso).toLocaleDateString("en-CA", { timeZone: TZ });
const horaMin = (iso: string) => new Date(iso).toLocaleTimeString("pt-BR", { timeZone: TZ, hour: "2-digit", minute: "2-digit" });
const horaNum = (iso: string) => Number(new Date(iso).toLocaleTimeString("en-GB", { timeZone: TZ, hour: "2-digit", hour12: false }));
const pct = (parte: number, total: number) => (total ? Math.round((parte / total) * 1000) / 10 : 0);
const semAcento = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** Soma por nome e devolve as `max` maiores. */
function topSomas(itens: { nome: string; valor: number }[], max: number) {
  const m = new Map<string, { valor: number; quantidade: number }>();
  for (const i of itens) {
    const cur = m.get(i.nome) ?? { valor: 0, quantidade: 0 };
    cur.valor += i.valor; cur.quantidade++;
    m.set(i.nome, cur);
  }
  const todas = [...m.entries()].map(([nome, v]) => ({ nome, valor: r2(v.valor), lancamentos: v.quantidade })).sort((a, b) => b.valor - a.valor);
  return { lista: todas.slice(0, max), demais: todas.length > max ? { grupos: todas.length - max, valor: r2(todas.slice(max).reduce((s, x) => s + x.valor, 0)) } : null };
}

// ---------------------------------------------------------------------------
// 1) Contas a pagar — tela Financeiro > Contas a pagar
//    (src/app/(painel)/financeiro/contas/consulta.ts: mesma consulta, só despesas,
//    lançamentos do mesmo boleto juntos numa linha).
type Lanc = LinhaConta;
const SELECT_CONTAS =
  "id, nota_id, grupo_id, pedido_id, data, emissao, lancamento_em, descricao, valor, vencimento, pago, pago_em, banco, forma_pagamento, origem, ajuste, categoria_id, dre_categorias(nome, tipo), fornecedores(nome)";

const contasAPagar: Ferramenta = {
  nome: "contas_a_pagar",
  descricao:
    "Contas a pagar do restaurante (boletos, notas de fornecedor, despesas lançadas). Em aberto: total, quantas, as vencidas, " +
    "as que vencem nos próximos 7 dias, e a lista por vencimento. Pagas: o que foi pago num período (pelo dia do pagamento). " +
    "Traz também o total por categoria e por fornecedor. Mesma conta da tela Financeiro > Contas a pagar (receitas ficam fora). " +
    "Use para 'quanto tenho pra pagar essa semana', 'tem conta vencida?', 'quanto paguei de fornecedor no mês', 'quanto devo pro fornecedor X'.",
  telas: ["/financeiro/contas"],
  parametros: {
    type: "object",
    properties: {
      situacao: { type: "string", enum: ["em_aberto", "pagas"], description: "em_aberto (padrão) ou pagas." },
      de: { type: "string", pattern: RE_DATA, description: "Primeiro dia, AAAA-MM-DD. Em aberto: vencimento a partir dele. Pagas: dia do pagamento. Sem ele: em aberto = todas, inclusive as vencidas; pagas = últimos 30 dias." },
      ate: { type: "string", pattern: RE_DATA, description: "Último dia, AAAA-MM-DD, incluído. Sem ele: em aberto = hoje + 30 dias; pagas = hoje." },
      fornecedor: { type: "string", description: "Filtra pelo nome do fornecedor, descrição ou categoria (pedaço do nome serve)." },
    },
    required: [],
    additionalProperties: false,
  },
  executar: async (db, args, ctx) => {
    const situacao = args.situacao === "pagas" ? "pagas" : "em_aberto";
    const deArg = typeof args.de === "string" && reData.test(args.de) ? args.de : null;
    const ateArg = typeof args.ate === "string" && reData.test(args.ate) ? args.ate : null;
    const filtro = typeof args.fornecedor === "string" ? semAcento(args.fornecedor.trim()) : "";

    let de: string | null;
    let ate: string;
    let linhas: Lanc[];
    if (situacao === "em_aberto") {
      de = deArg;
      ate = ateArg ?? somarDias(ctx.hoje, 30);
      if (de && de > ate) throw new Error("A data inicial é depois da final.");
      if (de && diasEntre(de, ate) > 400) throw new Error("Período grande demais: no máximo 400 dias por consulta.");
      // Todas as em aberto (são poucas centenas); o período é aplicado abaixo,
      // pra contar à parte as sem vencimento.
      linhas = await buscarTodasOuErro<Lanc>((a, b) =>
        db.from("lancamentos").select(SELECT_CONTAS).eq("pago", false)
          .order("vencimento", { ascending: true, nullsFirst: false }).order("id").range(a, b),
      );
    } else {
      const ateBase = ateArg && ateArg < ctx.hoje ? ateArg : ctx.hoje;
      const p = periodo({ de: deArg ?? somarDias(ateBase, -29), ate: ateBase }, ctx, 93);
      de = p.de; ate = p.ate;
      // pago_em é data+hora: o "até" vai até o fim do dia (igual à tela).
      linhas = await buscarTodasOuErro<Lanc>((a, b) =>
        db.from("lancamentos").select(SELECT_CONTAS).eq("pago", true)
          .gte("pago_em", de as string).lte("pago_em", `${ate}T23:59:59.999`)
          .order("pago_em", { ascending: true }).order("id").range(a, b),
      );
    }
    // Só despesas (igual à tela).
    linhas = linhas.filter((l) => l.dre_categorias?.tipo !== "receita");
    if (filtro) {
      linhas = linhas.filter((l) =>
        semAcento([l.descricao, l.fornecedores?.nome, l.dre_categorias?.nome].filter(Boolean).join(" ")).includes(filtro),
      );
    }

    let semVencimento = { quantidade: 0, valor: 0 };
    if (situacao === "em_aberto") {
      const semVenc = linhas.filter((l) => !l.vencimento);
      semVencimento = { quantidade: agruparContas(semVenc).length, valor: r2(semVenc.reduce((s, l) => s + Number(l.valor), 0)) };
      linhas = linhas.filter((l) => l.vencimento && (!de || l.vencimento >= de) && l.vencimento <= ate);
    }

    const contas = agruparContas(linhas);
    const total = r2(linhas.reduce((s, l) => s + (Number(l.valor) || 0), 0));
    const porCategoria = topSomas(linhas.map((l) => ({ nome: l.ajuste ? "Juros/custas de boleto" : l.dre_categorias?.nome ?? "(sem categoria)", valor: Number(l.valor) || 0 })), 15);
    const porFornecedor = topSomas(linhas.map((l) => ({ nome: l.fornecedores?.nome ?? "(sem fornecedor)", valor: Number(l.valor) || 0 })), 15);

    const ordenadas = situacao === "em_aberto"
      ? [...contas].sort((a, b) => (a.vencimento ?? "").localeCompare(b.vencimento ?? ""))
      : [...contas].sort((a, b) => (b.pago_em ?? "").localeCompare(a.pago_em ?? ""));
    const lista = ordenadas.slice(0, 40).map((c) => ({
      codigo: c.id,
      // Corrigir e excluir só vale para a conta lançada à mão.
      lancada_a_mao: c.origem === "manual",
      vencimento: c.vencimento,
      descricao: (c.descricao ?? "").slice(0, 80),
      fornecedor: c.fornecedores?.nome ?? null,
      categoria: c.dre_categorias?.nome ?? null,
      valor: r2(c.valor),
      ...(situacao === "pagas"
        ? { pago_em: c.pago_em ? diaSP(c.pago_em.length <= 10 ? `${c.pago_em}T12:00:00Z` : c.pago_em) : null, banco: c.banco, forma: c.forma_pagamento }
        : {}),
    }));

    const obs: string[] = ["Contas do mesmo boleto (nota com várias categorias) contam como uma só."];
    if (contas.length > 40) obs.push(`A lista mostra ${situacao === "em_aberto" ? "as 40 primeiras por vencimento" : "os 40 pagamentos mais recentes"} de ${contas.length}; os totais contam todas.`);
    if (filtro) obs.push(`Filtrado por "${String(args.fornecedor).trim()}".`);

    if (situacao === "em_aberto") {
      const vencidas = contas.filter((c) => (c.vencimento ?? "") < ctx.hoje);
      const em7 = contas.filter((c) => c.vencimento! >= ctx.hoje && c.vencimento! <= somarDias(ctx.hoje, 7));
      const hojeVence = contas.filter((c) => c.vencimento === ctx.hoje);
      if (semVencimento.quantidade) obs.push("Contas em aberto sem data de vencimento ficam fora da lista e dos totais (campo sem_vencimento).");
      return {
        situacao, hoje: ctx.hoje, vencimento_de: de ?? "todas as vencidas", vencimento_ate: ate,
        total, quantidade: contas.length,
        vencidas: { quantidade: vencidas.length, valor: r2(vencidas.reduce((s, c) => s + Number(c.valor), 0)) },
        vencem_hoje: { quantidade: hojeVence.length, valor: r2(hojeVence.reduce((s, c) => s + Number(c.valor), 0)) },
        vencem_nos_proximos_7_dias: { quantidade: em7.length, valor: r2(em7.reduce((s, c) => s + Number(c.valor), 0)) },
        sem_vencimento: semVencimento,
        por_categoria: porCategoria.lista, ...(porCategoria.demais ? { outras_categorias: porCategoria.demais } : {}),
        por_fornecedor: porFornecedor.lista, ...(porFornecedor.demais ? { outros_fornecedores: porFornecedor.demais } : {}),
        contas: lista,
        observacao: obs.join(" "),
      };
    }
    return {
      situacao, pago_de: de, pago_ate: ate,
      total, quantidade: contas.length,
      por_categoria: porCategoria.lista, ...(porCategoria.demais ? { outras_categorias: porCategoria.demais } : {}),
      por_fornecedor: porFornecedor.lista, ...(porFornecedor.demais ? { outros_fornecedores: porFornecedor.demais } : {}),
      contas: lista,
      observacao: obs.join(" "),
    };
  },
};

// ---------------------------------------------------------------------------
// 2) Resultado do mês — tela Financeiro > DRE (src/lib/dre-calculo.ts, a mesma
//    função que a tela usa).
const ROTULO_TIPO: Record<string, string> = {
  receita: "receitas", deducao: "deducoes", cmv: "cmv", cmo: "cmo", tarifa: "tarifas", imposto: "impostos",
  despesa_fixa: "despesas_fixas", financeira: "financeiras", nao_operacional: "nao_operacional",
};

const resultadoDoMes: Ferramenta = {
  nome: "resultado_do_mes",
  descricao:
    "Resultado (DRE) de um mês: receita bruta, deduções, receita líquida, CMV, CMO, tarifas de cartão, impostos, " +
    "margem de contribuição, despesas fixas, financeiras, resultado operacional e não operacional, cada um com o % da receita bruta, " +
    "e as categorias de cada parte. Mesma conta da tela Financeiro > DRE. " +
    "Use para 'tive lucro em novembro?', 'quanto foi o CMV do mês', 'qual a maior despesa fixa', 'comparar dois meses' (chame uma vez por mês).",
  telas: ["/financeiro/dre"],
  parametros: {
    type: "object",
    properties: {
      mes: { type: "string", pattern: "^\\d{4}-\\d{2}$", description: "Mês AAAA-MM. Sem ele, o mês atual (ainda em andamento)." },
    },
    required: [],
    additionalProperties: false,
  },
  executar: async (db, args, ctx) => {
    const atual = ctx.hoje.slice(0, 7);
    const mes = typeof args.mes === "string" && /^\d{4}-\d{2}$/.test(args.mes) ? args.mes : atual;
    const m = Number(mes.slice(5, 7));
    if (m < 1 || m > 12) throw new Error("Mês inválido. Use AAAA-MM, por exemplo 2026-11.");
    if (mes > atual) throw new Error("Esse mês ainda não começou.");

    const d = await calcularDre(db, mes);
    const base = d.receitaBruta;
    const linha = (valor: number) => ({ valor: r2(valor), pct_receita: pct(valor, base) });

    const categorias: Record<string, unknown> = {};
    for (const tipo of Object.keys(ROTULO_TIPO)) {
      const cs = [...d.porCategoria.values()].filter((c) => c.tipo === tipo && Math.abs(c.total) >= 0.005)
        .sort((a, b) => Math.abs(b.total) - Math.abs(a.total));
      if (!cs.length) continue;
      categorias[ROTULO_TIPO[tipo]] = {
        lista: cs.slice(0, 12).map((c) => ({ categoria: c.nome, grupo: c.grupo || null, ...linha(c.total) })),
        ...(cs.length > 12 ? { demais: { categorias: cs.length - 12, valor: r2(cs.slice(12).reduce((s, c) => s + c.total, 0)) } } : {}),
      };
    }
    const gruposFixos = [...d.porGrupo.entries()].filter(([, g]) => g.tipo === "despesa_fixa" && Math.abs(g.total) >= 0.005)
      .sort((a, b) => b[1].total - a[1].total).map(([nome, g]) => ({ grupo: nome || "(sem grupo)", ...linha(g.total) }));

    const obs: string[] = [
      "Valores lançados no mês (pela competência). Receita bruta = faturamento real dia a dia (planilha importada ou caixa do sistema) + outras receitas lançadas.",
    ];
    if (mes === atual) obs.push("O mês ainda está em andamento: faltam dias e contas a lançar.");
    if (d.fonteFat.diasPlanilha || d.fonteFat.diasSistema) obs.push(`Faturamento: ${d.fonteFat.diasPlanilha} dia(s) da planilha e ${d.fonteFat.diasSistema} do caixa do sistema.`);
    if (d.fonteFat.externo > 0) obs.push(`Inclui ${r2(d.fonteFat.externo).toFixed(2)} do delivery que rodou no Suitable até 26/11.`);
    if (d.tarifaCalculada > 0) obs.push("Tarifas de cartão calculadas pela conferência das maquininhas (o que passou × taxa combinada + aluguel), porque a tarifa real do mês não foi lançada.");
    if (!base) obs.push("Sem receita no mês: os % ficam zerados.");

    return {
      mes,
      receita_bruta: linha(d.receitaBruta),
      deducoes: linha(d.deducoes),
      receita_liquida: linha(d.receitaLiquida),
      cmv: linha(d.cmv),
      cmo: linha(d.cmo),
      tarifas_cartao: linha(d.tarifa),
      impostos: linha(d.imposto),
      custos_variaveis: linha(d.custosVar),
      margem_de_contribuicao: linha(d.margem),
      despesas_fixas: linha(d.despFixas),
      despesas_financeiras: linha(d.financeira),
      resultado_operacional: linha(d.resultado),
      nao_operacional: { ...linha(d.naoOper), explicacao: "investimentos, sócios, empréstimos; fora do resultado operacional" },
      prime_cost_pct: pct(d.cmv + d.cmo, base),
      despesas_fixas_por_grupo: gruposFixos,
      categorias,
      observacao: obs.join(" "),
    };
  },
};

// ---------------------------------------------------------------------------
// 3) Fechamentos de caixa — tela Salão > Caixa > Fechamentos
//    (src/app/(painel)/salao/caixa/fechamentos/page.tsx). A tela
//    /financeiro/caixa é só dos fechamentos digitados do sistema antigo.
const caixaFechamentos: Ferramenta = {
  nome: "caixa_fechamentos",
  descricao:
    "Fechamentos dos caixas do sistema num período: para cada caixa o dia, o turno (almoço ou noite), quem operou, " +
    "o dinheiro que devia ter na gaveta, o contado, se sobrou ou faltou e a observação do fechamento; e os totais de sobra e falta. " +
    "Mesma conta da tela Caixa > Fechamentos. Use para 'o caixa bateu ontem?', 'quanto faltou de caixa no mês', 'quais caixas deram diferença'. " +
    "Para as vendas de cada forma de pagamento use vendas_por_forma_pagamento.",
  telas: ["/salao/caixa/fechamentos"],
  parametros: {
    type: "object",
    properties: {
      de: { type: "string", pattern: RE_DATA, description: "Primeiro dia, AAAA-MM-DD. Sem ele, 6 dias antes do último (últimos 7 dias)." },
      ate: { type: "string", pattern: RE_DATA, description: "Último dia, AAAA-MM-DD, incluído. Sem ele, hoje. No máximo 62 dias no período." },
    },
    required: [],
    additionalProperties: false,
  },
  executar: async (db, args, ctx) => {
    const ateArg = typeof args.ate === "string" && reData.test(args.ate) ? args.ate : ctx.hoje;
    const deArg = typeof args.de === "string" && reData.test(args.de) ? args.de : somarDias(ateArg > ctx.hoje ? ctx.hoje : ateArg, -6);
    const { de, ate } = periodo({ de: deArg, ate: ateArg }, ctx, 62);
    const { ini } = intervaloUtc(de, ate);
    const fimExclusivo = intervaloUtc(somarDias(ate, 1), somarDias(ate, 1)).ini;

    type Cx = {
      id: string; nome: string | null; status: string | null; aberto_em: string; fechado_em: string | null;
      dinheiro_contado: number | null; dinheiro_esperado: number | null; quebra: number | null;
      resumo: { operador?: string | null } | null; obs: string | null;
    };
    const { data, error } = await db
      .from("pdv_caixas")
      .select("id, nome, status, aberto_em, fechado_em, dinheiro_contado, dinheiro_esperado, quebra, resumo, obs")
      .gte("aberto_em", ini).lt("aberto_em", fimExclusivo)
      .order("aberto_em", { ascending: true }).limit(500);
    if (error) throw new Error("Não consegui ler os caixas agora. Tente de novo.");
    const caixas = (data as Cx[] | null) ?? [];

    const linhas = caixas.map((c) => {
      const fechado = c.status === "fechado";
      const q = r2(Number(c.quebra) || 0);
      return {
        dia: diaSP(c.aberto_em),
        turno: horaNum(c.aberto_em) < 16 ? "almoço" : "noite",
        caixa: c.nome ?? "Caixa",
        operador: c.resumo?.operador?.trim() || null,
        abriu: horaMin(c.aberto_em),
        fechou: c.fechado_em ? horaMin(c.fechado_em) : null,
        dinheiro_esperado: c.dinheiro_esperado == null ? null : r2(Number(c.dinheiro_esperado)),
        dinheiro_contado: c.dinheiro_contado == null ? null : r2(Number(c.dinheiro_contado)),
        diferenca: fechado ? q : null,
        resultado: !fechado ? "ainda aberto" : Math.abs(q) < 0.01 ? "bateu certinho" : q > 0 ? `sobrou R$ ${q.toFixed(2)}` : `faltou R$ ${Math.abs(q).toFixed(2)}`,
        observacao: c.obs?.trim() ? c.obs.trim().slice(0, 200) : null,
      };
    });

    const fechados = linhas.filter((l) => l.diferenca != null);
    const sobras = fechados.filter((l) => (l.diferenca ?? 0) >= 0.01);
    const faltas = fechados.filter((l) => (l.diferenca ?? 0) <= -0.01);
    const somaDif = (ls: typeof linhas) => r2(ls.reduce((s, l) => s + (l.diferenca ?? 0), 0));

    const obs = ["diferenca = dinheiro contado − esperado: positiva é sobra, negativa é falta. O caixa entra no dia e turno em que ABRIU (antes das 16h = almoço)."];
    let lista = linhas;
    if (linhas.length > 40) {
      lista = linhas.filter((l) => l.diferenca == null || Math.abs(l.diferenca) >= 0.01 || l.observacao).slice(-60);
      obs.push(`Período com ${linhas.length} caixas: a lista mostra só os que deram diferença, têm observação ou estão abertos (${lista.length}); os totais contam todos.`);
    }
    if (caixas.length === 500) obs.push("Passou de 500 caixas: o período foi cortado, peça um período menor.");
    if (!caixas.length) obs.push("Nenhum caixa aberto neste período.");

    return {
      de, ate,
      caixas: linhas.length,
      fechados: fechados.length,
      ainda_abertos: linhas.length - fechados.length,
      bateram: fechados.length - sobras.length - faltas.length,
      com_sobra: { quantidade: sobras.length, valor: somaDif(sobras) },
      com_falta: { quantidade: faltas.length, valor: somaDif(faltas) },
      diferenca_total: somaDif(fechados),
      fechamentos: lista,
      observacao: obs.join(" "),
    };
  },
};

// 4) Categorias — tela Financeiro > Categorias do DRE. Só os nomes, por grupo.
const categoriasFinanceiras: Ferramenta = {
  nome: "categorias_financeiras",
  descricao:
    "Lista as categorias de despesa do financeiro (Categorias do DRE), separadas por grupo. Use antes de lançar uma conta ou de criar " +
    "uma categoria, para achar a que já existe. Não traz valores: para isso use resultado_do_mes ou contas_a_pagar.",
  telas: ["/financeiro"],
  parametros: { type: "object", properties: {}, required: [], additionalProperties: false },
  async executar(db, _args, ctx) {
    const { data, error } = await db.from("dre_categorias").select("grupo, nome").eq("empresa_id", ctx.empresaId).eq("ativo", true)
      .not("tipo", "in", "(receita,deducao)").order("ordem").order("nome").limit(1000);
    if (error) throw new Error("Não consegui ler as categorias agora. Tente de novo.");
    const grupos: Record<string, string[]> = {};
    for (const c of (data as { grupo: string; nome: string }[] | null) ?? []) (grupos[c.grupo] ??= []).push(c.nome);
    return { grupos };
  },
};

export const FERRAMENTAS_FINANCEIRO: Ferramenta[] = [contasAPagar, resultadoDoMes, caixaFechamentos, categoriasFinanceiras];
