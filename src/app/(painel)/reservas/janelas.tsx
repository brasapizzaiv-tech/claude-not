"use client";

// As janelas de Reservas: lançar ou editar uma reserva, as datas fechadas no site,
// e quanto o site aceita com os textos do WhatsApp.
import { useId, useRef, useState } from "react";
import { confirmar } from "@/components/dialogo";
import { BotaoAcao } from "@/components/enviar";
import { gravar } from "@/components/gravar";
import { Icone } from "@/components/icone";
import { QuadroJanela } from "@/components/janela";
import { Campo, Filtro, Filtros } from "@/components/pecas";
import {
  CHEGADAS, chaveMsg, diaCurto, limiteDo, LUGARES, modeloDoTurno, montarMsg, OCASIOES, SITUACOES, SO_RESERVA, TIPOS_MSG, type Limite, type Reserva,
} from "@/lib/reservas-tela";
import { TURNOS_RESERVA } from "@/lib/reservas-turnos";
import { bloquearData, criarReserva, liberarBloqueio, salvarAjustes, salvarReserva } from "./actions";
import { avisoDeLugar, temMapa, type BaseReservas } from "./comum";

const semSalvar = () => confirmar("Fechar sem salvar?", { detalhe: "O que você mudou aqui se perde.", okTexto: "Fechar sem salvar" });

/** Um grupo de botões com nome em cima (dentro de <label> o toque no nome apertaria o primeiro). */
function Grupo({ rotulo, className = "", children }: { rotulo: string; className?: string; children: React.ReactNode }) {
  const id = useId();
  return <div role="group" aria-labelledby={id} className={className}><span id={id} className="mb-1 block text-xs font-medium text-texto-suave">{rotulo}</span>{children}</div>;
}
const Escolha = ({ rotulo, valor, opcoes, aoMudar, className }: { rotulo: string; valor: string; opcoes: string[]; aoMudar: (v: string) => void; className?: string }) => (
  <Grupo rotulo={rotulo} className={className}>
    <Filtros rotulo={rotulo}>{opcoes.map((o) => <Filtro key={o} ativo={valor === o} aoClicar={() => aoMudar(o)}>{o}</Filtro>)}</Filtros>
  </Grupo>
);
function Quantos({ rotulo, um, valor, aoMudar }: { rotulo: string; um: string; valor: string; aoMudar: (v: string) => void }) {
  const n = Math.max(0, Math.trunc(Number(valor) || 0));
  return (
    <Grupo rotulo={rotulo}>
      <div className="flex items-center gap-2">
        <button type="button" aria-label={`Menos ${um}`} disabled={n <= 0} onClick={() => aoMudar(String(n - 1))} className="btn-icone disabled:opacity-50"><Icone nome="menos" tamanho={18} /></button>
        <input type="number" inputMode="numeric" min={0} aria-label={rotulo} value={valor} onChange={(e) => aoMudar(e.target.value)} className="campo w-[68px] text-center font-numero text-[17px] font-semibold" />
        <button type="button" aria-label={`Mais ${um}`} onClick={() => aoMudar(String(n + 1))} className="btn-icone"><Icone nome="novo" tamanho={18} /></button>
      </div>
    </Grupo>
  );
}

