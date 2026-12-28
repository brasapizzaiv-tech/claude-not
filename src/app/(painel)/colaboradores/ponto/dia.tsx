"use client";

// A linha de um dia do ponto (dez/2026): igual na página da pessoa e no Ponto do
// dia. A batida é clicável, o lugar esquecido vira "+ saída" e o lápis abre a
// janela de incluir batida ou justificar. Mês fechado: só leitura.
import { useState } from "react";
import { BotaoAcao } from "@/components/enviar";
import { gravar } from "@/components/gravar";
import { Icone } from "@/components/icone";
import { QuadroJanela } from "@/components/janela";
import { JanelaForm } from "@/components/janela-form";
import { Campo, Etiqueta, Filtro, Filtros } from "@/components/pecas";
import { juntar } from "@/lib/colaboradores-tela";
import { duracao, hhmm, type BatidaDia, type LinhaEspelho, type RegraInconsistencia } from "@/lib/ponto-relatorio-core";
import { acoesDaBatida, DIAS_SEMANA, dm, lugaresDoDia, normaisDoDia, situacaoDaLinha, somarDia, type AcaoBatida, type LugarBatida } from "@/lib/ponto-tela";
import { desconsiderarBatida, deslocarBatida, incluirBatida, justificar, moverBatidaDia } from "./actions";

export type TipoJustOpcao = { id: string; nome: string; efeito: "dia" | "horas" | "ajuste"; tira_premio: boolean };
type Quem = { id: string; nome: string };

export const GRADE_DIA = {
  pessoa: "@[880px]:grid-cols-[158px_minmax(0,1.7fr)_74px_104px_72px_minmax(0,1fr)_44px]",
  pessoaNoturno: "@[880px]:grid-cols-[158px_minmax(0,1.7fr)_74px_104px_72px_84px_minmax(0,1fr)_44px]",
  dia: "@[880px]:grid-cols-[minmax(0,1.1fr)_minmax(0,1.5fr)_74px_104px_72px_minmax(0,1fr)_44px]",
  diaNoturno: "@[880px]:grid-cols-[minmax(0,1.1fr)_minmax(0,1.5fr)_74px_104px_72px_84px_minmax(0,1fr)_44px]",
};
export const NUM = "text-right font-numero text-[15px] font-semibold";

export function CabecalhoDias({ grade, primeira, noturno }: { grade: string; primeira: string; noturno: boolean }) {
  return (
    <div aria-hidden className={`rotulo hidden items-end gap-3.5 px-4 pb-2 pt-3 @[880px]:grid ${grade}`}>
      <span>{primeira}</span><span className="pl-1.5">Batidas</span><span className="text-right">Normais</span><span className="text-right">Falta e atraso</span><span className="text-right">Extra</span>
      {noturno && <span className="text-right" title="Horas trabalhadas das 22h às 5h (hora de relógio)">Noturno</span>}
      <span>Situação</span><span />
    </div>
  );
}

