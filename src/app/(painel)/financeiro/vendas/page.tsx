import { Periodo, Topo } from "@/components/financeiro-pecas";
import { Explicacao, Numeros } from "@/components/painel-pecas";
import { Filtro, Filtros } from "@/components/pecas";
import { hojeSP, somarDias } from "@/lib/etiqueta-vencimentos";
import { faturamentoPorDia, notasPorDia, somarFaturamento } from "@/lib/faturamento";
import { comSinal, diaDaSemana, fracao, outroMes, porcento } from "@/lib/financeiro-tela";
import { moedaBR } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";
import { UploadFaturamento, UploadVendas } from "./upload";

export const metadata = { title: "Notas e faturamento" };

const GRADE = "grid items-center gap-x-4 gap-y-0.5 grid-cols-[minmax(0,1fr)_auto] @[720px]:grid-cols-[minmax(0,1fr)_80px_140px_146px_130px_136px]";
const ehData = (s?: string): s is string => /^\d{4}-\d{2}-\d{2}$/.test(s ?? "");
const nDias = (n: number) => `${n} ${n === 1 ? "dia" : "dias"}`;

// Notas de venda contra o faturamento, dia a dia. Notas: as importadas do sistema antigo
// (até ago/2026) e as que o próprio sistema emite (desde 07/09). Faturamento: a planilha
// onde o dia foi importado, senão o caixa do sistema (src/lib/faturamento.ts).
export default async function VendasPage({ searchParams }: { searchParams: Promise<{ de?: string; ate?: string }> }) {
  const sp = await searchParams, hoje = hojeSP(), mes = hoje.slice(0, 7);
  const de = ehData(sp.de) ? sp.de : `${mes}-01`, ate = ehData(sp.ate) ? sp.ate : hoje;
  const supabase = await createClient();
  const [notasDias, fatDias] = await Promise.all([notasPorDia(supabase, de, ate), faturamentoPorDia(supabase, de, ate)]);

  const notas = notasDias.reduce((s, d) => s + d.notas, 0), emitido = notasDias.reduce((s, d) => s + d.valor, 0);
  const soma = somarFaturamento(fatDias), semNota = Math.round((soma.total - emitido) * 100) / 100;
  const fatDe = new Map(fatDias.map((f) => [f.dia, f])), notaDe = new Map(notasDias.map((n) => [n.dia, n]));
  const dias = [...new Set([...fatDe.keys(), ...notaDe.keys()])].sort().reverse();

  const passado = outroMes(mes, -1), atalhos = [
    { nome: "Este mês", de: `${mes}-01`, ate: hoje },
    { nome: "Mês passado", de: `${passado}-01`, ate: somarDias(`${mes}-01`, -1) },
  ];
  const fonte = (f: (typeof fatDias)[number]) => (f.fonte === "planilha" ? "Planilha" : f.externo > 0 ? "Caixa e Suitable" : "Caixa");

  return (
    <div className="pagina">
      <Topo titulo="Notas e faturamento" sobre="Quanto do que foi vendido saiu com nota">
        <Explicacao botao="Como é feita a conta" className="btn-mini">
          <p><b>Notas:</b> as que o sistema emite desde 07/09 e, antes disso, as do sistema antigo, que entram por <b>Importar notas</b>.</p>
          <p><b>Faturamento:</b> o que passou pelo caixa, almoço e noite. Se você importar a planilha de um dia, ela vale no lugar do caixa.</p>
          <p><b>Sem nota:</b> o faturamento menos as notas. Com sinal de menos, saíram mais notas do que vendas naquele dia: acontece quando a nota é tirada depois.</p>
        </Explicacao>
        <UploadVendas /><UploadFaturamento />
      </Topo>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <Filtros rotulo="Período">{atalhos.map((a) => <Filtro key={a.nome} ativo={de === a.de && ate === a.ate} href={`/financeiro/vendas?de=${a.de}&ate=${a.ate}`}>{a.nome}</Filtro>)}</Filtros>
        <Periodo key={de + ate} de={de} ate={ate} para="/financeiro/vendas?de={de}&ate={ate}" />
      </div>
      <Numeros itens={[
        { nome: "Faturamento", valor: moedaBR(soma.total), sobre: [soma.diasSistema && `${nDias(soma.diasSistema)} do caixa`, soma.diasPlanilha && `${nDias(soma.diasPlanilha)} da planilha`].filter(Boolean).join(" e ") || "Nenhum dia" },
        { nome: "Em notas", valor: moedaBR(emitido), sobre: `${notas.toLocaleString("pt-BR")} ${notas === 1 ? "nota" : "notas"}` },
        { nome: semNota < 0 ? "Notas a mais" : "Sem nota", valor: moedaBR(Math.abs(semNota)), sobre: soma.total > 0 ? `${porcento(fracao(Math.abs(semNota), soma.total))} do faturamento` : undefined, destaque: true },
      ]} />
      <section aria-label="Dia a dia" className="cartao @container overflow-hidden">
        <div aria-hidden className={`${GRADE} rotulo hidden px-4 py-3 @[720px]:grid`}><span>Dia</span><span className="text-right">Notas</span><span className="text-right">Em notas</span><span className="text-right">Faturamento</span><span>Fonte</span><span className="text-right">Sem nota</span></div>
        {dias.length === 0 ? <p className="border-t border-borda px-5 py-10 text-center text-texto-suave">Nenhuma venda nem nota nesse período. Escolha outras datas.</p> : (
          <ul>
            {dias.map((dia) => {
              const f = fatDe.get(dia), n = notaDe.get(dia), d = f ? Math.round((f.total - (n?.valor ?? 0)) * 100) / 100 : null;
              return (
                <li key={dia} className={`${GRADE} min-h-[56px] border-t border-borda px-4 py-2 first:border-t-0 @[720px]:first:border-t`}>
                  <span className="text-[15.5px] font-semibold text-texto">{diaDaSemana(dia)}<span className="block text-[13.5px] font-normal text-texto-suave @[720px]:hidden">{n?.notas ?? 0} {n?.notas === 1 ? "nota" : "notas"}, {moedaBR(n?.valor ?? 0)}</span></span>
                  <span className="text-right font-numero text-[15px] text-texto @max-[720px]:hidden">{n?.notas ?? 0}</span>
                  <span className="text-right font-numero text-[15px] text-texto @max-[720px]:hidden">{moedaBR(n?.valor ?? 0)}</span>
                  <b className="text-right font-numero text-[15px] font-semibold text-texto">{f ? moedaBR(f.total) : "—"}<span className={`block text-[13.5px] font-normal @[720px]:hidden ${d ? "text-texto-suave" : "text-ok-texto"}`}>{d == null ? "sem venda" : Math.abs(d) < 0.01 ? "Fechou" : `sem nota ${comSinal(d)}`}</span></b>
                  <span className="text-[14.5px] text-texto-suave @max-[720px]:hidden">{f ? fonte(f) : ""}</span>
                  <b className={`text-right font-numero text-[15px] font-semibold @max-[720px]:hidden ${d == null ? "text-texto-fraco" : Math.abs(d) < 0.01 ? "text-ok-texto" : "text-texto"}`}>{d == null ? "—" : Math.abs(d) < 0.01 ? "Fechou" : comSinal(d)}</b>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
