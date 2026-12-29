import { Fragment } from "react";
import Link from "next/link";
import { Barra, ChaveLink, Foco, Setas, Topo } from "@/components/financeiro-pecas";
import { Icone } from "@/components/icone";
import { Cartao, Dado, Numeros } from "@/components/painel-pecas";
import { calcularDre } from "@/lib/dre-calculo";
import { hojeSP } from "@/lib/etiqueta-vencimentos";
import { comSinal, fracao, mesCurto, mesPorExtenso, mesValido, outroMes, porcento } from "@/lib/financeiro-tela";
import { moedaBR } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "DRE" };

const GRADE = "grid items-center gap-x-4 grid-cols-[minmax(0,1fr)_auto] @[640px]:grid-cols-[minmax(0,1fr)_140px_140px_100px]";
type Item = { nome: string; valor: number; menos?: boolean };

/** Uma conta do DRE. Com itens, a linha abre e mostra do que ela é feita. */
function Conta({ nome, valor, base, itens = [], aberta = false, receita = false }: { nome: string; valor: number; base: number; itens?: Item[]; aberta?: boolean; receita?: boolean }) {
  const linha = (seta: boolean) => (
    <span className={`${GRADE} min-h-[52px] px-4 py-2`}>
      <span className="flex min-w-0 items-center gap-2 text-[15.5px] font-semibold text-texto"><Icone nome="seguir" tamanho={16} className={seta ? "shrink-0 text-texto-fraco transition-transform group-open:rotate-90" : "invisible shrink-0"} />{nome}</span>
      <Barra parte={fracao(valor, base)} tom={receita ? "marca" : "neutra"} className="@max-[640px]:hidden" />
      <span className="text-right font-numero text-[15.5px] font-semibold text-texto">{moedaBR(valor)}<span className="block text-[13.5px] font-normal text-texto-suave @[640px]:hidden">{porcento(fracao(valor, base))}</span></span>
      <span className="text-right font-numero text-[15px] text-texto @max-[640px]:hidden">{porcento(fracao(valor, base))}</span>
    </span>
  );
  if (!itens.length) return <div className="border-t border-borda">{linha(false)}</div>;
  return (
    <details open={aberta} className="group border-t border-borda">
      <summary className="cursor-pointer list-none hover:bg-superficie-suave [&::-webkit-details-marker]:hidden">{linha(true)}</summary>
      <ul className="pb-1.5">
        {itens.map((i) => (
          <li key={i.nome} className={`${GRADE} min-h-[38px] px-4 py-1`}>
            <span className="min-w-0 pl-6 text-[15px] text-texto-suave [overflow-wrap:anywhere]">{i.nome}</span>
            <span className="@max-[640px]:hidden" />
            <span className="text-right font-numero text-[15px] text-texto">{i.menos && i.valor ? "− " : ""}{moedaBR(i.valor)}</span>
            <span className="text-right font-numero text-[14.5px] text-texto-suave @max-[640px]:hidden">{porcento(fracao(i.valor, base))}</span>
          </li>
        ))}
      </ul>
    </details>
  );
}

function Total({ nome, valor, base }: { nome: string; valor: number; base: number }) {
  const p = base > 0 ? porcento(valor / base) : "0,0%";
  return (
    <div className={`${GRADE} min-h-[54px] border-t border-borda bg-superficie-suave px-4 py-2`}>
      <b className="pl-6 text-[16px] font-bold text-texto">{nome}</b>
      <span className="@max-[640px]:hidden" />
      <b className={`text-right font-numero text-[18px] font-bold ${valor < 0 ? "text-urgente-texto" : "text-texto"}`}>{comSinal(valor)}<span className="block text-[13.5px] font-normal text-texto-suave @[640px]:hidden">{p}</span></b>
      <b className="text-right font-numero text-[15px] font-bold text-texto @max-[640px]:hidden">{p}</b>
    </div>
  );
}

