"use client";

import { useState } from "react";
import { Foco } from "@/components/financeiro-pecas";
import { linhaDaLista, NOME_DA_LINHA, Numeros } from "@/components/painel-pecas";
import { Filtro, Filtros } from "@/components/pecas";
import { comSinal, fracao, porcento } from "@/lib/financeiro-tela";
import { moedaBR } from "@/lib/format";
import type { LinhaPagamento, ResumoGrupo } from "@/lib/maquininhas";

const dm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
const nome = (g: ResumoGrupo) => g.grupo.nome.replace(" · ", " ");
const pct = (n: number) => porcento(n / 100, 2);
const GRUPO = "grid items-center gap-x-4 gap-y-1 grid-cols-[minmax(0,1fr)_auto] @[860px]:grid-cols-[minmax(0,1.3fr)_130px_150px_130px_84px_190px]";
const DIA = "grid items-center gap-x-4 gap-y-1 grid-cols-[minmax(0,1fr)_auto] @[860px]:grid-cols-[120px_minmax(0,1fr)_120px_120px_120px_124px_140px]";
const SITUACAO: Record<LinhaPagamento["situacao"], { rotulo: string; classe: string }> = {
  ok: { rotulo: "Certo", classe: "pilula-ok" },
  a_mais: { rotulo: "Caiu a mais", classe: "pilula-info" },
  a_menos: { rotulo: "Caiu a menos", classe: "pilula-urgente" },
  nao_caiu: { rotulo: "Não caiu", classe: "pilula-urgente-solido" },
  sem_extrato: { rotulo: "Falta o extrato", classe: "pilula-neutra" },
};
const temDiferenca = (l: LinhaPagamento) => l.situacao !== "ok" && l.situacao !== "sem_extrato";
const diasDif = (n: number) => `${n} ${n === 1 ? "dia" : "dias"} com diferença`;

