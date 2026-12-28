"use client";

import { useState } from "react";
import { avisar, perguntar } from "@/components/dialogo";
import { BotaoAcao } from "@/components/enviar";
import { gravar } from "@/components/gravar";
import { Icone } from "@/components/icone";
import { Etiqueta, type TomEtiqueta } from "@/components/pecas";
import { resumoDoEvento, STATUS_EVENTO, type Evento, type StatusEvento } from "@/lib/eventos";
import { ehPeriodo, quandoE, quantosDias, rotuloDaData, rotuloDoDia, SITUACAO, ultimoDia, type Feriado, type SituacaoFeriado } from "@/lib/feriados";
import { decidirFeriado, trazerCalendario } from "./actions";
import { statusDoEvento } from "./eventos-actions";
import { JanelaData, JanelaEvento, JanelaPassados } from "./janelas";

const TOM_FERIADO: Record<SituacaoFeriado, TomEtiqueta> = { indefinido: "urgente", abre: "ok", fecha: "grafite", especial: "marca" };
const TOM_EVENTO: Record<StatusEvento, TomEtiqueta> = { marcado: "marca", confirmado: "ok", cancelado: "neutra" };
const emLinha = (e: Evento) => resumoDoEvento(e).replaceAll(" · ", ", ");

type Aberta = { tipo: "data"; f?: Feriado } | { tipo: "evento"; e?: Evento } | { tipo: "datas-passadas" } | { tipo: "eventos-passados" };

export function FeriadosEventos({ feriados, eventos, hoje, eventosPrimeiro }: { feriados: Feriado[]; eventos: Evento[]; hoje: string; eventosPrimeiro: boolean }) {
  const [janela, setJanela] = useState<Aberta | null>(null);
  const fechar = () => setJanela(null);

  // Pelo ÚLTIMO dia: férias coletivas que começaram ontem continuam em cima.
  const datas = feriados.filter((f) => ultimoDia(f) >= hoje), datasPassadas = feriados.filter((f) => ultimoDia(f) < hoje).reverse();
  const marcados = eventos.filter((e) => e.data >= hoje), eventosPassados = eventos.filter((e) => e.data < hoje).reverse();
  const paraDecidir = datas.filter((f) => f.situacao === "indefinido").length;

  async function trazer() {
    const r = await gravar(trazerCalendario);
    if (r) await avisar(r.adicionados ? `${r.adicionados === 1 ? "1 data trazida" : `${r.adicionados} datas trazidas`}.` : "Todas as datas do calendário já estão aqui.",
      r.adicionados ? "Agora diga se a casa abre em cada uma. As datas da cidade você põe em “Nova data”." : undefined);
  }

  return (
    <div className="pagina">
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <h1 className="titulo-pagina mr-auto max-sm:w-full">Feriados e eventos</h1>
        <BotaoAcao aoClicar={trazer} title="Os feriados nacionais e o do estado, até um ano e meio à frente" className="btn-secundario whitespace-nowrap max-sm:flex-auto max-sm:!px-3">Trazer do calendário</BotaoAcao>
        <button type="button" onClick={() => setJanela({ tipo: "data" })} className="btn-secundario whitespace-nowrap max-sm:flex-auto max-sm:!px-3">Nova data</button>
        <button type="button" onClick={() => setJanela({ tipo: "evento" })} className="btn-principal max-sm:w-full">Marcar evento</button>
      </div>

      <div className="grid items-start gap-4 min-[1100px]:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
        <section aria-labelledby="titulo-datas" className={`cartao @container ${eventosPrimeiro ? "max-[1099px]:order-2" : ""}`}>
          <div className="flex min-h-[54px] flex-wrap items-center gap-2 px-[18px] py-3">
            <h2 id="titulo-datas" className="font-numero text-lg font-bold text-texto">Feriados e férias</h2>
            {paraDecidir > 0 && <Etiqueta tom="urgente">{paraDecidir} para decidir</Etiqueta>}
          </div>
          {!datas.length && <p className="border-t border-borda px-[18px] py-6 text-[15px] text-texto-suave">Nenhuma data para a frente. Use “Trazer do calendário”.</p>}
          <ul>{datas.map((f) => <LinhaData key={f.id} f={f} hoje={hoje} aoEditar={() => setJanela({ tipo: "data", f })} />)}</ul>
          {datasPassadas.length > 0 && <div className="border-t border-borda px-[18px] py-3"><button type="button" onClick={() => setJanela({ tipo: "datas-passadas" })} className="btn-mini">Já passaram ({datasPassadas.length})</button></div>}
        </section>

        <section aria-labelledby="titulo-eventos" className={`cartao ${eventosPrimeiro ? "max-[1099px]:order-1" : ""}`}>
          <div className="flex min-h-[54px] items-center px-[18px] py-3"><h2 id="titulo-eventos" className="font-numero text-lg font-bold text-texto">Eventos marcados</h2></div>
          {!marcados.length && <p className="border-t border-borda px-[18px] py-6 text-[15px] text-texto-suave">Nenhum evento marcado. Use “Marcar evento” para aniversário, batizado ou confraternização.</p>}
          <ul>{marcados.map((e) => <CartaoEvento key={e.id} e={e} hoje={hoje} aoEditar={() => setJanela({ tipo: "evento", e })} />)}</ul>
          {eventosPassados.length > 0 && <div className="border-t border-borda px-[18px] py-3"><button type="button" onClick={() => setJanela({ tipo: "eventos-passados" })} className="btn-mini">Já aconteceram ({eventosPassados.length})</button></div>}
        </section>
      </div>
      <p className="mt-3 text-[13.5px] text-texto-suave">Tudo aqui aparece na TV da cozinha e no mural. “Fechado” também fecha as reservas do site e o app de pedidos no dia.</p>

      {janela?.tipo === "data" && <JanelaData f={janela.f} onFechar={fechar} />}
      {janela?.tipo === "evento" && <JanelaEvento e={janela.e} onFechar={fechar} />}
      {janela?.tipo === "datas-passadas" && <JanelaPassados titulo="Datas que já passaram" onFechar={fechar} linhas={datasPassadas.map((f) => ({ id: f.id, quando: rotuloDaData(f), nome: f.nome, texto: [SITUACAO[f.situacao].longo, f.detalhe].filter(Boolean).join(", ") }))} />}
      {janela?.tipo === "eventos-passados" && <JanelaPassados titulo="Eventos que já aconteceram" onFechar={fechar} linhas={eventosPassados.map((e) => ({ id: e.id, quando: rotuloDoDia(e.data), nome: e.titulo, texto: [emLinha(e), e.status === "cancelado" ? "cancelado" : ""].filter(Boolean).join(", ") }))} />}
    </div>
  );
}

