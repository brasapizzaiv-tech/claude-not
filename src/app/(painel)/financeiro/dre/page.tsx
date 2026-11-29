import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import type { DreTipo } from "@/lib/types";
import { hojeSP } from "@/lib/etiqueta-vencimentos";
import { faturamentoPorDia, somarFaturamento } from "@/lib/faturamento";
import { buscarTodas } from "@/lib/supabase/todas";
import { taxaDoMes } from "@/lib/maquininhas";
import { buscarConferencia } from "@/lib/maquininhas-busca";

function somarDiasISO(dia: string, n: number) {
  const [a, m, d] = dia.split("-").map(Number);
  return new Date(Date.UTC(a, m - 1, d + n)).toISOString().slice(0, 10);
}

const moeda = (n: number) =>
  n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

function desloca(mes: string, delta: number) {
  const [a, m] = mes.split("-").map(Number);
  const d = new Date(a, m - 1 + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}
function rotuloMes(mes: string) {
  const [a, m] = mes.split("-").map(Number);
  return new Date(a, m - 1, 1).toLocaleDateString("pt-BR", {
    month: "long",
    year: "numeric",
  });
}

function Linha({
  label, valor, neg, bold, ind, pct,
}: {
  label: string; valor: number; neg?: boolean; bold?: boolean; ind?: boolean; pct: (n: number) => string;
}) {
  return (
    <div
      className={`flex items-center justify-between px-4 py-1.5 ${
        bold
          ? "border-y border-borda bg-superficie-suave font-semibold text-texto   "
          : ""
      }  ${ind ? "pl-8 text-sm text-texto-suave" : "text-texto-suave"}`}
    >
      <span>{label}</span>
      <span className="flex gap-4">
        <span className={neg ? "text-urgente-texto" : ""}>
          {neg ? "- " : ""}
          {moeda(valor)}
        </span>
        <span className="w-14 text-right text-xs text-texto-fraco">{pct(valor)}</span>
      </span>
    </div>
  );
}

export default async function DrePage({
  searchParams,
}: {
  searchParams: Promise<{ mes?: string; todas?: string }>;
}) {
  const sp = await searchParams;
  const mostrarTodas = sp.todas === "1";
  const mes =
    sp.mes && /^\d{4}-\d{2}$/.test(sp.mes)
      ? sp.mes
      : hojeSP().slice(0, 7);
  const ini = `${mes}-01`;
  const fim = `${desloca(mes, 1)}-01`;

  const supabase = await createClient();
  const [{ data }, fatDias] = await Promise.all([
    buscarTodas<Record<string, unknown>>((de, ate) => supabase
      .from("lancamentos")
      .select("valor, data, origem, dre_categorias(nome, tipo, grupo, ordem)")
      .gte("data", ini)
      .lt("data", fim).order("id").range(de, ate)).then((data) => ({ data })),
    // Receita REAL, dia a dia: a planilha nos dias importados, o caixa do
    // sistema nos outros (src/lib/faturamento.ts). Antes só a planilha: desde
    // set/2026 o DRE ficava sem receita.
    faturamentoPorDia(supabase, ini, somarDiasISO(fim, -1)),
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
  const porCategoria = new Map<string, { nome: string; tipo: string; grupo: string; ordem: number; total: number }>();
  const porGrupo = new Map<string, { tipo: string; total: number }>();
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
  const CATS_TARIFA = ["Cartão de Crédito e Débito", "Tickets"];
  const temTarifaLancada = lancs.some((l) => l.dre_categorias?.tipo === "tarifa" && CATS_TARIFA.includes(l.dre_categorias?.nome ?? ""));
  let tarifaCalculada = 0;
  if (!temTarifaLancada && mes >= "2026-10") {
    const conf = await buscarConferencia(supabase, mes);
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
    const { data: allCats } = await supabase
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

  const base = receitaBruta || 1;
  const pct = (n: number) => `${((n / base) * 100).toFixed(1)}%`;

  const cats = (tipo: string) =>
    [...porCategoria.values()]
      .filter((c) => c.tipo === tipo && (mostrarTodas || c.total !== 0))
      .sort((a, b) => a.ordem - b.ordem);
  const grupos = (tipo: string) =>
    [...porGrupo.entries()]
      .filter(([, g]) => g.tipo === tipo && (mostrarTodas || g.total !== 0))
      .map(([nome, g]) => ({ nome, total: g.total }));


  return (
    <div className="pagina">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="titulo-pagina">
            DRE — {rotuloMes(mes)}
          </h1>
          <p className="mt-1 text-sm text-texto-suave">
            % sobre a receita bruta. Valores lançados no mês.
          </p>
          {(fonteFat.diasSistema > 0 || fonteFat.diasPlanilha > 0) && (
            <p className="mt-1 text-xs text-texto-fraco">
              Faturamento: {fonteFat.diasPlanilha ? `${fonteFat.diasPlanilha} dias da planilha${fonteFat.diasSistema ? " e " : ""}` : ""}{fonteFat.diasSistema ? `${fonteFat.diasSistema} dias do caixa do sistema` : ""}
              {fonteFat.externo > 0 ? ` (com ${fonteFat.externo.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })} do delivery que rodou no Suitable até 26/11)` : ""}.
            </p>
          )}
          {tarifaCalculada > 0 && (
            <p className="mt-1 text-xs text-texto-fraco">
              Tarifas de cartão calculadas pela{" "}
              <Link href={`/financeiro/maquininhas?mes=${mes}`} className="underline">conferência das maquininhas</Link>{" "}
              (o que passou × taxa combinada + aluguel das máquinas).{mes <= "2026-11" ? " Fica de fora o cartão do delivery que rodou no Suitable até 26/11." : ""}
            </p>
          )}
        </div>
        <div className="flex items-center gap-2">
          <Link href={`/financeiro/dre?mes=${desloca(mes, -1)}`} className="rounded-controle border border-borda-forte px-3 py-2 text-sm">‹</Link>
          <Link href={`/financeiro/dre?mes=${desloca(mes, 1)}`} className="rounded-controle border border-borda-forte px-3 py-2 text-sm">›</Link>
          <Link
            href={`/financeiro/dre?mes=${mes}${mostrarTodas ? "" : "&todas=1"}`}
            className={`ml-2 rounded-controle border px-3 py-2 text-sm font-medium ${
              mostrarTodas
                ? "border-orange-500 bg-orange-500 text-marca-sobre-primaria"
                : "border-borda-forte text-texto-suave hover:bg-superficie-suave   "
            }`}
            title="Inclui as categorias sem valor no mês"
          >
            {mostrarTodas ? "✓ Todas as categorias" : "Mostrar todas"}
          </Link>
          <Link href={`/financeiro?mes=${mes}`} className="ml-1 rounded-controle border border-orange-500 px-4 py-2 text-sm font-medium text-orange-600 hover:bg-orange-50 dark:hover:bg-orange-950">
            Lançamentos
          </Link>
        </div>
      </div>

      <div className="overflow-hidden rounded-cartao bg-painel-cartao">
        <Linha pct={pct} label="Receita Bruta de Vendas" valor={receitaBruta} bold />
        {cats("receita").map((c) => (
          <Linha pct={pct} key={c.nome} label={c.nome} valor={c.total} ind />
        ))}
        {cats("deducao").map((c) => (
          <Linha pct={pct} key={c.nome} label={`(-) ${c.nome}`} valor={c.total} ind neg />
        ))}
        <Linha pct={pct} label="(=) Receita Líquida" valor={receitaLiquida} bold />

        <Linha pct={pct} label="(-) CMV" valor={cmv} neg />
        {cats("cmv").map((c) => (
          <Linha pct={pct} key={c.nome} label={c.nome} valor={c.total} ind neg />
        ))}
        {cmo !== 0 && <Linha pct={pct} label="(-) CMO Variável" valor={cmo} neg />}
        {tarifa !== 0 && <Linha pct={pct} label="(-) Tarifas de cartão/marketplace" valor={tarifa} neg />}
        {tarifa !== 0 && cats("tarifa").map((c) => (
          <Linha pct={pct} key={c.nome} label={c.nome} valor={c.total} ind neg />
        ))}
        {imposto !== 0 && <Linha pct={pct} label="(-) Impostos (Simples)" valor={imposto} neg />}
        <Linha pct={pct} label="(=) Margem de Contribuição" valor={margem} bold />

        <Linha pct={pct} label="(-) Despesas Fixas" valor={despFixas} neg />
        {grupos("despesa_fixa").map((g) => (
          <Linha pct={pct} key={g.nome} label={g.nome} valor={g.total} ind neg />
        ))}
        {financeira !== 0 && <Linha pct={pct} label="(-) Despesas Financeiras" valor={financeira} neg />}
        <Linha pct={pct} label="(=) Resultado Operacional" valor={resultado} bold />
      </div>

      {/* Indicadores */}
      <div className="mt-6 grid grid-cols-3 gap-4">
        {[
          { l: "CMV", v: pct(cmv) },
          { l: "CMO", v: pct(cmo) },
          { l: "Prime Cost (CMV+CMO)", v: pct(cmv + cmo) },
        ].map((i) => (
          <div key={i.l} className="cartao p-4">
            <p className="text-xs text-texto-suave">{i.l}</p>
            <p className="mt-1 text-xl font-bold text-texto">{i.v}</p>
          </div>
        ))}
      </div>

      {naoOper !== 0 && (
        <div className="mt-6 cartao p-4 text-sm">
          <div className="flex justify-between text-texto-suave">
            <span>Não operacional (investimentos, sócios, empréstimos)</span>
            <span>{moeda(naoOper)}</span>
          </div>
        </div>
      )}
    </div>
  );
}
