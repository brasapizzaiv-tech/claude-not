"use client";

// A loja lá no iFood, vista e comandada daqui: o que o iFood confere pra ela
// abrir, pausar/reabrir e o horário de funcionamento no app.
import { useState } from "react";
import { useRouter } from "next/navigation";
import { BotaoAcao } from "@/components/enviar";
import { Icone } from "@/components/icone";
import { avisar, confirmar } from "@/components/dialogo";
import { pausarLojaIfood, salvarHorariosIfood, tirarPausaIfood, type LojaLigada, type TurnoTela } from "../ifood-actions";
import type { PausaLoja } from "@/lib/ifood/api";

const DIAS = [
  { dia: "MONDAY", nome: "Segunda" },
  { dia: "TUESDAY", nome: "Terça" },
  { dia: "WEDNESDAY", nome: "Quarta" },
  { dia: "THURSDAY", nome: "Quinta" },
  { dia: "FRIDAY", nome: "Sexta" },
  { dia: "SATURDAY", nome: "Sábado" },
  { dia: "SUNDAY", nome: "Domingo" },
] as const;

const dois = (n: number) => String(n).padStart(2, "0");
const horaDe = (minutos: number) => `${dois(Math.floor(minutos / 60))}:${dois(minutos % 60)}`;
const minutosDe = (hhmm: string) => { const [h, m] = hhmm.split(":").map(Number); return h * 60 + m; };

// Um momento exato ("2026-12-10T02:45:00Z", ou o valor do campo de data e hora
// desta tela) → "09/12 às 23:45", no horário de Brasília.
function quando(texto: string): string {
  const d = new Date(texto);
  if (Number.isNaN(d.getTime())) return texto;
  return d.toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }).replace(", ", " às ");
}

// Valor de <input type="datetime-local"> no relógio de quem está na tela.
function paraCampo(d: Date): string {
  return `${d.getFullYear()}-${dois(d.getMonth() + 1)}-${dois(d.getDate())}T${dois(d.getHours())}:${dois(d.getMinutes())}`;
}

const DURACOES = [
  { valor: "30", nome: "por 30 minutos" },
  { valor: "60", nome: "por 1 hora" },
  { valor: "120", nome: "por 2 horas" },
  { valor: "hoje", nome: "até o fim de hoje" },
  { valor: "periodo", nome: "num período que eu escolho" },
];

