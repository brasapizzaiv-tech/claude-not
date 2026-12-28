"use client";

// O ponto de uma pessoa no mês (dez/2026): os totais, os dias por semana e o
// fechamento. O papel sai no layout de sempre (EspelhoImpresso).
import Link from "next/link";
import { useState } from "react";
import { Icone } from "@/components/icone";
import { Etiqueta, Filtro, Filtros } from "@/components/pecas";
import { duracao, inconsistenciasDia, type LinhaEspelho, type RegraInconsistencia, type TotaisEspelho } from "@/lib/ponto-relatorio-core";
import { DIAS_SEMANA, dm, extrasPorTipo, MES, normaisDoMes, semanasDaTela, type EstadoMes } from "@/lib/ponto-tela";
import { CabecalhoDias, GRADE_DIA, LinhaDia, type TipoJustOpcao } from "./dia";
import { FecharMes, ReabrirMes } from "./fechar-mes";
import { EspelhoImpresso, type FichaImpressa } from "./impresso";
import { Periodo } from "./periodo";

export type RespostaMes = { resposta: "assinado" | "discorda"; comentario: string | null; quando: string };

function Total({ nome, valor, sub, cor = "text-texto" }: { nome: string; valor: string; sub?: string; cor?: string }) {
  return (
    <div className="cartao px-[18px] py-3.5">
      <dt className="text-[13.5px] text-texto-suave">{nome}</dt>
      <dd className={`font-numero text-2xl font-bold ${cor}`}>{valor}</dd>
      {sub && <dd className="mt-0.5 text-[13.5px] text-texto-suave">{sub}</dd>}
    </div>
  );
}

