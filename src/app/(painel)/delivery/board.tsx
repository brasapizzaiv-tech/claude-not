"use client";

import { Icone, type NomeIcone } from "@/components/icone";
import { avisar, confirmar, perguntar } from "@/components/dialogo";

import Link from "next/link";
import { moedaBR } from "@/lib/format";
import dynamic from "next/dynamic";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { definirStatusDelivery, definirEntregador, reimprimirDelivery } from "./actions";
import { createClient } from "@/lib/supabase/client";
import { META_DELIVERY_MIN, pedidoAtrasado } from "@/lib/delivery-atraso";
import { ListaPedidos } from "./lista";
import { CancelarIfood } from "./ifood-ui";
import { PIX_AVISO_MIN, PIX_PRAZO_MIN } from "@/lib/delivery-pix-prazo";
import { opcoesCom } from "@/lib/delivery-tempos";
import { lerPartes, nomesPartes } from "@/lib/pagamento-dividido";
import { useAgora } from "@/lib/use-agora";
import { useGuardado } from "@/lib/use-guardado";

// Alerta sonoro de pedido novo (WebAudio, sem arquivo). O navegador só toca
// depois de um clique na página — por isso o botão de som no topo.
let audioCtx: AudioContext | null = null;
function tocarAlerta() {
  try {
    audioCtx ??= new AudioContext();
    if (audioCtx.state === "suspended") audioCtx.resume();
    const t0 = audioCtx.currentTime;
    [0, 0.22, 0.44].forEach((dt, i) => {
      const o = audioCtx!.createOscillator(); const g = audioCtx!.createGain();
      o.type = "sine"; o.frequency.value = i === 2 ? 1320 : 880;
      g.gain.setValueAtTime(0.0001, t0 + dt); g.gain.exponentialRampToValueAtTime(0.5, t0 + dt + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dt + 0.18);
      o.connect(g).connect(audioCtx!.destination); o.start(t0 + dt); o.stop(t0 + dt + 0.2);
    });
  } catch { /* sem áudio */ }
}

const MapaPedidos = dynamic(() => import("./mapa").then((m) => m.MapaPedidos), { ssr: false });
const MapaPedidosGoogle = dynamic(() => import("./mapa-google").then((m) => m.MapaPedidosGoogle), { ssr: false });

export type PedidoBoard = {
  id: string;
  /** Tempo do topo do Delivery pro tipo deste pedido (começo do seletor do Aceitar). */
  tempoPadrao?: number;
  numero: number | null;
  nome: string;
  telefone: string | null;
  tipo: "entrega" | "retirada";
  logradouro: string | null;
  numero_casa: string | null;
  complemento: string | null;
  bairro: string | null;
  cidade: string | null;
  status: string;
  origem: string;
  forma_pagamento: string | null;
  /** Partes combinadas (duas formas, ou cupom com código + o resto). */
  pagamentos?: unknown;
  pago: boolean;
  taxa_entrega: number;
  desconto: number;
  criado_em: string;
  previsao_em: string | null;
  agendado_para: string | null;
  aceito_em: string | null;
  preparo_em: string | null;
  pronto_em: string | null;
  saiu_em: string | null;
  entregue_em: string | null;
  itens: { descricao: string; qtd: number; preco: number }[];
  turno: string | null;
  turno_data: string | null;
  entregador_id: string | null;
  entregadorNome: string | null;
  subtotal: number;
  lat: number | null;
  lng: number | null;
  observacao?: string | null;
  /** Pedido do iFood: o número de lá e o que a tela precisa do resumo. */
  ifood_numero?: string | null;
  ifood?: { codigoColeta?: string | null; entregaPor?: string | null } | null;
};
export type EntregadorOpt = { id: string; nome: string };

const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

const ST: Record<string, { label: string; cor: string; bg: string; proximo?: string }> = {
  pendente: { label: "Pendente", cor: "text-rose-600", bg: "bg-rose-500/10", proximo: "aceito" },
  aceito: { label: "Aceito", cor: "text-info-texto", bg: "bg-blue-500/10", proximo: "em_preparo" },
  em_preparo: { label: "Em preparo", cor: "text-aviso-texto", bg: "bg-amber-500/10", proximo: "pronto" },
  pronto: { label: "Pronto", cor: "text-ok-texto", bg: "bg-emerald-500/10", proximo: "saiu" },
  saiu: { label: "Saiu p/ entrega", cor: "text-info-texto", bg: "bg-info-texto/10", proximo: "entregue" },
  entregue: { label: "Entregue", cor: "text-texto-suave", bg: "bg-superficie-suave" },
  cancelado: { label: "Cancelado", cor: "text-texto-fraco", bg: "bg-superficie-suave" },
};
// Pular etapa (14/10/2026): qualquer status dá pra escolher direto — o Kern,
// por exemplo, vai de "aceito" pra "entregue" sem passar pelo meio.
const PULAR = ["aceito", "em_preparo", "pronto", "saiu", "entregue"] as const;

