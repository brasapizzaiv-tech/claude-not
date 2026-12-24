"use client";

import { Icone } from "@/components/icone";
import { confirmar } from "@/components/dialogo";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { dataBR } from "@/lib/format";
import { rotuloMesa } from "@/lib/montar-salao";
import {
  apagarReserva,
  bloquearData,
  criarReserva,
  definirStatus,
  liberarBloqueio,
  marcarChegou,
  salvarLimites,
  salvarMensagens,
  salvarReserva,
  type DadosReserva,
} from "./actions";

export type Reserva = {
  id: string;
  nome: string;
  telefone: string;
  data: string;
  turno: string;
  chegada: string | null;
  pessoas: number;
  adultos: number | null;
  criancas: number;
  lugar: string | null;
  mesa: string | null;
  ocasiao: string | null;
  nascimento: string | null;
  observacao: string | null;
  status: string;
  origem: string;
  canal?: string | null;
  chegou_em: string | null;
  criado_em?: string | null;
};
export type Bloqueio = {
  id: string;
  data: string;
  turno: string;
  motivo: string | null;
};
export type Limite = {
  turno: string;
  max_reservas: number;
  max_pessoas: number;
  grupo_grande: number;
};

const TURNOS = ["Almoço", "Rodízio"];
const CHEGADAS: Record<string, string[]> = {
  "Almoço": ["11h15", "11h30", "11h45"],
  "Rodízio": ["19h00", "19h15", "19h30", "19h45"],
};
const LUGARES = ["Tanto faz", "Salão", "Deck"];
const OCASIOES = ["Só uma reserva", "Aniversário", "Outra data especial"];
const SEMANA = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];

const campo =
  "campo";
const rotulo = "mb-1 block text-xs text-texto-suave";
const cartao = "rounded-cartao border border-borda p-4 ";
const btn =
  "rounded-controle border border-borda-forte px-3 py-1.5 text-xs font-medium text-texto-suave hover:bg-superficie-suave dark:border-borda-forte  ";

function addDias(iso: string, n: number) {
  const [a, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(a, m - 1, d + n)).toISOString().slice(0, 10);
}
function diaSemana(iso: string) {
  const [a, m, d] = iso.split("-").map(Number);
  return SEMANA[new Date(Date.UTC(a, m - 1, d)).getUTCDay()];
}
// Telefone no formato do WhatsApp: só dígitos, com o 55 na frente.
// Por onde a pessoa chegou ao site, quando deu pra saber (migration 0326).
function canalTexto(canal?: string | null) {
  if (!canal) return "";
  if (canal === "anuncio_meta") return " pelo anúncio do Instagram";
  if (canal === "anuncio_google") return " pelo anúncio do Google";
  if (canal === "instagram_facebook") return " por link do Instagram/Facebook";
  return ` por ${canal}`;
}
// "há 5 min", "há 3 h", "ontem", "em 28/11" — quando a reserva chegou.
function haQuanto(iso: string) {
  const min = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  if (min < 60) return `há ${min} min`;
  if (min < 24 * 60) return `há ${Math.round(min / 60)} h`;
  if (min < 48 * 60) return "ontem";
  return `em ${new Date(iso).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit" })}`;
}
function foneWhats(t: string) {
  const n = (t || "").replace(/\D/g, "");
  return n.startsWith("55") ? n : "55" + n;
}
// Cada mensagem pode ter um texto por turno (sugestão da Luana, 25/11/2026: a
// confirmação do almoço saía com os horários do rodízio). Chave
// "msg_confirmacao__almoco"; sem texto próprio do turno, vale o geral.
const TIPOS_MSG = [
  ["confirmacao", "Confirmação"],
  ["aguardando", "Aguardando mesa"],
  ["sem_mesa", "Sem mesa"],
] as const;
function slugTurno(turno: string) {
  return turno.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^a-z0-9]+/g, "_");
}
function modeloDoTurno(mensagens: Record<string, string>, tipo: string, turno: string) {
  return mensagens[`msg_${tipo}__${slugTurno(turno)}`] || mensagens[`msg_${tipo}`] || "";
}
function montarMsg(modelo: string, r: Reserva) {
  return (modelo || "")
    .replaceAll("{nome}", r.nome)
    .replaceAll("{data}", dataBR(r.data))
    .replaceAll("{turno}", r.turno)
    .replaceAll("{pessoas}", String(r.pessoas));
}

