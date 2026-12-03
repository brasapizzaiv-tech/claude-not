"use client";

import { Icone } from "@/components/icone";
import { Enviar, BotaoAcao } from "@/components/enviar";
import { FormConfirmado } from "@/components/form-confirmado";
import { avisar } from "@/components/dialogo";

import { siteUrl } from "@/lib/site-url";
import { useEffect, useState, useTransition } from "react";
import QRCode from "qrcode";
import Link from "next/link";
import { GarcomAvulso } from "./garcom-avulso";
import type { Colaborador } from "@/lib/types";
import { TIPOS_PIX } from "@/lib/ficha-core";
import { GRUPOS, GRUPO_KEYS, DIAS, type GrupoKey } from "@/lib/folgas";
import { TURNOS, aniversarioBR, vinculoDoTurno } from "@/lib/equipe";
import {
  salvarColaborador,
  desligarColaborador,
  reativarColaborador,
  zerarPinColaborador,
  gerarTokenColaborador,
  gerarCodigoColaborador,
  codigoParaMensagem,
} from "./actions";
import { Janela } from "@/components/janela";
import { empresaTem, type ModuloKey, type ModulosEmpresa } from "@/lib/permissoes";

export type FolgaPerfil = {
  id: number;
  grupo: string;
  vinculo: string;
  funcao: string | null;
  dias: number[] | null;
  grupo2: string | null;
  dias2: number[] | null;
  gerente: boolean;
  ativo: boolean;
};
export type Row = Colaborador & { folga: FolgaPerfil | null; horario?: { id: string; nome: string } | null };
/** Horário de trabalho (migration 0255) pra escolher no cadastro de quem bate ponto. */
export type HorarioOpcao = { id: string; nome: string; resumo: string };

function GerarLink({ id, small }: { id: string; small?: boolean }) {
  return (
    <form action={gerarTokenColaborador} className="inline">
      <input type="hidden" name="id" value={id} />
      <Enviar
        className={
          small
            ? "rounded border border-orange-500 px-2 py-1 text-xs font-medium text-orange-600 hover:bg-orange-50 dark:hover:bg-orange-950"
            : "w-full rounded-controle bg-orange-500 px-3 py-1.5 text-sm font-medium text-marca-sobre-primaria hover:brightness-105"
        }
      >
        Gerar link
      </Enviar>
    </form>
  );
}

// Entrada no app Motelli Equipe: código de 6 números ou QR do link pessoal.
// O código vale uma vez e por 7 dias (migration 0280); sem código válido, o
// botão "Gerar código" cria um novo. O QR (link pessoal) segue valendo.
const codigoFmt = (cod: string) => `${cod.slice(0, 3)} ${cod.slice(3)}`;
function codigoValido(c: Colaborador, agora: number) {
  return c.codigo && c.codigo_ate && new Date(c.codigo_ate).getTime() > agora ? c.codigo : null;
}
function CodigoApp({ c, link }: { c: Colaborador; link: string }) {
  const [qr, setQr] = useState<string | null>(null);
  const [aberto, setAberto] = useState(false);
  const [agora] = useState(() => Date.now());
  useEffect(() => {
    if (!aberto || qr) return;
    QRCode.toDataURL(link, { margin: 1, width: 220 }).then(setQr).catch(() => setQr(null));
  }, [aberto, qr, link]);
  const cod = codigoValido(c, agora);
  return (
    <span className="inline-flex items-center gap-2">
      {cod ? (
        <>
          <span className="text-texto-fraco">código</span>
          <b className="tracking-widest text-texto">{codigoFmt(cod)}</b>
        </>
      ) : (
        <form action={gerarCodigoColaborador} className="inline">
          <input type="hidden" name="id" value={c.id} />
          <Enviar className="rounded border border-borda-forte px-1.5 py-0.5 text-texto-suave hover:bg-superficie-suave">Gerar código</Enviar>
        </form>
      )}
      <button type="button" onClick={() => setAberto((v) => !v)} className="rounded border border-borda-forte px-1.5 py-0.5 text-texto-suave hover:bg-superficie-suave">
        QR
      </button>
      {aberto && (
        <span className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" onClick={() => setAberto(false)}>
          <span className="rounded-cartao bg-white p-4 text-center text-zinc-900" onClick={(e) => e.stopPropagation()}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {qr ? <img src={qr} alt={`QR do app de ${c.nome}`} width={220} height={220} /> : <span className="block h-[220px] w-[220px]" />}
            <span className="mt-2 block text-sm font-semibold">{c.nome}</span>
            <span className="block text-xs text-zinc-500">No app Motelli Equipe: “Ler QR code”{cod ? ` — ou o código ${codigoFmt(cod)}` : ""}</span>
            <button type="button" onClick={() => setAberto(false)} className="mt-3 rounded-controle bg-zinc-900 px-4 py-1.5 text-sm font-semibold text-white">Fechar</button>
          </span>
        </span>
      )}
    </span>
  );
}

const APP_EQUIPE_PLAY = "https://play.google.com/store/apps/details?id=br.com.motelli.equipe";
// App Store "não listado" (aprovado 13/11/2026, no ar 16/11): só abre por este link.
const APP_EQUIPE_IOS = "https://apps.apple.com/us/app/motelli-equipe/id6822387480";