function Pausar({ loja, pausas, aoPausar }: { loja: LojaLigada; pausas: PausaLoja[]; aoPausar: (p: PausaLoja) => void }) {
  const [duracao, setDuracao] = useState("60");
  const [de, setDe] = useState("");
  const [ate, setAte] = useState("");
  const [motivo, setMotivo] = useState("");
  const [erro, setErro] = useState<string | null>(null);

  async function pausar() {
    setErro(null);
    let inicio: string | null = null;
    let fim: Date;
    if (duracao === "periodo") {
      if (!de || !ate) { setErro("Escolha o começo e o fim da pausa."); return; }
      inicio = new Date(de).toISOString();
      fim = new Date(ate);
    } else if (duracao === "hoje") {
      fim = new Date(); fim.setHours(23, 59, 0, 0);
    } else {
      fim = new Date(Date.now() + Number(duracao) * 60_000);
    }
    // Pausa em cima de pausa não faz sentido (e o iFood recusa): avisa antes de mandar.
    const comeca = inicio ? Date.parse(inicio) : Date.now();
    if (pausas.some((p) => Date.parse(p.inicio) < fim.getTime() && Date.parse(p.fim) > comeca)) {
      setErro("Já existe uma pausa da loja nesse período. Tire a pausa antiga ou escolha outro período.");
      return;
    }
    const nome = DURACOES.find((d) => d.valor === duracao)?.nome ?? "";
    const texto = duracao === "periodo" ? `de ${quando(de)} até ${quando(ate)}` : nome;
    if (!(await confirmar(`Pausar a loja no iFood ${texto}?`, { detalhe: "Durante a pausa a loja aparece fechada no app do iFood e ninguém consegue pedir. Pedido que já entrou continua normal.", okTexto: "Pausar loja" }))) return;
    const r = await pausarLojaIfood(loja.id, inicio, fim.toISOString(), motivo);
    if (!r.ok) { setErro(r.mensagem); return; }
    setMotivo(""); setDe(""); setAte("");
    void avisar("Pausa marcada no iFood.", "Pra reabrir antes da hora, toque em Tirar pausa. O iFood pode levar uns dois minutos pra mostrar a loja fechada: toque em Atualizar.");
    aoPausar(r.pausa);
  }

  return (
    <div>
      <div className="flex flex-wrap items-end gap-2">
        <div>
          <label htmlFor={`pausa-${loja.id}`} className="rotulo mb-1 block">Pausar a loja</label>
          <select id={`pausa-${loja.id}`} value={duracao} onChange={(e) => { setDuracao(e.target.value); setErro(null); }} className="campo">
            {DURACOES.map((d) => <option key={d.valor} value={d.valor}>{d.nome}</option>)}
          </select>
        </div>
        {duracao === "periodo" && (
          <>
            <div>
              <label htmlFor={`pausa-de-${loja.id}`} className="rotulo mb-1 block">Começa</label>
              <input id={`pausa-de-${loja.id}`} type="datetime-local" value={de} min={paraCampo(new Date())} onChange={(e) => { setDe(e.target.value); setErro(null); }} className="campo" />
            </div>
            <div>
              <label htmlFor={`pausa-ate-${loja.id}`} className="rotulo mb-1 block">Termina</label>
              <input id={`pausa-ate-${loja.id}`} type="datetime-local" value={ate} min={de || paraCampo(new Date())} onChange={(e) => { setAte(e.target.value); setErro(null); }} className="campo" />
            </div>
          </>
        )}
        <div className="min-w-40 flex-1">
          <label htmlFor={`pausa-motivo-${loja.id}`} className="rotulo mb-1 block">Motivo (se quiser)</label>
          <input id={`pausa-motivo-${loja.id}`} value={motivo} maxLength={255} onChange={(e) => setMotivo(e.target.value)} placeholder="Ex.: cozinha cheia" className="campo w-full" />
        </div>
        <BotaoAcao aoClicar={pausar} className="btn-secundario">Pausar loja</BotaoAcao>
      </div>
      {erro && <p role="alert" className="mt-2 text-sm text-urgente-texto">{erro}</p>}
    </div>
  );
}

type Linha = { abre: string; fecha: string };
type Grade = Record<string, Linha[]>;

function gradeDe(loja: LojaLigada): Grade {
  const g: Grade = {};
  for (const d of DIAS) g[d.dia] = [];
  for (const t of loja.turnos ?? []) {
    // O iFood guarda "o dia inteiro" como 00:00 + 1439 minutos (até 23:59).
    g[t.dia]?.push({ abre: t.inicio, fecha: horaDe(Math.min(minutosDe(t.inicio) + t.minutos, 23 * 60 + 59)) });
  }
  return g;
}