export function AgendaReservas({
  dia,
  hoje,
  reservas,
  pendentes,
  proximas,
  bloqueios,
  limites,
  mensagens,
  abreNoCelular,
}: {
  dia: string;
  hoje: string;
  reservas: Reserva[];
  pendentes: Reserva[];
  proximas: { data: string; turno: string; pessoas: number }[];
  bloqueios: Bloqueio[];
  limites: Limite[];
  mensagens: Record<string, string>;
  /** A tela do celular (/reservas/hoje) tem permissão própria, a de Recepção. */
  abreNoCelular: boolean;
}) {
  const router = useRouter();
  const [proc, start] = useTransition();
  const [editando, setEditando] = useState<string | null>(null);

  const lim = useMemo(() => {
    const m: Record<string, Limite> = {};
    for (const t of TURNOS)
      m[t] = limites.find((l) => l.turno === t) ?? {
        turno: t,
        max_reservas: 30,
        max_pessoas: 120,
        grupo_grande: 12,
      };
    return m;
  }, [limites]);

  const ativas = reservas.filter((r) => r.status !== "cancelada");
  const pessoasDia = ativas.reduce((s, r) => s + r.pessoas, 0);
  const aguardando = ativas.filter((r) => r.status === "aguardando").length;

  function irPara(d: string) {
    router.push(`/reservas?dia=${d}`);
  }
  function acao(fn: () => Promise<unknown>) {
    start(async () => {
      await fn();
      router.refresh();
    });
  }

  // Cartão da reserva ou, se estiver editando, o formulário (vale pra lista do
  // dia e pra "Esperando resposta").
  const linha = (r: Reserva, comDia = false) =>
    editando === r.id ? (
      <FormReserva
        key={r.id}
        inicial={r}
        proc={proc}
        aoSalvar={(d) =>
          acao(async () => {
            await salvarReserva(r.id, d);
            setEditando(null);
          })
        }
        aoCancelar={() => setEditando(null)}
      />
    ) : (
      <CartaoReserva
        key={r.id}
        r={r}
        proc={proc}
        mensagens={mensagens}
        aoEditar={() => setEditando(r.id)}
        acao={acao}
        comDia={comDia}
        irParaDia={comDia ? () => irPara(r.data) : undefined}
      />
    );

  return (
    <div className="pagina">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="titulo-pagina">Reservas</h1>
        <div className="flex flex-wrap gap-2">
          <Link href={`/reservas/salao?dia=${dia}`} className="btn-principal min-h-11 px-4 text-sm">
            <Icone nome="mapa" tamanho={15} className="mr-1.5" /> Montar o salão
          </Link>
          {abreNoCelular && (
            <a href="/reservas/hoje" className="btn-secundario min-h-11 px-4 text-sm">
              <Icone nome="celular" tamanho={15} className="mr-1.5" /> Ver no celular
            </a>
          )}
        </div>
      </div>
      <p className="mt-1 text-texto-suave">
        As reservas do site caem aqui. Confirme, remarque, feche datas e lance a
        reserva de quem ligar.
      </p>

      {/* Esperando resposta: as reservas novas de qualquer dia, logo em cima
          (02/12/2026 — antes era preciso procurar o dia que a pessoa escolheu). */}
      {pendentes.length > 0 && (
        <section className="cartao mt-4 p-5" aria-label="Reservas esperando resposta">
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <h2 className="text-base font-semibold text-texto">Esperando resposta</h2>
            <span className="pilula pilula-urgente">{pendentes.length}</span>
            <span className="text-sm text-texto-suave">
              Reservas novas de qualquer dia. Confirme ou responda pelo WhatsApp.
            </span>
          </div>
          <div className="grid gap-3 xl:grid-cols-2">{pendentes.map((r) => linha(r, true))}</div>
        </section>
      )}

      {/* Navegação do dia */}
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <button onClick={() => irPara(addDias(dia, -1))} className={btn}>
          ← dia anterior
        </button>
        <input
          type="date"
          value={dia}
          onChange={(e) => e.target.value && irPara(e.target.value)}
          className={campo}
        />
        <button onClick={() => irPara(addDias(dia, 1))} className={btn}>
          próximo dia →
        </button>
        {dia !== hoje && (
          <button onClick={() => irPara(hoje)} className={btn}>
            hoje
          </button>
        )}
        <span className="ml-auto text-sm text-texto-suave">
          {diaSemana(dia)}, {dataBR(dia)} ·{" "}
          <b className="text-texto">{ativas.length}</b> reservas ·{" "}
          <b className="text-texto">{pessoasDia}</b> pessoas
          {aguardando > 0 && (
            <span className="ml-1 font-semibold text-aviso-texto">
              · {aguardando} aguardando
            </span>
          )}
        </span>
      </div>

      <div className="mt-5 grid gap-5 lg:grid-cols-[1.5fr_1fr] lg:items-start">
        <div className="space-y-5">
          {/* Lotação do dia */}
          <div className={cartao}>
            <h2 className="mb-3 text-sm font-semibold text-texto">
              Como está o dia
            </h2>
            <div className="grid gap-4 sm:grid-cols-2">
              {TURNOS.map((t) => {
                const doTurno = ativas.filter((r) => r.turno === t);
                const pes = doTurno.reduce((s, r) => s + r.pessoas, 0);
                const pct = Math.min(
                  100,
                  Math.round((pes * 100) / (lim[t].max_pessoas || 1)),
                );
                const cor =
                  pct >= 95 ? "bg-red-500" : pct >= 70 ? "bg-amber-500" : "bg-green-500";
                return (
                  <div key={t}>
                    <div className="flex justify-between text-xs text-texto-suave">
                      <span className="font-medium text-texto-suave">{t}</span>
                      <span>
                        {pes} de {lim[t].max_pessoas} lugares · {doTurno.length}/
                        {lim[t].max_reservas} reservas
                      </span>
                    </div>
                    <div className="mt-1 h-2.5 overflow-hidden rounded-full bg-superficie-suave">
                      <div className={`h-full ${cor}`} style={{ width: `${pct}%` }} />
                    </div>
                    <p className="mt-1 text-mini text-texto-fraco">
                      {pct >= 100
                        ? "Lotado — o site não aceita mais reservas neste turno."
                        : `Restam ${lim[t].max_pessoas - pes} lugares.`}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Reservas do dia */}
          {reservas.length === 0 ? (
            <div className="rounded-cartao bg-painel-cartao p-10 text-center text-texto-suave">
              Nenhuma reserva para este dia.
            </div>
          ) : (
            <div className="space-y-3">
              {reservas.map((r) => linha(r))}
            </div>
          )}
        </div>

        {/* Coluna da direita */}
        <div className="space-y-5">
          <NovaReserva dia={dia} proc={proc} acao={acao} />
          <Bloqueios
            dia={dia}
            bloqueios={bloqueios}
            proc={proc}
            acao={acao}
            irPara={irPara}
          />
          <ProximosDias hoje={hoje} proximas={proximas} lim={lim} irPara={irPara} />
          <Ajustes lim={lim} mensagens={mensagens} proc={proc} acao={acao} />
        </div>
      </div>
    </div>
  );
}

/* ---------------- cartão de uma reserva ---------------- */
function CartaoReserva({
  r,
  proc,
  mensagens,
  aoEditar,
  acao,
  comDia = false,
  irParaDia,
}: {
  r: Reserva;
  proc: boolean;
  mensagens: Record<string, string>;
  aoEditar: () => void;
  acao: (fn: () => Promise<unknown>) => void;
  comDia?: boolean;
  irParaDia?: () => void;
}) {
  const borda =
    r.status === "confirmada"
      ? "border-l-4 border-l-green-500"
      : r.status === "cancelada"
        ? "border-l-4 border-l-red-400 opacity-60"
        : r.status === "aguardando"
          ? "border-l-4 border-l-amber-500 bg-amber-50/40 dark:bg-amber-950/20"
          : "border-l-4 border-l-orange-500";
  const tag =
    "rounded-full border border-borda px-2 py-0.5 text-mini text-texto-suave dark:border-borda-forte";
  const zap = (chave: string) =>
    `https://web.whatsapp.com/send?phone=${foneWhats(r.telefone)}&text=${encodeURIComponent(
      montarMsg(modeloDoTurno(mensagens, chave, r.turno), r),
    )}`;

  return (
    <div className={`${cartao}  ${borda}`}>
      {comDia && (
        <p className="mb-1.5 text-sm font-semibold text-texto-marca">
          {diaSemana(r.data)}, {dataBR(r.data)}
          {r.criado_em && (
            <span className="ml-2 font-normal text-texto-fraco" suppressHydrationWarning>pedida {haQuanto(r.criado_em)}</span>
          )}
        </p>
      )}
      <div className="flex flex-wrap items-baseline gap-2">
        <span className="text-base font-semibold text-texto">
          {r.nome}
        </span>
        <span className={tag}>
          {r.turno}
          {r.chegada ? ` · ${r.chegada}` : ""}
        </span>
        <span className={tag}>
          {r.pessoas} {r.pessoas === 1 ? "pessoa" : "pessoas"}
        </span>
        {r.criancas > 0 && (
          <span className="rounded-full border border-amber-300 px-2 py-0.5 text-mini text-aviso-texto">
            {r.criancas} cadeirão
          </span>
        )}
        {r.ocasiao && r.ocasiao !== "Só uma reserva" && (
          <span className={tag}>{r.ocasiao}</span>
        )}
        {r.status === "aguardando" && (
          <span className="rounded-full border border-amber-400 px-2 py-0.5 text-mini font-medium text-aviso-texto">
            aguardando mesa
          </span>
        )}
        {r.status === "confirmada" && (
          <span className="rounded-full border border-green-400 px-2 py-0.5 text-mini font-medium text-ok-texto">
            confirmada
          </span>
        )}
        {r.status === "cancelada" && (
          <span className="rounded-full border border-red-300 px-2 py-0.5 text-mini text-urgente-texto">
            cancelada
          </span>
        )}
        {r.chegou_em && (
          <span className="rounded-full border border-green-400 px-2 py-0.5 text-mini font-medium text-ok-texto">
            chegou
          </span>
        )}
        {r.mesa && (
          <span className="rounded-full border border-orange-400 px-2 py-0.5 text-mini font-medium text-orange-600">
            {rotuloMesa(r.mesa).toLowerCase()}
          </span>
        )}
      </div>

      <p className="mt-1.5 text-xs text-texto-suave">
        {r.adultos ?? r.pessoas} adultos
        {r.criancas ? ` e ${r.criancas} crianças` : ""} · {r.telefone} ·{" "}
        {r.lugar ?? "Tanto faz"} ·{" "}
        {r.origem === "site" ? `veio do site${canalTexto(r.canal)}` : "contato direto"}
        {r.nascimento ? ` · nasc. ${dataBR(r.nascimento)}` : ""}
      </p>
      {r.observacao && (
        <p className="mt-1.5 text-sm text-texto-suave">{r.observacao}</p>
      )}

      <div className="mt-3 flex flex-wrap gap-2">
        {r.status !== "confirmada" && (
          <button
            disabled={proc}
            onClick={() => acao(() => definirStatus(r.id, "confirmada"))}
            className="rounded-controle bg-texto px-3 py-1.5 text-xs font-medium text-fundo hover:opacity-90 disabled:opacity-60"
          >
            Confirmar
          </button>
        )}
        <button
          disabled={proc}
          onClick={() => acao(() => marcarChegou(r.id, !r.chegou_em))}
          className={btn}
        >
          {r.chegou_em ? "Desmarcar chegada" : "Chegou"}
        </button>
        <button onClick={aoEditar} className={btn}>
          Editar
        </button>
        {irParaDia && (
          <button onClick={irParaDia} className={btn}>
            Ver o dia
          </button>
        )}
        <a href={zap("confirmacao")} target="_blank" rel="noopener" className={btn}>
          <Icone nome="zap" tamanho={14} className="mr-1" /> Confirmar
        </a>
        {r.status === "aguardando" && (
          <a href={zap("aguardando")} target="_blank" rel="noopener" className={btn}>
            <Icone nome="zap" tamanho={14} className="mr-1" /> Aguardar
          </a>
        )}
        <a href={zap("sem_mesa")} target="_blank" rel="noopener" className={btn}>
          <Icone nome="zap" tamanho={14} className="mr-1" /> Sem mesa
        </a>
        {r.status !== "cancelada" && (
          <button
            disabled={proc}
            onClick={async () => {
              if (!(await confirmar("Cancelar esta reserva?", { perigo: true, okTexto: "Cancelar a reserva" }))) return;
              acao(() => definirStatus(r.id, "cancelada"));
            }}
            className={btn}
          >
            Cancelar
          </button>
        )}
        <button
          disabled={proc}
          onClick={async () => {
            if (await confirmar(`Apagar de vez a reserva de ${r.nome}?`))
              acao(() => apagarReserva(r.id));
          }}
          className="rounded-controle px-3 py-1.5 text-xs text-texto-fraco hover:text-urgente-texto"
        >
          Apagar
        </button>
      </div>
    </div>
  );
}

/* ---------------- formulário de edição ---------------- */
function FormReserva({
  inicial,
  proc,
  aoSalvar,
  aoCancelar,
}: {
  inicial: Reserva;
  proc: boolean;
  aoSalvar: (d: DadosReserva) => void;
  aoCancelar: () => void;
}) {
  const [d, setD] = useState({
    nome: inicial.nome,
    telefone: inicial.telefone,
    data: inicial.data,
    turno: inicial.turno,
    chegada: inicial.chegada ?? "",
    adultos: String(inicial.adultos ?? inicial.pessoas),
    criancas: String(inicial.criancas ?? 0),
    lugar: inicial.lugar ?? "Tanto faz",
    mesa: inicial.mesa ?? "",
    ocasiao: inicial.ocasiao ?? "Só uma reserva",
    observacao: inicial.observacao ?? "",
    status: inicial.status,
  });
  const set = (k: string, v: string) => setD((s) => ({ ...s, [k]: v }));

  return (
    <div className={`${cartao} border-orange-300 dark:border-orange-800`}>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <label className={rotulo}>Nome</label>
          <input value={d.nome} onChange={(e) => set("nome", e.target.value)} className={`${campo} w-full`} />
        </div>
        <div>
          <label className={rotulo}>Telefone</label>
          <input type="tel" inputMode="tel" value={d.telefone} onChange={(e) => set("telefone", e.target.value)} className={`${campo} w-full`} />
        </div>
        <div>
          <label className={rotulo}>Dia</label>
          <input type="date" value={d.data} onChange={(e) => set("data", e.target.value)} className={`${campo} w-full`} />
        </div>
        <div>
          <label className={rotulo}>Turno</label>
          <select
            value={d.turno}
            onChange={(e) => {
              set("turno", e.target.value);
              set("chegada", CHEGADAS[e.target.value]?.[0] ?? "");
            }}
            className={`${campo} w-full`}
          >
            {TURNOS.map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
        </div>
        <div>
          <label className={rotulo}>Chegada</label>
          <select value={d.chegada} onChange={(e) => set("chegada", e.target.value)} className={`${campo} w-full`}>
            <option value="">—</option>
            {(CHEGADAS[d.turno] ?? []).map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </div>
        <div>
          <label className={rotulo}>Adultos</label>
          <input type="number" min="0" value={d.adultos} onChange={(e) => set("adultos", e.target.value)} className={`${campo} w-full`} />
        </div>
        <div>
          <label className={rotulo}>Crianças</label>
          <input type="number" min="0" value={d.criancas} onChange={(e) => set("criancas", e.target.value)} className={`${campo} w-full`} />
        </div>
        <div>
          <label className={rotulo}>Onde</label>
          <select value={d.lugar} onChange={(e) => set("lugar", e.target.value)} className={`${campo} w-full`}>
            {LUGARES.map((l) => (
              <option key={l}>{l}</option>
            ))}
          </select>
        </div>
        <div>
          <label className={rotulo}>Mesa</label>
          <input value={d.mesa} onChange={(e) => set("mesa", e.target.value)} placeholder="ex.: 12" className={`${campo} w-full`} />
        </div>
        <div>
          <label className={rotulo}>Ocasião</label>
          <select value={d.ocasiao} onChange={(e) => set("ocasiao", e.target.value)} className={`${campo} w-full`}>
            {OCASIOES.map((o) => (
              <option key={o}>{o}</option>
            ))}
          </select>
        </div>
        <div>
          <label className={rotulo}>Situação</label>
          <select value={d.status} onChange={(e) => set("status", e.target.value)} className={`${campo} w-full`}>
            {["nova", "aguardando", "confirmada", "cancelada"].map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </div>
        <div className="sm:col-span-2">
          <label className={rotulo}>Observação</label>
          <textarea value={d.observacao} onChange={(e) => set("observacao", e.target.value)} rows={2} className={`${campo} w-full`} />
        </div>
      </div>
      <div className="mt-3 flex gap-2">
        <button
          disabled={proc}
          onClick={() =>
            aoSalvar({
              nome: d.nome,
              telefone: d.telefone,
              data: d.data,
              turno: d.turno,
              chegada: d.chegada || null,
              adultos: Number(d.adultos) || 0,
              criancas: Number(d.criancas) || 0,
              lugar: d.lugar,
              mesa: d.mesa || null,
              ocasiao: d.ocasiao,
              observacao: d.observacao || null,
              status: d.status,
            })
          }
          className="btn-principal min-h-11 px-4 text-sm"
        >
          Salvar alterações
        </button>
        <button onClick={aoCancelar} className={btn}>
          Cancelar edição
        </button>
      </div>
    </div>
  );
}

/* ---------------- nova reserva (quem ligou) ---------------- */
function NovaReserva({
  dia,
  proc,
  acao,
}: {
  dia: string;
  proc: boolean;
  acao: (fn: () => Promise<unknown>) => void;
}) {
  const vazio = {
    nome: "",
    telefone: "",
    data: dia,
    turno: "Almoço",
    chegada: "11h15",
    adultos: "2",
    criancas: "0",
    lugar: "Tanto faz",
    ocasiao: "Só uma reserva",
    observacao: "",
  };
  const [d, setD] = useState(vazio);
  const [msg, setMsg] = useState<string | null>(null);
  const set = (k: string, v: string) => setD((s) => ({ ...s, [k]: v }));

  return (
    <div className={cartao}>
      <h2 className="mb-3 text-sm font-semibold text-texto">
        Lançar reserva (quem ligou)
      </h2>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <label className={rotulo}>Nome</label>
          <input value={d.nome} onChange={(e) => set("nome", e.target.value)} className={`${campo} w-full`} />
        </div>
        <div className="sm:col-span-2">
          <label className={rotulo}>Telefone</label>
          <input aria-label="Telefone (51) 90000-0000" type="tel" inputMode="tel" value={d.telefone} onChange={(e) => set("telefone", e.target.value)} placeholder="(51) 90000-0000" className={`${campo} w-full`} />
        </div>
        <div>
          <label className={rotulo}>Dia</label>
          <input type="date" value={d.data} onChange={(e) => set("data", e.target.value)} className={`${campo} w-full`} />
        </div>
        <div>
          <label className={rotulo}>Turno</label>
          <select
            value={d.turno}
            onChange={(e) => {
              set("turno", e.target.value);
              set("chegada", CHEGADAS[e.target.value]?.[0] ?? "");
            }}
            className={`${campo} w-full`}
          >
            {TURNOS.map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
        </div>
        <div>
          <label className={rotulo}>Chegada</label>
          <select value={d.chegada} onChange={(e) => set("chegada", e.target.value)} className={`${campo} w-full`}>
            {(CHEGADAS[d.turno] ?? []).map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </div>
        <div>
          <label className={rotulo}>Onde</label>
          <select value={d.lugar} onChange={(e) => set("lugar", e.target.value)} className={`${campo} w-full`}>
            {LUGARES.map((l) => (
              <option key={l}>{l}</option>
            ))}
          </select>
        </div>
        <div>
          <label className={rotulo}>Adultos</label>
          <input type="number" min="0" value={d.adultos} onChange={(e) => set("adultos", e.target.value)} className={`${campo} w-full`} />
        </div>
        <div>
          <label className={rotulo}>Crianças</label>
          <input type="number" min="0" value={d.criancas} onChange={(e) => set("criancas", e.target.value)} className={`${campo} w-full`} />
        </div>
        <div className="sm:col-span-2">
          <label className={rotulo}>Ocasião</label>
          <select value={d.ocasiao} onChange={(e) => set("ocasiao", e.target.value)} className={`${campo} w-full`}>
            {OCASIOES.map((o) => (
              <option key={o}>{o}</option>
            ))}
          </select>
        </div>
        <div className="sm:col-span-2">
          <label className={rotulo}>Observação</label>
          <textarea value={d.observacao} onChange={(e) => set("observacao", e.target.value)} rows={2} className={`${campo} w-full`} />
        </div>
      </div>
      <button
        disabled={proc}
        onClick={() => {
          setMsg(null);
          acao(async () => {
            const r = await criarReserva({
              nome: d.nome,
              telefone: d.telefone,
              data: d.data,
              turno: d.turno,
              chegada: d.chegada,
              adultos: Number(d.adultos) || 0,
              criancas: Number(d.criancas) || 0,
              lugar: d.lugar,
              mesa: null,
              ocasiao: d.ocasiao,
              observacao: d.observacao,
            });
            setMsg(r.ok ? "✓ Reserva lançada." : (r.erro ?? "Não salvou."));
            if (r.ok) setD({ ...vazio, data: d.data });
          });
        }}
        className="mt-3 w-full btn-principal min-h-11 px-4 text-sm"
      >
        {proc ? "Salvando..." : "Salvar reserva"}
      </button>
      {msg && <p role="status" className="mt-2 text-xs text-texto-suave">{msg}</p>}
    </div>
  );
}

/* ---------------- datas fechadas ---------------- */
function Bloqueios({
  dia,
  bloqueios,
  proc,
  acao,
  irPara,
}: {
  dia: string;
  bloqueios: Bloqueio[];
  proc: boolean;
  acao: (fn: () => Promise<unknown>) => void;
  irPara: (d: string) => void;
}) {
  const [data, setData] = useState(dia);
  const [turno, setTurno] = useState("Dia todo");
  const [motivo, setMotivo] = useState("");

  return (
    <div className={cartao}>
      <h2 className="mb-1 text-sm font-semibold text-texto">
        Fechar datas
      </h2>
      <p className="mb-3 text-xs text-texto-suave">
        Data fechada some do site: quem tentar reservar recebe o aviso na hora.
      </p>
      <div className="flex flex-wrap gap-2">
        <input type="date" value={data} onChange={(e) => setData(e.target.value)} className={campo} />
        <select value={turno} onChange={(e) => setTurno(e.target.value)} className={campo}>
          {["Dia todo", ...TURNOS].map((t) => (
            <option key={t}>{t}</option>
          ))}
        </select>
        <input aria-label="Motivo (opcional)"
          value={motivo}
          onChange={(e) => setMotivo(e.target.value)}
          placeholder="Motivo (opcional)"
          className={`${campo} min-w-40 flex-1`}
        />
        <button
          disabled={proc}
          onClick={() =>
            acao(async () => {
              await bloquearData(data, turno, motivo);
              setMotivo("");
            })
          }
          className="rounded-controle bg-zinc-800 px-3 py-2 text-sm font-medium text-white hover:bg-zinc-900 disabled:opacity-60 dark:bg-zinc-700"
        >
          Fechar
        </button>
      </div>

      <div className="mt-3 space-y-2">
        {bloqueios.length === 0 ? (
          <p className="text-xs text-texto-fraco">Nenhuma data fechada.</p>
        ) : (
          bloqueios.map((b) => (
            <div
              key={b.id}
              className="flex items-center justify-between gap-2 rounded-controle border border-borda px-3 py-2 text-xs"
            >
              <button onClick={() => irPara(b.data)} className="text-left hover:text-orange-600">
                <b>{dataBR(b.data)}</b> · {b.turno}
                {b.motivo ? ` · ${b.motivo}` : ""}
              </button>
              <button
                disabled={proc}
                onClick={() => acao(() => liberarBloqueio(b.id))}
                className="btn-mini"
              >
                Liberar
              </button>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

/* ---------------- próximos dias ---------------- */
function ProximosDias({
  hoje,
  proximas,
  lim,
  irPara,
}: {
  hoje: string;
  proximas: { data: string; turno: string; pessoas: number }[];
  lim: Record<string, Limite>;
  irPara: (d: string) => void;
}) {
  const conta = useMemo(() => {
    const m: Record<string, Record<string, number>> = {};
    for (const r of proximas) {
      (m[r.data] ??= {})[r.turno] = (m[r.data]?.[r.turno] ?? 0) + r.pessoas;
    }
    return m;
  }, [proximas]);

  return (
    <div className={cartao}>
      <h2 className="mb-3 text-sm font-semibold text-texto">
        Próximos 15 dias
      </h2>
      <div className="space-y-2">
        {Array.from({ length: 16 }, (_, i) => addDias(hoje, i)).map((d) => {
          const c = conta[d] ?? {};
          const total = TURNOS.reduce((s, t) => s + (c[t] ?? 0), 0);
          return (
            <button
              key={d}
              onClick={() => irPara(d)}
              className="flex w-full items-center gap-3 rounded-controle px-2 py-1.5 text-left text-xs hover:bg-superficie-suave"
            >
              <span className="w-28 shrink-0 text-texto-suave">
                {diaSemana(d).slice(0, 3)}, {dataBR(d).slice(0, 5)}
              </span>
              <span className="flex flex-1 gap-2">
                {TURNOS.map((t) => {
                  const pes = c[t] ?? 0;
                  const pct = Math.min(
                    100,
                    Math.round((pes * 100) / (lim[t].max_pessoas || 1)),
                  );
                  const cor =
                    pct >= 95 ? "bg-red-500" : pct >= 70 ? "bg-amber-500" : "bg-green-500";
                  return (
                    <span key={t} className="flex-1">
                      <span className="block h-1.5 overflow-hidden rounded-full bg-superficie-suave">
                        <span className={`block h-full ${cor}`} style={{ width: `${pct}%` }} />
                      </span>
                    </span>
                  );
                })}
              </span>
              <span className="w-20 shrink-0 text-right text-texto-fraco">
                {total ? `${total} pessoas` : "—"}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

/* ---------------- lotação e mensagens ---------------- */
function Ajustes({
  lim,
  mensagens,
  proc,
  acao,
}: {
  lim: Record<string, Limite>;
  mensagens: Record<string, string>;
  proc: boolean;
  acao: (fn: () => Promise<unknown>) => void;
}) {
  const [l, setL] = useState(lim);
  const [m, setM] = useState<Record<string, string>>(() => {
    const ini: Record<string, string> = {};
    for (const [tipo] of TIPOS_MSG)
      for (const t of TURNOS) ini[`msg_${tipo}__${slugTurno(t)}`] = modeloDoTurno(mensagens, tipo, t);
    return ini;
  });
  const [msg, setMsg] = useState<string | null>(null);
  const setLim = (t: string, k: keyof Limite, v: string) =>
    setL((s) => ({ ...s, [t]: { ...s[t], [k]: Number(v) || 0 } }));

  return (
    <details className={cartao}>
      <summary className="cursor-pointer text-sm font-semibold text-texto">
        Ajustes: lotação e mensagens
      </summary>

      <div className="mt-3 space-y-4">
        {TURNOS.map((t) => (
          <div key={t}>
            <h3 className="mb-1 text-xs font-medium text-texto-suave">{t}</h3>
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className={rotulo}>Máx. reservas</label>
                <input type="number" min="1" value={l[t].max_reservas} onChange={(e) => setLim(t, "max_reservas", e.target.value)} className={`${campo} w-full`} />
              </div>
              <div>
                <label className={rotulo}>Máx. pessoas</label>
                <input type="number" min="1" value={l[t].max_pessoas} onChange={(e) => setLim(t, "max_pessoas", e.target.value)} className={`${campo} w-full`} />
              </div>
              <div>
                <label className={rotulo}>Grupo grande</label>
                <input type="number" min="2" value={l[t].grupo_grande} onChange={(e) => setLim(t, "grupo_grande", e.target.value)} className={`${campo} w-full`} />
              </div>
            </div>
          </div>
        ))}
        <p className="text-mini text-texto-fraco">
          Grupo grande: a partir desse número a reserva do site entra como
          “aguardando”, para vocês confirmarem as mesas antes.
        </p>

        <div className="space-y-2 border-t border-borda pt-3">
          <p className="text-xs text-texto-suave">
            Mensagens do WhatsApp, uma para cada turno. Use {"{nome}"}, {"{data}"}, {"{turno}"} e{" "}
            {"{pessoas}"} — trocamos pelos dados da reserva.
          </p>
          {TIPOS_MSG.map(([tipo, nome]) => (
            <div key={tipo} className="space-y-2">
              <p className="text-xs font-semibold text-texto">{nome}</p>
              {TURNOS.map((t) => {
                const chave = `msg_${tipo}__${slugTurno(t)}`;
                return (
                  <div key={chave}>
                    <label htmlFor={chave} className={rotulo}>{nome} · {t}</label>
                    <textarea
                      id={chave}
                      rows={3}
                      value={m[chave] ?? ""}
                      onChange={(e) => setM((s) => ({ ...s, [chave]: e.target.value }))}
                      className={`${campo} w-full`}
                    />
                  </div>
                );
              })}
            </div>
          ))}
        </div>

        <button
          disabled={proc}
          onClick={() => {
            setMsg(null);
            acao(async () => {
              await salvarLimites(TURNOS.map((t) => l[t]));
              await salvarMensagens(
                Object.entries(m).map(([chave, valor]) => ({ chave, valor })),
              );
              setMsg("✓ Salvo.");
            });
          }}
          className="w-full rounded-controle bg-zinc-800 px-4 py-2 text-sm font-semibold text-white hover:bg-zinc-900 disabled:opacity-60 dark:bg-zinc-700"
        >
          Salvar ajustes
        </button>
        {msg && <p role="status" className="text-xs text-texto-suave">{msg}</p>}
      </div>
    </details>
  );
}