// O resultado do mês. A conta mora em src/lib/dre-calculo.ts (a mesma do conector do Claude).
export default async function DrePage({ searchParams }: { searchParams: Promise<{ mes?: string; todas?: string }> }) {
  const sp = await searchParams;
  const mostrarTodas = sp.todas === "1", hoje = hojeSP();
  const mes = mesValido(sp.mes) ? sp.mes : hoje.slice(0, 7);
  const supabase = await createClient();
  const {
    receitaBruta, receitaLiquida, cmv, cmo, tarifa, imposto,
    margem, despFixas, financeira, resultado, naoOper,
    porCategoria, porGrupo, fonteFat, tarifaCalculada,
  } = await calcularDre(supabase, mes, { mostrarTodas });

  const cats = (tipo: string, menos = false): Item[] =>
    [...porCategoria.values()].filter((c) => c.tipo === tipo && (mostrarTodas || c.total !== 0)).sort((a, b) => a.ordem - b.ordem).map((c) => ({ nome: c.nome, valor: c.total, menos }));
  const grupos = (tipo: string): Item[] =>
    [...porGrupo.entries()].filter(([, g]) => g.tipo === tipo && (mostrarTodas || g.total !== 0)).map(([nome, g]) => ({ nome, valor: g.total }));
  const vai = (m: string, todas = mostrarTodas) => `/financeiro/dre?mes=${m}${todas ? "&todas=1" : ""}`;
  const base = receitaBruta, emReais = Math.abs(receitaBruta > 0 ? (resultado / receitaBruta) * 100 : 0);
  const fora = cats("nao_operacional");
  const fonte = [fonteFat.diasSistema ? `caixa, ${fonteFat.diasSistema} ${fonteFat.diasSistema === 1 ? "dia" : "dias"}` : "", fonteFat.diasPlanilha ? `planilha, ${fonteFat.diasPlanilha} ${fonteFat.diasPlanilha === 1 ? "dia" : "dias"}` : ""].filter(Boolean).join(" e ");

  const linhas: [string, React.ReactNode, boolean][] = [
    ["r", <Conta key="r" nome="Receita bruta" valor={receitaBruta} base={base} receita aberta itens={[...cats("receita"), ...cats("deducao", true)]} />, true],
    ["l", <Total key="l" nome="Receita líquida" valor={receitaLiquida} base={base} />, true],
    ["c", <Conta key="c" nome="CMV" valor={cmv} base={base} aberta itens={cats("cmv")} />, true],
    ["o", <Conta key="o" nome="Mão de obra variável" valor={cmo} base={base} itens={cats("cmo")} />, cmo !== 0 || mostrarTodas],
    ["t", <Conta key="t" nome="Tarifas de cartão e aplicativos" valor={tarifa} base={base} itens={cats("tarifa")} />, tarifa !== 0 || mostrarTodas],
    ["i", <Conta key="i" nome="Impostos" valor={imposto} base={base} itens={cats("imposto")} />, imposto !== 0 || mostrarTodas],
    ["m", <Total key="m" nome="Margem de contribuição" valor={margem} base={base} />, true],
    ["d", <Conta key="d" nome="Despesas fixas" valor={despFixas} base={base} itens={grupos("despesa_fixa")} />, true],
    ["f", <Conta key="f" nome="Despesas financeiras" valor={financeira} base={base} itens={cats("financeira")} />, financeira !== 0 || mostrarTodas],
    ["z", <Total key="z" nome="Resultado operacional" valor={resultado} base={base} />, true],
  ];

  return (
    <div className="pagina">
      <Topo titulo="DRE">
        <Setas anterior={vai(outroMes(mes, -1))} proximo={vai(outroMes(mes, 1))}>{mesPorExtenso(mes)}</Setas>
        <ChaveLink ligado={mostrarTodas} rotulo="Contas sem valor" href={vai(mes, !mostrarTodas)} />
        <Link href={`/financeiro?mes=${mes}`} className="btn-mini">Ver lançamentos</Link>
      </Topo>

      <div className="grid items-start gap-4 min-[1200px]:grid-cols-[minmax(0,1fr)_350px]">
        <Numeros className="min-[1200px]:col-span-2" itens={[
          { nome: "CMV", valor: porcento(fracao(cmv, base)), sobre: moedaBR(cmv) },
          { nome: "Mão de obra", valor: porcento(fracao(cmo, base)), sobre: moedaBR(cmo) },
          { nome: "CMV e mão de obra juntos", valor: porcento(fracao(cmv + cmo, base)), sobre: "Prime cost", destaque: true },
          { nome: "Despesas fixas", valor: porcento(fracao(despFixas, base)), sobre: moedaBR(despFixas) },
        ]} />
        <section aria-label="Resultado, conta por conta" className="cartao @container overflow-hidden max-[1199px]:order-2">
          <div aria-hidden className={`${GRADE} rotulo hidden px-4 py-3 @[640px]:grid`}><span>Conta</span><span /><span className="text-right">Valor</span><span className="whitespace-nowrap text-right">Da receita</span></div>
          {linhas.filter(([, , mostra]) => mostra).map(([k, l]) => <Fragment key={k}>{l}</Fragment>)}
        </section>
        <div className="flex flex-col gap-4 max-[1199px]:contents">
          <Foco className="max-[1199px]:order-first" nome={`Resultado de ${mesCurto(mes, hoje)}`} valor={comSinal(resultado)}
            sobre={<>{receitaBruta > 0 && resultado !== 0 ? `${resultado > 0 ? "Sobram" : "Faltam"} ${moedaBR(emReais)} de cada R$ 100,00 vendidos.` : "Sem vendas no mês."}{mes === hoje.slice(0, 7) ? " O mês ainda não fechou." : ""}</>} />
          {(fora.length > 0 || naoOper !== 0) && (
            <Cartao titulo="Fora da operação" className="max-[1199px]:order-3">
              <div className="border-t border-borda px-5 py-3.5">
                {fora.map((c) => <Dado key={c.nome} nome={c.nome}>{c.valor ? "− " : ""}{moedaBR(c.valor)}</Dado>)}
                <div className="mt-2 border-t border-borda pt-2"><Dado nome="Depois de tudo" grande>{comSinal(resultado - naoOper)}</Dado></div>
              </div>
            </Cartao>
          )}
          <Cartao titulo="De onde vêm os números" className="max-[1199px]:order-4">
            <div className="space-y-2 border-t border-borda px-5 py-3.5 text-[14.5px] text-texto-suave">
              {fonte && <p>O faturamento vem do {fonte}.{fonteFat.externo > 0 && ` Inclui ${moedaBR(fonteFat.externo)} do delivery que rodou no Suitable até 26/11.`}</p>}
              {tarifaCalculada > 0 && (
                <>
                  <p>As tarifas de cartão são calculadas: o que passou × a taxa combinada, mais o aluguel das máquinas.{mes <= "2026-11" && " Fica de fora o cartão do delivery que rodou no Suitable até 26/11."}</p>
                  <Link href={`/financeiro/maquininhas?mes=${mes}`} className="btn-mini">Abrir Maquininhas</Link>
                </>
              )}
              <p>O resto são os valores lançados no mês. As porcentagens são sobre a receita bruta.</p>
            </div>
          </Cartao>
        </div>
      </div>
    </div>
  );
}