function Horarios({ loja, salvo, aoSalvar }: { loja: LojaLigada; salvo: Grade | null; aoSalvar: (g: Grade) => void }) {
  const [editando, setEditando] = useState(false);
  // O horário que acabou de ser salvo aqui vale até o iFood devolver o novo (ele demora uns dois minutos).
  const atual = salvo ?? gradeDe(loja);
  const [grade, setGrade] = useState<Grade>(atual);
  const [erro, setErro] = useState<string | null>(null);

  const mudar = (dia: string, fn: (linhas: Linha[]) => Linha[]) => { setErro(null); setGrade((g) => ({ ...g, [dia]: fn(g[dia] ?? []) })); };

  async function salvar() {
    setErro(null);
    const turnos: TurnoTela[] = DIAS.flatMap((d) => (grade[d.dia] ?? []).map((l) => ({ dia: d.dia, abre: l.abre, fecha: l.fecha })));
    if (!(await confirmar("Trocar o horário da loja no iFood?", { detalhe: "Vale na hora no app do iFood. Dia sem horário fica fechado.", okTexto: "Trocar horário" }))) return;
    const r = await salvarHorariosIfood(loja.id, turnos);
    if (!r.ok) { setErro(r.mensagem); return; }
    setEditando(false);
    void avisar("Horário trocado no iFood.", "Já vale no app do iFood. A situação da loja (aberta ou fechada) pode levar uns dois minutos pra acompanhar: toque em Atualizar.");
    aoSalvar(grade);
  }

  if (!editando) {
    return (
      <div>
        <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
          <span className="rotulo">Horário no app do iFood</span>
          <button type="button" className="btn-mini" onClick={() => { setGrade(atual); setErro(null); setEditando(true); }}>Mudar horário</button>
        </div>
        <ul className="grid gap-x-4 gap-y-0.5 text-sm sm:grid-cols-2">
          {DIAS.map((d) => (
            <li key={d.dia} className="flex justify-between gap-3">
              <span className="text-texto-suave">{d.nome}</span>
              <span className="font-numero">{atual[d.dia].length ? atual[d.dia].map((l) => `${l.abre}–${l.fecha}`).join(" · ") : <span className="text-texto-fraco">fechada</span>}</span>
            </li>
          ))}
        </ul>
      </div>
    );
  }

  return (
    <div>
      <span className="rotulo mb-2 block">Mudar o horário no app do iFood</span>
      <ul className="space-y-2">
        {DIAS.map((d) => {
          const linhas = grade[d.dia] ?? [];
          return (
            <li key={d.dia} className="flex flex-wrap items-center gap-2">
              <span className="w-20 text-sm font-semibold">{d.nome}</span>
              {linhas.length === 0 && <span className="text-sm text-texto-fraco">fechada</span>}
              {linhas.map((l, i) => (
                <span key={i} className="inline-flex items-center gap-1">
                  <input type="time" aria-label={`${d.nome}: abre às`} value={l.abre} onChange={(e) => mudar(d.dia, (ls) => ls.map((x, j) => (j === i ? { ...x, abre: e.target.value } : x)))} className="campo font-numero" />
                  <span className="text-texto-suave">até</span>
                  <input type="time" aria-label={`${d.nome}: fecha às`} value={l.fecha} onChange={(e) => mudar(d.dia, (ls) => ls.map((x, j) => (j === i ? { ...x, fecha: e.target.value } : x)))} className="campo font-numero" />
                  <button type="button" className="btn-icone" aria-label={`Tirar este horário de ${d.nome}`} title="Tirar este horário" onClick={() => mudar(d.dia, (ls) => ls.filter((_, j) => j !== i))}><Icone nome="fechar" tamanho={16} /></button>
                </span>
              ))}
              {linhas.length < 3 && (
                <button type="button" className="btn-mini" onClick={() => mudar(d.dia, (ls) => [...ls, ls.length ? { abre: "", fecha: "" } : { abre: "19:00", fecha: "22:30" }])}>
                  {linhas.length ? "+ outro horário" : "Abrir neste dia"}
                </button>
              )}
            </li>
          );
        })}
      </ul>
      {erro && <p role="alert" className="mt-2 text-sm text-urgente-texto">{erro}</p>}
      <div className="mt-3 flex flex-wrap gap-2">
        <BotaoAcao aoClicar={salvar} className="btn-principal">Salvar horário</BotaoAcao>
        <button type="button" className="btn-mini" onClick={() => { setEditando(false); setErro(null); }}>Cancelar</button>
      </div>
    </div>
  );
}

