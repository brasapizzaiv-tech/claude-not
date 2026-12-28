"use client";

// Divergências (dez/2026): por fornecedor, com o que foi cobrado a mais no período
// e, ao lado, pedido por pedido, o que veio diferente.
import { useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CobrarFornecedor } from "@/components/cobrar-fornecedor";
import { Campo } from "@/components/pecas";
import { painelCabeAoLado } from "@/components/painel-ao-lado";
import { GRAVES, NOME_CURTO, nomeDoMes, numerosDaDiferenca, porFornecedor, resumoDosTipos, ultimosMeses, type FornecedorComDiferenca, type PedidoComDiferenca } from "@/lib/conferencia-tela";
import { moedaBR } from "@/lib/format";
import { diaCurto } from "@/lib/notas-tela";

const GRADE = "grid items-center gap-x-3.5 gap-y-2 grid-cols-[minmax(0,1fr)_auto] @[700px]:grid-cols-[minmax(0,1fr)_78px_96px_118px_130px]";
const maiuscula = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export function DivergenciasClient({ hoje, de, ate, escolhido, pedidos, totalPedidos, empresa, whatsapp, notas, unidades }: {
  hoje: string;
  de: string;
  ate: string;
  escolhido: string | null;
  pedidos: PedidoComDiferenca[];
  totalPedidos: number;
  empresa: string;
  whatsapp: Record<string, string | null>;
  notas: Record<string, string | null>;
  unidades: Record<string, string>;
}) {
  const router = useRouter();
  const lista = porFornecedor(pedidos), meses = ultimosMeses(hoje);
  const mesAtual = hoje.slice(0, 7), doMes = de === `${mesAtual}-01` && ate >= hoje ? mesAtual : meses.find((m) => m.de === de && m.ate === ate)?.mes ?? null;
  const [outro, setOutro] = useState(doMes === null);
  const [id, setId] = useState(lista.some((f) => f.id === escolhido) ? escolhido : lista[0]?.id ?? null);
  const quadro = useRef<HTMLElement>(null);
  const aberto = lista.find((f) => f.id === id) ?? null;
  const total = Math.round(pedidos.reduce((s, p) => s + p.aMais, 0) * 100) / 100, difs = pedidos.reduce((s, p) => s + p.itens.length, 0);
  const ir = (a: string, b: string) => router.push(`/conferencia/divergencias?de=${a}&ate=${b}`);

  function escolher(novo: string) {
    setId(novo);
    // No celular e no tablet o detalhe fica embaixo: leva até ele.
    if (!painelCabeAoLado()) requestAnimationFrame(() => quadro.current?.scrollIntoView({ block: "start" }));
  }

  return (
    <div className="pagina">
      <div className="mb-4 flex flex-wrap items-end gap-x-4 gap-y-3">
        <div className="mr-auto"><h1 className="titulo-pagina">Divergências</h1><p className="text-[15px] text-texto-suave">O que veio diferente do pedido: quantidade, preço ou item cobrado sem chegar.</p></div>
        <div className="flex flex-wrap items-end gap-2 max-sm:w-full">
          <select aria-label="Período" value={outro ? "outro" : doMes ?? "outro"} className="campo max-sm:w-full" onChange={(e) => {
            const m = meses.find((x) => x.mes === e.target.value);
            setOutro(!m);
            if (m) ir(m.de, m.ate);
          }}>
            {meses.map((m) => <option key={m.mes} value={m.mes}>{maiuscula(nomeDoMes(m.mes, hoje))}</option>)}
            <option value="outro">Outro período</option>
          </select>
          {outro && (
            <form className="flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); const f = new FormData(e.currentTarget); ir(String(f.get("de")), String(f.get("ate"))); }}>
              <Campo rotulo="De"><input type="date" name="de" required defaultValue={de} className="campo" /></Campo>
              <Campo rotulo="Até"><input type="date" name="ate" required defaultValue={ate} className="campo" /></Campo>
              <button type="submit" className="btn-secundario">Ver</button>
            </form>
          )}
        </div>
      </div>

      <div className="grid items-start gap-4 min-[1200px]:grid-cols-[minmax(0,1fr)_392px]">
        <div className="@container cartao min-w-0 p-2">
          {lista.length === 0 ? <p className="p-8 text-center text-texto-suave">Nenhuma diferença neste período. {totalPedidos === 0 ? "Também não teve pedido." : `Foram ${totalPedidos} ${totalPedidos === 1 ? "pedido" : "pedidos"}.`}</p> : (
            <>
              <div aria-hidden className={`${GRADE} rotulo hidden px-3 pb-2 pt-2 @[700px]:grid`}><span>Fornecedor</span><span className="text-right">Pedidos</span><span className="text-right">Diferenças</span><span className="text-right">A mais</span><span /></div>
              <ul className="grid gap-1">
                {lista.map((f) => (
                  <li key={f.id} className={`${GRADE} relative min-h-[60px] rounded-controle px-3 py-2.5 ${f.id === id ? "bg-destaque shadow-[inset_0_0_0_1.5px_var(--marca-primaria)]" : "hover:bg-superficie-suave"}`}>
                    <span className="min-w-0">
                      <button type="button" aria-pressed={f.id === id} onClick={() => escolher(f.id)} className="block w-full text-left text-[15.5px] font-semibold text-texto [overflow-wrap:anywhere] after:absolute after:inset-0 after:rounded-controle after:content-['']">{f.nome}</button>
                      <span className="block text-[13.5px] text-texto-suave">Mais comum: {f.maisComum}<span className="@[700px]:hidden">. {f.pedidos.length} {f.pedidos.length === 1 ? "pedido" : "pedidos"}, {f.diferencas} {f.diferencas === 1 ? "diferença" : "diferenças"}</span></span>
                    </span>
                    <span className="hidden text-right font-numero text-[15px] font-semibold text-texto @[700px]:block">{f.pedidos.length}</span>
                    <span className="hidden text-right font-numero text-[15px] font-semibold text-texto @[700px]:block">{f.diferencas}</span>
                    <span className={`text-right font-numero text-base font-semibold ${f.aMais > 0 ? "text-urgente-texto" : "text-texto-suave"}`}>{moedaBR(f.aMais)}</span>
                    <span className="relative">
                      <CobrarFornecedor empresa={empresa} fornecedor={f.nome} whatsapp={whatsapp[f.id] ?? null} unidades={unidades} rotulo="Cobrar" classe="btn-mini w-full"
                        pedidos={[...f.pedidos].reverse().map((p) => ({ id: p.id, data: p.data, temNota: p.temNota, notaNumero: notas[p.id] ?? null, itens: p.itens }))} />
                    </span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>

        <div className="grid min-w-0 gap-4">
          <section aria-label="Cobrado a mais" className="cartao-foco p-5">
            <p className="text-[15px] font-semibold text-painel-foco-rotulo">Cobrado a mais {doMes ? `em ${nomeDoMes(doMes, hoje)}` : `de ${diaCurto(de, hoje)} a ${diaCurto(ate, hoje)}`}</p>
            <p className="numero-grande mt-1 text-[32px]">{moedaBR(total)}</p>
            <p className="text-[15px] opacity-80">{difs} {difs === 1 ? "diferença" : "diferenças"} em {pedidos.length} de {totalPedidos} {totalPedidos === 1 ? "pedido" : "pedidos"}. {resumoDosTipos(pedidos)}</p>
          </section>
          {aberto && <Detalhe quadro={quadro} f={aberto} hoje={hoje} />}
        </div>
      </div>
    </div>
  );
}

function Detalhe({ quadro, f, hoje }: { quadro: React.RefObject<HTMLElement | null>; f: FornecedorComDiferenca; hoje: string }) {
  return (
    <section ref={quadro} aria-labelledby="titulo-fornecedor" className="cartao scroll-mt-4 pb-1">
      <h2 id="titulo-fornecedor" className="px-5 pb-3 pt-4 font-numero text-lg font-bold text-texto [overflow-wrap:anywhere]">{f.nome}</h2>
      {f.pedidos.map((p) => (
        <div key={p.id} className="border-t border-borda px-5 py-3">
          <div className="flex items-center justify-between gap-3">
            <p className="min-w-0 text-[13.5px] text-texto-suave">Pedido de {diaCurto(p.data, hoje)}{p.por ? `, conferido por ${p.por}` : ""}, {p.temNota ? "com nota" : "sem nota"}</p>
            <Link href={`/conferencia/${p.id}`} aria-label={`Abrir o pedido de ${diaCurto(p.data, hoje)}`} className="btn-mini shrink-0">Abrir</Link>
          </div>
          <ul className="mt-1">
            {p.itens.map((d, i) => (
              <li key={i} className="flex items-start justify-between gap-4 py-2">
                <span className="min-w-0 text-[15.5px] font-semibold text-texto [overflow-wrap:anywhere]">{d.produto}<span className={`block text-[13.5px] font-normal ${GRAVES.has(d.tipo) ? "text-urgente-texto" : "text-texto-suave"}`}>{maiuscula(NOME_CURTO[d.tipo])}: {numerosDaDiferenca(d)}</span></span>
                {!!d.valor && <span className={`shrink-0 font-numero text-[15px] font-semibold ${d.valor > 0 ? "text-urgente-texto" : "text-ok-texto"}`}>{moedaBR(Math.abs(d.valor))}{d.valor < 0 ? " a menos" : ""}</span>}
              </li>
            ))}
          </ul>
        </div>
      ))}
    </section>
  );
}
