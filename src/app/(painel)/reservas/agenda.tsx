"use client";

// Reservas (dez/2026): em cima os próximos dias; à esquerda quem vem no dia
// escolhido; à direita quem espera resposta e os lugares, ou a reserva aberta.
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { perguntar } from "@/components/dialogo";
import { BotaoAcao } from "@/components/enviar";
import { gravar } from "@/components/gravar";
import { Icone } from "@/components/icone";
import { Mais, type ItemMais } from "@/components/mais";
import { Etiqueta, Filtro, Filtros } from "@/components/pecas";
import { somarDias } from "@/lib/feriados";
import { rotuloMesa } from "@/lib/montar-salao";
import {
  contaDoTurno, criancasTexto, diaCurto, diaLongo, especial, faixaDeDias, gente, haQuanto, limiteDo, lugaresTexto,
  notaDaReserva, pessoasTexto, plural, porChegada, porQueFechado, semResposta, situacaoDa, temMesa,
  type Reserva,
} from "@/lib/reservas-tela";
import { TURNOS_RESERVA } from "@/lib/reservas-turnos";
import { atribuirMesa, bloquearData, liberarBloqueio, marcarChegou } from "./actions";
import { confirmarEAvisar, temMapa, type BaseReservas } from "./comum";
import { JanelaAjustes, JanelaDatas, JanelaReserva } from "./janelas";
import { PainelReserva } from "./painel-reserva";
import { pedirMesa } from "./pedir-mesa";

type FiltroLista = "todas" | "chegar" | "mesa" | "responder" | "canceladas";

export function AgendaReservas({ inicio, reservas, pendentes, abreRecepcao, ...b }: BaseReservas & {
  /** O primeiro dia da faixa. */
  inicio: string;
  reservas: Reserva[];
  pendentes: Reserva[];
  /** A tela da recepção tem permissão própria. */
  abreRecepcao: boolean;
}) {
  const router = useRouter();
  const [indo, comecar] = useTransition();
  const [filtro, setFiltro] = useState<FiltroLista>("todas");
  const [abertaId, setAbertaId] = useState<string | null>(null);
  const [janela, setJanela] = useState<{ tipo: "nova" } | { tipo: "editar"; r: Reserva } | { tipo: "datas" } | { tipo: "ajustes" } | null>(null);
  const aberta = abertaId ? (reservas.find((r) => r.id === abertaId) ?? pendentes.find((r) => r.id === abertaId) ?? null) : null;

  function irPara(d: string, manterAberta = false) {
    setFiltro("todas");
    if (!manterAberta) setAbertaId(null);
    comecar(() => router.push(`/reservas?dia=${d}`, { scroll: false }));
  }
  const mais: ItemMais[] = [
    { nome: "Datas fechadas no site", icone: "cadeado", dica: "Fechar um dia ou um turno, e liberar", fazer: () => setJanela({ tipo: "datas" }) },
    { nome: "Lugares e mensagens", icone: "ajustes", dica: "Quanto o site aceita e os textos do WhatsApp", fazer: () => setJanela({ tipo: "ajustes" }) },
    ...(abreRecepcao ? [{ nome: "Tela da recepção", icone: "celular" as const, dica: "Para marcar quem chega, no celular", fazer: () => router.push(`/reservas/hoje?dia=${b.dia}`) }] : []),
  ];

  return (
    <div className="pagina">
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <h1 className="titulo-pagina mr-auto max-sm:w-full">Reservas</h1>
        <input type="date" aria-label="Ir para o dia" value={b.dia} onChange={(e) => e.target.value && irPara(e.target.value)} className="campo max-sm:order-3 max-sm:basis-[60%] max-sm:grow" />
        {b.dia !== b.hoje && <button type="button" onClick={() => irPara(b.hoje)} className="btn-secundario max-sm:order-4">Hoje</button>}
        <Mais itens={mais} className="max-sm:order-2" />
        <button type="button" onClick={() => setJanela({ tipo: "nova" })} className="btn-principal whitespace-nowrap max-sm:order-1 max-sm:flex-1">Nova reserva</button>
      </div>

      <Faixa b={b} inicio={inicio} irPara={irPara} />

      <div aria-busy={indo || undefined} className={`grid items-start gap-4 min-[1200px]:grid-cols-[minmax(0,1fr)_392px] ${indo ? "opacity-60" : ""}`}>
        <Lista b={b} reservas={reservas} filtro={filtro} aoFiltrar={setFiltro} aberta={aberta?.id ?? null} aoAbrir={(id) => setAbertaId(id === abertaId ? null : id)} />
        {/* No celular: quem espera e o resumo em cima da lista, os lugares embaixo. */}
        <div className={`contents min-[1200px]:gap-4 ${aberta ? "min-[1200px]:hidden" : "min-[1200px]:grid"}`}>
          <Esperando b={b} lista={pendentes} aoAbrir={setAbertaId} />
          <Resumo b={b} reservas={reservas} />
          <Lugares b={b} />
        </div>
        {aberta && <PainelReserva key={aberta.id} b={b} r={aberta} aoFechar={() => setAbertaId(null)} aoEditar={() => setJanela({ tipo: "editar", r: aberta })} aoVerDia={aberta.data !== b.dia ? () => irPara(aberta.data, true) : undefined} />}
      </div>

      {janela?.tipo === "nova" && <JanelaReserva b={b} onFechar={() => setJanela(null)} aoSalvar={(d) => { setJanela(null); if (d !== b.dia) irPara(d); }} />}
      {janela?.tipo === "editar" && <JanelaReserva b={b} r={janela.r} onFechar={() => setJanela(null)} aoSalvar={(d) => { setJanela(null); if (d !== b.dia) irPara(d, true); }} />}
      {janela?.tipo === "datas" && <JanelaDatas b={b} irPara={(d) => { setJanela(null); irPara(d); }} onFechar={() => setJanela(null)} />}
      {janela?.tipo === "ajustes" && <JanelaAjustes b={b} onFechar={() => setJanela(null)} />}
    </div>
  );
}