export function PontoPessoa({ pessoa, ficha, linhas, totais, regras, tipos, periodo, de, ate, posicao, vizinhos, voltar, estado, podeFechar, resposta, soProblemas, empresa }: {
  pessoa: { id: string; nome: string; ativo: boolean };
  ficha: FichaImpressa;
  linhas: LinhaEspelho[];
  totais: TotaisEspelho;
  regras: RegraInconsistencia[];
  tipos: TipoJustOpcao[];
  periodo: { rotulo: string; anterior: string; proximo: string | null };
  de: string; ate: string;
  posicao: { n: number; de: number } | null;
  vizinhos: { anterior: string; proximo: string } | null;
  voltar: string;
  estado: EstadoMes;
  podeFechar: boolean;
  resposta: RespostaMes | null;
  soProblemas: boolean;
  empresa: string;
}) {
  const [so, setSo] = useState(soProblemas);
  const temProblema = (l: LinhaEspelho) => inconsistenciasDia(l, regras).length > 0;
  const problemas = linhas.filter(temProblema).length;
  const mostrar = (l: LinhaEspelho) => !so || temProblema(l);
  const semanas = semanasDaTela(linhas).map((s) => ({ ...s, linhas: s.linhas.filter(mostrar) })).filter((s) => s.linhas.length);
  const fechado = estado !== null && estado !== "aberto" && estado !== "conferir";
  const noturno = totais.noturno > 0;
  const grade = noturno ? GRADE_DIA.pessoaNoturno : GRADE_DIA.pessoa;
  const saldo = totais.extra - totais.faltante;
  const plural = (q: number, um: string, varios: string) => (q ? `${q} ${q === 1 ? um : varios}` : "");
  const comFiltro = (url: string) => (so ? `${url}&inc=1` : url);

  return (
    <>
      <div className="pagina print:hidden">
        <div className="mb-4 flex flex-wrap items-center gap-x-2 gap-y-3">
          <Link href={voltar} className="btn-mini"><Icone nome="voltar" tamanho={16} /> Todos</Link>
          <h1 className="titulo-pagina min-w-0 max-sm:flex-1 [overflow-wrap:anywhere]"><Link href={`/colaboradores/${pessoa.id}`} title="Abrir a ficha" className="flex min-h-11 items-center hover:underline">{pessoa.nome}</Link></h1>
          {posicao && vizinhos && posicao.de > 1 && (
            <div className="flex items-center gap-2 max-sm:order-1">
              <span className="whitespace-nowrap text-[13.5px] text-texto-suave">{posicao.n} de {posicao.de}</span>
              <Link href={comFiltro(vizinhos.anterior)} aria-label="Pessoa anterior" className="btn-icone"><Icone nome="voltar" tamanho={18} /></Link>
              <Link href={comFiltro(vizinhos.proximo)} aria-label="Próxima pessoa" className="btn-icone"><Icone nome="seguir" tamanho={18} /></Link>
            </div>
          )}
          <div className="ml-auto flex flex-wrap items-center gap-2 max-sm:order-2 max-sm:w-full max-sm:[&>button]:flex-1">
            {estado && <span className="max-sm:basis-full"><Etiqueta tom={MES[estado].tom}>{MES[estado].texto}</Etiqueta></span>}
            <button type="button" onClick={() => window.print()} className="btn-secundario">Imprimir</button>
            {podeFechar && (fechado
              ? <ReabrirMes de={de} pessoa={pessoa.id} />
              : <FecharMes de={de} ate={ate} pessoas={[pessoa.id]} comProblema={problemas ? 1 : 0}>Fechar o mês</FecharMes>)}
          </div>
        </div>

        <div className="mb-3.5 flex flex-wrap items-center justify-between gap-3">
          <Periodo rotulo={periodo.rotulo} anterior={comFiltro(periodo.anterior)} proximo={periodo.proximo && comFiltro(periodo.proximo)} nome="mês" />
          <Filtros rotulo="Mostrar">
            <Filtro ativo={!so} contador={linhas.length} aoClicar={() => setSo(false)}>Todos os dias</Filtro>
            <Filtro ativo={so} contador={problemas} aoClicar={() => setSo(true)}>Só problemas</Filtro>
          </Filtros>
        </div>

        {resposta && (
          <p className={`mb-3.5 rounded-controle px-4 py-3 text-[15px] ${estado === "assinou" ? "bg-ok-fundo text-ok-texto" : "bg-urgente-fundo text-urgente-texto"}`}>
            {resposta.resposta === "assinado" ? "Assinou" : "Respondeu que não concorda"} no app em {resposta.quando}{resposta.comentario ? `: “${resposta.comentario}”` : "."}{estado === "mudou" ? " O ponto mudou depois disso; a pessoa precisa responder de novo." : ""}
          </p>
        )}

        <dl className="mb-3.5 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Total nome="Normais" valor={duracao(normaisDoMes(totais))} sub={`de ${duracao(totais.previsto)} previstas`} />
          <Total nome="Falta e atraso" valor={duracao(totais.faltante)} cor={totais.faltante ? "text-urgente-texto" : undefined} sub={[plural(totais.faltas, "falta", "faltas"), totais.atraso ? `${totais.atraso} min de atraso` : ""].filter(Boolean).join(", ") || undefined} />
          <Total nome="Extra" valor={duracao(totais.extra)} sub={[extrasPorTipo(totais), noturno ? `noturno ${duracao(totais.noturno)}` : ""].filter(Boolean).join(", ") || undefined} />
          <Total nome="Dias trabalhados" valor={String(totais.diasTrabalhados)} sub={[`${duracao(totais.trabalhado)} no total`, plural(totais.incompletos, "dia com batida faltando", "dias com batida faltando")].filter(Boolean).join(", ")} />
        </dl>

        <div className="@container">
          <div className="cartao overflow-hidden">
            <CabecalhoDias grade={grade} primeira="Dia" noturno={noturno} />
            {semanas.map((s) => (
              <section key={s.segunda} aria-label={s.titulo}>
                <div className="flex min-h-11 flex-wrap items-center gap-x-3 gap-y-1 border-t border-borda bg-superficie-suave px-4 py-2">
                  <h2 className="mr-auto text-[14.5px] font-semibold text-texto">{s.titulo}</h2>
                  {s.perdeDsr && <Etiqueta tom="urgente" title="Falta sem justificativa na semana: perde o descanso semanal remunerado (DSR)">Perde o DSR</Etiqueta>}
                  <span className="text-[13.5px] text-texto-suave">{duracao(s.normais)} de {duracao(s.previsto)}{s.extra ? `, extra ${duracao(s.extra)}` : ""}</span>
                </div>
                <ul>
                  {s.linhas.map((l) => (
                    <LinhaDia key={l.dia} l={l} quem={pessoa} grade={grade} noturno={noturno} regras={regras} tipos={tipos} fechado={fechado}
                      primeira={<>
                        <p className="text-[15.5px] font-semibold text-texto">{DIAS_SEMANA[l.dow].slice(0, 3)}, {dm(l.dia)}</p>
                        {l.horario && <p className="text-[13.5px] text-texto-suave">{l.horario}</p>}
                      </>} />
                  ))}
                </ul>
              </section>
            ))}
            {!semanas.length && <p className="border-t border-borda px-4 py-8 text-center text-[15px] text-texto-suave">Nenhum dia com problema.</p>}
          </div>
        </div>
        <p className="mt-3 px-1 text-[13.5px] text-texto-suave">
          Saldo do período: {duracao(saldo)}. Extra é o tempo além do horário; dia fora da escala conta todo como extra. Até 5 min antes ou depois não conta; se o dia somar mais de 10 min, conta tudo. O * é a batida incluída à mão.
        </p>
      </div>
      <EspelhoImpresso pessoa={pessoa} ficha={ficha} linhas={linhas.filter(mostrar)} totais={totais} de={de} ate={ate} empresa={empresa} resposta={resposta} assinatura={estado ? MES[estado].texto : null} />
    </>
  );
}
