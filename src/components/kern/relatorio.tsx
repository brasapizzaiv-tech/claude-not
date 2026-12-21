"use client";

import { useState } from "react";
import { Icone } from "@/components/icone";
import { addDias, agoraBR } from "@/lib/marmitas-regras";
import { dm, planilhaRelatorio, porFuncionario, type LinhaRelatorio } from "@/lib/kern-painel";
import { Esperando, FaixaErro, TITULO, botaoEscolha, useDados } from "./comum";

type Conta = { nome: string; quantidade: number };
type Relatorio = { de: string; ate: string; quantidadeTotal: number; dias: number; porFilial: LinhaRelatorio[]; consumo: { pratos: Conta[]; proteinas: Conta[]; saladas: Conta[] } };
type Periodo = "mes" | "passado" | "7" | "datas";
const PERIODOS: [Periodo, string][] = [["mes", "Este mês"], ["passado", "Mês passado"], ["7", "Últimos 7 dias"], ["datas", "Escolher datas"]];
const num = (n: number) => n.toLocaleString("pt-BR");

function datasDe(p: Periodo, hoje: string): [string, string] {
  const inicioMes = `${hoje.slice(0, 7)}-01`;
  if (p === "7") return [addDias(hoje, -6), hoje];
  if (p !== "passado") return [inicioMes, hoje];
  const fim = addDias(inicioMes, -1);
  return [`${fim.slice(0, 7)}-01`, fim];
}