const ORIGEM: Record<string, { label: string; icone: NomeIcone }> = {
  app: { label: "App", icone: "celular" },
  whatsapp: { label: "WhatsApp", icone: "zap" },
  instagram: { label: "Instagram", icone: "camera" },
  telefone: { label: "Telefone", icone: "telefone" },
  balcao: { label: "Balcão", icone: "loja" },
  convenio: { label: "Convênio", icone: "empresa" },
  ifood: { label: "iFood", icone: "viagem" },
};
// Cor do cartão por etapa (visão Cards, pedido do Rafael 27/11/2026: todos os
// pedidos juntos e a etapa pela cor). Só tokens: fundo da faixa + contorno.
const COR_ETAPA: Record<string, { faixa: string; borda: string }> = {
  pendente: { faixa: "bg-urgente-fundo text-urgente-texto", borda: "border-urgente-texto" },
  aceito: { faixa: "bg-destaque text-texto-marca-pilula", borda: "border-texto-marca" },
  em_preparo: { faixa: "bg-aviso-fundo text-aviso-texto", borda: "border-aviso-texto" },
  pronto: { faixa: "bg-ok-fundo text-ok-texto", borda: "border-ok-texto" },
  saiu: { faixa: "bg-info-fundo text-info-texto", borda: "border-info-texto" },
  entregue: { faixa: "bg-superficie-suave text-texto-suave", borda: "border-borda" },
  cancelado: { faixa: "bg-superficie-suave text-texto-fraco", borda: "border-borda" },
};
const ROTULO_ETAPA: Record<string, string> = { pendente: "Novo — aceitar", aceito: "Aceito", em_preparo: "Em preparo", pronto: "Pronto", saiu: "Saiu pra entrega", entregue: "Entregue", cancelado: "Cancelado" };

const KANBAN_COLS = ["pendente", "aceito", "em_preparo", "pronto", "saiu"];

function haQuanto(iso: string, nowMs: number) {
  if (!nowMs) return "";
  const min = Math.floor((nowMs - new Date(iso).getTime()) / 60000);
  if (min < 1) return "agora";
  if (min < 60) return `há ${min}min`;
  const h = Math.floor(min / 60);
  return `há ${h}h${min % 60 ? ` ${min % 60}min` : ""}`;
}
// Fuso fixo: a hora sai igual no servidor (UTC) e em qualquer computador.
function hora(iso: string) {
  return new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });
}