export function LinhaDia({ l, quem, primeira, grade, noturno, regras, tipos, fechado }: {
  l: LinhaEspelho;
  quem: Quem;
  /** A primeira célula: o dia (página da pessoa) ou a pessoa (Ponto do dia). */
  primeira: React.ReactNode;
  grade: string;
  noturno: boolean;
  regras: RegraInconsistencia[];
  tipos: TipoJustOpcao[];
  fechado: boolean;
}) {
  const [janela, setJanela] = useState<"batida" | "dia" | null>(null);
  const [escolhida, setEscolhida] = useState<{ b: BatidaDia; tipo: LugarBatida["tipo"] } | null>(null);
  const s = situacaoDaLinha(l, regras);
  const normais = normaisDoDia(l);
  const nomeDia = `${DIAS_SEMANA[l.dow]}, ${dm(l.dia)}`;
  const numeros = [normais ? `${duracao(normais)} normais` : "", l.faltaMin ? `falta e atraso ${duracao(l.faltaMin)}` : "", l.extraMin ? `extra ${duracao(l.extraMin)}` : "", l.noturnoMin ? `noturno ${duracao(l.noturnoMin)}` : ""].filter(Boolean).join(", ");

  return (
    <li className={`grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3.5 gap-y-1 border-t border-borda px-4 py-2 @[880px]:min-h-[60px] @[880px]:py-1.5 ${grade}`}>
      <div className="min-w-0">{primeira}</div>
      <div className="order-3 col-span-2 min-w-0 @[880px]:order-none @[880px]:col-span-1">
        <div className="-ml-1.5 flex flex-wrap items-center">
          {lugaresDoDia(l).map((x, i) => x.batida
            ? <Batida key={x.batida.id ?? i} b={x.batida} atraso={i === 0 && l.atrasoMin > 0} aoClicar={fechado || !x.batida.id ? undefined : () => setEscolhida({ b: x.batida as BatidaDia, tipo: x.tipo })} />
            : fechado
              ? <span key={i} className="px-1.5 text-[15px] text-urgente-texto">sem {x.tipo}</span>
              : <button key={i} type="button" onClick={() => setJanela("batida")} className="mx-1 inline-flex min-h-11 items-center whitespace-nowrap rounded-controle border border-dashed border-urgente-texto px-2.5 text-[13.5px] font-semibold text-urgente-texto hover:bg-superficie-suave">+ {x.tipo}</button>)}
          {l.ignoradas.map((b) => <Batida key={b.id} b={b} ignorada aoClicar={fechado ? undefined : () => setEscolhida({ b, tipo: "entrada" })} />)}
        </div>
        {numeros && <p className="text-[13.5px] text-texto-suave @[880px]:hidden">{numeros}</p>}
      </div>
      <span className={`hidden @[880px]:block ${NUM} text-texto`}>{normais ? duracao(normais) : ""}</span>
      <span className={`hidden @[880px]:block ${NUM} text-urgente-texto`}>{l.faltaMin ? duracao(l.faltaMin) : ""}</span>
      <span className={`hidden @[880px]:block ${NUM} text-texto`}>{l.extraMin ? duracao(l.extraMin) : ""}</span>
      {noturno && <span className={`hidden @[880px]:block ${NUM} text-texto`}>{l.noturnoMin ? duracao(l.noturnoMin) : ""}</span>}
      <div className="order-4 col-span-2 min-w-0 text-[13.5px] empty:hidden @[880px]:order-none @[880px]:col-span-1 @[880px]:empty:block">
        {s.alerta && <Etiqueta tom="urgente" className="mr-1.5">{s.alerta}</Etiqueta>}
        {s.texto && <span className={s.justificado ? "text-info-texto" : "text-texto-suave"}>{s.texto}</span>}
      </div>
      {fechado
        ? <span className="order-2 text-right text-[13.5px] text-texto-suave @[880px]:order-none"><Icone nome="cadeado" tamanho={18} titulo="Mês fechado" /></span>
        : <button type="button" aria-label={`Ajustar ${nomeDia}, ${quem.nome}`} title="Incluir batida ou justificar" onClick={() => setJanela("batida")} className="btn-icone order-2 @[880px]:order-none"><Icone nome="editar" tamanho={18} /></button>}

      {janela && <JanelaDia l={l} quem={quem} nomeDia={nomeDia} tipos={tipos} modo={janela} trocar={setJanela} onFechar={() => setJanela(null)} />}
      {escolhida && <JanelaBatida l={l} quem={quem} nomeDia={nomeDia} {...escolhida} onFechar={() => setEscolhida(null)} />}
    </li>
  );
}

function Batida({ b, atraso, ignorada, aoClicar }: { b: BatidaDia; atraso?: boolean; ignorada?: boolean; aoClicar?: () => void }) {
  const manual = b.origem === "manual";
  const cls = `inline-flex min-h-11 min-w-11 items-center justify-center rounded-controle px-1.5 font-numero text-[15px] font-semibold ${ignorada ? "text-texto-suave line-through" : atraso ? "text-urgente-texto" : "text-texto"}`;
  const texto = <>{hhmm(b.min)}{manual ? "*" : ""}</>;
  const dica = ignorada ? "Desconsiderada" : manual ? "Incluída à mão" : undefined;
  return aoClicar
    ? <button type="button" onClick={aoClicar} title={dica ?? "Corrigir esta batida"} className={`${cls} hover:bg-superficie-suave`}>{texto}</button>
    : <span title={dica} className={cls}>{texto}</span>;
}

// ---------- Corrigir uma batida ----------
function JanelaBatida({ l, quem, nomeDia, b, tipo, onFechar }: { l: LinhaEspelho; quem: Quem; nomeDia: string; b: BatidaDia; tipo: LugarBatida["tipo"]; onFechar: () => void }) {
  const id = b.id as string;
  const fazer: Record<AcaoBatida, () => ReturnType<typeof desconsiderarBatida>> = {
    ignorar: () => desconsiderarBatida(id, true), considerar: () => desconsiderarBatida(id, false),
    avancar: () => deslocarBatida(id, 1), voltar: () => deslocarBatida(id, -1),
    ontem: () => moverBatidaDia(id, -1), amanha: () => moverBatidaDia(id, 1),
  };
  return (
    <QuadroJanela titulo={`Batida das ${hhmm(b.min)}`} onFechar={onFechar} fundoFecha camada="z-[60]">
      <p className="mb-3 text-[15px] text-texto-suave">{quem.nome}, {nomeDia.toLowerCase()}. {b.ignorada ? "Está desconsiderada." : `Conta como ${tipo}.`}{b.origem === "manual" ? " Foi incluída à mão." : ""}</p>
      <div className="grid gap-2">
        {acoesDaBatida(b, tipo, somarDia(l.dia, -1), somarDia(l.dia, 1)).map((a) => (
          <BotaoAcao key={a.acao} aoClicar={async () => { if (await gravar(fazer[a.acao])) onFechar(); }} className="min-h-[60px] w-full rounded-controle border border-borda-forte px-4 py-2 text-left hover:bg-superficie-suave">
            <span className="block"><span className="block text-[15px] font-semibold text-texto">{a.nome}</span><span className="block text-[13.5px] font-normal text-texto-suave">{a.dica}</span></span>
          </BotaoAcao>
        ))}
      </div>
      <p className="mt-3 text-[13.5px] text-texto-suave">A batida do relógio nunca é apagada, e fica anotado quem mexeu.</p>
    </QuadroJanela>
  );
}