export function RelatorioKern() {
  const [hoje] = useState(() => agoraBR().data);
  const [periodo, setPeriodo] = useState<Periodo>("mes");
  const [[de, ate], setDatas] = useState(() => datasDe("mes", hoje));
  const [porPessoa, setPorPessoa] = useState(false);
  const invalido = !de || !ate || de > ate;
  const { dados: r, erro, recarregar } = useDados<Relatorio>(invalido ? `relatorio?de=${hoje}&ate=${hoje}` : `relatorio?de=${de}&ate=${ate}`);
  const pessoas = r ? porFuncionario(r.porFilial) : [];

  function baixar() {
    if (!r) return;
    const a = document.createElement("a"), url = URL.createObjectURL(new Blob([planilhaRelatorio(r.porFilial)], { type: "text/csv;charset=utf-8" }));
    a.href = url;
    a.download = `marmitas-${r.de}_a_${r.ate}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  }

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div role="group" aria-label="Período" className="flex min-w-0 gap-2 overflow-x-auto px-0.5 pb-1.5 [scrollbar-width:thin]">
          {PERIODOS.map(([p, t]) => <button key={p} type="button" aria-pressed={periodo === p} className="filtro shrink-0" onClick={() => { setPeriodo(p); if (p !== "datas") setDatas(datasDe(p, hoje)); }}>{t}</button>)}
        </div>
        <button type="button" className="btn-principal text-sm" disabled={!r || invalido || !r.quantidadeTotal} onClick={baixar}><Icone nome="baixar" tamanho={18} /> Baixar planilha</button>
      </div>
      {periodo === "datas" && (
        <div className="mb-4 flex flex-wrap items-end gap-3">
          <div><label htmlFor="k-de" className="mb-1 block text-sm font-semibold">De</label><input id="k-de" type="date" max={hoje} className="campo" value={de} onChange={(e) => setDatas([e.target.value, ate])} /></div>
          <div><label htmlFor="k-ate" className="mb-1 block text-sm font-semibold">Até</label><input id="k-ate" type="date" className="campo" value={ate} onChange={(e) => setDatas([de, e.target.value])} /></div>
          {invalido && <p role="alert" className="pb-3 text-sm text-urgente-texto">A primeira data precisa ser antes da segunda.</p>}
        </div>
      )}
      {invalido ? null : !r ? <Esperando erro={erro} tentar={recarregar} /> : (
        <>
          <FaixaErro erro={erro} />
          <div className="mb-4 grid gap-4 sm:grid-cols-3">
            <div className="rounded-cartao bg-destaque p-5"><div className="rotulo !text-texto-marca-pilula">Marmitas</div><div className="numero-grande text-[36px]">{num(r.quantidadeTotal)}</div><div className="text-sm text-texto-suave">{r.de === r.ate ? dm(r.de) : `${dm(r.de)} a ${dm(r.ate)}`}</div></div>
            <div className="cartao p-5"><div className="rotulo">Pessoas que pediram</div><div className="numero-grande text-[36px]">{num(pessoas.length)}</div></div>
            <div className="cartao p-5"><div className="rotulo">Média por dia</div><div className="numero-grande text-[36px]">{r.dias ? num(Math.round(r.quantidadeTotal / r.dias)) : 0}</div><div className="text-sm text-texto-suave">em {r.dias} {r.dias === 1 ? "dia" : "dias"} de entrega</div></div>
          </div>
          {r.quantidadeTotal === 0 ? <p className="cartao p-10 text-center text-sm text-texto-suave">Nenhuma marmita neste período. Escolha outras datas.</p> : (
            <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_340px]">
              <section className="cartao min-w-0 p-5">
                <div role="group" aria-label="Ver o total" className="mb-4 flex gap-2">
                  {[[false, "Por filial"], [true, "Por funcionário"]].map(([v, t]) => <button key={String(t)} type="button" aria-pressed={porPessoa === v} className={botaoEscolha(porPessoa === v)} onClick={() => setPorPessoa(!!v)}>{t}</button>)}
                </div>
                {!porPessoa ? (
                  <div className="flex flex-col gap-4">
                    {r.porFilial.map((f) => (
                      <div key={f.filial}>
                        <div className="flex items-baseline justify-between gap-3"><span className="font-semibold">{f.filial} <span className="text-[13px] font-normal text-texto-suave">{f.porPessoa.length} {f.porPessoa.length === 1 ? "pessoa" : "pessoas"}</span></span><b className="font-numero text-[18px]">{num(f.quantidade)}</b></div>
                        <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-superficie-suave"><div className="h-full rounded-full bg-primaria" style={{ width: `${(f.quantidade / r.quantidadeTotal) * 100}%` }} /></div>
                      </div>
                    ))}
                    <div className="flex items-baseline justify-between border-t border-borda pt-3"><b>Total</b><b className="font-numero text-xl">{num(r.quantidadeTotal)}</b></div>
                  </div>
                ) : (
                  <table className="w-full text-sm">
                    <thead className="rotulo text-left"><tr><th className="pb-2 pr-3">Funcionário</th><th className="hidden pb-2 pr-3 sm:table-cell">Matrícula</th><th className="pb-2 pr-3">Filial</th><th className="pb-2 text-right">Marmitas</th></tr></thead>
                    <tbody className="divide-y divide-borda border-t border-borda">
                      {pessoas.map((p) => (
                        <tr key={`${p.cliente}|${p.matricula}`}>
                          <td className="py-2.5 pr-3 font-semibold">{p.cliente}</td>
                          <td className="hidden py-2.5 pr-3 text-texto-suave sm:table-cell">{p.matricula}</td>
                          <td className="py-2.5 pr-3">{Object.keys(p.filiais).join(", ")}</td>
                          <td className="py-2.5 text-right font-numero font-bold">{p.total}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </section>
              <section className="cartao min-w-0 p-5">
                <h2 className={TITULO}>Mais pedidos</h2>
                {([["Pratos, em porções", r.consumo.pratos], ["Proteína", r.consumo.proteinas]] as const).filter(([, l]) => l.length).map(([t, l]) => (
                  <div key={t} className="mt-4">
                    <div className="rotulo mb-1.5">{t}</div>
                    {l.slice(0, 8).map((x) => <div key={x.nome} className="flex justify-between gap-3 py-1 text-sm"><span>{x.nome}</span><b className="font-numero">{num(x.quantidade)}</b></div>)}
                  </div>
                ))}
              </section>
            </div>
          )}
        </>
      )}
    </>
  );
}