// ---------- Nova reserva / editar ----------
export function JanelaReserva({ b, r, onFechar, aoSalvar }: { b: BaseReservas; r?: Reserva; onFechar: () => void; aoSalvar: (data: string) => void }) {
  const [d, setD] = useState(() => {
    const data = r?.data ?? (b.dia < b.hoje ? b.hoje : b.dia);
    // Sexta e sábado quase toda reserva é do rodízio.
    const turno = r?.turno ?? ([5, 6].includes(new Date(`${data}T12:00:00Z`).getUTCDay()) ? "Rodízio" : "Almoço");
    return {
      nome: r?.nome ?? "", telefone: r?.telefone ?? "", data, turno,
      chegada: r ? (r.chegada ?? "") : CHEGADAS[turno][0],
      adultos: String(r ? (r.adultos ?? r.pessoas) : 2), criancas: String(r?.criancas ?? 0),
      lugar: r?.lugar ?? "Tanto faz", mesa: r?.mesa ?? "", ocasiao: r?.ocasiao ?? SO_RESERVA, observacao: r?.observacao ?? "", status: r?.status ?? "confirmada",
    };
  });
  const [mudou, setMudou] = useState(false);
  const set = (campos: Partial<typeof d>) => { setMudou(true); setD((x) => ({ ...x, ...campos })); };
  const n = (v: string) => Math.max(0, Math.trunc(Number(v) || 0));
  const pessoas = n(d.adultos) + n(d.criancas);
  const lugar = d.data ? avisoDeLugar(b, d.data, d.turno, pessoas, r) : null;
  // Valor antigo que saiu da lista continua escolhido até a pessoa trocar.
  const com = (lista: string[], v: string) => (v && !lista.includes(v) ? [...lista, v] : lista);

  async function salvar() {
    const dados = { ...d, chegada: d.chegada || null, mesa: d.mesa || null, adultos: n(d.adultos), criancas: n(d.criancas) };
    if (await gravar(() => (r ? salvarReserva(r.id, dados) : criarReserva(dados)))) aoSalvar(d.data);
  }
  async function fechar() {
    if (!mudou || (await semSalvar())) onFechar();
  }

  return (
    <QuadroJanela titulo={r ? "Editar reserva" : "Nova reserva"} largura="g" camada="z-[60]" onFechar={fechar} rodape={<>
      <button type="button" onClick={fechar} className="btn-secundario max-sm:flex-1">Voltar</button>
      <BotaoAcao aoClicar={salvar} className="btn-principal max-sm:flex-1">{r ? "Salvar" : "Salvar reserva"}</BotaoAcao>
    </>}>
      {!r && <p className="mb-4 text-[15px] text-texto-suave">Para quem ligou ou pediu no balcão. Entra já confirmada.</p>}
      <div className="grid gap-4 sm:grid-cols-2">
        <Campo rotulo="Nome"><input value={d.nome} onChange={(e) => set({ nome: e.target.value })} autoComplete="off" className="campo w-full" /></Campo>
        <Campo rotulo="Telefone"><input type="tel" inputMode="tel" value={d.telefone} onChange={(e) => set({ telefone: e.target.value })} placeholder="(51) 90000-0000" autoComplete="off" className="campo w-full" /></Campo>
        <Campo rotulo="Dia"><input type="date" value={d.data} onChange={(e) => set({ data: e.target.value })} className="campo w-full" /></Campo>
        <Escolha rotulo="Turno" valor={d.turno} opcoes={TURNOS_RESERVA} aoMudar={(turno) => set({ turno, chegada: CHEGADAS[turno]?.[0] ?? "" })} />
        <Escolha rotulo="Que horas chega" valor={d.chegada} opcoes={com(CHEGADAS[d.turno] ?? [], d.chegada)} aoMudar={(v) => set({ chegada: v === d.chegada ? "" : v })} className="sm:col-span-2" />
        <div className="flex flex-wrap items-end gap-x-7 gap-y-4 sm:col-span-2">
          <Quantos rotulo="Adultos" um="um adulto" valor={d.adultos} aoMudar={(v) => set({ adultos: v })} />
          <Quantos rotulo="Crianças" um="uma criança" valor={d.criancas} aoMudar={(v) => set({ criancas: v })} />
          {lugar && pessoas > 0 && (
            <p role="status" className="min-w-[210px] flex-1 rounded-controle bg-superficie-suave px-3.5 py-2.5 text-[14.5px] text-texto">
              <b className={lugar.cabe ? "text-ok-texto" : "text-urgente-texto"}>{lugar.titulo}</b> {lugar.texto}
            </p>
          )}
        </div>
        <Escolha rotulo="Onde" valor={d.lugar} opcoes={com(LUGARES, d.lugar)} aoMudar={(v) => set({ lugar: v })} />
        <Campo rotulo="Ocasião"><select value={d.ocasiao} onChange={(e) => set({ ocasiao: e.target.value })} className="campo w-full">{com(OCASIOES, d.ocasiao).map((o) => <option key={o}>{o}</option>)}</select></Campo>
        {r && <>
          <Campo rotulo="Mesa" dica={temMapa(b, { data: d.data, turno: d.turno }) ? "O mapa do salão deste dia já está montado. Escrever aqui não muda o mapa." : undefined}>
            <input value={d.mesa} onChange={(e) => set({ mesa: e.target.value })} placeholder="Ex.: 12 ou 36 a 39" className="campo w-full" />
          </Campo>
          <Campo rotulo="Situação"><select value={d.status} onChange={(e) => set({ status: e.target.value })} className="campo w-full">{SITUACOES.map(([v, nome]) => <option key={v} value={v}>{nome}</option>)}</select></Campo>
        </>}
        <Campo rotulo="Observação (opcional)" className="sm:col-span-2"><textarea rows={2} value={d.observacao} onChange={(e) => set({ observacao: e.target.value })} className="campo w-full" /></Campo>
      </div>
    </QuadroJanela>
  );
}