function mensagemApp(c: Colaborador, link: string, cod: string | null) {
  return encodeURIComponent(
    `Oi ${c.nome}! Baixe o app da equipe, o Motelli Equipe:\n\n` +
      `Android (Play Store):\n${APP_EQUIPE_PLAY}\n\n` +
      `iPhone (App Store):\n${APP_EQUIPE_IOS}` +
      (cod ? `\n\nDepois de instalar, entre com o código ${codigoFmt(cod)} (vale uma vez, por 7 dias).` : "") +
      `\n\nSe não conseguir instalar, use pelo navegador neste link:\n${link}`,
  );
}

// Abre a conversa no WhatsApp com o código de entrada já na mensagem. A aba
// abre no clique (antes de esperar o servidor) pro navegador não bloquear.
function ZapApp({ c, link, zapNum, className, children }: { c: Colaborador; link: string; zapNum: string; className: string; children: React.ReactNode }) {
  return (
    <BotaoAcao
      className={className}
      aoClicar={async () => {
        const janela = window.open("about:blank", "_blank");
        const cod = await codigoParaMensagem(c.id).catch(() => null);
        const url = `https://web.whatsapp.com/send?phone=${zapNum}&text=${mensagemApp(c, link, cod)}`;
        if (janela) {
          janela.opener = null;
          janela.location.href = url;
        } else {
          window.open(url, "_blank", "noopener");
        }
        if (!cod) void avisar("A mensagem foi sem o código.", "Não deu pra gerar o código agora. Confira a internet e clique em \"Gerar código\" na pessoa.");
      }}
    >
      {children}
    </BotaoAcao>
  );
}

function LinkApp({ c }: { c: Colaborador }) {
  const [copiado, setCopiado] = useState(false);
  if (!c.token) return <GerarLink id={c.id} small />;
  const origin = siteUrl();
  const link = `${origin}/eu/${c.token}`;
  const zap = (c.whatsapp ?? "").replace(/\D/g, "");
  const zapNum = zap ? (zap.startsWith("55") ? zap : `55${zap}`) : "";
  return (
    <div className="flex flex-wrap items-center gap-2 text-xs">
      <button
        onClick={() => {
          navigator.clipboard?.writeText(link);
          setCopiado(true);
          setTimeout(() => setCopiado(false), 1500);
        }}
        className="rounded border border-borda-forte px-2 py-1 text-texto-suave hover:bg-superficie-suave"
      >
        {copiado ? "Copiado!" : "Copiar link"}
      </button>
      {zapNum && (
        <ZapApp c={c} link={link} zapNum={zapNum} className="rounded border border-green-500 px-2 py-1 font-medium text-ok-texto hover:bg-green-50 dark:hover:bg-green-950">
          Enviar no WhatsApp
        </ZapApp>
      )}
      <CodigoApp c={c} link={link} />
      <span className={c.pin ? "text-texto-fraco" : "text-aviso-texto"}>
        {c.pin ? "PIN definido" : "sem PIN"}
      </span>
      {c.pin && (
        <FormConfirmado
          action={zerarPinColaborador}
          className="inline"
          pergunta={`Zerar o PIN de ${c.nome}?`}
          detalhe="A pessoa sai de todos os celulares e cria um PIN novo na próxima vez que abrir o app."
          okTexto="Zerar o PIN"
        >
          <input type="hidden" name="id" value={c.id} />
          <Enviar className="btn-mini btn-perigo">Zerar PIN</Enviar>
        </FormConfirmado>
      )}
    </div>
  );
}

function CardApp({ c }: { c: Colaborador }) {
  const [copiado, setCopiado] = useState(false);
  if (!c.token)
    return (
      <div className="cartao p-3">
        <div className="mb-2 truncate font-medium text-texto">{c.nome}</div>
        <GerarLink id={c.id} />
      </div>
    );
  const origin = siteUrl();
  const link = `${origin}/eu/${c.token}`;
  const zap = (c.whatsapp ?? "").replace(/\D/g, "");
  const zapNum = zap ? (zap.startsWith("55") ? zap : `55${zap}`) : "";
  return (
    <div className="cartao p-3">
      <div className="mb-2 flex items-center justify-between gap-2">
        <span className="truncate font-medium text-texto">{c.nome}</span>
        <span className={`text-xs ${c.pin ? "text-texto-fraco" : "text-aviso-texto"}`}>{c.pin ? "PIN ok" : "sem PIN"}</span>
      </div>
      <div className="mb-2 text-xs"><CodigoApp c={c} link={link} /></div>
      <div className="flex gap-2">
        <button
          onClick={() => {
            navigator.clipboard?.writeText(link);
            setCopiado(true);
            setTimeout(() => setCopiado(false), 1500);
          }}
          className="flex-1 rounded-controle border border-borda-forte px-3 py-1.5 text-sm text-texto-suave hover:bg-superficie-suave"
        >
          {copiado ? "Copiado!" : "Copiar link"}
        </button>
        {zapNum && (
          <ZapApp c={c} link={link} zapNum={zapNum} className="flex-1 rounded-controle bg-texto px-3 py-1.5 text-center text-sm font-medium text-fundo hover:opacity-90">
            WhatsApp
          </ZapApp>
        )}
      </div>
    </div>
  );
}

const inputCls =
  "w-full rounded-controle border border-borda-forte bg-white px-3 py-2 text-sm text-texto focus:border-orange-500 dark:border-borda-forte dark:bg-zinc-950 dark:text-zinc-100";