function CardPedido({ p, nowMs, proc, entregadores, atrasado, avancar, irPara, trocarEntregador, imprimir }: {
  p: PedidoBoard;
  nowMs: number;
  proc: boolean;
  entregadores: EntregadorOpt[];
  atrasado: (p: PedidoBoard) => boolean;
  avancar: (p: PedidoBoard, extra?: { tempoMin?: number; motivo?: string }) => void;
  irPara: (p: PedidoBoard, status: string) => void;
  trocarEntregador: (p: PedidoBoard, id: string) => void;
  imprimir: (p: PedidoBoard, qual: "cozinha" | "entrega" | "ambas") => void;
}) {
  const st = ST[p.status] ?? ST.pendente;
  const cor = COR_ETAPA[p.status] ?? COR_ETAPA.pendente;
  const etapaTxt = p.status === "pendente" && p.forma_pagamento === "Pix online" && !p.pago ? "Esperando o Pix" : p.status === "pronto" && p.tipo === "retirada" ? "Pronto pra retirar" : p.status === "entregue" && p.tipo === "retirada" ? "Retirado" : ROTULO_ETAPA[p.status] ?? st.label;
  // Começa no tempo do topo do Delivery (retirada ou entrega).
  const [tempo, setTempo] = useState(p.tempoPadrao ?? 40);
  // iFood: quem cancela é o iFood, com um motivo da lista dele.
  const doIfood = p.origem === "ifood";
  const [cancelandoIfood, setCancelandoIfood] = useState(false);
  async function recusar() {
    if (doIfood) { setCancelandoIfood(true); return; }
    const motivo = await perguntar("Motivo pra recusar/cancelar este pedido (o cliente vai ver):", "", { perigo: true, okTexto: "Cancelar o pedido", obrigatorio: true });
    if (motivo && motivo.trim()) avancar({ ...p, status: "__cancelar" } as PedidoBoard, { motivo: motivo.trim() });
  }
  const total = Math.round((p.subtotal + Number(p.taxa_entrega) - Number(p.desconto)) * 100) / 100;
  const minPix = Math.floor((nowMs - new Date(p.criado_em).getTime()) / 60000);
  return (
    <div className={`flex flex-col overflow-hidden rounded-cartao border-2 bg-painel-cartao p-3 ${cor.borda} ${p.status === "cancelado" ? "opacity-60" : ""} ${atrasado(p) ? "ring-2 ring-erro ring-offset-2 ring-offset-painel-fundo" : ""}`}>
      {/* Faixa da etapa: a cor diz onde o pedido está. */}
      <div className={`-mx-3 -mt-3 mb-2 flex items-center gap-2 px-3 py-2 ${cor.faixa}`}>
        <span className="font-numero text-base font-bold">#{p.numero ?? "—"}</span>
        <span className="whitespace-nowrap text-xs opacity-80">{haQuanto(p.criado_em, nowMs)}</span>
        <span className="ml-auto min-w-0 truncate text-xs font-bold uppercase tracking-wide" title={etapaTxt}>{etapaTxt}</span>
      </div>
      {p.agendado_para && p.status !== "entregue" && p.status !== "cancelado" && (
        <div className={`mb-2 rounded-controle px-2 py-1 text-xs font-bold ${p.status === "aceito" || p.status === "pendente" ? "bg-sky-500/15 text-info-texto dark:text-sky-300" : "bg-amber-500/20 text-aviso-texto dark:text-amber-300"}`}>
          <Icone nome="agenda" tamanho={13} className="mr-1" /> Agendado pra {hora(p.agendado_para)}
          {p.status === "aceito" && <span className="font-medium"> · imprime às {(new Date(p.agendado_para).getUTCHours() + 21) % 24 < 16 ? "10:30" : "18:00"}</span>}
        </div>
      )}
      <Link href={`/delivery/${p.id}`} className="block">
        <div className="font-semibold leading-tight">{p.nome}</div>
        <div className="font-numero text-xs text-texto-suave">{p.telefone}</div>
        <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-texto-suave">
          <span className="inline-flex items-center gap-1 whitespace-nowrap">
            {ORIGEM[p.origem] ? <><Icone nome={ORIGEM[p.origem].icone} tamanho={12} /> {ORIGEM[p.origem].label}</> : p.origem}
          </span>
          <span>·</span>
          <span className="whitespace-nowrap">{lerPartes(p.pagamentos) ? nomesPartes(lerPartes(p.pagamentos)!) : p.forma_pagamento ?? "—"}</span>
          {doIfood && p.forma_pagamento === "iFood" && !lerPartes(p.pagamentos)
            ? <span className="pilula pilula-ok whitespace-nowrap">pago no iFood</span>
            : !p.pago && <span className="whitespace-nowrap rounded-full bg-amber-500/15 px-2 py-0.5 font-semibold text-aviso-texto">{p.status === "entregue" && p.entregadorNome ? `com ${p.entregadorNome}` : "a receber"}</span>}
        </div>
        {doIfood && (
          <div className="mt-1.5 flex flex-wrap gap-1 text-xs">
            <span className="pilula pilula-grafite font-numero">iFood nº {p.ifood_numero ?? "?"}</span>
            {p.ifood?.codigoColeta && <span className="pilula font-numero">coleta {p.ifood.codigoColeta}</span>}
            {p.ifood?.entregaPor === "ifood" && <span className="pilula pilula-info">entrega do iFood</span>}
          </div>
        )}
        <div className="mt-1.5 text-sm">
          {p.tipo === "retirada" ? (
            <span className="inline-flex items-center gap-1 font-medium text-texto-suave"><Icone nome="loja" tamanho={13} /> Retirada no balcão</span>
          ) : (
            <span className="inline-flex items-center gap-1 text-texto-suave"><Icone nome="entrega" tamanho={13} /> {[p.bairro, p.logradouro].filter(Boolean).join(" · ") || "Endereço no detalhe"}</span>
          )}
        </div>
        <div className="mt-1.5 flex items-center justify-between">
          <span className="font-numero text-xs text-texto-fraco">{hora(p.criado_em)}</span>
          <span className="font-numero font-semibold tracking-apertada text-texto">{brl(total)}</span>
        </div>
        {p.itens.length > 0 && (
          <p className="mt-1.5 line-clamp-2 text-xs leading-snug text-texto-suave">
            {p.itens.map((i) => `${i.qtd}x ${i.descricao.split("\n")[0]}`).join(" · ")}
          </p>
        )}
        {p.observacao?.trim() && (
          <p className="mt-1.5 rounded-controle bg-aviso-fundo px-2 py-1 text-xs font-semibold leading-snug text-aviso-texto">Obs.: {p.observacao.trim()}</p>
        )}
        {atrasado(p) && (
            <div className="mt-1 flex items-center gap-1 text-xs font-bold text-urgente-texto"><Icone nome="atraso" tamanho={13} /> Atrasado</div>
          )}
      </Link>

      {cancelandoIfood && <CancelarIfood pedidoId={p.id} aoFechar={() => setCancelandoIfood(false)} />}
      {/* Duas linhas: a ação principal inteira em cima (o texto não quebra numa
          coluna estreita) e etapa/motoboy/imprimir embaixo (27/11/2026). */}
      <div className="mt-2 space-y-1.5 border-t border-borda pt-2">
        <div className="flex items-center gap-1.5">
          {p.status === "pendente" && p.forma_pagamento === "Pix online" && !p.pago ? (
            // Pix do app ainda não caiu: o sistema aceita sozinho quando cair (28/11/2026 —
            // o "Aceitar" aqui fazia a equipe achar que tinha que aceitar na mão).
            // Aviso numa linha e os botões embaixo: no cartão estreito o botão era cortado.
            <div className="flex w-full flex-col gap-1.5">
              {minPix < PIX_AVISO_MIN ? (
                <span role="status" className="pilula flex min-h-11 items-center justify-center gap-1.5 px-2 text-xs font-bold"><Icone nome="ampulheta" tamanho={14} /> Esperando o Pix · entra sozinho</span>
              ) : (
                // 5 min sem o Pix: vermelho, com a hora em que cancela sozinho (02/12/2026).
                <span role="alert" className="pilula pilula-urgente flex min-h-11 flex-col items-center justify-center px-2 py-1 text-center text-xs font-bold leading-tight">
                  <span className="inline-flex items-center gap-1.5"><Icone nome="alerta" tamanho={14} /> Pix não feito há {minPix} min</span>
                  <span className="font-medium">{minPix < PIX_PRAZO_MIN ? `cancela sozinho às ${hora(new Date(new Date(p.criado_em).getTime() + PIX_PRAZO_MIN * 60000).toISOString())}` : "cancelando sozinho…"}</span>
                </span>
              )}
              <div className="flex items-center gap-1.5">
                {/* Cliente vai pagar de outro jeito (ex.: parte no Juntos): aceita sem esperar. */}
                <button onClick={async () => { if (await confirmar("Aceitar sem esperar o Pix?", { detalhe: "Use quando o cliente vai pagar de outro jeito (ex.: parte no Juntos e o resto no Pix). O QR do Pix é cancelado no banco (o cliente não consegue mais pagar por ele) e o pedido vai pra cozinha; na hora de receber, escolha as formas no pedido.", okTexto: "Aceitar sem o Pix" })) avancar(p, { tempoMin: p.agendado_para ? undefined : tempo }); }} disabled={proc} className="btn-secundario min-h-11 min-w-0 flex-1 px-2 text-xs">Aceitar sem o Pix</button>
                <button onClick={recusar} disabled={proc} title="Recusar com motivo" aria-label="Recusar com motivo" className="btn-secundario flex min-h-11 shrink-0 items-center px-2.5 text-erro"><Icone nome="fechar" tamanho={14} titulo="Recusar" /></button>
              </div>
            </div>
          ) : p.status === "pendente" ? (
            <>
              {!p.agendado_para && (
                <select value={tempo} onChange={(e) => setTempo(Number(e.target.value))} title="Tempo prometido" aria-label="Tempo prometido" className="min-h-11 shrink-0 rounded-controle border border-borda-forte bg-painel-cartao px-1.5 text-xs text-texto">
                  {opcoesCom(p.tempoPadrao ?? 40).map((t) => <option key={t} value={t}>{t} min</option>)}
                </select>
              )}
              <button onClick={() => avancar(p, { tempoMin: p.agendado_para ? undefined : tempo })} disabled={proc} className="btn-principal min-h-11 min-w-0 flex-1 whitespace-nowrap px-2 text-sm">Aceitar</button>
              <button onClick={recusar} disabled={proc} title="Recusar com motivo" aria-label="Recusar com motivo" className="btn-secundario flex min-h-11 shrink-0 items-center px-2.5 text-erro"><Icone nome="fechar" tamanho={14} titulo="Recusar" /></button>
            </>
          ) : p.tipo === "retirada" && p.status === "pronto" ? (
            <button onClick={() => irPara(p, "entregue")} disabled={proc} className="btn-principal min-h-11 min-w-0 flex-1 whitespace-nowrap px-2 text-sm">Cliente retirou</button>
          ) : st.proximo ? (
            <button onClick={() => avancar(p)} disabled={proc} className="btn-principal min-h-11 min-w-0 flex-1 whitespace-nowrap px-2 text-sm">→ {ST[st.proximo].label}</button>
          ) : (
            <span className="flex-1 text-center text-xs text-texto-fraco">{p.status === "entregue" ? "Concluído" : "—"}</span>
          )}
        </div>
        {/* Linha de baixo: motoboy, mudar etapa e imprimir (o "Aceitar" fica com a linha de cima inteira). */}
        {(
          <div className="flex flex-wrap items-center gap-1">
            {p.tipo === "entrega" && (
              <select value={p.entregador_id ?? ""} onChange={(e) => trocarEntregador(p, e.target.value)} aria-label="Motoboy" className="min-h-11 min-w-[4.5rem] flex-1 rounded-controle border border-borda-forte bg-painel-cartao px-1 text-xs text-texto">
                <option value="">Motoboy</option>
                {entregadores.map((e) => <option key={e.id} value={e.id}>{e.nome}</option>)}
              </select>
            )}
            {st.proximo && p.status !== "pendente" && (
              <select
                value=""
                onChange={(e) => { if (e.target.value) irPara(p, e.target.value); }}
                disabled={proc}
                title="Pular direto pra outra etapa"
                aria-label="Mudar etapa"
                className="min-h-11 min-w-[4.5rem] flex-1 rounded-controle border border-borda-forte bg-painel-cartao px-1 text-xs text-texto"
              >
                <option value="">Etapa</option>
                {PULAR.filter((k) => k !== p.status).map((k) => <option key={k} value={k}>{ST[k].label}</option>)}
              </select>
            )}
            {/* Escolhe a via: cozinha, via de entrega do caixa ou as duas. */}
            <select
              value=""
              onChange={(e) => { const v = e.target.value as "cozinha" | "entrega" | "ambas" | ""; if (v) imprimir(p, v); }}
              disabled={proc}
              aria-label="Reimprimir"
              title="Reimprimir"
              className="min-h-11 min-w-[5.5rem] flex-1 rounded-controle border border-borda-forte bg-painel-cartao px-1 text-xs font-semibold text-texto"
            >
              <option value="">Imprimir</option>
              <option value="cozinha">Cozinha</option>
              {p.tipo === "entrega" || p.tipo === "retirada" ? <option value="entrega">Via do caixa</option> : null}
              <option value="ambas">As duas</option>
            </select>
          </div>
        )}
      </div>
    </div>
  );
}