// ---------- Datas fechadas ----------
export function JanelaDatas({ b, irPara, onFechar }: { b: BaseReservas; irPara: (d: string) => void; onFechar: () => void }) {
  const [data, setData] = useState(b.dia < b.hoje ? b.hoje : b.dia);
  const [turno, setTurno] = useState("Dia todo");
  const [motivo, setMotivo] = useState("");
  const lista = b.bloqueios.filter((x) => x.data >= b.hoje);
  async function fecharData() {
    if (await gravar(() => bloquearData(data, turno, motivo))) setMotivo("");
  }
  return (
    <QuadroJanela titulo="Datas fechadas no site" largura="m" camada="z-[60]" onFechar={onFechar}>
      <p className="mb-4 text-[15px] text-texto-suave">Quem tentar reservar nesses dias recebe o aviso na hora. O que está “Fechado” em Feriados e eventos já entra sozinho.</p>
      <div className="grid gap-4">
        <Campo rotulo="Dia"><input type="date" value={data} min={b.hoje} onChange={(e) => setData(e.target.value)} className="campo w-full" /></Campo>
        <Escolha rotulo="Turno" valor={turno} opcoes={["Dia todo", ...TURNOS_RESERVA]} aoMudar={setTurno} />
        <div className="flex flex-wrap items-end gap-2">
          <Campo rotulo="Motivo (opcional)" className="min-w-[180px] flex-1"><input value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Ex.: casamento" className="campo w-full" /></Campo>
          <BotaoAcao aoClicar={fecharData} disabled={!data} className="btn-principal max-sm:w-full">Fechar no site</BotaoAcao>
        </div>
      </div>
      <ul className="mt-5 divide-y divide-borda border-t border-borda">
        {!lista.length && <li className="py-4 text-[15px] text-texto-suave">Nenhuma data fechada.</li>}
        {lista.map((x) => (
          <li key={x.id} className="flex flex-wrap items-center gap-2 py-2.5">
            <div className="min-w-[150px] flex-1">
              <p className="text-[15.5px] font-semibold text-texto">{diaCurto(x.data)}</p>
              <p className="text-[13.5px] text-texto-suave [overflow-wrap:anywhere]">{[x.turno, x.motivo].filter(Boolean).join(", ")}</p>
            </div>
            <button type="button" onClick={() => irPara(x.data)} className="btn-mini">Ver o dia</button>
            <BotaoAcao aoClicar={() => gravar(() => liberarBloqueio(x.id))} className="btn-mini">Liberar</BotaoAcao>
          </li>
        ))}
      </ul>
    </QuadroJanela>
  );
}

// ---------- Lugares e mensagens ----------
type Numeros = Record<"max_reservas" | "max_pessoas" | "grupo_grande", string>;
const COLUNAS: [keyof Numeros, string][] = [["max_reservas", "Reservas"], ["max_pessoas", "Pessoas"], ["grupo_grande", "Grupo grande"]];