function resumoFolga(f: FolgaPerfil | null): string {
  if (!f) return "";
  const g = GRUPOS[f.grupo as GrupoKey]?.nome ?? f.grupo;
  const dias = (f.dias ?? []).map((d) => DIAS[d]).join(", ");
  const g2 = f.grupo2 ? ` + ${GRUPOS[f.grupo2 as GrupoKey]?.nome ?? f.grupo2}` : "";
  return `${g}${g2}${dias ? ` · ${dias}` : ""}${f.gerente ? " · gerência" : ""}`;
}

const fmtR = (v: number | null | undefined) =>
  v == null ? "" : Number(v).toLocaleString("pt-BR", { minimumFractionDigits: 0, maximumFractionDigits: 2 });

function resumoQuadro(c: Colaborador): string {
  const partes: string[] = [];
  if (c.turno) partes.push(TURNOS[c.turno].nome);
  const cltDia = vinculoDoTurno(c, "dia") === "clt";
  const cltNoite = vinculoDoTurno(c, "noite") === "clt";
  if (cltDia || cltNoite) partes.push(c.salario_base ? `CLT R$ ${fmtR(c.salario_base)}` : "CLT");
  const v = [
    !cltDia && c.valor_dia ? `dia ${fmtR(c.valor_dia)}` : "",
    !cltNoite && c.valor_noite ? `noite ${fmtR(c.valor_noite)}` : "",
  ].filter(Boolean).join(" / ");
  if (v) partes.push(`free R$ ${v}`);
  if (c.recebe_10) partes.push("10%");
  if (c.esporadico) partes.push("free esporádico");
  if (c.faz_garcom) partes.push("garçom");
  if (c.faz_cardapio) partes.push("cardápio");
  if (c.faz_cofre) partes.push("cofre");
  if (c.faz_recepcao) partes.push("recepção");
  if (c.ve_agenda) partes.push("reservas e folgas");
  if (((c.checklist_setores as string[] | null) ?? []).length > 0) partes.push("checklists");
  return partes.join(" · ");
}

const dataBRcurta = (iso: string | null | undefined) => (iso ? iso.slice(0, 10).split("-").reverse().join("/") : "");

// Desligar com motivo (obrigatório) e data.
function DesligarModal({ c, onClose, motivos = [] }: { c: Row; onClose: () => void; motivos?: { id: string; nome: string }[] }) {
  const [motivo, setMotivo] = useState("");
  const [motivoId, setMotivoId] = useState("");
  const [data, setData] = useState(() => new Date(Date.now() - 3 * 3600 * 1000).toISOString().slice(0, 10));
  const [msg, setMsg] = useState<string | null>(null);
  const [proc, start] = useTransition();
  const inputCls = "campo w-full";
  return (
    <Janela>
      <div className="w-full max-w-md rounded-cartao bg-painel-cartao p-5">
        <h2 className="text-lg font-bold text-texto">Desligar {c.nome}</h2>
        <p className="mt-1 text-sm text-texto-suave">
          A pessoa sai das listas e perde o acesso ao app na hora (o link e o PIN são apagados). O histórico de pagamentos, folgas e compras fica guardado. Dá pra reativar depois.
        </p>
        <label className="mt-4 mb-1 block text-xs font-medium text-texto-suave">Último dia trabalhado (depois dele o ponto não conta falta)</label>
        <input type="date" value={data} onChange={(e) => setData(e.target.value)} className={inputCls} />
        {motivos.length > 0 && (
          <>
            <label className="mt-3 mb-1 block text-xs font-medium text-texto-suave">Motivo</label>
            <select value={motivoId} onChange={(e) => setMotivoId(e.target.value)} className={inputCls}>
              <option value="">Escolha…</option>
              {motivos.map((m) => <option key={m.id} value={m.id}>{m.nome}</option>)}
            </select>
          </>
        )}
        <label className="mt-3 mb-1 block text-xs font-medium text-texto-suave">{motivos.length ? "Observação" : "Motivo (obrigatório)"}</label>
        <textarea value={motivo} onChange={(e) => setMotivo(e.target.value)} rows={3} placeholder={motivos.length ? "Opcional" : "Ex.: pediu demissão / dispensado / parou de vir…"} className={inputCls} />
        {msg && <p role="status" className="mt-2 text-sm text-urgente-texto">{msg}</p>}
        <div className="mt-4 flex justify-end gap-2">
          <button type="button" onClick={onClose} className="rounded-controle border border-borda-forte px-4 py-2 text-sm">Cancelar</button>
          <button
            type="button"
            disabled={proc || (!motivoId && motivo.trim().length < 3)}
            onClick={() => start(async () => {
              const nomeMotivo = motivos.find((m) => m.id === motivoId)?.nome ?? "";
              const r = await desligarColaborador(c.id, [nomeMotivo, motivo.trim()].filter(Boolean).join(" — "), data, motivoId || undefined);
              if (!r.ok) { setMsg(r.mensagem); return; }
              onClose();
            })}
            className="rounded-controle bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-50"
          >
            {proc ? "Desligando…" : "Desligar"}
          </button>
        </div>
      </div>
    </Janela>
  );
}

export type SetorChecklist = { id: string; nome: string; cor: string | null };