// ---------- Incluir batida ou justificar o dia ----------
function JanelaDia({ l, quem, nomeDia, tipos, modo, trocar, onFechar }: { l: LinhaEspelho; quem: Quem; nomeDia: string; tipos: TipoJustOpcao[]; modo: "batida" | "dia"; trocar: (m: "batida" | "dia") => void; onFechar: () => void }) {
  const [tipoId, setTipoId] = useState("");
  const tipo = tipos.find((t) => t.id === tipoId);
  const bateu = l.batidas.length ? `bateu ${juntar(l.batidas.map(hhmm))}` : "não bateu";
  return (
    <JanelaForm titulo={nomeDia} sobre={`${quem.nome}, ${bateu}${l.horario ? `. Horário: ${l.horario.replace(" ", " e ")}` : ""}`} salvar={modo === "batida" ? "Incluir" : "Justificar"} onFechar={onFechar}
      topo={
        <Filtros rotulo="O que fazer">
          <Filtro ativo={modo === "batida"} aoClicar={() => trocar("batida")}>Incluir batida</Filtro>
          <Filtro ativo={modo === "dia"} aoClicar={() => trocar("dia")}>Justificar o dia</Filtro>
        </Filtros>
      }
      acao={async (fd) => {
        const r = modo === "batida"
          ? await incluirBatida(quem.id, l.dia, String(fd.get("hora") ?? ""), String(fd.get("obs") ?? ""))
          : await justificar(fd);
        return r.ok ? { ok: true } : { ok: false, mensagem: r.erro };
      }}>
      {modo === "batida" ? (
        <div key="batida" className="grid gap-4">
          <Campo rotulo="Hora"><input type="time" name="hora" required autoFocus className="campo w-40" /></Campo>
          <Campo rotulo="Por quê"><input name="obs" maxLength={200} placeholder="Ex.: esqueceu de bater a saída" className="campo w-full" /></Campo>
          <p className="text-[13.5px] text-texto-suave">Saída depois da meia-noite: escreva a hora (00:40). Ela conta neste dia.</p>
        </div>
      ) : (
        <div key="dia" className="grid gap-4 sm:grid-cols-2">
          <input type="hidden" name="colaborador_id" value={quem.id} />
          <Campo rotulo="Tipo" className="sm:col-span-2">
            <select name="tipo_id" required value={tipoId} onChange={(e) => setTipoId(e.target.value)} className="campo w-full">
              <option value="">Escolha o tipo</option>
              {tipos.map((t) => <option key={t.id} value={t.id}>{t.nome}{t.tira_premio ? " (tira o prêmio)" : ""}</option>)}
            </select>
          </Campo>
          {tipo && tipo.efeito !== "dia" && (
            <Campo rotulo={tipo.efeito === "horas" ? "Quanto abona" : "Quanto soma ou tira"} dica={tipo.efeito === "horas" ? "Horas e minutos, como 01:30." : "Horas e minutos: 01:30 soma, -00:30 tira."} className="sm:col-span-2">
              <input name="minutos" required placeholder={tipo.efeito === "horas" ? "01:30" : "-00:30"} className="campo w-40" />
            </Campo>
          )}
          <Campo rotulo="De"><input type="date" name="inicio" required defaultValue={l.dia} className="campo w-full" /></Campo>
          <Campo rotulo="Até"><input type="date" name="fim" required defaultValue={l.dia} className="campo w-full" /></Campo>
          <Campo rotulo="Motivo (opcional)" className="sm:col-span-2"><input name="motivo" maxLength={200} className="campo w-full" /></Campo>
          <Campo rotulo="Foto ou PDF (opcional)" className="sm:col-span-2"><input type="file" name="arquivo" accept="image/*,application/pdf" className="campo w-full py-2" /></Campo>
        </div>
      )}
    </JanelaForm>
  );
}
