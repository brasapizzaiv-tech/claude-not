// O relatório do mês, no formato do da Sifra: vendas por máquina e bandeira com o que
// cada uma desconta, as despesas adicionais e a taxa média.
import { Cartao, Dado, Numeros } from "@/components/painel-pecas";
import { porcento } from "@/lib/financeiro-tela";
import { moedaBR } from "@/lib/format";
import type { Relatorio } from "@/lib/maquininhas";

const pct = (n: number) => porcento(n / 100, 2), pct1 = (n: number) => porcento(n / 100);
const GRADE = "grid items-center gap-x-4 gap-y-0.5 grid-cols-[minmax(0,1fr)_auto] @[680px]:grid-cols-[minmax(0,1fr)_120px_80px_110px_120px]";
const V = "text-right font-numero text-[15px] text-texto";

export function RelatorioMes({ r }: { r: Relatorio }) {
  if (!r.bruto) return <p className="cartao p-10 text-center text-texto-suave">Nenhuma venda no cartão neste mês.</p>;
  const descontos = r.vendas.reduce((s, v) => s + v.desconto, 0);
  return (
    <>
      <Numeros itens={[
        { nome: "Despesas com cartão", valor: moedaBR(r.despesas), sobre: "taxas, antecipação e aluguel", destaque: true },
        { nome: "Taxa média", valor: pct(r.taxaMedia), sobre: `sobre ${moedaBR(r.bruto)}` },
        { nome: "Sobrou", valor: moedaBR(r.liquido), sobre: "depois das despesas" },
      ]} />
      <div className="grid items-start gap-4 min-[1200px]:grid-cols-[minmax(0,1fr)_380px]">
        <section aria-label="Vendas por máquina e bandeira" className="cartao @container overflow-hidden">
          <h2 className="px-5 pb-2 pt-4 font-numero text-lg font-bold text-texto">Vendas por máquina e bandeira</h2>
          <div aria-hidden className={`${GRADE} rotulo hidden px-5 pb-2.5 @[680px]:grid`}><span>Máquina e bandeira</span><span className="text-right">Vendido</span><span className="text-right">Taxa</span><span className="text-right">Desconto</span><span className="text-right">Líquido</span></div>
          <ul>
            {r.vendas.map((v) => (
              <li key={`${v.maquina}|${v.produto}|${v.bandeira}`} className={`${GRADE} min-h-[54px] border-t border-borda px-5 py-2`}>
                <span className="min-w-0"><b className="block text-[15px] font-semibold text-texto">{v.maquina === v.bandeira ? v.maquina : `${v.maquina}, ${v.bandeira}`}</b><span className="block text-[13.5px] text-texto-suave">{v.produto}<span className="@[680px]:hidden">, {pct(v.taxa)}: − {moedaBR(v.desconto)}</span></span></span>
                <span className={V}>{moedaBR(v.bruto)}</span><span className={`${V} @max-[680px]:hidden`}>{pct(v.taxa)}</span><span className={`${V} @max-[680px]:hidden`}>{moedaBR(v.desconto)}</span><b className={`${V} font-semibold @max-[680px]:hidden`}>{moedaBR(v.liquido)}</b>
              </li>
            ))}
            <li className={`${GRADE} min-h-[52px] border-t border-borda bg-superficie-suave px-5 py-2 font-bold`}><span>Total<span className="block text-[13.5px] font-normal text-texto-suave @[680px]:hidden">Desconto de {moedaBR(descontos)}</span></span><span className={V}>{moedaBR(r.bruto)}</span><span className="@max-[680px]:hidden" /><span className={`${V} @max-[680px]:hidden`}>{moedaBR(descontos)}</span><span className={`${V} @max-[680px]:hidden`}>{moedaBR(r.bruto - descontos)}</span></li>
          </ul>
          <p className="border-t border-borda px-5 py-3 text-[13.5px] text-texto-suave">É a taxa combinada sobre o que passou no sistema. A que de fato cobraram está em Conferência.</p>
        </section>
        <div className="flex flex-col gap-4">
          <Cartao titulo="Despesas adicionais"><div className="border-t border-borda px-5 py-3">{r.adicionais.length ? r.adicionais.map((a) => <Dado key={a.nome} nome={a.nome}><span className="whitespace-nowrap">{moedaBR(a.valor)}</span></Dado>) : <p className="text-[15px] text-texto-suave">Nenhuma neste mês.</p>}</div></Cartao>
          <Cartao titulo="Taxa média por tipo">
            <ul>{r.porProduto.map((p) => <li key={p.produto} className="border-t border-borda px-5 py-2.5"><span className="flex items-baseline justify-between gap-3"><b className="text-[15px] font-semibold text-texto">{p.produto}</b><b className={`${V} font-semibold`}>{p.bruto ? pct((p.despesas / p.bruto) * 100) : "—"}</b></span><span className="block text-[13.5px] text-texto-suave">{moedaBR(p.despesas)} sobre {moedaBR(p.bruto)}</span><span className="block text-[13.5px] text-texto-suave">{pct1(p.parteBruto)} das vendas, {pct1(p.parteDespesas)} das despesas</span></li>)}</ul>
            <p className="border-t border-borda px-5 py-3 text-[13.5px] text-texto-suave">Como no relatório da Sifra, a antecipação e o aluguel das máquinas entram no crédito.</p>
          </Cartao>
          {r.vales.length > 0 && <Cartao titulo="Taxa média dos vales"><ul>{r.vales.map((v) => <li key={v.maquina} className="flex items-center justify-between gap-3 border-t border-borda px-5 py-2.5"><b className="text-[15px] font-semibold text-texto">{v.maquina}</b><span className={V}><b className="font-semibold">{pct(v.taxa)}</b><span className="block text-[13.5px] text-texto-suave">{moedaBR(v.despesas)} de {moedaBR(v.bruto)}</span></span></li>)}</ul></Cartao>}
        </div>
      </div>
    </>
  );
}
