"use client";

import Link from "next/link";
import { useState } from "react";
import { avisar } from "@/components/dialogo";
import { BotaoAcao } from "@/components/enviar";
import { Foco, Periodo, Topo } from "@/components/financeiro-pecas";
import { gravar } from "@/components/gravar";
import { useAosPoucos, Vazio } from "@/components/lista-com-resumo";
import { PainelAoLado } from "@/components/painel-ao-lado";
import { Bloco, CabecaPainel, Dado, linhaDaLista, NOME_DA_LINHA, Numeros, usePainelAberto } from "@/components/painel-pecas";
import { Filtro, Filtros } from "@/components/pecas";
import { frasePeriodo, gaveta, horaCurta, periodosProntos, type SomaCaixa } from "@/lib/caixa-historico";
import { comSinal, diaDaSemana } from "@/lib/financeiro-tela";
import { moedaBR } from "@/lib/format";
import { reimprimirFechamento } from "../../actions";

export type Fechamento = SomaCaixa & {
  id: string; nome: string; abertoEm: string; fechadoEm: string | null;
  contado: number | null; esperado: number; diferenca: number; operador: string | null; obs: string | null;
  /** Cada vez que a gaveta foi contada; null = não deu para ler. */
  contagens: { em: string; quem: string | null; diferenca: number }[] | null;
};

const GRADE = "grid min-h-[60px] items-center gap-x-3 px-5 py-2 grid-cols-[minmax(0,1fr)_auto] @[600px]:grid-cols-[minmax(0,1fr)_118px_82px_100px_132px]";
const soma = (l: Fechamento[], k: "vendas" | "comandas" | "servico" | "diferenca") => l.reduce((s, x) => s + x[k], 0);
const horas = (l: Fechamento) => l.fechadoEm ? `${horaCurta(l.abertoEm)} às ${horaCurta(l.fechadoEm)}` : `aberto desde ${horaCurta(l.abertoEm)}`;
const daGaveta = (l: Fechamento) => gaveta({ fechado: !!l.fechadoEm, contado: l.contado, diferenca: l.diferenca });
const temDiferenca = (l: Fechamento) => daGaveta(l).valor > 0;

function Gaveta({ l }: { l: Fechamento }) {
  const g = daGaveta(l);
  const cor = { Bateu: "font-semibold text-ok-texto", Faltou: "font-semibold text-urgente-texto", Sobrou: "font-semibold text-texto", "Sem contagem": "text-texto-suave", Aberto: "text-texto-suave" }[g.nome];
  return <span className={`text-[14.5px] ${cor}`}>{g.nome}{g.valor > 0 && <span className="whitespace-nowrap"> {moedaBR(g.valor)}</span>}</span>;
}