function LinhaData({ f, hoje, aoEditar }: { f: Feriado; hoje: string; aoEditar: () => void }) {
  const decidir = (s: SituacaoFeriado, detalhe = f.detalhe ?? "") => gravar(() => decidirFeriado(f.id, s, detalhe));
  async function diferente() {
    const como = await perguntar(`Como abre em ${rotuloDaData(f)}?`, f.detalhe ?? "", { detalhe: "A equipe lê isto na TV e no mural. Por exemplo: só o almoço, fecha às 14h.", okTexto: "Salvar" });
    if (como !== null) await decidir("especial", como);
  }
  return (
    <li aria-label={f.nome} className="grid min-h-[60px] grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3.5 gap-y-2 border-t border-borda px-4 py-2.5 @[640px]:grid-cols-[minmax(150px,auto)_minmax(0,1fr)_auto_auto]">
      <div className="@max-[640px]:col-start-1 @[640px]:w-[190px]">
        <p className="font-numero text-[15px] font-semibold text-texto">{rotuloDaData(f)}</p>
        <p className="text-[13.5px] text-texto-suave">{quandoE(hoje, f)}{ehPeriodo(f) ? `, ${quantosDias(f)} dias` : ""}</p>
      </div>
      <div className="min-w-0 @max-[640px]:col-start-1 @max-[640px]:row-start-2">
        <p className="text-[15.5px] font-semibold text-texto [overflow-wrap:anywhere]">{f.nome}</p>
        {f.detalhe && <p className="text-[13.5px] text-texto-suave [overflow-wrap:anywhere]">{f.detalhe}</p>}
      </div>
      <div className="flex gap-1.5 @max-[640px]:col-span-2 @max-[640px]:row-start-3">
        {f.situacao === "indefinido" ? <>
          <BotaoAcao aoClicar={() => decidir("abre")} className="btn-mini">Abre</BotaoAcao>
          <BotaoAcao aoClicar={() => decidir("fecha")} className="btn-mini">Fecha</BotaoAcao>
          <BotaoAcao aoClicar={diferente} className="btn-mini">Diferente</BotaoAcao>
        </> : <Etiqueta tom={TOM_FERIADO[f.situacao]}>{SITUACAO[f.situacao].longo}</Etiqueta>}
      </div>
      <button type="button" aria-label={`Editar ${f.nome}`} onClick={aoEditar} className="btn-icone @max-[640px]:col-start-2 @max-[640px]:row-start-1"><Icone nome="editar" tamanho={18} /></button>
    </li>
  );
}

function CartaoEvento({ e, hoje, aoEditar }: { e: Evento; hoje: string; aoEditar: () => void }) {
  const quem = [e.contato, e.telefone].filter(Boolean).join(", ");
  return (
    <li aria-label={e.titulo} className="border-t border-borda px-[18px] py-3.5">
      <div className="flex items-start gap-2.5">
        <div className="min-w-0 flex-1">
          <h3 className="text-[15.5px] font-semibold text-texto [overflow-wrap:anywhere]">{e.titulo}</h3>
          <p className="mt-0.5 text-[15px] text-texto [overflow-wrap:anywhere]"><b className="font-semibold">{rotuloDoDia(e.data)}</b>{emLinha(e) ? `, ${emLinha(e)}` : ""}</p>
          <p className="text-[13.5px] text-texto-suave">{quandoE(hoje, e.data)}</p>
        </div>
        <Etiqueta tom={TOM_EVENTO[e.status]}>{STATUS_EVENTO[e.status].longo}</Etiqueta>
        <button type="button" aria-label={`Editar ${e.titulo}`} onClick={aoEditar} className="btn-icone"><Icone nome="editar" tamanho={18} /></button>
      </div>
      {quem && <p className="text-[13.5px] text-texto-suave [overflow-wrap:anywhere]">{quem}</p>}
      {e.cardapio && (
        <div className="mt-2.5 rounded-controle bg-superficie-suave px-3 py-2 text-[15px] text-texto">
          <p className="text-[13.5px] font-semibold text-texto-suave">A cozinha lê na TV</p>
          <p className="whitespace-pre-line [overflow-wrap:anywhere]">{e.cardapio}</p>
        </div>
      )}
      {e.observacao && <p className="mt-2 text-[15px] text-texto-suave [overflow-wrap:anywhere]">{e.observacao}</p>}
      {e.status === "marcado" && <BotaoAcao aoClicar={() => gravar(() => statusDoEvento(e.id, "confirmado"))} className="btn-mini mt-2.5">Confirmar</BotaoAcao>}
    </li>
  );
}
