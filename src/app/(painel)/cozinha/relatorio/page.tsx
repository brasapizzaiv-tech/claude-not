import Link from "next/link";
import { Icone } from "@/components/icone";
import { createClient } from "@/lib/supabase/server";
import { hojeSP } from "@/lib/etiqueta-vencimentos";
import { buscarTodas } from "@/lib/supabase/todas";
import { nomeDoPedido, type TipoSabor } from "@/lib/rodizio";

export const metadata = { title: "Rodízio · relatório" };
export const dynamic = "force-dynamic";

const brT = (iso: string) => iso.split("-").reverse().join("/");

type Linha = {
  mesa: number; sabor: string; tipo: TipoSabor; molho: string | null; fracao: string; quantidade: number;
  status: string; criado_em: string; pronto_em: string | null; garcom: string | null;
};

// Relatório simples do rodízio: quantos pedidos, sabores mais pedidos, tempo
// médio até "pronto" e pedidos por mesa, num período.
export default async function RelatorioRodizioPage({ searchParams }: { searchParams: Promise<{ de?: string; ate?: string }> }) {
  const sp = await searchParams;
  const hoje = hojeSP();
  const de = /^\d{4}-\d{2}-\d{2}$/.test(sp.de ?? "") ? sp.de! : new Date(new Date(hoje).getTime() - 6 * 86400000).toISOString().slice(0, 10);
  const ate = /^\d{4}-\d{2}-\d{2}$/.test(sp.ate ?? "") ? sp.ate! : hoje;

  const supabase = await createClient();
  const { data } = await buscarTodas<Record<string, unknown>>((de, ate) => supabase
    .from("pedidos_rodizio")
    .select("mesa, sabor, tipo, molho, fracao, quantidade, status, criado_em, pronto_em, garcom")
    .gte("criado_em", `${de}T00:00:00-03:00`)
    .lte("criado_em", `${ate}T23:59:59-03:00`)
    .order("criado_em").order("id").range(de, ate)).then((data) => ({ data }));
  const linhas = (data as Linha[]) ?? [];
  const validas = linhas.filter((l) => l.status !== "cancelado");

  // Massa (porção da folha da mesa) conta à parte: não é pizza.
  const massas = validas.filter((l) => l.tipo === "massa").reduce((s, l) => s + l.quantidade, 0);
  const total = validas.reduce((s, l) => s + l.quantidade, 0) - massas;
  const cancelados = linhas.length - validas.length;

  const porSabor = new Map<string, number>();
  const porMesa = new Map<number, number>();
  let somaMin = 0, nMin = 0;
  for (const l of validas) {
    const nome = l.tipo === "massa" ? `Massa: ${nomeDoPedido(l)}` : l.sabor;
    porSabor.set(nome, (porSabor.get(nome) ?? 0) + l.quantidade);
    porMesa.set(l.mesa, (porMesa.get(l.mesa) ?? 0) + l.quantidade);
    if (l.pronto_em) { somaMin += (new Date(l.pronto_em).getTime() - new Date(l.criado_em).getTime()) / 60000; nMin++; }
  }
  const topSabores = [...porSabor.entries()].sort((a, b) => b[1] - a[1]).slice(0, 15);
  const topMesas = [...porMesa.entries()].sort((a, b) => b[1] - a[1]).slice(0, 15);
  const mediaMin = nMin ? somaMin / nMin : null;
  const doces = validas.filter((l) => l.tipo === "doce").reduce((s, l) => s + l.quantidade, 0);

  const inputCls = "campo";

  return (
    <div className="pagina">
      <Link href="/cozinha" className="btn-mini">← Tablet da cozinha</Link>
      <h1 className="mt-2 mb-3 titulo-pagina"><Icone nome="pizza" tamanho={20} className="mr-2" /> Rodízio · relatório</h1>

      <form className="mb-4 flex flex-wrap items-end gap-2">
        <div>
          <label className="mb-1 block text-xs text-texto-suave">De</label>
          <input type="date" name="de" defaultValue={de} className={inputCls} />
        </div>
        <div>
          <label className="mb-1 block text-xs text-texto-suave">Até</label>
          <input type="date" name="ate" defaultValue={ate} className={inputCls} />
        </div>
        <button className="rounded-controle bg-zinc-800 px-4 py-2 text-sm font-semibold text-white dark:bg-zinc-700">Ver</button>
      </form>

      <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-5">
        {[
          ["Pizzas pedidas", String(total)],
          ["Doces", String(doces)],
          ["Massas", String(massas)],
          ["Tempo médio até pronto", mediaMin != null ? `${mediaMin.toFixed(1)} min` : "—"],
          ["Cancelados", String(cancelados)],
        ].map(([r, v]) => (
          <div key={r} className="cartao p-4">
            <p className="text-xs text-texto-suave">{r}</p>
            <p className="mt-1 text-2xl font-black text-texto">{v}</p>
          </div>
        ))}
      </div>
      <p className="mb-4 text-xs text-texto-fraco">Período {brT(de)} a {brT(ate)} · {linhas.length} pedidos lançados</p>

      <div className="grid gap-4 md:grid-cols-2">
        <div className="rounded-cartao bg-painel-cartao">
          <p className="border-b border-borda px-4 py-2 text-sm font-semibold">Sabores e massas mais pedidos</p>
          <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Tabela (role para os lados se precisar)">
            <table className="w-full text-sm">
              <tbody className="divide-y divide-borda">
                {topSabores.map(([s, n]) => (
                  <tr key={s}><td className="px-4 py-1.5">{s}</td><td className="px-4 py-1.5 text-right font-semibold tabular-nums">{n}</td></tr>
                ))}
                {topSabores.length === 0 && <tr><td className="px-4 py-6 text-center text-texto-fraco">Nada no período.</td></tr>}
              </tbody>
            </table>
          </div>
        </div>
        <div className="rounded-cartao bg-painel-cartao">
          <p className="border-b border-borda px-4 py-2 text-sm font-semibold">Pedidos por mesa</p>
          <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Tabela (role para os lados se precisar)">
            <table className="w-full text-sm">
              <tbody className="divide-y divide-borda">
                {topMesas.map(([m, n]) => (
                  <tr key={m}><td className="px-4 py-1.5">Mesa {m}</td><td className="px-4 py-1.5 text-right font-semibold tabular-nums">{n}</td></tr>
                ))}
                {topMesas.length === 0 && <tr><td className="px-4 py-6 text-center text-texto-fraco">Nada no período.</td></tr>}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
