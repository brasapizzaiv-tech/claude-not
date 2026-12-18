import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { hojeSP } from "@/lib/etiqueta-vencimentos";
import { calcularDre } from "@/lib/dre-calculo";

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
  const supabase = await createClient();
  // A conta mora em src/lib/dre-calculo.ts (a mesma do conector do Claude).
  const {
    receitaBruta, receitaLiquida, cmv, cmo, tarifa, imposto,
    margem, despFixas, financeira, resultado, naoOper,
    porCategoria, porGrupo, fonteFat, tarifaCalculada,
  } = await calcularDre(supabase, mes, { mostrarTodas });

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
              <Link href={`/financeiro/maquininhas?mes=${mes}`} className="link">conferência das maquininhas</Link>{" "}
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
