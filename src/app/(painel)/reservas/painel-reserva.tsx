"use client";

// A reserva aberta: o que ela é, os textos do WhatsApp e o que dá para fazer.
import Link from "next/link";
import { confirmar } from "@/components/dialogo";
import { BotaoAcao } from "@/components/enviar";
import { gravar } from "@/components/gravar";
import { Icone } from "@/components/icone";
import { PainelAoLado } from "@/components/painel-ao-lado";
import { Etiqueta } from "@/components/pecas";
import { dataBR } from "@/lib/format";
import { diaCurto, especial, haQuanto, linkWhats, origemTexto, quemVai, situacaoDa, temMesa, TIPOS_MSG, type Reserva } from "@/lib/reservas-tela";
import { apagarReserva, atribuirMesa, definirStatus, marcarChegou } from "./actions";
import { confirmarEAvisar, temMapa, type BaseReservas } from "./comum";
import { pedirMesa } from "./pedir-mesa";

const BLOCO = "border-t border-borda px-[18px] py-3.5";

export function PainelReserva({ b, r, aoFechar, aoEditar, aoVerDia }: { b: BaseReservas; r: Reserva; aoFechar: () => void; aoEditar: () => void; aoVerDia?: () => void }) {
  const s = situacaoDa(r), cancelada = r.status === "cancelada", confirmada = r.status === "confirmada", mapa = temMapa(b, r);
  // Em dia que ainda não veio não há chegada para marcar (só desmarcar, se alguém se enganou).
  const jaPodeChegar = !cancelada && (r.data <= b.hoje || !!r.chegou_em);
  const linhas: [string, string | null][] = [
    ["Pessoas", quemVai(r)],
    ["Mesa", r.mesa?.trim() || "Sem mesa"],
    ["Lugar que pediu", r.lugar ?? "Tanto faz"],
    ["Ocasião", especial(r)],
    ["Nascimento", r.nascimento ? dataBR(r.nascimento) : null],
    ["Telefone", r.telefone],
    ["Veio de", origemTexto(r)],
  ];

  async function mesa() {
    const m = await pedirMesa(r, mapa);
    if (m !== null && m.trim() !== (r.mesa ?? "")) await gravar(() => atribuirMesa(r.id, m));
  }
  async function cancelar() {
    if (!(await confirmar(`Cancelar a reserva de ${r.nome}?`, { detalhe: "Ela sai da conta de lugares e fica em “Canceladas”. A pessoa não é avisada sozinha.", okTexto: "Cancelar a reserva" }))) return;
    await gravar(() => definirStatus(r.id, "cancelada"));
  }
  async function excluir() {
    if (!(await confirmar(`Excluir de vez a reserva de ${r.nome}?`, { detalhe: "Some do sistema e não tem volta. Para só desmarcar, use “Cancelar a reserva”.", perigo: true, okTexto: "Excluir" }))) return;
    if (await gravar(() => apagarReserva(r.id))) aoFechar();
  }

  return (
    <PainelAoLado rotuladoPor="titulo-reserva" aoFechar={aoFechar}>
      <div className="flex items-start gap-3 px-[18px] pb-3 pt-4">
        <div className="min-w-0 flex-1">
          <h2 id="titulo-reserva" className="font-numero text-lg font-bold text-texto [overflow-wrap:anywhere]">{r.nome}</h2>
          <p className="text-[13.5px] text-texto-suave">{diaCurto(r.data)}, {r.turno.toLowerCase()}{r.chegada ? `, chega ${r.chegada}` : ""}</p>
          <div className="mt-1.5 flex flex-wrap items-center gap-2">
            <Etiqueta tom={s.tom}>{s.texto}</Etiqueta>
            {!confirmada && !cancelada && r.criado_em && <span suppressHydrationWarning className="text-[13.5px] text-texto-suave">Pediu {haQuanto(r.criado_em)}</span>}
          </div>
        </div>
        <button type="button" aria-label="Fechar" onClick={aoFechar} className="btn-icone"><Icone nome="fechar" tamanho={18} /></button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className={`${BLOCO} grid grid-cols-2 gap-2`}>
          {!confirmada && <>
            <BotaoAcao aoClicar={() => confirmarEAvisar(r, b.mensagens)} className="btn-grafite !min-h-[46px] whitespace-nowrap !text-[15px]">Confirmar e avisar</BotaoAcao>
            <BotaoAcao aoClicar={() => gravar(() => definirStatus(r.id, "confirmada"))} className="btn-mini !min-h-[46px] !text-[15px]">Só confirmar</BotaoAcao>
          </>}
          {jaPodeChegar && <BotaoAcao aoClicar={() => gravar(() => marcarChegou(r.id, !r.chegou_em))} className={`${confirmada && !r.chegou_em ? "btn-grafite" : "btn-mini"} !min-h-[46px] !text-[15px]`}>{r.chegou_em ? "Desmarcar chegada" : "Chegou"}</BotaoAcao>}
          <button type="button" onClick={aoEditar} className={`btn-mini !min-h-[46px] !text-[15px] ${jaPodeChegar ? "" : "col-span-2"}`}>Editar</button>
          {aoVerDia && <button type="button" onClick={aoVerDia} className="btn-mini col-span-2 !text-[15px]">Ver o dia inteiro</button>}
        </div>

        <div className={BLOCO}>
          <dl className="grid gap-1.5">
            {linhas.filter(([, v]) => v).map(([k, v]) => (
              <div key={k} className="flex items-baseline justify-between gap-4 text-[15px]">
                <dt className="shrink-0 text-texto-suave">{k}</dt>
                <dd className={`text-right font-semibold [overflow-wrap:anywhere] ${k === "Mesa" && !temMesa(r) && !cancelada ? "text-urgente-texto" : "text-texto"}`}>{v}</dd>
              </div>
            ))}
          </dl>
          {r.observacao?.trim() && <p className="mt-2.5 whitespace-pre-line rounded-controle bg-superficie-suave px-3.5 py-2.5 text-[15px] text-texto [overflow-wrap:anywhere]">{r.observacao}</p>}
          {!cancelada && (
            <div className="mt-3 flex flex-wrap gap-2">
              <BotaoAcao aoClicar={mesa} className="btn-mini">{temMesa(r) ? "Mudar a mesa" : "Pôr mesa"}</BotaoAcao>
              {mapa && <Link href={`/reservas/salao?dia=${r.data}&turno=${encodeURIComponent(r.turno)}`} className="btn-mini"><Icone nome="mapa" tamanho={16} />Mudar no mapa</Link>}
            </div>
          )}
          {mapa && !cancelada && <p className="mt-2 text-[13.5px] text-texto-suave">O mapa deste dia já está montado. A mesa escrita aqui não muda o mapa.</p>}
        </div>

        <section aria-labelledby="titulo-zap" className={BLOCO}>
          <h3 id="titulo-zap" className="mb-2 text-[13.5px] font-semibold text-texto-suave">Avisar no WhatsApp</h3>
          <div className="grid gap-2">
            {TIPOS_MSG.map(([tipo, nome]) => (
              <a key={tipo} href={linkWhats(r, tipo, b.mensagens)} target="_blank" rel="noopener" className="btn-mini !justify-start !gap-2.5 !text-[15px]"><Icone nome="zap" tamanho={17} />{nome}</a>
            ))}
          </div>
          <p className="mt-2 text-[13.5px] text-texto-suave">Abre a conversa com o texto pronto. Você envia.</p>
        </section>

        <div className={`${BLOCO} flex gap-2`}>
          {!cancelada && <BotaoAcao aoClicar={cancelar} className="btn-mini flex-[1.4] whitespace-nowrap">Cancelar a reserva</BotaoAcao>}
          <BotaoAcao aoClicar={excluir} className="btn-mini btn-perigo flex-1">Excluir</BotaoAcao>
        </div>
      </div>
    </PainelAoLado>
  );
}