export type BoyNoMapa = { id: string; nome: string; lat: number; lng: number; em: string };

export function Board({ pedidos, entregadores, boys = [], origemMapa, googleKey = null, turnoAtual = null, aviso = null, agora }: {
  /** O `Date.now()` que a página leu no servidor: a primeira montagem no navegador usa a mesma hora (ver use-agora). */
  agora: number;
  /** Faixa da Saúde do sistema (WhatsApp caído, impressão parada...), MSG-05. */
  aviso?: React.ReactNode;
  pedidos: PedidoBoard[];
  entregadores: EntregadorOpt[];
  boys?: BoyNoMapa[]; // posição dos entregadores (GPS do app), últimos 20 min
  origemMapa: { lat: number; lng: number } | null;
  googleKey?: string | null; // chave de navegador do Google Maps; sem ela, OpenStreetMap
  turnoAtual?: string | null; // "AAAA-MM-DD|Noite" — o filtro de turno abre nele
}) {
  const router = useRouter();
  const [proc, start] = useTransition();
  // Abre na LISTA (layout novo, out/2026); quadro de colunas e mapa ficam a um
  // botão. A escolha fica lembrada neste navegador (entra logo depois da
  // primeira montagem, que sai igual à do servidor: ver use-guardado).
  const [visaoGuardada, guardarVisao] = useGuardado("delivery_visao2");
  const visao: "lista" | "cards" | "kanban" | "mapa" = visaoGuardada === "kanban" || visaoGuardada === "mapa" || visaoGuardada === "cards" ? visaoGuardada : "lista";
  // Em Cards abre em "Todos" (como no sistema antigo: todos os pedidos do turno
  // em sequência, a cor do cartão diz a etapa); nas outras, "Em andamento".
  // O mapa também abre em "Todos" (Rafael, 18/12/2026: "não aparece o resto dos
  // pedidos entregues"). Enquanto a pessoa não mexe, o filtro segue o jeito de ver.
  const [fStatusEscolhido, setFStatus] = useState<string | null>(null);
  const fStatus = fStatusEscolhido ?? (visao === "cards" || visao === "mapa" ? "todos" : "ativos");
  const [fTipo, setFTipo] = useState<string>("todos");
  const [fOrigem, setFOrigem] = useState<string>("todos");
  // Motoboy (pedido da equipe, 24/12/2026): "todos", "sem" (entrega sem motoboy) ou o id.
  const [fBoy, setFBoy] = useState<string>("todos");
  // Turno (numeração recomeça a cada um). O filtro SEGUE o turno de agora:
  // abrir ou recarregar a página volta pra ele, e quando o turno vira (16h) ele
  // passa sozinho pro novo. Só fica em outro turno se a pessoa escolher — e
  // essa escolha vale enquanto a página estiver aberta.
  const chaveTurno = (p: PedidoBoard) => (p.turno && p.turno_data ? `${p.turno_data}|${p.turno}` : "");
  const turnos = useMemo(
    () => [...new Set([...(turnoAtual ? [turnoAtual] : []), ...pedidos.map(chaveTurno).filter(Boolean)])].sort().reverse(),
    [pedidos, turnoAtual],
  );
  const [turnoEscolhido, setTurnoEscolhido] = useState<string | null>(null);
  const fTurno = turnoEscolhido ?? turnoAtual ?? "todos";
  const setFTurno = (v: string) => setTurnoEscolhido(v === turnoAtual ? null : v);
  const nomeTurno = (k: string) => { const [d, t] = k.split("|"); return `${t} · ${d.slice(8, 10)}/${d.slice(5, 7)}${k === turnoAtual ? " (agora)" : ""}`; };
  const [busca, setBusca] = useState("");
  // relógio p/ "há Xmin" e atraso (anda de 30 em 30 s)
  const nowMs = useAgora(agora);
  // Som de pedido novo (lembrado neste navegador).
  const [somGuardado, guardarSom] = useGuardado("delivery_som");
  const som = somGuardado === "1";
  const somRef = useRef(som);
  useEffect(() => { somRef.current = som; }, [som]);
  function alternarSom() {
    const novo = !som;
    guardarSom(novo ? "1" : "0");
    if (novo) tocarAlerta(); // o clique libera o áudio e serve de teste
  }

  // Tempo real: pedido novo → som + recarrega; qualquer mudança → recarrega.
  // O refresh de 30 s abaixo continua como reserva se o canal cair.
  useEffect(() => {
    const supabase = createClient();
    const canal = supabase
      .channel("delivery_pedidos_board")
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "delivery_pedidos" }, () => {
        if (somRef.current) tocarAlerta();
        router.refresh();
      })
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "delivery_pedidos" }, () => { router.refresh(); })
      .subscribe();
    return () => { supabase.removeChannel(canal); };
  }, [router]);

  // Título da aba avisa quando tem pedido esperando aceite.
  const pendentes = pedidos.filter((p) => p.status === "pendente").length;
  useEffect(() => {
    if (pendentes <= 0) return;
    const aviso = `🔔 (${pendentes}) pedido${pendentes > 1 ? "s" : ""} novo${pendentes > 1 ? "s" : ""} · Delivery`;
    let antes = document.title;
    document.title = aviso;
    // O título da página vem do servidor em separado e pode ser escrito DEPOIS
    // deste efeito, por cima do aviso (acontece quando a tela abre sem erro de
    // hidratação). Se alguém trocar o título, o aviso volta.
    const vigia = new MutationObserver(() => {
      if (document.title === aviso) return;
      antes = document.title;
      document.title = aviso;
    });
    vigia.observe(document.head, { childList: true, subtree: true, characterData: true });
    return () => {
      vigia.disconnect();
      // Só devolve o título se ainda é o aviso (saindo da tela, o da tela nova já pode ter chegado).
      if (document.title === aviso) document.title = antes;
    };
  }, [pendentes]);

  function mudarVisao(v: "lista" | "cards" | "kanban" | "mapa") {
    guardarVisao(v);
    // Cards e mapa abrem em "Todos"; nas outras o filtro fica onde estava.
    setFStatus(v === "cards" || v === "mapa" ? "todos" : fStatus);
  }

  // auto-refresh do servidor (reserva do tempo real)
  useEffect(() => {
    const t = setInterval(() => { router.refresh(); }, 30000);
    return () => clearInterval(t);
  }, [router]);

  // Filtros de tipo/origem/busca valem em todas as visões; o de status só nos cards.
  const semBoy = (p: PedidoBoard) => p.tipo === "entrega" && !p.entregador_id && p.status !== "cancelado";
  const antesDoBoy = useMemo(() => {
    const q = busca.trim().toLowerCase();
    return pedidos.filter((p) => {
      if (fTipo !== "todos" && p.tipo !== fTipo) return false;
      if (fOrigem !== "todos" && p.origem !== fOrigem) return false;
      if (fTurno !== "todos" && chaveTurno(p) !== fTurno) return false;
      if (q && !(`${p.numero} ${p.nome} ${p.telefone ?? ""}`.toLowerCase().includes(q))) return false;
      return true;
    });
  }, [pedidos, fTipo, fOrigem, fTurno, busca]);
  const base = useMemo(() => fBoy === "todos" ? antesDoBoy
    : antesDoBoy.filter((p) => (fBoy === "sem" ? semBoy(p) : p.entregador_id === fBoy)),
  [antesDoBoy, fBoy]);
  // Quantas entregas cada um tem no turno (e nos outros filtros) escolhido.
  const doBoy = (id: string) => antesDoBoy.filter((p) => p.entregador_id === id && p.status !== "cancelado").length;

  // Filtros em pílula da lista. "Na cozinha" junta aceito e em preparo.
  const FILTROS: { k: string; rotulo: string; casa: (p: PedidoBoard) => boolean }[] = [
    { k: "ativos", rotulo: "Em andamento", casa: (p) => p.status !== "entregue" && p.status !== "cancelado" },
    { k: "pendente", rotulo: "Novos", casa: (p) => p.status === "pendente" },
    { k: "cozinha", rotulo: "Na cozinha", casa: (p) => p.status === "aceito" || p.status === "em_preparo" },
    { k: "pronto", rotulo: "Prontos", casa: (p) => p.status === "pronto" },
    { k: "saiu", rotulo: "Na rua", casa: (p) => p.status === "saiu" },
    { k: "entregue", rotulo: "Entregues", casa: (p) => p.status === "entregue" },
    { k: "todos", rotulo: "Todos", casa: () => true },
  ];
  const filtroAtual = FILTROS.find((x) => x.k === fStatus) ?? FILTROS[0];
  const lista = useMemo(() => base.filter(filtroAtual.casa)
    // Atrasados primeiro, depois novos, depois o mais antigo em cima.
    .sort((a, b) => Number(pedidoAtrasado(b, nowMs)) - Number(pedidoAtrasado(a, nowMs)) || Number(b.status === "pendente") - Number(a.status === "pendente") || (fStatus === "entregue" ? b.criado_em.localeCompare(a.criado_em) : a.criado_em.localeCompare(b.criado_em))),
    // eslint-disable-next-line react-hooks/exhaustive-deps
  [base, fStatus, nowMs]);

  // Cards: em sequência pelo número do pedido (1, 2, 3...), da esquerda pra
  // direita, sem pular atrasado pra frente: o atrasado já ganha o contorno vermelho.
  const listaCards = useMemo(() => [...lista].sort((a, b) =>
    chaveTurno(a).localeCompare(chaveTurno(b)) || (a.numero ?? 1e9) - (b.numero ?? 1e9) || a.criado_em.localeCompare(b.criado_em)),
  [lista]);

  const atrasado = (p: PedidoBoard) => pedidoAtrasado(p, nowMs);

  // Tempo médio do dia (entregues hoje): entrou → entregue.
  const hojeSP = new Date(nowMs).toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
  const temposHoje = pedidos
    .filter((p) => p.entregue_em && new Date(p.criado_em).toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" }) === hojeSP)
    .map((p) => (new Date(p.entregue_em!).getTime() - new Date(p.criado_em).getTime()) / 60000)
    .filter((n) => n > 0 && n < 240);
  const tempoMedio = temposHoje.length ? Math.round(temposHoje.reduce((s, n) => s + n, 0) / temposHoje.length) : null;
  const turnoTexto = (() => {
    const d = new Date(nowMs);
    const dia = d.toLocaleDateString("pt-BR", { weekday: "long", timeZone: "America/Sao_Paulo" }).replace("-feira", "");
    const h = Number(d.toLocaleTimeString("en-GB", { hour: "2-digit", hour12: false, timeZone: "America/Sao_Paulo" }));
    return `${h < 17 ? "almoço" : "noite"} de ${dia}`;
  })();

  function avancar(p: PedidoBoard, extra?: { tempoMin?: number; motivo?: string }) {
    // status "__cancelar" = recusa com motivo (vinda do card)
    const prox = p.status === "__cancelar" ? "cancelado" : ST[p.status]?.proximo;
    if (!prox) return;
    start(async () => {
      let r = await definirStatusDelivery(p.id, prox, extra);
      // DEL-06: pedido já pago pede confirmação antes de cancelar.
      if (!r.ok && "precisaConfirmar" in r && r.precisaConfirmar) {
        if (!(await confirmar(r.mensagem, { perigo: true, okTexto: "Cancelar mesmo assim" }))) return;
        r = await definirStatusDelivery(p.id, prox, { ...extra, cancelarPago: true });
      }
      if (!r.ok && "mensagem" in r && r.mensagem) void avisar(r.mensagem);
      if (r.ok && "aviso" in r && r.aviso) void avisar(r.aviso);
      router.refresh();
    });
  }
  function irPara(p: PedidoBoard, status: string) {
    start(async () => {
      const r = await definirStatusDelivery(p.id, status);
      if (!r.ok && "mensagem" in r && r.mensagem) void avisar(r.mensagem);
      if (r.ok && "aviso" in r && r.aviso) void avisar(r.aviso);
      router.refresh();
    });
  }
  function trocarEntregador(p: PedidoBoard, id: string) {
    start(async () => { await definirEntregador(p.id, id || null); router.refresh(); });
  }
  function imprimir(p: PedidoBoard, qual: "cozinha" | "entrega" | "ambas") {
    start(async () => { await reimprimirDelivery(p.id, qual); });
  }

  const contagem = (k: string) => base.filter((FILTROS.find((x) => x.k === k) ?? FILTROS[0]).casa).length;

  const cardProps = { nowMs, proc, entregadores, atrasado, avancar, irPara, trocarEntregador, imprimir };
  // O mapa segue os filtros de cima, como as outras visões. Cancelado não aparece.
  const doMapa = lista.filter((p) => p.tipo === "entrega" && p.status !== "cancelado");
  const pinos = doMapa
    .filter((p) => p.lat != null && p.lng != null)
    .sort((a, b) => a.criado_em.localeCompare(b.criado_em))
    .map((p) => ({
      id: p.id, numero: p.numero, nome: p.nome, status: p.status, lat: Number(p.lat), lng: Number(p.lng), entregadorNome: p.entregadorNome,
      endereco: [[p.logradouro, p.numero_casa].filter(Boolean).join(", "), p.complemento, p.bairro].filter(Boolean).join(" · "),
      total: moedaBR(p.subtotal + Number(p.taxa_entrega || 0) - Number(p.desconto || 0)),
      criadoEm: p.criado_em, agendadoPara: p.agendado_para, saiuEm: p.saiu_em, entregueEm: p.entregue_em,
    }));
  const semLugar = doMapa.length - pinos.length;
  // Com um motoboy escolhido, no mapa só aparece a posição dele.
  const boysMapa = fBoy === "todos" || fBoy === "sem" ? boys : boys.filter((b) => b.id === fBoy);

  return (
    <div className="pagina flex flex-col gap-4">
      {/* ---------- topo ---------- */}
      <div className="flex flex-wrap items-center justify-between gap-x-5 gap-y-3">
        <div className="shrink-0">
          <p className="rotulo">Delivery · {turnoTexto}</p>
          <h1 className="mt-1 titulo-pagina">Pedidos</h1>
        </div>
        <label className="flex h-[46px] w-full max-w-[420px] flex-1 items-center gap-2.5 rounded-controle bg-painel-cartao px-4 shadow-controle">
          <Icone nome="buscar" tamanho={18} className="shrink-0 text-texto-fraco" />
          <span className="sr-only">Buscar pedido, cliente ou telefone</span>
          <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar pedido, cliente, telefone…" className="h-full min-w-0 flex-1 bg-transparent text-[14.5px] text-texto placeholder:text-texto-fraco" />
        </label>
        <div className="flex shrink-0 flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={alternarSom}
            aria-pressed={som}
            title={som ? "Som de pedido novo ligado — clique pra desligar" : "Ligar som de pedido novo"}
            className="btn-secundario w-[46px] !px-0"
          >
            <Icone nome={som ? "campainha" : "mudo"} tamanho={17} titulo={som ? "Som ligado" : "Som desligado"} />
          </button>
          {/* Jeito de ver: lista com painel, cards (todos juntos, cor pela etapa), quadro de colunas ou mapa. */}
          <div role="group" aria-label="Jeito de ver os pedidos" className="flex flex-wrap gap-1.5">
            {([["lista", "Lista"], ["cards", "Cards"], ["kanban", "Quadro"], ["mapa", "Mapa"]] as const).map(([v, rot]) => (
              <button key={v} type="button" onClick={() => mudarVisao(v)} aria-pressed={visao === v} className={`filtro ${visao === v ? "filtro-ativo" : ""}`}>{rot}</button>
            ))}
          </div>
          <Link href="/delivery/novo" className="btn-principal text-sm" title="Tecla rápida: F9">
            <Icone nome="novo" tamanho={16} /> Pedido por telefone <kbd className="rounded-[6px] border border-current/40 px-1 font-numero text-[11px] opacity-70">F9</kbd>
          </Link>
          {/* A engrenagem com as outras telas do delivery saiu: agora elas
              estão nas abas do topo (Etapa 3 dos menus, 29/11/2026). */}
          <Link href="/salao/cardapio" className="btn-secundario text-sm" title="Cardápio (também no menu)">
            <Icone nome="caderno" tamanho={16} /> Cardápio
          </Link>
        </div>
      </div>

      {aviso}

      {/* ---------- filtros em pílula ---------- */}
      <div className="flex flex-wrap items-center gap-2">
        {FILTROS.map((x) => {
          const ativo = fStatus === x.k || (x.k === "ativos" && !FILTROS.some((y) => y.k === fStatus));
          const n = contagem(x.k);
          const urgente = x.k === "pendente" && n > 0;
          return (
            <button
              key={x.k}
              type="button"
              onClick={() => setFStatus(x.k)}
              aria-pressed={ativo}
              className={`filtro ${ativo ? "filtro-ativo" : ""}`}
            >
              {x.rotulo}
              <span className={`filtro-contador ${!ativo && urgente ? "filtro-contador-urgente" : ""}`}>
                {n}
              </span>
            </button>
          );
        })}
        <select value={fTurno} onChange={(e) => setFTurno(e.target.value)} aria-label="Turno" className="min-h-11 rounded-full bg-painel-cartao px-3 text-[13.5px] font-semibold text-texto shadow-controle">
          <option value="todos">Todos os turnos</option>
          {turnos.map((k) => <option key={k} value={k}>{nomeTurno(k)}</option>)}
        </select>
        <select value={fTipo} onChange={(e) => setFTipo(e.target.value)} aria-label="Entrega ou retirada" className="min-h-11 rounded-full bg-painel-cartao px-3 text-[13.5px] text-texto shadow-controle">
          <option value="todos">Entrega e retirada</option>
          <option value="entrega">Só entrega</option>
          <option value="retirada">Só retirada</option>
        </select>
        <select
          value={fBoy}
          onChange={(e) => setFBoy(e.target.value)}
          aria-label="Motoboy"
          className={`min-h-11 rounded-full px-3 text-[13.5px] shadow-controle ${fBoy === "todos" ? "bg-painel-cartao text-texto" : "bg-destaque font-semibold text-texto-marca-pilula"}`}
        >
          <option value="todos">Todos os motoboys</option>
          <option value="sem">Sem motoboy ({antesDoBoy.filter(semBoy).length})</option>
          {entregadores.map((e) => <option key={e.id} value={e.id}>{e.nome} ({doBoy(e.id)})</option>)}
        </select>
        <select value={fOrigem} onChange={(e) => setFOrigem(e.target.value)} aria-label="Origem do pedido" className="min-h-11 rounded-full bg-painel-cartao px-3 text-[13.5px] text-texto shadow-controle">
          <option value="todos">Todas as origens</option>
          {Object.entries(ORIGEM).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
        </select>
        <span className="ml-auto text-[13px] text-texto-suave">
          Tempo médio <span className="font-bold text-texto">{tempoMedio == null ? "—" : `${tempoMedio} min`}</span> · meta {META_DELIVERY_MIN} min
        </span>
      </div>

      {visao === "mapa" ? (
        googleKey ? <MapaPedidosGoogle pinos={pinos} origem={origemMapa} chave={googleKey} boys={boysMapa} semLugar={semLugar} /> : <MapaPedidos pinos={pinos} origem={origemMapa} boys={boysMapa} semLugar={semLugar} />
      ) : visao === "cards" ? (
        lista.length === 0 ? (
          <p className="cartao py-10 text-center text-sm text-texto-suave">Nenhum pedido neste filtro. Para lançar um, use &quot;Pedido por telefone&quot;.</p>
        ) : (
          <div className="grid gap-3 [grid-template-columns:repeat(auto-fill,minmax(250px,1fr))]">
            {listaCards.map((p) => <CardPedido key={p.id} p={p} {...cardProps} />)}
          </div>
        )
      ) : visao === "kanban" ? (
        <div className="flex gap-3 overflow-x-auto pb-3">
          {/* O Quadro segue o filtro de cima: só as colunas que o filtro mostra
              (Entregues vira uma coluna "Entregue"). */}
          {[...KANBAN_COLS, "entregue"].filter((col) => filtroAtual.casa({ status: col } as PedidoBoard)).map((col) => {
            const doCol = lista.filter((p) => p.status === col);
            const st = ST[col];
            return (
              <div key={col} className="w-72 shrink-0">
                <div className={`mb-2 flex items-center justify-between rounded-controle px-3 py-2 ${st.bg}`}>
                  <span className={`text-sm font-bold ${st.cor}`}>{st.label}</span>
                  <span className={`text-xs font-bold ${st.cor}`}>{doCol.length}</span>
                </div>
                <div className="space-y-2">
                  {doCol.map((p) => <CardPedido key={p.id} p={p} {...cardProps} />)}
                  {doCol.length === 0 && <p className="rounded-cartao bg-painel-cartao py-6 text-center text-xs text-texto-fraco">vazio</p>}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <ListaPedidos pedidos={lista} todos={pedidos} {...cardProps} />
      )}
    </div>
  );
}