// ---------- Os próximos dias ----------
function Faixa({ b, inicio, irPara }: { b: BaseReservas; inicio: string; irPara: (d: string) => void }) {
  const dias = useMemo(() => faixaDeDias(inicio, b.ocupacao, b.limites, b.bloqueios, b.feriados), [inicio, b.ocupacao, b.limites, b.bloqueios, b.feriados]);
  const caixa = useRef<HTMLDivElement>(null);
  // No celular a faixa rola: o dia escolhido fica à vista, sem mexer na página.
  useEffect(() => {
    const c = caixa.current, e = c?.querySelector<HTMLElement>("[aria-current]");
    if (c && e) c.scrollLeft = e.offsetLeft - (c.clientWidth - e.clientWidth) / 2;
  }, [b.dia]);
  return (
    <nav aria-label="Dias" className="cartao mb-4 flex items-center gap-1.5 p-2.5">
      <button type="button" aria-label="Dia anterior" onClick={() => irPara(somarDias(b.dia, -1))} className="btn-icone shrink-0"><Icone nome="voltar" tamanho={18} /></button>
      <div ref={caixa} className="relative flex min-w-0 flex-1 gap-1.5 overflow-x-auto p-0.5">
        {dias.map((d) => {
          const embaixo = d.pessoas ? pessoasTexto(d.pessoas) : d.fechado ? "Fechado" : "nenhuma reserva";
          return (
            <button key={d.data} type="button" aria-current={d.data === b.dia ? "date" : undefined} onClick={() => irPara(d.data)}
              aria-label={`${diaLongo(d.data)}${d.data === b.hoje ? ", hoje" : ""}: ${embaixo}${d.cheio ? ", lotado" : ""}${d.pessoas && d.fechado ? ", fechado no site" : ""}`}
              className={`flex min-h-[74px] min-w-[62px] flex-1 flex-col items-center justify-center gap-px rounded-controle px-1 ${d.data === b.dia ? "bg-destaque shadow-[inset_0_0_0_2px_var(--marca-primaria)]" : d.fechado ? "shadow-[inset_0_0_0_1px_var(--borda)] hover:bg-superficie-suave" : "bg-superficie-suave hover:shadow-[inset_0_0_0_1px_var(--borda-forte)]"}`}>
              <span className="text-[13.5px] text-texto-suave">{d.data === b.hoje ? "Hoje" : d.semana}</span>
              <b className={`font-numero text-lg font-bold leading-tight ${d.fechado && d.data !== b.dia ? "text-texto-suave" : "text-texto"}`}>{d.numero}</b>
              <span className={`whitespace-nowrap text-[12.5px] font-semibold ${d.cheio ? "text-urgente-texto" : d.pessoas ? "text-texto" : "text-texto-suave"}`}>{d.pessoas ? <>{d.pessoas}<span className="max-xl:hidden"> pess.</span></> : d.fechado ? "Fechado" : "–"}</span>
            </button>
          );
        })}
      </div>
      <button type="button" aria-label="Próximo dia" onClick={() => irPara(somarDias(b.dia, 1))} className="btn-icone shrink-0"><Icone nome="seguir" tamanho={18} /></button>
    </nav>
  );
}