export function FechamentosClient({ linhas, de, ate, hoje }: { linhas: Fechamento[]; de: string; ate: string; hoje: string }) {
  const { aberto, abrir } = usePainelAberto("o fechamento");
  const [soDiferenca, setSoDiferenca] = useState(false);
  const { cabem, mais } = useAosPoucos(120);
  const { catorze, mes } = periodosProntos(hoje, de);
  const vistas = soDiferenca ? linhas.filter(temDiferenca) : linhas;
  const escolhida = linhas.find((l) => l.id === aberto);
  const almoco = linhas.filter((l) => l.turno === "Almoço"), noite = linhas.filter((l) => l.turno === "Noite");
  const sobre = (l: Fechamento[]) => { const n = soma(l, "comandas"); return n ? `${n.toLocaleString("pt-BR")} ${n === 1 ? "comanda" : "comandas"}, ticket ${moedaBR(soma(l, "vendas") / n)}` : "nenhuma comanda"; };
  const dez = soma(linhas, "servico"), dezAlmoco = soma(almoco, "servico"), diferenca = Math.round(soma(linhas, "diferenca") * 100) / 100;
  const endereco = (p: { de: string; ate: string }) => `/salao/caixa/fechamentos?de=${p.de}&ate=${p.ate}`;
  const dias = [...new Set(cabem(vistas).map((l) => l.dia))];

  return (
    <div className="pagina">
      <Topo titulo="Fechamentos de caixa"><Periodo key={de + ate} de={de} ate={ate} para={endereco({ de: "{de}", ate: "{ate}" })} /></Topo>
      <Filtros rotulo="Mostrar" className="mb-4">
        <Filtro ativo={de === catorze.de && ate === catorze.ate} href={endereco(catorze)}>14 dias</Filtro>
        <Filtro ativo={de === mes.de && ate === mes.ate} href={endereco(mes)}>Este mês</Filtro>
        <Filtro ativo={soDiferenca} contador={linhas.filter(temDiferenca).length} aoClicar={() => setSoDiferenca(!soDiferenca)}>Com diferença</Filtro>
      </Filtros>
      <Foco className="mb-4 sm:hidden" nome={`Vendas ${frasePeriodo(de, ate, [catorze, mes])}`} valor={moedaBR(soma(linhas, "vendas"))}
        sobre={<>Almoço {moedaBR(soma(almoco, "vendas"))} e noite {moedaBR(soma(noite, "vendas"))}. 10% do garçom {moedaBR(dez)}. Diferença na gaveta <span className="whitespace-nowrap">{comSinal(diferenca)}</span>.</>} />
      <Numeros className="mb-4 max-sm:hidden" itens={[
        { nome: "Almoço", valor: moedaBR(soma(almoco, "vendas")), sobre: sobre(almoco), destaque: true },
        { nome: "Noite", valor: moedaBR(soma(noite, "vendas")), sobre: sobre(noite) },
        { nome: "10% do garçom", valor: moedaBR(dez), sobre: !dez ? "nenhum" : !dezAlmoco ? "só na noite" : `${moedaBR(dezAlmoco)} no almoço` },
        { nome: "Diferença na gaveta", valor: comSinal(diferenca), sobre: "contado menos o esperado" },
      ]} />
      <div className="flex gap-4">
        <section aria-label="Caixas" className="cartao @container min-w-0 flex-1 self-start overflow-hidden">
          <div aria-hidden className={`${GRADE} rotulo !min-h-10 @max-[600px]:hidden`}><span>Caixa</span><span className="text-right">Vendas</span><span className="text-right">Comandas</span><span className="text-right">Ticket</span><span className="text-right">Gaveta</span></div>
          {!vistas.length && <Vazio texto={soDiferenca ? "Nenhum caixa com diferença neste período." : "Nenhum caixa neste período."} />}
          {dias.map((dia) => {
            const doDia = cabem(vistas).filter((l) => l.dia === dia).sort((a, b) => a.abertoEm.localeCompare(b.abertoEm));
            return (
              <section key={dia} aria-label={diaDaSemana(dia)}>
                <h2 className="border-t border-borda bg-superficie-suave px-5 py-2.5 text-[15px] font-semibold text-texto">{diaDaSemana(dia)}{doDia.length > 1 && <span className="ml-2 text-[13.5px] font-normal text-texto-suave">{moedaBR(soma(doDia, "vendas"))} no dia</span>}</h2>
                <ul>
                  {doDia.map((l) => (
                    <li key={l.id} className={`relative ${GRADE} ${linhaDaLista(aberto === l.id)}`}>
                      <div className="min-w-0">
                        <button type="button" aria-expanded={aberto === l.id} onClick={() => abrir(aberto === l.id ? null : l.id)} className={NOME_DA_LINHA}>{l.turno}</button>
                        <p className="text-[13.5px] text-texto-suave">{horas(l)}</p>
                        <p className="text-[13.5px] text-texto-suave @[600px]:hidden">{l.comandas} {l.comandas === 1 ? "comanda" : "comandas"}</p>
                      </div>
                      <div className="text-right"><span className="font-numero text-[15.5px] font-semibold text-texto">{moedaBR(l.vendas)}</span><p className="@[600px]:hidden"><Gaveta l={l} /></p></div>
                      <span className="text-right font-numero text-[15px] text-texto @max-[600px]:hidden">{l.comandas}</span>
                      <span className="text-right font-numero text-[15px] text-texto @max-[600px]:hidden">{l.comandas ? moedaBR(l.vendas / l.comandas) : ""}</span>
                      <span className="text-right @max-[600px]:hidden"><Gaveta l={l} /></span>
                    </li>
                  ))}
                </ul>
              </section>
            );
          })}
          {mais(vistas)}
        </section>
        {escolhida && <Painel key={escolhida.id} l={escolhida} aoFechar={() => abrir(null)} />}
      </div>
    </div>
  );
}

