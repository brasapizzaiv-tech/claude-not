"use client";

// Orçamento (dez/2026): o previsto de cada categoria contra o que o DRE já tem no mês.
import { useState } from "react";
import { BotaoAcao } from "@/components/enviar";
import { Barra, Setas, Topo } from "@/components/financeiro-pecas";
import { gravar } from "@/components/gravar";
import { Icone } from "@/components/icone";
import { Numeros } from "@/components/painel-pecas";
import { Filtro, Filtros } from "@/components/pecas";
import { useSairSemSalvar } from "@/components/usar-sair-sem-salvar";
import { campoDinheiro, dinheiroOuZero, lerDinheiro } from "@/lib/dinheiro";
import { comSinal, fracao, gruposDoOrcamento, mesPorExtenso, outroMes, passouDoPrevisto, previstoDoMes, type LinhaOrc } from "@/lib/financeiro-tela";
import { moedaBR } from "@/lib/format";
import { salvarOrcamento } from "../actions";

const GRADE = "grid items-center gap-x-4 gap-y-1 grid-cols-[minmax(0,1fr)_128px] @[760px]:grid-cols-[minmax(0,1fr)_128px_130px_minmax(0,.7fr)_130px]";
type Ver = "tudo" | "passou" | "sem";

export function OrcamentoClient({ mes, emCurso, linhas, real }: { mes: string; emCurso: boolean; linhas: LinhaOrc[]; real: { entrou: number; resultado: number } }) {
  const inicial = () => Object.fromEntries(linhas.filter((l) => !l.semCampo).map((l) => [l.id, campoDinheiro(l.orcado || null)]));
  const [salvos, setSalvos] = useState<Record<string, string>>(inicial);
  const [valores, setValores] = useState<Record<string, string>>(inicial);
  const [ver, setVer] = useState<Ver>("tudo");
  const [fechados, setFechados] = useState<Record<string, boolean>>({});
  const [msg, setMsg] = useState<{ ok: boolean; texto: string } | null>(null);
  const sujo = Object.keys(valores).some((k) => valores[k] !== salvos[k]);
  useSairSemSalvar(sujo, "o orçamento", { trocaZera: true });

  const previsto = (l: LinhaOrc) => dinheiroOuZero(valores[l.id]);
  const naoLeu = (l: LinhaOrc) => !!(valores[l.id] ?? "").trim() && lerDinheiro(valores[l.id]) === null;
  const total = previstoDoMes(linhas, previsto), saiu = Math.round((real.entrou - real.resultado) * 100) / 100, falta = real.resultado - total.resultado;
  const temPrevisto = total.receita > 0 || total.despesa > 0;
  const passou = linhas.filter((l) => passouDoPrevisto(l.tipo, previsto(l), l.realizado));
  const sem = linhas.filter((l) => !l.semCampo && l.tipo !== "receita" && l.realizado > 0 && previsto(l) <= 0);
  const mostra = ver === "tudo" ? null : new Set((ver === "passou" ? passou : sem).map((l) => l.id));
  const grupos = gruposDoOrcamento(linhas, previsto).map((g) => ({ ...g, vistas: mostra ? g.linhas.filter((l) => mostra.has(l.id)) : g.linhas })).filter((g) => g.vistas.length);

  async function salvar() {
    const ruins = linhas.filter(naoLeu);
    if (ruins.length) { setVer("tudo"); setMsg({ ok: false, texto: `Não salvei. Não entendi o valor de: ${ruins.map((l) => l.nome).join(", ")}.` }); return; }
    setMsg(null);
    const digitado = valores;
    const r = await gravar(() => salvarOrcamento(mes, linhas.filter((l) => !l.semCampo).map((l) => ({ categoria_id: l.id, valor: previsto(l) }))));
    if (r) { setSalvos(digitado); setMsg({ ok: true, texto: "Orçamento salvo." }); }
  }
  /** Quanto passou ou faltou. Para receita, ruim é ficar abaixo. */
  const diferenca = (prev: number, feito: number, receita: boolean) => {
    if (prev <= 0) return <span className="text-texto-fraco">—</span>;
    const d = Math.round((feito - prev) * 100) / 100, ruim = receita ? d < 0 : d > 0;
    return <span className={!d ? "" : ruim ? "text-urgente-texto" : "text-ok-texto"}>{comSinal(d, true)}</span>;
  };
  const vai = (n: number) => `/financeiro/orcamento?mes=${outroMes(mes, n)}`;

  return (
    <div className="pagina">
      <Topo titulo="Orçamento" sobre="O que você espera do mês, contra o que o DRE já tem">
        <Setas anterior={vai(-1)} proximo={vai(1)}>{mesPorExtenso(mes)}</Setas>
        <BotaoAcao aoClicar={salvar} className="btn-principal">Salvar orçamento</BotaoAcao>
      </Topo>
      {msg && <p role={msg.ok ? "status" : "alert"} className={`mb-3 rounded-controle px-4 py-2.5 text-[15px] font-semibold ${msg.ok && !sujo ? "bg-ok-fundo text-ok-texto" : msg.ok ? "hidden" : "bg-urgente-fundo text-urgente-texto"}`}>{msg.texto}</p>}
      <Numeros itens={[
        { nome: "Receita prevista", valor: moedaBR(total.receita), sobre: `Entrou ${moedaBR(real.entrou)}` },
        { nome: "Despesa prevista", valor: moedaBR(total.despesa), sobre: `Saiu ${moedaBR(saiu)}` },
        { nome: "Resultado previsto", valor: comSinal(total.resultado) },
        { nome: emCurso ? "Resultado até hoje" : "Resultado do mês", valor: comSinal(real.resultado), sobre: !temPrevisto ? "O mesmo do DRE" : Math.abs(falta) < 0.005 ? "Igual ao previsto" : `${moedaBR(Math.abs(falta))} ${falta < 0 ? "a menos" : "a mais"}`, destaque: true },
      ]} />

      <section aria-label="Categorias" className="cartao @container overflow-hidden">
        <Filtros rotulo="Mostrar" className="p-4 pb-3">
          <Filtro ativo={ver === "tudo"} aoClicar={() => setVer("tudo")}>Tudo</Filtro>
          <Filtro ativo={ver === "passou"} contador={passou.length} urgente={passou.length > 0} aoClicar={() => setVer("passou")}>Passou do previsto</Filtro>
          <Filtro ativo={ver === "sem"} contador={sem.length} aoClicar={() => setVer("sem")}>Gastou sem previsto</Filtro>
        </Filtros>
        <div aria-hidden className={`${GRADE} rotulo hidden px-4 pb-2.5 @[760px]:grid`}><span>Categoria</span><span className="text-right">Previsto (R$)</span><span className="text-right">Realizado</span><span /><span className="text-right">Diferença</span></div>
        {grupos.length === 0 && <p className="border-t border-borda px-5 py-10 text-center text-texto-suave">{ver === "passou" ? "Nada passou do previsto." : "Tudo que gastou tem valor previsto."}</p>}
        {grupos.map((g) => {
          const aberto = !!mostra || !fechados[g.nome];
          return (
            <section key={g.nome} aria-label={g.nome}>
              <div className={`${GRADE} min-h-[52px] border-t border-borda bg-superficie-suave px-4 py-1.5`}>
                <h2 className="min-w-0"><button type="button" aria-expanded={aberto} onClick={() => setFechados({ ...fechados, [g.nome]: aberto })} className="flex min-h-11 w-full items-center gap-2 text-left text-[15.5px] font-semibold text-texto"><Icone nome="seguir" tamanho={16} className={`shrink-0 text-texto-fraco transition-transform ${aberto ? "rotate-90" : ""}`} />{g.nome}</button></h2>
                <b className="text-right font-numero text-[15.5px] font-semibold text-texto">{g.previsto ? moedaBR(g.previsto) : <span className="text-texto-fraco">—</span>}</b>
                <b className="text-right font-numero text-[15.5px] font-semibold text-texto @max-[760px]:text-left @max-[760px]:text-[14px]"><span className="font-normal text-texto-suave @[760px]:hidden">Realizado </span>{moedaBR(g.realizado)}</b>
                <span className="@max-[760px]:hidden" />
                <b className="text-right font-numero text-[15.5px] font-semibold @max-[760px]:text-[14px]">{diferenca(g.previsto, g.realizado, g.receita)}</b>
              </div>
              {aberto && (
                <ul>
                  {g.vistas.map((l) => {
                    const p = previsto(l), ruim = passouDoPrevisto(l.tipo, p, l.realizado);
                    return (
                      <li key={l.id} className={`${GRADE} min-h-[56px] border-t border-borda px-4 py-1.5`}>
                        <span className="min-w-0 pl-6 text-[15px] text-texto [overflow-wrap:anywhere]">{l.nome}</span>
                        {l.semCampo ? <span className="text-right text-[13.5px] text-texto-suave">{g.receita ? "pelo total" : "automático"}</span>
                          : <input inputMode="decimal" aria-label={`Previsto para ${l.nome}`} aria-invalid={naoLeu(l)} placeholder="0,00" value={valores[l.id]} onChange={(e) => { setMsg(null); setValores({ ...valores, [l.id]: e.target.value }); }} className={`campo w-full text-right font-numero ${naoLeu(l) ? "!border-urgente-texto" : ""}`} />}
                        <span className="text-right font-numero text-[15px] text-texto @max-[760px]:pl-6 @max-[760px]:text-left @max-[760px]:text-[14px]"><span className="text-texto-suave @[760px]:hidden">Realizado </span>{l.realizado ? moedaBR(l.realizado) : <span className="text-texto-fraco">—</span>}</span>
                        {p > 0 && !g.receita ? <Barra parte={fracao(l.realizado, p)} tom={ruim ? "urgente" : "marca"} className="@max-[760px]:hidden" /> : <span className="@max-[760px]:hidden" />}
                        <span className="text-right font-numero text-[15px] font-semibold @max-[760px]:text-[14px]">{g.receita ? "" : diferenca(p, l.realizado, false)}</span>
                      </li>
                    );
                  })}
                </ul>
              )}
              {aberto && g.receita && !mostra && <p className="border-t border-borda px-4 py-3 pl-10 text-[13.5px] text-texto-suave">As vendas chegam do caixa por turno, sem categoria. Ponha o previsto em qualquer linha e compare pelo total da receita.</p>}
            </section>
          );
        })}
      </section>
    </div>
  );
}