// ---------- Quem vem no dia ----------
function Lista({ b, reservas, filtro, aoFiltrar, aberta, aoAbrir }: {
  b: BaseReservas; reservas: Reserva[]; filtro: FiltroLista; aoFiltrar: (f: FiltroLista) => void; aberta: string | null; aoAbrir: (id: string) => void;
}) {
  const ativas = reservas.filter((r) => r.status !== "cancelada");
  const grupos: Record<FiltroLista, Reserva[]> = {
    todas: ativas,
    chegar: ativas.filter((r) => !r.chegou_em),
    mesa: ativas.filter((r) => !temMesa(r)),
    responder: ativas.filter(semResposta),
    canceladas: reservas.filter((r) => r.status === "cancelada"),
  };
  const lista = [...grupos[filtro]].sort(porChegada);
  const jaVem = b.dia <= b.hoje;
  const opcoes: [FiltroLista, string, boolean][] = [
    ["todas", "Todas", true], ["chegar", "Falta chegar", jaVem], ["mesa", "Sem mesa", true],
    ["responder", "Sem resposta", grupos.responder.length > 0], ["canceladas", "Canceladas", grupos.canceladas.length > 0],
  ];
  // Turno fora da lista de hoje (cadastro antigo) também aparece, no fim.
  const turnos = [...new Set([...TURNOS_RESERVA, ...lista.map((r) => r.turno)])].filter((t) => lista.some((r) => r.turno === t));

  return (
    <section aria-label={`Reservas de ${diaLongo(b.dia)}`} className="order-2 min-w-0 min-[1200px]:order-none">
      <Filtros rotulo="Mostrar" className="mb-3" rola>
        {opcoes.filter(([k, , mostra]) => mostra || k === filtro).map(([k, nome]) => <Filtro key={k} ativo={filtro === k} contador={grupos[k].length} urgente={k === "responder"} aoClicar={() => aoFiltrar(k)}>{nome}</Filtro>)}
      </Filtros>
      <div className="cartao @container overflow-hidden">
        {!lista.length && (
          <p className="px-[18px] py-8 text-center text-[15px] text-texto-suave">
            {reservas.length ? "Nenhuma reserva neste filtro." : `Nenhuma reserva em ${diaCurto(b.dia)}. Para lançar a de quem ligou, use “Nova reserva”.`}
          </p>
        )}
        {turnos.map((t) => {
          const c = contaDoTurno(b.ocupacao, b.limites, b.dia, t);
          return (
            <section key={t} aria-label={t}>
              <div className="flex min-h-[52px] flex-wrap items-center gap-x-3 gap-y-1 border-b border-borda bg-superficie-suave px-4 py-2">
                <h2 className="text-[15.5px] font-bold text-texto">{t}</h2>
                <span className="min-w-0 flex-1 text-[13.5px] text-texto-suave">{lugaresTexto(c)}, {plural(c.reservas, "reserva", "reservas")}</span>
                {c.lotado && <Etiqueta tom="urgente">Lotado no site</Etiqueta>}
              </div>
              <ul className="divide-y divide-borda">
                {lista.filter((r) => r.turno === t).map((r) => <Linha key={r.id} b={b} r={r} aberta={aberta === r.id} jaVem={jaVem} aoAbrir={() => aoAbrir(r.id)} />)}
              </ul>
            </section>
          );
        })}
      </div>
    </section>
  );
}