function Painel({ l, aoFechar }: { l: Fechamento; aoFechar: () => void }) {
  async function reimprimir() {
    if (await gravar(() => reimprimirFechamento(l.id))) void avisar("Fechamento enviado para a impressora.");
  }
  const vezes = l.contagens ?? [];
  const deu = (d: number) => Math.abs(d) < 0.01 ? "bateu" : `${d < 0 ? "faltavam" : "sobravam"} ${moedaBR(Math.abs(d))}`;
  return (
    <PainelAoLado rotuladoPor="titulo-fechamento" aoFechar={aoFechar}>
      <CabecaPainel id="titulo-fechamento" titulo={`${l.turno} de ${diaDaSemana(l.dia).toLowerCase()}`} sobre={`${l.nome}, ${horas(l)}`} aoFechar={aoFechar} />
      <div className="min-h-0 flex-1 overflow-y-auto">
        <Bloco titulo="Como pagaram">
          <Dado nome="Dinheiro">{moedaBR(l.dinheiro)}</Dado>
          <Dado nome="Cartões">{moedaBR(l.cartao)}</Dado>
          <Dado nome="Pix">{moedaBR(l.pix)}</Dado>
          <Dado nome="Outros">{moedaBR(l.outros)}</Dado>
          <div className="mt-2 border-t border-borda pt-2"><Dado nome="Vendas" grande>{moedaBR(l.vendas)}</Dado></div>
          {l.servico > 0 && <Dado nome="10% do garçom">{moedaBR(l.servico)}</Dado>}
          {l.sangrias > 0 && <Dado nome="Sangrias">{moedaBR(l.sangrias)}</Dado>}
          {l.suprimentos > 0 && <Dado nome="Entrou de troco">{moedaBR(l.suprimentos)}</Dado>}
        </Bloco>
        <Bloco titulo="Gaveta">
          {l.contado == null ? <p className="text-[15px] text-texto">{l.fechadoEm ? "Fechado sem contar a gaveta." : "O caixa ainda está aberto."}</p> : <>
            <Dado nome="Tinha que ter">{moedaBR(l.esperado)}</Dado>
            <Dado nome="Contado">{moedaBR(l.contado)}</Dado>
            <Dado nome="Diferença"><Gaveta l={l} /></Dado>
          </>}
          {l.contagens === null && <p role="alert" className="mt-1 text-[14.5px] text-aviso-texto">Não consegui ler quantas vezes a gaveta foi contada. Atualize a tela.</p>}
          {vezes.length > 1 && <p className="mt-1 text-[14.5px] leading-snug text-texto-suave">Contada {vezes.length} vezes: {vezes.map((c) => `${horaCurta(c.em)}${c.quem ? ` por ${c.quem}` : ""}, ${deu(c.diferenca)}`).join("; ")}.</p>}
        </Bloco>
        {(l.operador || l.obs) && <Bloco titulo="Quem fechou">{l.operador && <p className="text-[15px] text-texto">{l.operador}</p>}{l.obs && <p className="text-[14.5px] text-texto-suave [overflow-wrap:anywhere]">{l.obs}</p>}</Bloco>}
      </div>
      <Bloco className="flex flex-wrap gap-2">
        <Link href={`/salao/caixa/movimentos?caixa=${l.id}`} className="btn-grafite">Ver movimentos</Link>
        {l.fechadoEm && <BotaoAcao aoClicar={reimprimir} className="btn-mini">Reimprimir fechamento</BotaoAcao>}
      </Bloco>
    </PainelAoLado>
  );
}
