import { Foco, Topo } from "@/components/financeiro-pecas";
import { Explicacao, Numeros } from "@/components/painel-pecas";
import { Filtro, Filtros } from "@/components/pecas";
import { conferir } from "@/lib/supabase/todas";
import { createClient } from "@/lib/supabase/server";
import { hojeSP, somarDias } from "@/lib/etiqueta-vencimentos";
import { analisarDias, somar, limiteQueda, segundaDe, DELTAS, type PratoBuffet, type SomaBuffet } from "@/lib/buffet-analise-core";

export const metadata = { title: "Buffet: livre ou quilo" };

// Acompanhamento semanal do buffet (Rafael, 27/10/2026): livre × quilo, quanto
// daria só por quilo e com o livre mais caro. Almoço, pelas pesagens da balança.

const PERIODOS = [4, 8, 12, 26];
const NOME_DIA = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];

const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const brl0 = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });
const mais = (n: number) => `${n >= 0 ? "+" : "−"} ${brl0(Math.abs(n))}`;
const pct = (n: number) => `${Math.round(n * 100)}%`;
const kg1 = (n: number) => n.toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const gramas = (kg: number) => `${Math.round(kg * 1000)} g`;
const dm = (dia: string) => `${dia.slice(8, 10)}/${dia.slice(5, 7)}`;
const faixa = (precos: number[]) => {
  const p = [...precos].sort((a, b) => a - b);
  return !p.length ? "—" : p[0] === p[p.length - 1] ? brl(p[0]) : `${brl(p[0])} a ${brl(p[p.length - 1])}`;
};