function Linha({ b, r, aberta, jaVem, aoAbrir }: { b: BaseReservas; r: Reserva; aberta: boolean; jaVem: boolean; aoAbrir: () => void }) {
  const s = situacaoDa(r), nota = notaDaReserva(r), cancelada = r.status === "cancelada", criancas = criancasTexto(r.criancas);
  async function porMesa() {
    const mesa = await pedirMesa(r, temMapa(b, r));
    if (mesa !== null && mesa.trim() !== (r.mesa ?? "")) await gravar(() => atribuirMesa(r.id, mesa));
  }
  return (
    <li className={`relative grid min-h-[60px] grid-cols-[52px_minmax(0,1fr)_auto] items-center gap-x-3 px-4 py-2.5 @[800px]:grid-cols-[54px_minmax(0,2.3fr)_88px_minmax(0,1fr)_132px_88px] @[800px]:gap-x-3.5 ${aberta ? "rounded-controle bg-destaque shadow-[inset_0_0_0_2px_var(--marca-primaria)]" : "hover:bg-superficie-suave"}`}>
      <span className="font-numero text-[15px] font-semibold text-texto">{r.chegada ?? "–"}</span>
      <div className="min-w-0">
        <span className="flex items-center gap-1.5">
          {especial(r) && <Icone nome="bolo" tamanho={16} className="shrink-0 text-texto-marca" />}
          {/* O nome abre a reserva; a área de toque é a linha inteira. */}
          <button type="button" onClick={aoAbrir} aria-expanded={aberta} className="min-w-0 text-left text-[15.5px] font-semibold text-texto [overflow-wrap:anywhere] after:absolute after:inset-0 after:rounded-controle after:content-['']">{r.nome}</button>
        </span>
        {nota && <span title={nota} className="line-clamp-2 text-[13.5px] text-texto-suave [overflow-wrap:anywhere] @[800px]:line-clamp-1">{nota}</span>}
        <span className={`block text-[13.5px] @[800px]:hidden ${temMesa(r) || cancelada ? "text-texto-suave" : "font-semibold text-urgente-texto"}`}>{temMesa(r) ? rotuloMesa(r.mesa!) : cancelada ? "" : "Sem mesa"}</span>
      </div>
      <div className="@max-[800px]:text-right">
        <b className="font-numero text-[17px] font-semibold text-texto">{r.pessoas}</b> <span className="text-[13.5px] text-texto-suave">pess.</span>
        {criancas && <span className="block whitespace-nowrap text-[13.5px] text-texto-suave @max-[800px]:hidden">{criancas}</span>}
        <span className="mt-1 block @[800px]:hidden"><Etiqueta tom={s.tom}>{s.texto}</Etiqueta></span>
      </div>
      <div className="hidden min-w-0 @[800px]:block">
        {temMesa(r) ? <span className="text-[15px] font-semibold text-texto [overflow-wrap:anywhere]">{rotuloMesa(r.mesa!)}</span>
          : !cancelada && <BotaoAcao aoClicar={porMesa} className="btn-mini z-[1]">Pôr mesa</BotaoAcao>}
      </div>
      <span className="hidden @[800px]:block"><Etiqueta tom={s.tom}>{s.texto}</Etiqueta></span>
      <span className="relative z-[1] hidden @[800px]:block">
        {jaVem && !cancelada && !r.chegou_em && <BotaoAcao aoClicar={() => gravar(() => marcarChegou(r.id, true))} className="btn-mini w-full">Chegou</BotaoAcao>}
      </span>
    </li>
  );
}