export function ColaboradoresClient({ rows, setoresChecklist = [], horarios = [], motivos = [], modulos = null }: { rows: Row[]; setoresChecklist?: SetorChecklist[]; horarios?: HorarioOpcao[]; motivos?: { id: string; nome: string }[]; modulos?: ModulosEmpresa }) {
  const [editando, setEditando] = useState<Row | null>(null);
  const [aberto, setAberto] = useState(false);
  const [verLinks, setVerLinks] = useState(false);
  const [busca, setBusca] = useState("");
  const [aba, setAba] = useState<"ativos" | "desligados">("ativos");
  const [desligando, setDesligando] = useState<Row | null>(null);

  const ativos = rows.filter((c) => c.ativo);
  const desligados = rows.filter((c) => !c.ativo).sort((a, b) => ((b.desligado_em ?? "") > (a.desligado_em ?? "") ? 1 : -1));
  const mesAtual = new Date().getMonth() + 1;
  const aniversariantes = ativos
    .filter((c) => c.nascimento && Number(c.nascimento.split("-")[1]) === mesAtual)
    .sort((a, b) => (a.nascimento! > b.nascimento! ? 1 : -1));
  const base = aba === "ativos" ? ativos : desligados;
  const visiveis = busca ? base.filter((c) => c.nome.toLowerCase().includes(busca.toLowerCase())) : base;

  return (
    <div className="pagina">
      <div className="mb-6 flex items-center justify-between gap-3">
        <div>
          <h1 className="titulo-pagina">Colaboradores</h1>
          <p className="mt-1 text-texto-suave">
            A equipe. {ativos.length} ativo{ativos.length === 1 ? "" : "s"}
            {desligados.length > 0 && (
              <> · <button type="button" onClick={() => setAba(aba === "ativos" ? "desligados" : "ativos")} className="btn-mini">
                {aba === "ativos" ? `Ver ${desligados.length} desligado${desligados.length === 1 ? "" : "s"}` : "Voltar aos ativos"}
              </button></>
            )}.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <input aria-label="Buscar"
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            placeholder="Buscar…"
            className="campo w-36"
          />
          <GarcomAvulso />
          <button
            onClick={() => setVerLinks((v) => !v)}
            className="rounded-controle border border-orange-500 px-4 py-2 text-sm font-medium text-orange-600 hover:bg-orange-50 dark:hover:bg-orange-950"
          >
            <span className="inline-flex items-center gap-1.5"><Icone nome="celular" tamanho={14} /> Enviar app</span>
          </button>
          <button
            onClick={() => { setEditando(null); setAberto(true); }}
            className="btn-principal min-h-11 px-4 text-sm"
          >
            + Adicionar
          </button>
        </div>
      </div>

      {verLinks && (
        <div className="mb-6 cartao p-5">
          <p className="mb-4 text-sm text-texto-suave">
            Envie o <b>app pessoal</b> (um link só por pessoa). Ela abre, cria um PIN e adiciona à tela do celular.
            Aparecem lá as contagens e/ou folgas dela.
          </p>
          <div className="grid gap-3 sm:grid-cols-2">
            {rows.map((c) => <CardApp key={c.id} c={c} />)}
          </div>
        </div>
      )}

      {aniversariantes.length > 0 && (
        <div className="mb-6 rounded-cartao border border-pink-200 bg-pink-50/60 p-4 text-sm dark:border-pink-900 dark:bg-pink-950/20">
          <span className="inline-flex items-center gap-1.5 font-semibold"><Icone nome="bolo" tamanho={14} /> Aniversariantes do mês:</span>{" "}
          {aniversariantes.map((c) => `${c.nome} (${aniversarioBR(c.nascimento)})`).join(" · ")}
        </div>
      )}

      {rows.length === 0 ? (
        <div className="rounded-cartao bg-painel-cartao p-12 text-center text-texto-suave">
          Nenhum colaborador ainda.
        </div>
      ) : (
        <div className="overflow-hidden rounded-cartao bg-painel-cartao">
          <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Tabela (role para os lados se precisar)">
            <table className="min-w-[560px] w-full text-sm">
              <thead className="rotulo text-left">
                <tr>
                  <th className="px-4 py-3">Nome</th>
                  <th className="px-4 py-3">Folga / Contagem</th>
                  <th className="px-4 py-3">App pessoal</th>
                  <th className="px-4 py-3"><span className="sr-only">Ações</span></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-borda">
                {visiveis.map((c) => (
                  <tr key={c.id} className="transition hover:bg-superficie-suave">
                    <td className="px-4 py-3 font-medium text-texto">
                      <Link href={`/colaboradores/${c.id}`} className="hover:underline" title="Abrir a ficha">{c.nome}</Link>
                      {c.nascimento && (
                        <span className="ml-2 inline-flex items-center gap-1 text-xs font-normal text-pink-600">
                          <Icone nome="bolo" tamanho={12} /> {aniversarioBR(c.nascimento)}
                        </span>
                      )}
                      {c.whatsapp && <div className="text-xs font-normal text-texto-fraco">{c.whatsapp}</div>}
                      <div className="text-xs font-normal text-texto-suave">{resumoQuadro(c)}</div>
                    </td>
                    <td className="px-4 py-3 text-xs text-texto-suave">
                      {c.folga ? <div className="flex items-center gap-1.5" style={{ color: GRUPOS[c.folga.grupo as GrupoKey]?.cor }}><Icone nome="folga" tamanho={13} /> {resumoFolga(c.folga)}</div> : <span className="text-texto-fraco">sem folga</span>}
                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-texto-fraco">
                          {c.faz_contagem && <span className="inline-flex items-center gap-1"><Icone nome="pacote" tamanho={12} /> contagem</span>}
                          {c.faz_etiquetas && <span className="inline-flex items-center gap-1"><Icone nome="etiqueta" tamanho={12} /> etiquetas</span>}
                          {c.faz_contas && <span className="inline-flex items-center gap-1"><Icone nome="dinheiro" tamanho={12} /> contas</span>}
                          {c.faz_cardapio && <span className="inline-flex items-center gap-1"><Icone nome="salao" tamanho={12} /> cardápio</span>}
                          {c.faz_cofre && <span className="inline-flex items-center gap-1"><Icone nome="cofre" tamanho={12} /> cofre</span>}
                          {c.faz_recepcao && <span className="inline-flex items-center gap-1"><Icone nome="agenda" tamanho={12} /> recepção</span>}
                          {c.ve_agenda && <span className="inline-flex items-center gap-1"><Icone nome="agenda" tamanho={12} /> reservas e folgas</span>}
                        </div>
                    </td>
                    <td className="px-4 py-3">
                      {c.ativo ? <LinkApp c={c} /> : (
                        <div className="text-xs text-texto-suave">
                          <div className="font-semibold text-urgente-texto">Desligado em {dataBRcurta(c.desligado_em)}</div>
                          <div>{c.desligado_motivo}</div>
                          <div className="text-texto-fraco">sem acesso ao app</div>
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      {c.ativo ? (
                        <>
                          <button
                            onClick={() => { setEditando(c); setAberto(true); }}
                            className="btn-mini mr-3"
                          >
                            Editar
                          </button>
                          <button type="button" onClick={() => setDesligando(c)} className="btn-mini btn-perigo">Desligar</button>
                        </>
                      ) : (
                        <form action={reativarColaborador} className="inline">
                          <input type="hidden" name="id" value={c.id} />
                          <Enviar className="btn-mini">Reativar</Enviar>
                        </form>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {aberto && <EditModal editando={editando} onClose={() => setAberto(false)} setoresChecklist={setoresChecklist} horarios={horarios} modulos={modulos} />}
      {desligando && <DesligarModal c={desligando} onClose={() => setDesligando(null)} motivos={motivos} />}
    </div>
  );
}

function EditModal({ editando, onClose, setoresChecklist = [], horarios = [], modulos = null }: { editando: Row | null; onClose: () => void; setoresChecklist?: SetorChecklist[]; horarios?: HorarioOpcao[]; modulos?: ModulosEmpresa }) {
  // Caixinhas do app só dos módulos que a empresa contratou (0322).
  const tem = (...k: ModuloKey[]) => k.some((m) => empresaTem(modulos, m));
  const [batePonto, setBatePonto] = useState(editando ? !!editando.bate_ponto : false);
  const [horarioId, setHorarioId] = useState(editando?.horario?.id ?? "");
  const [hojeLocal] = useState(() => new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" }));
  const f = editando?.folga ?? null;
  const [temFolga, setTemFolga] = useState(!!f);
  const [grupo2, setGrupo2] = useState<string>(f?.grupo2 ?? "");
  const [turno, setTurno] = useState<string>(editando?.turno ?? "dia");
  const [vinc, setVinc] = useState<string>(editando?.vinculo ?? "freelance");
  const [maisDados, setMaisDados] = useState(false);

  const diaBtn = (name: string, n: number, checked: boolean) => (
    <label key={n} className="flex cursor-pointer items-center gap-1 rounded-controle border border-borda-forte px-2 py-1 text-sm">
      <input type="checkbox" name={name} value={n} defaultChecked={checked} /> {DIAS[n]}
    </label>
  );
  const lbl = "mb-1 block text-xs font-medium text-texto-suave";
  const [vincNoite, setVincNoite] = useState<string>(editando?.vinculo_noite ?? editando?.vinculo ?? "freelance");
  const temDia = turno === "dia" || turno === "ambos";
  const temNoite = turno === "noite" || turno === "ambos";
  // Pessoa "dia e noite" pode ter carteira de dia e ser free de noite.
  const cltDia = vinc === "clt";
  const cltNoite = turno === "ambos" ? vincNoite === "clt" : vinc === "clt";

  return (
    <Janela escuro="bg-black/40">
      <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-cartao bg-painel-cartao p-6">
        <h2 className="mb-4 text-lg font-semibold text-texto">
          {editando ? "Editar pessoa" : "Nova pessoa"}
        </h2>
        <form
          action={async (fd) => {
            const r = await salvarColaborador(fd);
            if (r && "erro" in r && r.erro) { void avisar(r.erro); return; }
            onClose();
          }}
          className="space-y-3"
        >
          {editando && <input type="hidden" name="id" value={editando.id} />}
          <div className="grid gap-3 sm:grid-cols-[1fr_9rem_10rem]">
            <div>
              <label className="mb-1 block text-sm font-medium text-texto-suave">Nome *</label>
              <input name="nome" required autoFocus defaultValue={editando?.nome ?? ""} className={inputCls} />
            </div>
            <div>
              <label className="mb-1 flex items-center gap-1.5 text-sm font-medium text-texto-suave"><Icone nome="bolo" tamanho={14} /> Aniversário</label>
              <input name="nascimento" placeholder="dd/mm" defaultValue={aniversarioBR(editando?.nascimento)} className={inputCls} />
            </div>
            <div>
              <label className="mb-1 block text-sm font-medium text-texto-suave">Admissão</label>
              <input name="admissao" type="date" defaultValue={editando?.admissao ? String(editando.admissao).slice(0, 10) : ""} className={inputCls} />
            </div>
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium text-texto-suave">WhatsApp</label>
            <input aria-label="WhatsApp (51) 99999-9999" type="tel" inputMode="tel" name="whatsapp" placeholder="(51) 99999-9999" defaultValue={editando?.whatsapp ?? ""} className={inputCls} />
          </div>

          {/* Quadro / pagamento */}
          <div className="space-y-3 cartao p-3">
            <p className="text-xs font-bold text-texto-fraco">Turno e pagamento</p>
            <div className="grid gap-2 sm:grid-cols-2">
              <div>
                <label className={lbl}>Turno</label>
                <select name="turno" value={turno} onChange={(e) => setTurno(e.target.value)} className={inputCls}>
                  <option value="dia">Dia</option>
                  <option value="noite">Noite</option>
                  <option value="ambos">Dia e noite</option>
                  <option value="proprietario">Proprietário</option>
                </select>
              </div>
              <div>
                <label className={`${lbl} flex items-center gap-1.5`}>{turno === "ambos" ? <><Icone nome="dia" tamanho={13} /> Vínculo de DIA</> : "Vínculo"}</label>
                <select name="vinc" value={vinc} onChange={(e) => setVinc(e.target.value)} className={inputCls}>
                  <option value="freelance">Freelance (por dia)</option>
                  <option value="clt">Carteira assinada (salário)</option>
                </select>
              </div>
              {turno === "ambos" && (
                <div>
                  <label className={`${lbl} flex items-center gap-1.5`}><Icone nome="noite" tamanho={13} /> Vínculo de NOITE</label>
                  <select name="vinc_noite" value={vincNoite} onChange={(e) => setVincNoite(e.target.value)} className={inputCls}>
                    <option value="freelance">Freelance (por noite)</option>
                    <option value="clt">Carteira assinada (salário)</option>
                  </select>
                </div>
              )}
            </div>
            <div className="grid gap-2 sm:grid-cols-3">
              {(cltDia || cltNoite || !!editando?.bate_ponto) && (
                <div>
                  <label className={lbl}>Salário (R$)</label>
                  <input name="salario_base" inputMode="decimal" placeholder="0,00" defaultValue={fmtR(editando?.salario_base)} className={inputCls} />
                </div>
              )}
              {temDia && !cltDia && (
                <div>
                  <label className={`${lbl} flex items-center gap-1.5`}><Icone nome="dia" tamanho={13} /> Valor do dia (R$)</label>
                  <input name="valor_dia" inputMode="decimal" placeholder="0,00" defaultValue={fmtR(editando?.valor_dia)} className={inputCls} />
                </div>
              )}
              {temNoite && !cltNoite && (
                <div>
                  <label className={`${lbl} flex items-center gap-1.5`}><Icone nome="noite" tamanho={13} /> Valor da noite (R$)</label>
                  <input name="valor_noite" inputMode="decimal" placeholder="0,00" defaultValue={fmtR(editando?.valor_noite)} className={inputCls} />
                </div>
              )}
              {(cltDia || cltNoite || !!editando?.bate_ponto) && (
                <div>
                  <label className={lbl} title="Dia trabalhado fora da escala de quem é carteira assinada (ex.: um sábado). Vazio = não paga.">Valor do free (R$)</label>
                  <input name="valor_free" inputMode="decimal" placeholder="0,00" defaultValue={fmtR(editando?.valor_free)} className={inputCls} />
                </div>
              )}
              <div>
                <label className={lbl}>Função</label>
                <input aria-label="Garçom, Forno" name="funcao_c" placeholder="Garçom, Forno…" defaultValue={editando?.funcao ?? ""} className={inputCls} />
              </div>
            </div>
            {/* Chave Pix pra pagar (0323): sai no botão "Copiar Pix" da Semana. */}
            <div className="grid gap-2 sm:grid-cols-3">
              <div>
                <label className={lbl}>Tipo da chave Pix</label>
                <select name="pix_tipo" defaultValue={editando?.pix_tipo ?? ""} className={inputCls}>
                  <option value="">—</option>
                  {TIPOS_PIX.map((t) => <option key={t} value={t}>{t}</option>)}
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className={lbl}>Chave Pix</label>
                <input name="pix_chave" aria-label="Chave Pix" placeholder="CPF, celular, e-mail ou chave aleatória" defaultValue={editando?.pix_chave ?? ""} className={inputCls} />
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-4 text-sm">
              <label className="flex items-center gap-2">
                <input type="checkbox" name="recebe_10" defaultChecked={editando ? !!editando.recebe_10 : temNoite} /> Recebe o 10% da noite
              </label>
              <label className="flex items-center gap-1 text-xs text-texto-suave" title="1 = parte igual. 0,5 = meia parte. 2 = parte dupla.">
                peso <input name="peso_10" inputMode="decimal" defaultValue={fmtR(editando?.peso_10 ?? 1) || "1"} className={`${inputCls} w-14 px-2 py-1`} />
              </label>
              <label className="flex items-center gap-2">
                <input type="checkbox" name="esporadico" defaultChecked={!!editando?.esporadico} /> Free esporádico (só aparece na semana quando chamado)
              </label>
            </div>
            {turno !== "proprietario" && (
              <div className="grid gap-2 sm:grid-cols-2">
                {temDia && (
                  <div>
                    <p className={`${lbl} flex items-center gap-1.5`}><Icone nome="dia" tamanho={13} /> Dias fixos de DIA</p>
                    <div className="flex flex-wrap gap-1">{[1, 2, 3, 4, 5, 6, 0].map((n) => diaBtn("dias_dia", n, !!editando?.dias_dia?.includes(n)))}</div>
                  </div>
                )}
                {temNoite && (
                  <div>
                    <p className={`${lbl} flex items-center gap-1.5`}><Icone nome="noite" tamanho={13} /> Noites fixas</p>
                    <div className="flex flex-wrap gap-1">{[1, 2, 3, 4, 5, 6, 0].map((n) => diaBtn("dias_noite", n, !!editando?.dias_noite?.includes(n)))}</div>
                  </div>
                )}
              </div>
            )}
          </div>

          <button type="button" onClick={() => setMaisDados((v) => !v)} className="btn-mini">
            {maisDados ? "▾" : "▸"} Família e uniforme
          </button>
          <div className={maisDados ? "grid gap-2 sm:grid-cols-5" : "hidden"}>
            <div>
              <label className={lbl}>Filhos</label>
              <select name="filhos" defaultValue={editando?.filhos == null ? "" : editando.filhos ? "sim" : "nao"} className={inputCls}>
                <option value="">—</option><option value="sim">Sim</option><option value="nao">Não</option>
              </select>
            </div>
            <div>
              <label className={lbl}>Cônjuge</label>
              <select name="conjuge" defaultValue={editando?.conjuge == null ? "" : editando.conjuge ? "sim" : "nao"} className={inputCls}>
                <option value="">—</option><option value="sim">Sim</option><option value="nao">Não</option>
              </select>
            </div>
            <div>
              <label className={lbl}>Uniforme</label>
              <input aria-label="Camiseta" name="uniforme_estilo" placeholder="Camiseta…" defaultValue={editando?.uniforme_estilo ?? ""} className={inputCls} />
            </div>
            <div>
              <label className={lbl}>Qtd</label>
              <input name="uniforme_qtd" inputMode="numeric" defaultValue={editando?.uniforme_qtd ?? ""} className={inputCls} />
            </div>
            <div>
              <label className={lbl}>Tamanho</label>
              <input aria-label="M, G" name="uniforme_tamanho" placeholder="M, G…" defaultValue={editando?.uniforme_tamanho ?? ""} className={inputCls} />
            </div>
          </div>

          <p className="pt-1 text-xs font-bold text-texto-fraco">Ponto</p>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" name="bate_ponto" checked={batePonto} onChange={(e) => setBatePonto(e.target.checked)} /> <Icone nome="relogio" tamanho={14} /> Bate ponto no relógio (a presença vem das batidas)
            </label>
            <label className="flex items-center gap-2 text-sm">
              CPF
              <input name="cpf" inputMode="numeric" defaultValue={editando?.cpf ? editando.cpf.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/,"$1.$2.$3-$4") : ""} placeholder="000.000.000-00" className="min-h-9 w-40 rounded-controle border border-borda-forte bg-transparent px-2 text-sm" />
            </label>
          </div>
          {batePonto && horarios.length > 0 && (
            <div className="grid gap-2 sm:grid-cols-[1fr_11rem]">
              <div>
                <label className={lbl}>Horário de trabalho</label>
                <select name="horario_id" value={horarioId} onChange={(e) => setHorarioId(e.target.value)} className={inputCls}>
                  <option value="">{editando?.horario ? "—" : "Escolha o horário…"}</option>
                  {horarios.map((h) => <option key={h.id} value={h.id}>{h.nome}</option>)}
                </select>
                {horarioId && <p className="mt-1 text-xs text-texto-suave">{horarios.find((h) => h.id === horarioId)?.resumo}</p>}
              </div>
              {horarioId && horarioId !== (editando?.horario?.id ?? "") && (
                <div>
                  <label className={lbl}>{editando?.horario ? "Troca a partir de" : "Vale a partir de"}</label>
                  <input type="date" name="horario_de" defaultValue={editando?.horario ? hojeLocal : (editando?.admissao ? String(editando.admissao).slice(0, 10) : hojeLocal)} required className={inputCls} />
                </div>
              )}
            </div>
          )}
          <p className="pt-1 text-xs font-bold text-texto-fraco">App pessoal</p>
          {tem("contagem") && (
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" name="faz_contagem" defaultChecked={editando ? editando.faz_contagem : false} /> Faz contagem de estoque
            </label>
          )}
          {tem("conferencia") && (
            <label className="ml-6 flex items-center gap-2 text-sm">
              <input type="hidden" name="cobra_entregas_campo" value="1" />
              <input type="checkbox" name="cobra_entregas" defaultChecked={editando ? editando.cobra_entregas !== false : true} /> Cobrar as entregas no app (a lista abre sozinha depois das 15 h)
            </label>
          )}
          {tem("etiquetas") && (
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" name="faz_etiquetas" defaultChecked={editando ? editando.faz_etiquetas : false} /> Faz etiquetas (gerar / dar baixa)
            </label>
          )}
          {tem("contas", "financeiro") && (
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" name="faz_contas" defaultChecked={editando ? editando.faz_contas : false} /> Contas a pagar (ver boletos e dar baixa) — gerencial
            </label>
          )}
          {tem("garcom", "salao") && (
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" name="faz_garcom" defaultChecked={editando ? !!editando.faz_garcom : false} /> <Icone nome="garcom" tamanho={14} /> Garçom (atalho &quot;Modo garçom&quot; no app: mesas, pedidos e conta)
            </label>
          )}
          {tem("cardapio_dia") && (
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" name="faz_cardapio" defaultChecked={editando ? !!editando.faz_cardapio : false} /> <Icone nome="salao" tamanho={14} /> Editar cardápio do dia (buffet, saladas e marmitas — e publicar no site/TV)
            </label>
          )}
          {tem("cardapio_dia") && (
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" name="recebe_alerta_cardapio" defaultChecked={editando ? !!editando.recebe_alerta_cardapio : false} /> <Icone nome="aviso" tamanho={14} /> Receber aviso no celular quando o cardápio for publicado com prato repetido
            </label>
          )}
          {tem("cofre") && (
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" name="faz_cofre" defaultChecked={editando ? !!editando.faz_cofre : false} /> <Icone nome="cofre" tamanho={14} /> Cofre (ver o saldo, guardar dinheiro e pagar contas pelo app)
            </label>
          )}
          {tem("recepcao", "reservas") && (
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" name="faz_recepcao" defaultChecked={editando ? !!editando.faz_recepcao : false} /> <Icone nome="agenda" tamanho={14} /> Recepção (&quot;Reservas de hoje&quot; no app: marcar quem chegou e a mesa)
            </label>
          )}
          {tem("reservas", "folgas") && (
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" name="ve_agenda" defaultChecked={editando ? !!editando.ve_agenda : false} /> <Icone nome="agenda" tamanho={14} /> Vê reservas e folgas (no app: quantas reservas e quem está de folga nos próximos 15 dias)
            </label>
          )}
          {setoresChecklist.length > 0 && tem("checklists") && (
            <div className="cartao p-3">
              <p className="mb-1.5 flex items-center gap-1.5 text-sm font-medium text-texto-suave"><Icone nome="checklist" tamanho={14} /> Checklists — setores que esta pessoa executa</p>
              <div className="flex flex-wrap gap-x-4 gap-y-1.5">
                {setoresChecklist.map((s) => (
                  <label key={s.id} className="flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      name="checklist_setor"
                      value={s.id}
                      defaultChecked={((editando?.checklist_setores as string[] | null) ?? []).includes(s.id)}
                    />
                    <span style={{ color: s.cor ?? undefined }}>{s.nome}</span>
                  </label>
                ))}
              </div>
              <p className="mt-1 text-xs text-texto-fraco">Sem nenhum marcado, a pessoa não vê o módulo no app.</p>
            </div>
          )}

          <label className="flex items-center gap-2 border-t border-borda pt-3 text-sm">
            <input type="checkbox" name="tem_folga" checked={temFolga} onChange={(e) => setTemFolga(e.target.checked)} /> Entra na escala de folgas
          </label>

          {temFolga && (
            <div className="space-y-3 cartao p-3">
              <div className="grid gap-2 sm:grid-cols-2">
                <select name="grupo" defaultValue={f?.grupo ?? "almoco"} className={inputCls}>
                  {GRUPO_KEYS.map((g) => <option key={g} value={g}>{GRUPOS[g].nome}</option>)}
                </select>
                <select name="vinculo" defaultValue={f?.vinculo ?? "Freelance"} className={inputCls}>
                  <option value="CLT">Carteira assinada</option>
                  <option value="Freelance">Freelance</option>
                </select>
              </div>
              <input aria-label="Função (ex.: Garçom, Forno)" name="funcao" placeholder="Função (ex.: Garçom, Forno)" defaultValue={f?.funcao ?? ""} className={inputCls} />
              <div>
                <p className="mb-1 text-xs font-bold text-texto-fraco">Dias fixos</p>
                <div className="flex flex-wrap gap-1.5">
                  {[1, 2, 3, 4, 5, 6].map((n) => diaBtn("dias", n, !!f?.dias?.includes(n)))}
                </div>
              </div>
              <div>
                <p className="mb-1 text-xs font-bold text-texto-fraco">2º turno (opcional)</p>
                <select name="grupo2" value={grupo2} onChange={(e) => setGrupo2(e.target.value)} className={inputCls}>
                  <option value="">Não trabalha em outro grupo</option>
                  {GRUPO_KEYS.map((g) => <option key={g} value={g}>{GRUPOS[g].nome}</option>)}
                </select>
                {grupo2 && (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {[1, 2, 3, 4, 5, 6].map((n) => diaBtn("dias2", n, !!f?.dias2?.includes(n)))}
                  </div>
                )}
              </div>
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" name="gerente" defaultChecked={!!f?.gerente} /> Faz parte da gerência
              </label>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={onClose} className="rounded-controle px-4 py-2 text-sm text-texto-suave hover:bg-superficie-suave dark:text-texto-fraco">
              Cancelar
            </button>
            <Enviar className="btn-principal min-h-11 text-sm">
              Salvar
            </Enviar>
          </div>
        </form>
      </div>
    </Janela>
  );
}
