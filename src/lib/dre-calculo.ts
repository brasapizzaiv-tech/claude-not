// Conta do DRE de um mês. Mora aqui (e não dentro da tela) para a tela
// /financeiro/dre e a consulta "resultado_do_mes" do conector do Claude usarem
// EXATAMENTE a mesma conta. Só lê o banco.
import type { SupabaseClient } from "@supabase/supabase-js";
import type { DreTipo } from "@/lib/types";
import { faturamentoPorDia, somarFaturamento } from "@/lib/faturamento";
import { buscarTodasOuErro } from "@/lib/supabase/todas";
import { taxaDoMes } from "@/lib/maquininhas";
import { buscarConferencia } from "@/lib/maquininhas-busca";

type Db = SupabaseClient<any, any, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

export type DreCategoria = { nome: string; tipo: string; grupo: string; ordem: number; total: number };
export type DreGrupo = { tipo: string; total: number };

/** Taxa das maquininhas: sem uma destas lançada no mês (de out/2026 em diante), o DRE
 *  usa a calculada, que não é um lançamento. */
export const usaTarifaCalculada = (mes: string, cats: ({ tipo?: string | null; nome?: string | null } | null)[]) =>
  mes >= "2026-10" && !cats.some((c) => c?.tipo === "tarifa" && ["Cartão de Crédito e Débito", "Tickets"].includes(c.nome ?? ""));

export type DreMes = {
  mes: string;
  receitaBruta: number;
  deducoes: number;
  receitaLiquida: number;
  cmv: number;
  cmo: number;
  tarifa: number;
  imposto: number;
  custosVar: number;
  margem: number;
  despFixas: number;
  financeira: number;
  resultado: number;
  naoOper: number;
  /** Chave `${tipo}|${nome}`. */
  porCategoria: Map<string, DreCategoria>;
  /** Chave = nome do grupo. */
  porGrupo: Map<string, DreGrupo>;
  /** De onde veio o faturamento (dias da planilha / do caixa, delivery externo). */
  fonteFat: ReturnType<typeof somarFaturamento>;
  /** Tarifa das maquininhas calculada (0 quando há tarifa lançada no mês). */
  tarifaCalculada: number;
};