// ---------- Esperando resposta ----------
const POUCAS = 5;
function Esperando({ b, lista, aoAbrir }: { b: BaseReservas; lista: Reserva[]; aoAbrir: (id: string) => void }) {
  const [todas, setTodas] = useState(false);
  if (!lista.length) return null;
  return (
    <section aria-labelledby="titulo-esperando" className="cartao order-1 min-[1200px]:order-none">
      <div className="flex items-center gap-2 px-[18px] pb-3 pt-4">
        <h2 id="titulo-esperando" className="font-numero text-lg font-bold text-texto">Esperando resposta</h2>
        <Etiqueta tom="urgente-solido">{lista.length}</Etiqueta>
      </div>
      {(todas ? lista : lista.slice(0, POUCAS)).map((r) => {
        const c = contaDoTurno(b.ocupacao, b.limites, r.data, r.turno), grande = r.pessoas >= limiteDo(b.limites, r.turno).grupo_grande;
        const passou = c.pessoas > c.lugares;
        return (
          <article key={r.id} aria-label={`Reserva de ${r.nome}`} className="border-t border-borda px-[18px] py-3.5">
            <h3 className="text-[15.5px] font-semibold text-texto [overflow-wrap:anywhere]">{r.nome}</h3>
            <p className="mt-0.5 text-[15px] font-semibold text-texto">{diaCurto(r.data)}, {r.turno.toLowerCase()}{r.chegada ? `, ${r.chegada}` : ""}</p>
            <p className="mt-0.5 text-[13.5px] text-texto-suave">
              {[pessoasTexto(r.pessoas), criancasTexto(r.criancas) && `sendo ${criancasTexto(r.criancas)}`].filter(Boolean).join(", ")}
              {r.criado_em && <span suppressHydrationWarning>. Pediu {haQuanto(r.criado_em)}</span>}
            </p>
            {notaDaReserva(r) && <p className="mt-1 text-[15px] text-texto [overflow-wrap:anywhere]">{notaDaReserva(r)}</p>}
            {/* A conta do turno já inclui esta reserva. */}
            <div className="mb-3 mt-2 flex flex-wrap gap-2">
              <Etiqueta tom={passou ? "urgente" : "ok"}>{passou ? "Passa do limite" : "Cabe"}: {lugaresTexto(c)}</Etiqueta>
              {grande && <Etiqueta>Grupo grande: confira as mesas</Etiqueta>}
            </div>
            <div className="flex gap-2">
              <BotaoAcao aoClicar={() => confirmarEAvisar(r, b.mensagens)} className="btn-grafite flex-[1.6] whitespace-nowrap !text-[15px]">Confirmar e avisar</BotaoAcao>
              <button type="button" onClick={() => aoAbrir(r.id)} className="btn-mini flex-1 !text-[15px]">Abrir</button>
            </div>
          </article>
        );
      })}
      {lista.length > POUCAS && <div className="border-t border-borda px-[18px] py-3"><button type="button" onClick={() => setTodas(!todas)} className="btn-mini">{todas ? "Mostrar menos" : `Mostrar todas (${lista.length})`}</button></div>}
    </section>
  );
}