export default async function BuffetPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const semanas = PERIODOS.includes(Number(sp.semanas)) ? Number(sp.semanas) : 8;
  const hoje = hojeSP();
  const de = somarDias(segundaDe(hoje), -7 * (semanas - 1));

  const supabase = await createClient();
  // Os pratos do almoço (sem marmita) numa ida só ao banco (DES-007, migration
  // 0303): [dia, livre, peso, valor]. Antes eram 6 páginas de 1000 em fila.
  const [{ data: pratosJson }, { data: cfgRows }] = await Promise.all([
    supabase.rpc("buffet_pratos", { p_de: `${de}T03:00:00.000Z` }).then(conferir),
    supabase.from("pdv_config").select("chave, valor").then(conferir),
  ]);
  const cfg: Record<string, string> = {};
  for (const r of (cfgRows as { chave: string; valor: string }[]) ?? []) cfg[r.chave] = r.valor;
  const precoPadrao = (dow: number) => ({
    kg: Number(cfg[`preco_kg_${dow}`] || cfg.preco_kg || 0),
    livre: Number(cfg[`buffet_livre_${dow}`] || cfg.buffet_livre || 0),
  });

  // Só o almoço e sem as marmitas (so_kg): é o prato de quem come no salão
  // (o filtro e o dia de Brasília já vêm do banco).
  const pratos: PratoBuffet[] = ((pratosJson as [string, boolean, number, number][] | null) ?? [])
    .map(([dia, livre, peso, valor]) => ({ dia, livre: !!livre, peso: Number(peso) || 0, valor: Number(valor) || 0 }));
  const dias = analisarDias(pratos, precoPadrao);
  const total = somar(dias);

  const porSemana = new Map<string, typeof dias>();
  for (const d of dias) { const s = segundaDe(d.dia); porSemana.set(s, [...(porSemana.get(s) ?? []), d]); }
  const linhasSemana = [...porSemana].sort(([a], [b]) => b.localeCompare(a)).map(([seg, ds]) => ({ seg, s: somar(ds) }));

  const porDow = new Map<number, typeof dias>();
  for (const d of dias) porDow.set(d.dow, [...(porDow.get(d.dow) ?? []), d]);
  const linhasDow = [1, 2, 3, 4, 5, 6, 0].filter((w) => porDow.has(w)).map((w) => ({ w, s: somar(porDow.get(w)!) }));

  const pratosTotal = total.kgPratos + total.livrePratos;
  const difSoKg = total.soKg - total.valor;

  return (
    <div className="pagina">
      <Topo titulo="Buffet: livre ou quilo" sobre="Almoço, pelas pesagens da balança">
        <Explicacao botao="Como é feita a conta" className="btn-mini">
          <p>Mostra quanto o livre rende, quanto as mesmas pessoas pagariam no quilo e o efeito de subir o livre.</p>
          <p>Quem aperta “Livre” sem pesar entra com a média de quem pesou no dia.</p>
          <p><b>Pode perder</b> é quanto a receita do livre pode cair antes de o “só quilo” render menos que hoje.</p>
          <p>A conta supõe que ninguém muda de hábito, e não inclui o custo da comida: quem come menos também custa menos. Num teste de preço, compare os pratos e o faturamento das semanas antes e depois.</p>
        </Explicacao>
      </Topo>
      <Filtros rotulo="Período" className="mb-4">{PERIODOS.map((n) => <Filtro key={n} ativo={n === semanas} href={`/financeiro/buffet?semanas=${n}`}>{n === 26 ? "6 meses" : `${n} semanas`}</Filtro>)}</Filtros>

      {!dias.length ? (
        <p className="cartao p-6 text-[15px] text-texto-suave">Nenhum prato pesado no almoço neste período.</p>
      ) : (<>
        <div className="mb-4 grid gap-4 min-[1200px]:grid-cols-[minmax(0,1fr)_400px]">
          <Numeros className="content-center" itens={[
            { nome: "Pratos no livre", valor: pct(pratosTotal ? total.livrePratos / pratosTotal : 0), sobre: `${total.livrePratos} de ${pratosTotal}, ${total.livreDiretos} sem pesar`, destaque: true },
            { nome: "Prato médio no livre", valor: total.livrePesou ? gramas(total.livrePeso / total.livrePratos) : "—", sobre: `no quilo ${total.kgPratos ? gramas(total.kgPeso / total.kgPratos) : "—"}` },
            { nome: "Por pessoa no livre", valor: total.livrePratos ? brl(total.livreValor / total.livrePratos) : "—", sobre: `no quilo ${total.kgPratos ? brl(total.kgValor / total.kgPratos) : "—"}` },
            { nome: "O livre sai a", valor: total.livrePeso ? `${brl(total.livreValor / total.livrePeso)}/kg` : "—", sobre: `o quilo sai a ${total.kgPeso ? brl(total.kgValor / total.kgPeso) : "—"}/kg` },
          ]} />
          <Foco nome="Se fosse tudo por quilo" valor={mais(difSoKg)} sobre={<>
            {pct(total.valor ? Math.abs(difSoKg) / total.valor : 0)} {difSoKg < 0 ? "a menos" : "a mais"} no buffet em {total.dias} almoços, se todo mundo continuasse comendo igual.
            {difSoKg > 0 && <>{" "}Se quem come no livre gastar <b>mais de {pct(limiteQueda(total))} menos</b> (comendo menos ou deixando de vir), o só quilo passa a render menos que hoje.</>}
          </>} />
        </div>

        <section tabIndex={0} aria-label="Tabela (role para os lados se precisar)" className="cartao mb-4 overflow-x-auto p-4">
          <h2 className="mb-2 font-numero text-lg font-bold text-texto">Semana a semana</h2>
          <table className="w-full min-w-[900px] text-[15px] [&_td]:pl-3 [&_th]:whitespace-nowrap [&_td:not(:first-child)]:whitespace-nowrap [&_th]:pl-3 [&_tr>*:first-child]:pl-0">
            <thead className="rotulo text-left">
              <tr>
                <th className="py-1.5">Semana</th>
                <th className="text-right">Pratos</th>
                <th className="text-right">No livre</th>
                <th className="text-right">Comida</th>
                <th className="text-right">Faturou</th>
                <th className="text-right">Por pessoa</th>
                <th className="text-right">Livre sai a</th>
                <th className="text-right">Só quilo daria</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-borda">
              {linhasSemana.map(({ seg, s }) => (
                <LinhaSemana key={seg} seg={seg} s={s} andamento={seg === segundaDe(hoje)} />
              ))}
            </tbody>
          </table>
        </section>

        <section tabIndex={0} aria-label="Tabela (role para os lados se precisar)" className="cartao mb-4 overflow-x-auto p-4">
          <h2 className="mb-1 font-numero text-lg font-bold text-texto">Se o livre subir</h2>
          <p className="mb-3 text-[13.5px] text-texto-suave">
            Quanto o buffet teria faturado no período com o livre mais caro, cada pessoa comendo o mesmo prato.
            Quem pesou menos que o teto continua pagando o quilo.
          </p>
          <table className="w-full min-w-[760px] text-[15px] [&_td]:pl-3 [&_th]:whitespace-nowrap [&_td:not(:first-child)]:whitespace-nowrap [&_th]:pl-3 [&_tr>*:first-child]:pl-0">
            <thead className="rotulo text-left">
              <tr>
                <th className="py-1.5">Dia</th>
                <th className="text-right">Faturou</th>
                {DELTAS.map((d) => <th key={d} className="text-right">Livre + {brl0(d)}</th>)}
                <th className="text-right">Só quilo</th>
                <th className="text-right">Pode perder</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-borda">
              {linhasDow.map(({ w, s }) => (
                <tr key={w}>
                  <td className="py-2">
                    <span className="font-semibold text-texto">{NOME_DIA[w]}</span>
                    <span className="block text-[13.5px] text-texto-suave">livre {faixa(s.precosLivre)}, quilo {faixa(s.precosKg)}</span>
                  </td>
                  <td className="text-right font-numero">{brl0(s.valor)}</td>
                  {DELTAS.map((d) => <td key={d} className="text-right font-numero text-texto-suave">{mais(s.extra[d] ?? 0)}</td>)}
                  <td className="text-right font-numero font-semibold">{mais(s.soKg - s.valor)}</td>
                  <td className="text-right font-numero">{limiteQueda(s) > 0 ? pct(limiteQueda(s)) : "—"}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t-2 border-borda-forte font-semibold">
                <td className="py-2">Total</td>
                <td className="text-right font-numero">{brl0(total.valor)}</td>
                {DELTAS.map((d) => <td key={d} className="text-right font-numero">{mais(total.extra[d] ?? 0)}</td>)}
                <td className="text-right font-numero">{mais(difSoKg)}</td>
                <td className="text-right font-numero">{limiteQueda(total) > 0 ? pct(limiteQueda(total)) : "—"}</td>
              </tr>
            </tfoot>
          </table>
        </section>
      </>)}
    </div>
  );
}

function LinhaSemana({ seg, s, andamento }: { seg: string; s: SomaBuffet; andamento: boolean }) {
  const pratos = s.kgPratos + s.livrePratos;
  return (
    <tr>
      <td className="py-2">
        <span className="font-semibold text-texto">{dm(seg)} a {dm(somarDias(seg, 6))}</span>
        {andamento && <span className="pilula pilula-info ml-2">em andamento</span>}
        <span className="block text-[13.5px] text-texto-suave">{s.dias} {s.dias === 1 ? "almoço" : "almoços"}, livre {faixa(s.precosLivre)}</span>
      </td>
      <td className="text-right font-numero">{pratos}</td>
      <td className="text-right font-numero">
        {pct(pratos ? s.livrePratos / pratos : 0)}
        <span className="block text-[13.5px] font-normal text-texto-suave">{s.livrePratos} pratos</span>
      </td>
      <td className="text-right font-numero">~{kg1(s.kgPeso + s.livrePeso)} kg</td>
      <td className="text-right font-numero">{brl0(s.valor)}</td>
      <td className="text-right font-numero">
        {pratos ? brl(s.valor / pratos) : "—"}
        <span className="block text-[13.5px] font-normal text-texto-suave">livre {s.livrePratos ? brl(s.livreValor / s.livrePratos) : "—"}, quilo {s.kgPratos ? brl(s.kgValor / s.kgPratos) : "—"}</span>
      </td>
      <td className="text-right font-numero">{s.livrePeso ? `${brl(s.livreValor / s.livrePeso)}/kg` : "—"}</td>
      <td className="text-right font-numero font-semibold">{mais(s.soKg - s.valor)}</td>
    </tr>
  );
}
