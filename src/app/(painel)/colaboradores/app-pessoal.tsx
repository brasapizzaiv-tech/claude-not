"use client";

// O app da equipe de cada pessoa: link pessoal, código de entrada, QR e a mensagem
// do WhatsApp. Usado no painel da pessoa e na janela "Enviar app".
import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { avisar } from "@/components/dialogo";
import { BotaoAcao, Enviar } from "@/components/enviar";
import { FormConfirmado } from "@/components/form-confirmado";
import { QuadroJanela } from "@/components/janela";
import { siteUrl } from "@/lib/site-url";
import { semAcento } from "@/lib/ajudante/acoes/financeiro-core";
import { situacaoApp, type Row } from "@/lib/colaboradores-tela";
import { codigoParaMensagem, gerarCodigoColaborador, gerarTokenColaborador, zerarPinColaborador } from "./actions";

const APP_EQUIPE_PLAY = "https://play.google.com/store/apps/details?id=br.com.motelli.equipe";
// App Store "não listado" (aprovado 13/11/2026, no ar 16/11): só abre por este link.
const APP_EQUIPE_IOS = "https://apps.apple.com/us/app/motelli-equipe/id6822387480";

const codigoFmt = (cod: string) => `${cod.slice(0, 3)} ${cod.slice(3)}`;
const linkDe = (c: Row) => `${siteUrl()}/eu/${c.token}`;
// O código vale uma vez e por 7 dias (migration 0280). O link pessoal segue valendo.
const codigoValido = (c: Row, agora: number) => (c.codigo && c.codigo_ate && new Date(c.codigo_ate).getTime() > agora ? c.codigo : null);
function zapDe(c: Row) {
  const n = (c.whatsapp ?? "").replace(/\D/g, "");
  return n ? (n.startsWith("55") ? n : `55${n}`) : "";
}

function mensagemApp(c: Row, link: string, cod: string | null) {
  return encodeURIComponent(
    `Oi ${c.nome}! Baixe o app da equipe, o Motelli Equipe:\n\n` +
      `Android (Play Store):\n${APP_EQUIPE_PLAY}\n\n` +
      `iPhone (App Store):\n${APP_EQUIPE_IOS}` +
      (cod ? `\n\nDepois de instalar, entre com o código ${codigoFmt(cod)} (vale uma vez, por 7 dias).` : "") +
      `\n\nSe não conseguir instalar, use pelo navegador neste link:\n${link}`,
  );
}

function GerarLink({ c, className }: { c: Row; className: string }) {
  return (
    <form action={gerarTokenColaborador} className="contents">
      <input type="hidden" name="id" value={c.id} />
      <Enviar className={className} aria-label={`Gerar link de ${c.nome}`}>Gerar link</Enviar>
    </form>
  );
}

function CopiarLink({ c, className = "" }: { c: Row; className?: string }) {
  const [copiado, setCopiado] = useState(false);
  return (
    <button type="button" aria-label={copiado ? "Copiado" : `Copiar link de ${c.nome}`} className={`btn-mini ${className}`}
      onClick={() => navigator.clipboard?.writeText(linkDe(c)).then(
        () => { setCopiado(true); setTimeout(() => setCopiado(false), 1500); },
        () => void avisar("Não deu para copiar.", "Toque de novo ou use o QR."),
      )}>
      {copiado ? "Copiado" : "Copiar link"}
    </button>
  );
}