// ---------- O dia em uma frase ----------
function Resumo({ b, reservas }: { b: BaseReservas; reservas: Reserva[] }) {
  const ativas = reservas.filter((r) => r.status !== "cancelada"), chegaram = ativas.filter((r) => r.chegou_em);
  const semMesa = ativas.filter((r) => !temMesa(r)).length, responder = ativas.filter(semResposta).length;
  const frases = [
    `${plural(ativas.length, "reserva", "reservas")}.`,
    chegaram.length ? `Chegaram ${chegaram.length}, com ${pessoasTexto(gente(chegaram))}.` : "",
    semMesa ? `Falta pôr mesa para ${semMesa}.` : "",
    responder ? `${responder} sem resposta.` : "",
  ].filter(Boolean).join(" ");
  return (
    <section aria-label="Resumo do dia" className="cartao-foco order-1 px-5 py-[18px] min-[1200px]:order-none">
      <p className="text-sm font-semibold text-painel-foco-rotulo">{diaLongo(b.dia)}{b.dia === b.hoje ? ", hoje" : ""}</p>
      <p className="my-1 font-numero text-[32px] font-bold leading-tight">{ativas.length ? pessoasTexto(gente(ativas)) : "Sem reservas"}</p>
      {ativas.length > 0 && <p className="text-[14.5px] opacity-85">{frases}</p>}
      <Link href={`/reservas/salao?dia=${b.dia}`} className="btn-foco mt-3.5 w-full gap-2"><Icone nome="mapa" tamanho={17} />Montar o salão</Link>
    </section>
  );
}

// ---------- Lugares por turno ----------
function Lugares({ b }: { b: BaseReservas }) {
  async function fechar(turno: string) {
    const motivo = await perguntar(`Fechar ${turno === "Almoço" ? "o almoço" : "o rodízio"} de ${diaCurto(b.dia)} no site?`, "", { detalhe: "Quem tentar reservar recebe o aviso na hora. Se quiser, escreva o motivo.", okTexto: "Fechar no site" });
    if (motivo !== null) await gravar(() => bloquearData(b.dia, turno, motivo));
  }
  return (
    <section aria-labelledby="titulo-lugares" className="cartao order-3 px-[18px] pb-2 pt-4 min-[1200px]:order-none">
      <h2 id="titulo-lugares" className="mb-2 font-numero text-lg font-bold text-texto">Lugares neste dia</h2>
      {TURNOS_RESERVA.map((t) => {
        const c = contaDoTurno(b.ocupacao, b.limites, b.dia, t), f = porQueFechado(b.dia, t, b.bloqueios, b.feriados), passou = b.dia < b.hoje;
        const texto = [`${c.reservas} de ${c.maxReservas} reservas`, f?.texto ?? (c.lotado ? "Lotou, o site parou sozinho" : passou ? "" : "Aberto no site")].filter(Boolean).join(". ");
        return (
          <div key={t} className="border-t border-borda py-3">
            <div className="mb-1.5 flex items-baseline justify-between gap-3">
              <h3 className="text-[15px] font-bold text-texto">{t}</h3>
              <span className="text-[13.5px] text-texto-suave">{lugaresTexto(c)}</span>
            </div>
            <div aria-hidden className="h-2 overflow-hidden rounded-full bg-superficie-suave">
              <div className={`h-full rounded-full ${c.pct >= 95 ? "bg-urgente-solido" : c.pct >= 70 ? "bg-aviso-texto" : "bg-ok-texto"}`} style={{ width: `${Math.min(100, c.pct)}%` }} />
            </div>
            <div className="mt-2 flex min-h-11 items-center justify-between gap-3">
              <span className="min-w-0 text-[13.5px] text-texto-suave [overflow-wrap:anywhere]">{texto}</span>
              {!passou && (f?.bloqueio
                ? <BotaoAcao aoClicar={() => gravar(() => liberarBloqueio(f.bloqueio!.id))} className="btn-mini shrink-0">{f.bloqueio.turno === "Dia todo" ? "Liberar o dia" : "Liberar"}</BotaoAcao>
                : !f && <BotaoAcao aoClicar={() => fechar(t)} className="btn-mini shrink-0">Fechar no site</BotaoAcao>)}
            </div>
          </div>
        );
      })}
    </section>
  );
}