export function LojaNoIfood({ loja }: { loja: LojaLigada }) {
  const router = useRouter();
  const aoMudar = () => router.refresh();
  // O iFood leva até uns dois minutos pra devolver o que acabou de mudar. A
  // tela guarda o que foi feito aqui (pausa criada, pausa tirada, horário
  // salvo) e mostra na hora; quando a resposta do iFood chega, vale a dele.
  const [criadas, setCriadas] = useState<PausaLoja[]>([]);
  const [tiradas, setTiradas] = useState<string[]>([]);
  const [horarioSalvo, setHorarioSalvo] = useState<Grade | null>(null);
  const s = loja.situacao;
  if (!s) return null;

  const doIfood = loja.pausas ?? [];
  const pausas = [...doIfood, ...criadas.filter((c) => !doIfood.some((p) => p.id === c.id))]
    .filter((p) => !tiradas.includes(p.id))
    .sort((a, b) => a.inicio.localeCompare(b.inicio));

  async function tirar(pausaId: string, texto: string) {
    if (!(await confirmar("Tirar esta pausa?", { detalhe: `${texto}. Se a loja estiver no horário, ela volta a receber pedido na hora.`, okTexto: "Tirar pausa" }))) return;
    const r = await tirarPausaIfood(loja.id, pausaId);
    if (!r.ok) { void avisar(r.mensagem); return; }
    setTiradas((t) => [...t, pausaId]);
    setCriadas((c) => c.filter((p) => p.id !== pausaId));
    void avisar("Pausa tirada.", "O iFood pode levar uns dois minutos pra mostrar a loja aberta de novo: toque em Atualizar.");
    aoMudar();
  }

  return (
    <div className="mt-3 space-y-4 border-t border-borda pt-3">
      {loja.detalhe && (loja.detalhe.razaoSocial || loja.detalhe.endereco) && (
        <p className="text-xs text-texto-suave">
          {[loja.detalhe.razaoSocial, loja.detalhe.endereco, loja.detalhe.atendimento.length ? `atende por ${loja.detalhe.atendimento.join(" e ")}` : ""].filter(Boolean).join(" · ")}
        </p>
      )}

      {s.conferencias.length > 0 && (
        <div>
          <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
            <span className="rotulo">O que o iFood confere pra loja abrir</span>
            <button type="button" className="btn-mini" onClick={aoMudar}>Atualizar</button>
          </div>
          <ul className="space-y-1 text-sm">
            {s.conferencias.map((c, i) => (
              <li key={i} className="flex items-start gap-2">
                <span className={`pilula shrink-0 ${c.ok ? "pilula-ok" : "pilula-urgente"}`}>{c.ok ? "ok" : "falta"}</span>
                <span><b className="font-semibold">{c.titulo}</b>{c.texto ? <span className="text-texto-suave"> — {c.texto}</span> : null}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div>
        <span className="rotulo mb-1 block">Pausas</span>
        {loja.pausas === null && pausas.length === 0 ? (
          <p className="text-sm text-texto-suave">Não consegui ler as pausas agora. Atualize a tela em um minuto.</p>
        ) : pausas.length === 0 ? (
          <p className="text-sm text-texto-suave">Nenhuma pausa marcada.</p>
        ) : (
          <ul className="space-y-1">
            {pausas.map((p) => {
              const texto = `De ${quando(p.inicio)} até ${quando(p.fim)}`;
              return (
                <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
                  <span><span className="font-numero">{texto}</span>{p.descricao ? <span className="text-texto-suave"> — {p.descricao}</span> : null}</span>
                  <BotaoAcao aoClicar={() => tirar(p.id, texto)} className="btn-mini">Tirar pausa</BotaoAcao>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <Pausar key={pausas.map((p) => p.id).join(",")} loja={loja} pausas={pausas} aoPausar={(p) => { setCriadas((c) => [...c.filter((x) => x.id !== p.id), p]); setTiradas((t) => t.filter((id) => id !== p.id)); aoMudar(); }} />

      {loja.turnos === null
        ? <p className="text-sm text-texto-suave">Não consegui ler o horário da loja agora. Atualize a tela em um minuto.</p>
        : <Horarios loja={loja} salvo={horarioSalvo} aoSalvar={(g) => { setHorarioSalvo(g); aoMudar(); }} />}
    </div>
  );
}