export function JanelaAjustes({ b, onFechar }: { b: BaseReservas; onFechar: () => void }) {
  const [l, setL] = useState<Record<string, Numeros>>(() => Object.fromEntries(TURNOS_RESERVA.map((t) => {
    const x = limiteDo(b.limites, t);
    return [t, { max_reservas: String(x.max_reservas), max_pessoas: String(x.max_pessoas), grupo_grande: String(x.grupo_grande) }];
  })));
  const [m, setM] = useState<Record<string, string>>(() => Object.fromEntries(TIPOS_MSG.flatMap(([tipo]) => TURNOS_RESERVA.map((t) => [chaveMsg(tipo, t), modeloDoTurno(b.mensagens, tipo, t)]))));
  const [turno, setTurno] = useState("Rodízio");
  const [tipo, setTipo] = useState<string>(TIPOS_MSG[0][0]);
  const mudou = useRef(false);
  const chave = chaveMsg(tipo, turno);

  async function salvar() {
    const limites: Limite[] = TURNOS_RESERVA.map((t) => ({ turno: t, max_reservas: Number(l[t].max_reservas), max_pessoas: Number(l[t].max_pessoas), grupo_grande: Number(l[t].grupo_grande) }));
    if (await gravar(() => salvarAjustes(limites, Object.entries(m).map(([c, valor]) => ({ chave: c, valor }))))) onFechar();
  }
  async function fechar() {
    if (!mudou.current || (await semSalvar())) onFechar();
  }

  return (
    <QuadroJanela titulo="Lugares e mensagens" largura="g" camada="z-[60]" onFechar={fechar} rodape={<>
      <button type="button" onClick={fechar} className="btn-secundario max-sm:flex-1">Voltar</button>
      <BotaoAcao aoClicar={salvar} className="btn-principal max-sm:flex-1">Salvar</BotaoAcao>
    </>}>
      <h3 className="mb-2 text-[15px] font-semibold text-texto">Quanto o site aceita</h3>
      <div className="grid grid-cols-[auto_repeat(3,minmax(0,1fr))] items-center gap-x-3 gap-y-2.5">
        <span />
        {COLUNAS.map(([k, nome]) => <span key={k} aria-hidden className="self-end text-[13.5px] font-medium leading-tight text-texto-suave">{nome}</span>)}
        {TURNOS_RESERVA.map((t) => [
          <b key={t} className="text-[15px] text-texto">{t}</b>,
          ...COLUNAS.map(([k, nome]) => (
            <input key={t + k} type="number" inputMode="numeric" min={k === "grupo_grande" ? 2 : 1} aria-label={`${nome}, ${t}`} value={l[t][k]}
              onChange={(e) => { mudou.current = true; setL((x) => ({ ...x, [t]: { ...x[t], [k]: e.target.value } })); }} className="campo w-full min-w-0" />
          )),
        ])}
      </div>
      <p className="mt-2.5 text-[13.5px] text-texto-suave">“Grupo grande” é a partir de quantas pessoas a reserva do site entra como “Esperando mesa”, para vocês conferirem as mesas antes.</p>

      <div className="mt-5 border-t border-borda pt-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-[15px] font-semibold text-texto">Mensagens do WhatsApp</h3>
          <Filtros rotulo="Turno da mensagem">{TURNOS_RESERVA.map((t) => <Filtro key={t} ativo={turno === t} aoClicar={() => setTurno(t)}>{t}</Filtro>)}</Filtros>
        </div>
        <Filtros rotulo="Mensagem" className="mb-3">{TIPOS_MSG.map(([k, nome]) => <Filtro key={k} ativo={tipo === k} aoClicar={() => setTipo(k)}>{nome}</Filtro>)}</Filtros>
        <div className="grid gap-3.5 sm:grid-cols-2">
          <textarea aria-label={`${TIPOS_MSG.find(([k]) => k === tipo)![1]}, ${turno}`} rows={8} value={m[chave] ?? ""} onChange={(e) => { mudou.current = true; setM((x) => ({ ...x, [chave]: e.target.value })); }} className="campo w-full" />
          <div className="rounded-controle bg-superficie-suave px-3.5 py-3 text-[15px] text-texto">
            <p className="mb-1 text-[13.5px] font-semibold text-texto-suave">Como a pessoa recebe</p>
            <p className="whitespace-pre-line [overflow-wrap:anywhere]">{montarMsg(m[chave] ?? "", { nome: "Maria", data: b.dia, turno, pessoas: 4 }) || "Sem texto: a conversa abre em branco."}</p>
          </div>
        </div>
        <p className="mt-2.5 text-[13.5px] text-texto-suave">{"{nome}"}, {"{data}"}, {"{turno}"} e {"{pessoas}"} são trocados pelos dados da reserva.</p>
      </div>
    </QuadroJanela>
  );
}