function proximoMes(mes: string) {
  const [a, m] = mes.split("-").map(Number);
  const d = new Date(a, m, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

function somarDiasISO(dia: string, n: number) {
  const [a, m, d] = dia.split("-").map(Number);
  return new Date(Date.UTC(a, m - 1, d + n)).toISOString().slice(0, 10);
}

/** DRE do mês (AAAA-MM). `mostrarTodas` semeia as categorias e grupos zerados. */
export async function calcularDre(db: Db, mes: string, opcoes: { mostrarTodas?: boolean } = {}): Promise<DreMes> {
  const mostrarTodas = !!opcoes.mostrarTodas;
  const ini = `${mes}-01`;
  const fim = `${proximoMes(mes)}-01`;

  const [data, fatDias] = await Promise.all([
    buscarTodasOuErro<Record<string, unknown>>((de, ate) => db
      .from("lancamentos")
      .select("valor, data, origem, dre_categorias(nome, tipo, grupo, ordem)")
      .gte("data", ini)
      .lt("data", fim).order("id").range(de, ate)),
    // Receita REAL, dia a dia: a planilha nos dias importados, o caixa do
    // sistema nos outros (src/lib/faturamento.ts). Antes só a planilha: desde
    // set/2026 o DRE ficava sem receita.
    faturamentoPorDia(db, ini, somarDiasISO(fim, -1)),
  ]);
  // Dias que já têm faturamento (planilha ou caixa): a receita lançada pelo
  // fechamento do caixa (origem 'caixa') nesses dias NÃO entra de novo.
  const diasComPlanilha = new Set(fatDias.map((f) => f.dia));
  const fonteFat = somarFaturamento(fatDias);

  type L = {
    valor: number;
    data: string;
    origem: string | null;
    dre_categorias: {
      nome?: string;
      tipo?: DreTipo;
      grupo?: string;
      ordem?: number;
    } | null;
  };
  const lancs = (data as unknown as L[]) ?? [];

  const porTipo: Record<string, number> = {};
  const porCategoria = new Map<string, DreCategoria>();
  const porGrupo = new Map<string, DreGrupo>();
  for (const l of lancs) {
    const c = l.dre_categorias;
    if (!c?.tipo) continue;
    if (c.tipo === "receita" && l.origem === "caixa" && diasComPlanilha.has(l.data)) continue;
    const v = Number(l.valor);
    porTipo[c.tipo] = (porTipo[c.tipo] ?? 0) + v;
    const key = `${c.tipo}|${c.nome}`;
    const ex = porCategoria.get(key);
    if (ex) ex.total += v;
    else
      porCategoria.set(key, {
        nome: c.nome ?? "—",
        tipo: c.tipo,
        grupo: c.grupo ?? "",
        ordem: c.ordem ?? 0,
        total: v,
      });
    const g = porGrupo.get(c.grupo ?? "");
    if (g) g.total += v;
    else porGrupo.set(c.grupo ?? "", { tipo: c.tipo, total: v });
  }

  // Faturamento da planilha entra como Receita Bruta; lançamentos de receita
  // (exceto os do caixa em dias já cobertos, filtrados acima) somam por cima.
  let fatAlmoco = 0;
  let fatNoite = 0;
  for (const f of fatDias) {
    fatAlmoco += f.almoco;
    fatNoite += f.noite;
  }
  fatAlmoco = Math.round(fatAlmoco * 100) / 100;
  fatNoite = Math.round(fatNoite * 100) / 100;
  if (fatAlmoco > 0 || fatNoite > 0) {
    porTipo["receita"] = (porTipo["receita"] ?? 0) + fatAlmoco + fatNoite;
    if (fatAlmoco > 0)
      porCategoria.set("receita|Faturamento Almoço (real)", { nome: "Faturamento Almoço (real)", tipo: "receita", grupo: "Receita Bruta", ordem: -2, total: fatAlmoco });
    if (fatNoite > 0)
      porCategoria.set("receita|Faturamento Noite (real)", { nome: "Faturamento Noite (real)", tipo: "receita", grupo: "Receita Bruta", ordem: -1, total: fatNoite });
    const g = porGrupo.get("Receita Bruta");
    if (g) g.total += fatAlmoco + fatNoite;
    else porGrupo.set("Receita Bruta", { tipo: "receita", total: fatAlmoco + fatNoite });
  }

  // Tarifas das maquininhas (29/11/2026): elas saem descontadas dos depósitos,
  // então nunca viravam lançamento. Se o mês tem a taxa real lançada (categorias
  // "Cartão de Crédito e Débito" / "Tickets", como as do relatório da Sifra),
  // vale ela; senão, a calculada pela conferência das maquininhas (o que passou
  // × taxa combinada + aluguel), a partir de out/2026, quando o pinpad começou.
  let tarifaCalculada = 0;
  if (usaTarifaCalculada(mes, lancs.map((l) => l.dre_categorias))) {
    const conf = await buscarConferencia(db, mes);
    const t = taxaDoMes(conf.grupos, conf.fixos);
    const partes = [
      { nome: "Cartão de Crédito e Débito (calculado)", total: t.cartao, ordem: 0 },
      { nome: "Tickets / vales (calculado)", total: t.vales, ordem: 1 },
    ].filter((x) => x.total > 0);
    for (const x of partes) {
      porCategoria.set(`tarifa|${x.nome}`, { nome: x.nome, tipo: "tarifa", grupo: "Tarifas", ordem: x.ordem, total: x.total });
      tarifaCalculada += x.total;
    }
    if (tarifaCalculada > 0) {
      porTipo["tarifa"] = (porTipo["tarifa"] ?? 0) + tarifaCalculada;
      const g = porGrupo.get("Tarifas");
      if (g) g.total += tarifaCalculada;
      else porGrupo.set("Tarifas", { tipo: "tarifa", total: tarifaCalculada });
    }
  }

  // "Mostrar todas": semeia as categorias/grupos zerados para o DRE completo.
  if (mostrarTodas) {
    const { data: allCats } = await db
      .from("dre_categorias")
      .select("nome, tipo, grupo, ordem")
      .eq("ativo", true);
    for (const c of (allCats as { nome: string; tipo: string; grupo: string; ordem: number }[]) ?? []) {
      const key = `${c.tipo}|${c.nome}`;
      if (!porCategoria.has(key))
        porCategoria.set(key, {
          nome: c.nome,
          tipo: c.tipo,
          grupo: c.grupo ?? "",
          ordem: c.ordem ?? 0,
          total: 0,
        });
      if (!porGrupo.has(c.grupo ?? ""))
        porGrupo.set(c.grupo ?? "", { tipo: c.tipo, total: 0 });
    }
  }

  const t = (tipo: string) => porTipo[tipo] ?? 0;
  const receitaBruta = t("receita");
  const deducoes = t("deducao");
  const receitaLiquida = receitaBruta - deducoes;
  const cmv = t("cmv");
  const cmo = t("cmo");
  const tarifa = t("tarifa");
  const imposto = t("imposto");
  const custosVar = cmv + cmo + tarifa + imposto;
  const margem = receitaLiquida - custosVar;
  const despFixas = t("despesa_fixa");
  const financeira = t("financeira");
  const resultado = margem - despFixas - financeira;
  const naoOper = t("nao_operacional");

  return {
    mes,
    receitaBruta, deducoes, receitaLiquida, cmv, cmo, tarifa, imposto, custosVar,
    margem, despFixas, financeira, resultado, naoOper,
    porCategoria, porGrupo, fonteFat, tarifaCalculada,
  };
}