// Abre a conversa no WhatsApp com o código de entrada já na mensagem. A aba
// abre no clique (antes de esperar o servidor) pro navegador não bloquear.
function EnviarNoZap({ c, className, children }: { c: Row; className: string; children: React.ReactNode }) {
  return (
    <BotaoAcao
      className={className}
      aria-label={`Enviar no WhatsApp para ${c.nome}`}
      aoClicar={async () => {
        const janela = window.open("about:blank", "_blank");
        const cod = await codigoParaMensagem(c.id).catch(() => null);
        const url = `https://web.whatsapp.com/send?phone=${zapDe(c)}&text=${mensagemApp(c, linkDe(c), cod)}`;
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

function JanelaQr({ c, cod, onFechar }: { c: Row; cod: string | null; onFechar: () => void }) {
  const [qr, setQr] = useState<string | null>(null);
  const link = linkDe(c);
  useEffect(() => { QRCode.toDataURL(link, { margin: 1, width: 240 }).then(setQr).catch(() => setQr(null)); }, [link]);
  return (
    <QuadroJanela titulo={c.nome} sobre="QR do app" largura="p" fundoFecha camada="z-[70]" onFechar={onFechar}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {qr ? <img src={qr} alt={`QR do app de ${c.nome}`} width={240} height={240} className="mx-auto rounded-controle bg-white p-2" /> : <span className="mx-auto block size-[240px]" />}
      <p className="mt-3 text-center text-[15px] text-texto-suave">No app Motelli Equipe, toque em “Ler QR code”{cod ? <>, ou entre com o código <b className="font-numero text-texto">{codigoFmt(cod)}</b></> : null}.</p>
    </QuadroJanela>
  );
}

function CodigoDeEntrada({ c }: { c: Row }) {
  const [aberto, setAberto] = useState(false);
  const [agora] = useState(() => Date.now());
  const cod = codigoValido(c, agora);
  return (
    <div className="flex min-h-[56px] items-center gap-2 rounded-controle bg-superficie-suave py-1.5 pl-3.5 pr-1.5">
      <span className="min-w-0 flex-1 text-[13.5px] text-texto-suave">Código de entrada</span>
      {cod ? <b className="font-numero text-[19px] tracking-[0.12em] text-texto" title="Vale uma vez, por 7 dias">{codigoFmt(cod)}</b> : (
        <form action={gerarCodigoColaborador} className="contents">
          <input type="hidden" name="id" value={c.id} />
          <Enviar className="btn-mini" aria-label={`Gerar código de ${c.nome}`}>Gerar código</Enviar>
        </form>
      )}
      <button type="button" onClick={() => setAberto(true)} aria-label={`QR do app de ${c.nome}`} className="btn-mini">QR</button>
      {aberto && <JanelaQr c={c} cod={cod} onFechar={() => setAberto(false)} />}
    </div>
  );
}

/** A parte "App da equipe" do painel da pessoa. */
export function AppDaPessoa({ c }: { c: Row }) {
  const s = situacaoApp(c);
  const zap = zapDe(c);
  return (
    <section aria-label="App da equipe">
      <div className="mb-2 flex items-center justify-between gap-3">
        <h3 className="text-[13.5px] font-semibold text-texto-suave">App da equipe</h3>
        <span className={s.classe}>{s.texto}</span>
      </div>
      {!c.token ? (
        <>
          <p className="mb-2 text-[15px] text-texto">Ainda não tem o link pessoal, então não entra no app.</p>
          <GerarLink c={c} className="btn-grafite" />
        </>
      ) : (
        <>
          <CodigoDeEntrada c={c} />
          <div className="mt-2 flex flex-wrap gap-2">
            {zap && <EnviarNoZap c={c} className="btn-grafite flex-1 whitespace-nowrap">Enviar no WhatsApp</EnviarNoZap>}
            <CopiarLink c={c} className={zap ? "" : "flex-1"} />
            {c.pin && (
              <FormConfirmado
                action={zerarPinColaborador}
                className="contents"
                pergunta={`Zerar o PIN de ${c.nome}?`}
                detalhe="A pessoa sai de todos os celulares e cria um PIN novo na próxima vez que abrir o app."
                okTexto="Zerar o PIN"
              >
                <input type="hidden" name="id" value={c.id} />
                <Enviar className="btn-mini btn-perigo">Zerar PIN</Enviar>
              </FormConfirmado>
            )}
          </div>
          {s.chave === "sem-pin" && <p className="mt-2 text-[13.5px] text-texto-suave">Ainda não entrou no app. O PIN é criado no primeiro acesso.</p>}
          {!zap && <p className="mt-2 text-[13.5px] text-texto-suave">Sem WhatsApp no cadastro. Coloque em Editar para enviar por lá.</p>}
        </>
      )}
    </section>
  );
}

/** "Enviar app": todo mundo de uma vez, quem ainda não entrou primeiro. */
export function JanelaEnviarApp({ rows, onFechar }: { rows: Row[]; onFechar: () => void }) {
  const [busca, setBusca] = useState("");
  // A ordem é a de quando abriu: quem ganha o link não pula de lugar na hora.
  const [ordem] = useState(() => new Map([...rows].sort((a, b) => Number(!!a.pin) - Number(!!b.pin)).map((c, i) => [c.id, i])));
  const q = semAcento(busca);
  const lista = rows.filter((c) => !q || semAcento(c.nome).includes(q)).sort((a, b) => (ordem.get(a.id) ?? 0) - (ordem.get(b.id) ?? 0));
  return (
    <QuadroJanela titulo="Enviar app" largura="g" onFechar={onFechar}>
      <p className="text-[15px] text-texto-suave">Cada pessoa tem o próprio link: instala o app Motelli Equipe, entra com o código ou o QR e cria um PIN.</p>
      <input type="search" aria-label="Buscar pelo nome" placeholder="Nome" value={busca} onChange={(e) => setBusca(e.target.value)} className="campo mt-3 w-full" />
      <ul className="mt-2">
        {lista.map((c) => {
          const s = situacaoApp(c);
          return (
            <li key={c.id} className="flex flex-wrap items-center gap-2 border-t border-borda py-2.5 first:border-t-0">
              <span className="flex min-w-0 flex-1 basis-52 items-center gap-2"><span className="text-[15.5px] font-semibold text-texto [overflow-wrap:anywhere]">{c.nome}</span><span className={s.classe}>{s.texto}</span></span>
              {c.token ? (
                <span className="flex gap-2 max-sm:w-full">
                  <CopiarLink c={c} className="max-sm:flex-1" />
                  {zapDe(c) && <EnviarNoZap c={c} className="btn-grafite max-sm:flex-1">WhatsApp</EnviarNoZap>}
                </span>
              ) : <GerarLink c={c} className="btn-mini max-sm:w-full" />}
            </li>
          );
        })}
        {lista.length === 0 && <li className="py-8 text-center text-texto-suave">Ninguém com esse nome.</li>}
      </ul>
    </QuadroJanela>
  );
}