export function Conferencia({ grupos, taxa, fixos, emCurso }: { grupos: ResumoGrupo[]; taxa: { cartao: number; vales: number; vendido: number }; fixos: number; emCurso: boolean }) {
  const comDia = grupos.filter((g) => g.grupo.regra !== "livre" && g.linhas.length);
  const [aberta, setAberta] = useState<string | null>((comDia.find((g) => g.divergencias > 0) ?? comDia[0])?.grupo.chave ?? null);
  const [soDif, setSoDif] = useState(false);
  const soma = (f: (g: ResumoGrupo) => number) => grupos.reduce((s, g) => s + f(g), 0);
  const vendido = soma((g) => g.vendido), total = taxa.cartao + taxa.vales, aluguel = taxa.vendido > 0 ? fixos : 0;
  const g = comDia.find((x) => x.grupo.chave === aberta);
  const dias = g ? g.linhas.filter((l) => !soDif || temDiferenca(l)) : [];

  if (!grupos.length) return <p className="cartao p-10 text-center text-texto-suave">Nenhuma venda no cartão nem depósito de máquina neste mês.</p>;
  return (
    <>
      <div className="mb-4 grid items-stretch gap-4 min-[1200px]:grid-cols-[minmax(0,1fr)_360px]">
        <Numeros className="content-center" itens={[
          { nome: "Passou no cartão", valor: moedaBR(vendido), sobre: "débito, crédito e vale, sem o Pix", destaque: true },
          { nome: "Caiu na conta", valor: moedaBR(soma((x) => x.recebido)), sobre: "pelo extrato importado" },
          { nome: "Falta conferir", valor: moedaBR(soma((x) => x.aReceber)), sobre: "cai depois do último extrato" },
          { nome: "Dias com diferença", valor: String(soma((x) => x.divergencias)), sobre: "débito e crédito" },
        ]} />
        <Foco nome={emCurso ? "Taxas do mês até agora" : "Taxas do mês"} valor={moedaBR(total)} sobre={`${vendido ? `${porcento(fracao(total, vendido), 2)} do que passou` : "Nada passou no cartão"}${aluguel > 0 ? `, com ${moedaBR(aluguel)} de aluguel e conectividade` : ""}. Pelas taxas combinadas.`} />
      </div>

      <section aria-label="Por máquina" className="cartao @container mb-4 overflow-hidden">
        <h2 className="px-5 pb-2 pt-4 font-numero text-lg font-bold text-texto">Por máquina</h2>
        <div aria-hidden className={`${GRUPO} rotulo hidden px-5 pb-2.5 @[860px]:grid`}><span>Máquina</span><span className="text-right">Passou</span><span className="text-right">Taxa combinada</span><span className="text-right">Caiu</span><span className="text-right">Cobrada</span><span className="text-right">Situação</span></div>
        <ul>
          {grupos.map((x) => {
            const abre = comDia.includes(x), on = abre && aberta === x.grupo.chave;
            const bandeiras = x.bandeiras.slice(0, 5).map((b) => `${b.bandeira} ${moedaBR(b.bruto)}`).join(", ") || "Sem venda no sistema";
            const [rotulo, cor] = x.grupo.regra === "livre" ? ["Total do mês", "pilula-neutra"] : x.divergencias > 0 ? [diasDif(x.divergencias), "pilula-urgente"] : x.linhas.length ? ["Tudo certo", "pilula-ok"] : ["Falta o extrato", "pilula-neutra"];
            return (
              <li key={x.grupo.chave} className={`relative ${GRUPO} min-h-[62px] px-5 py-2.5 ${linhaDaLista(on)}`}>
                <span className="min-w-0">{abre ? <button type="button" aria-pressed={on} onClick={() => { setAberta(x.grupo.chave); setSoDif(false); }} className={NOME_DA_LINHA}>{nome(x)}</button> : <b className="block text-[15.5px] font-semibold text-texto">{nome(x)}</b>}<span className="block text-[13.5px] text-texto-suave">{bandeiras}{x.avulso > 0 ? `, ${moedaBR(x.avulso)} lançado sem o pinpad` : ""}</span></span>
                <b className="text-right font-numero text-[15px] font-semibold text-texto"><span className="block text-[13px] font-normal text-texto-suave @[860px]:hidden">Passou</span>{moedaBR(x.vendido)}</b>
                <span className="font-numero text-[15px] text-texto @[860px]:text-right @max-[860px]:text-[13.5px]"><span className="text-texto-suave @[860px]:hidden">Taxa </span>{x.vendido ? <>{moedaBR(x.taxaEsperada)}<span className="text-[13.5px] text-texto-suave @[860px]:block"> {porcento(fracao(x.taxaEsperada, x.vendido), 2)}</span></> : "—"}</span>
                <span className="text-right font-numero text-[15px] text-texto @max-[860px]:text-[13.5px]"><span className="text-texto-suave @[860px]:hidden">Caiu </span>{moedaBR(x.recebido)}</span>
                <span className="font-numero text-[15px] text-texto @[860px]:text-right @max-[860px]:text-[13.5px]"><span className="text-texto-suave @[860px]:hidden">Cobrada </span>{x.taxaCobrada == null ? "—" : pct(x.taxaCobrada)}</span>
                <span className="text-right"><span className={`pilula ${on && cor === "pilula-urgente" ? "pilula-urgente-solido" : cor}`}>{rotulo}</span></span>
              </li>
            );
          })}
        </ul>
      </section>

      {g && (
        <section aria-label={`${nome(g)}, dia a dia`} className="cartao @container overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 px-5 pb-3 pt-4">
            <h2 className="font-numero text-lg font-bold text-texto">{nome(g)}, dia a dia</h2>
            <Filtros rotulo="Dias"><Filtro ativo={!soDif} contador={g.linhas.length} aoClicar={() => setSoDif(false)}>Todos</Filtro><Filtro ativo={soDif} contador={g.linhas.filter(temDiferenca).length} urgente={g.divergencias > 0} aoClicar={() => setSoDif(true)}>Com diferença</Filtro></Filtros>
          </div>
          <div aria-hidden className={`${DIA} rotulo hidden px-5 pb-2.5 @[860px]:grid`}><span>Cai em</span><span>Vendas de</span><span className="text-right">Passou</span><span className="text-right">Devia cair</span><span className="text-right">Caiu</span><span className="text-right">Diferença</span><span className="text-right">Situação</span></div>
          {dias.length === 0 && <p className="border-t border-borda px-5 py-8 text-center text-texto-suave">Nenhum dia com diferença.</p>}
          <ul>
            {dias.map((l) => {
              const s = SITUACAO[l.situacao], ruim = l.situacao === "a_menos" || l.situacao === "nao_caiu";
              return (
                <li key={l.de} className={`${DIA} min-h-[52px] border-t border-borda px-5 py-2.5`}>
                  <b className="font-numero text-[15px] font-semibold text-texto">{l.de === l.ate ? dm(l.de) : `${dm(l.de)} a ${dm(l.ate)}`}</b>
                  <span className="text-[14px] text-texto-suave @max-[860px]:order-last @max-[860px]:col-span-2">{l.vendas.length ? <><span className="@[860px]:hidden">Vendas de </span>{l.vendas.map(dm).join(", ")}</> : "—"}</span>
                  <span className="text-right font-numero text-[15px] text-texto @max-[860px]:hidden">{moedaBR(l.bruto)}</span>
                  <span className="text-right font-numero text-[15px] text-texto @max-[860px]:hidden">{moedaBR(l.esperado)}</span>
                  <span className="text-right font-numero text-[15px] text-texto @max-[860px]:hidden">{moedaBR(l.recebido)}</span>
                  <b className={`font-numero text-[15px] font-semibold @[860px]:text-right @max-[860px]:order-3 ${ruim ? "text-urgente-texto" : "text-texto"}`}>{comSinal(l.diferenca, true)}<span className="block text-[13.5px] font-normal text-texto-suave @[860px]:hidden">Devia {moedaBR(l.esperado)}, caiu {moedaBR(l.recebido)}</span></b>
                  <span className="text-right"><span className={`pilula ${s.classe}`}>{s.rotulo}</span></span>
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </>
  );
}
