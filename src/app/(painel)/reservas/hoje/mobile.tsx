"use client";

// Tela da recepção: quem falta chegar primeiro, a mesa e o "Chegou". No painel usa
// as ações do painel (login); no app da equipe (/eu/{token}/reservas) recebe as
// ações do app, que conferem código + PIN.
import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { confirmar } from "@/components/dialogo";
import { BotaoAcao } from "@/components/enviar";
import { gravar } from "@/components/gravar";
import { Icone } from "@/components/icone";
import { Filtro, Filtros } from "@/components/pecas";
import { somarDias } from "@/lib/feriados";
import { rotuloMesa } from "@/lib/montar-salao";
import { criancasTexto, diaLongo, especial, gente, notaDaReserva, pessoasTexto, porChegada, temMesa } from "@/lib/reservas-tela";
import { atribuirMesa, marcarChegou } from "../actions";
import { pedirMesa } from "../pedir-mesa";

export type ResMobile = {
  id: string;
  nome: string;
  telefone: string | null;
  turno: string;
  chegada: string | null;
  pessoas: number;
  adultos: number | null;
  criancas: number | null;
  mesa: string | null;
  ocasiao: string | null;
  observacao: string | null;
  status: string;
  chegou_em: string | null;
};

type Resultado = { ok: true } | { ok: false; mensagem?: string; erro?: string };
export type AcoesRecepcao = {
  marcarChegou: (id: string, chegou: boolean) => Promise<Resultado>;
  atribuirMesa: (id: string, mesa: string) => Promise<Resultado>;
};
const hora = (iso: string) => new Date(iso).toLocaleTimeString("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" });

export function ReservasHoje({ dia, hoje, reservas, base = "/reservas/hoje", acoes = { marcarChegou, atribuirMesa }, temMapa = false }: {
  dia: string;
  hoje: string;
  reservas: ResMobile[];
  base?: string;
  acoes?: AcoesRecepcao;
  /** O salão deste dia foi montado (Reservas → Montar o salão). */
  temMapa?: boolean;
}) {
  const router = useRouter();
  const [indo, comecar] = useTransition();
  const [soFaltam, setSoFaltam] = useState(false);
  const irPara = (d: string) => comecar(() => router.push(`${base}?dia=${d}`));

  const faltam = reservas.filter((r) => !r.chegou_em), chegaram = reservas.filter((r) => r.chegou_em);
  const lista = [...faltam.sort(porChegada), ...(soFaltam ? [] : chegaram.sort(porChegada))];
  const doisTurnos = new Set(reservas.map((r) => r.turno)).size > 1;
  const conta: [string, ResMobile[], boolean][] = [["Falta chegar", faltam, true], ["Já chegaram", chegaram, false], ["No total", reservas, false]];

  async function mesa(r: ResMobile) {
    const m = await pedirMesa(r, temMapa);
    if (m !== null && m.trim() !== (r.mesa ?? "") && (await gravar(() => acoes.atribuirMesa(r.id, m)))) router.refresh();
  }
  async function chegou(r: ResMobile, sim: boolean) {
    if (!sim && !(await confirmar(`Desmarcar a chegada de ${r.nome}?`, { okTexto: "Desmarcar" }))) return;
    if (await gravar(() => acoes.marcarChegou(r.id, sim))) router.refresh();
  }

  return (
    <div className="pagina">
      <div className="mb-3.5 flex flex-wrap items-center gap-2">
        <h1 className="titulo-pagina mr-auto max-sm:w-full">{dia === hoje ? "Reservas de hoje" : "Reservas"}</h1>
        <div className="flex items-center gap-2 max-sm:w-full max-sm:justify-between">
          <button type="button" aria-label="Dia anterior" onClick={() => irPara(somarDias(dia, -1))} className="btn-icone"><Icone nome="voltar" tamanho={18} /></button>
          <span aria-live="polite" className="font-numero text-[17px] font-semibold text-texto">{diaLongo(dia)}</span>
          <button type="button" aria-label="Próximo dia" onClick={() => irPara(somarDias(dia, 1))} className="btn-icone"><Icone nome="seguir" tamanho={18} /></button>
        </div>
        {dia !== hoje && <button type="button" onClick={() => irPara(hoje)} className="btn-secundario max-sm:flex-1">Hoje</button>}
        {temMapa && <Link href={`${base}/mapa?dia=${dia}`} className="btn-secundario max-sm:flex-1"><Icone nome="mapa" tamanho={17} />Ver o mapa do salão</Link>}
      </div>

      <div className="mb-3.5 grid grid-cols-3 gap-2 sm:gap-4">
        {conta.map(([nome, l, destaque]) => (
          <div key={nome} className={`${destaque ? "rounded-cartao bg-destaque" : "cartao"} px-3 py-2.5 sm:px-[18px] sm:py-3.5`}>
            <span className="block text-[13.5px] text-texto-suave">{nome}</span>
            <b className="block font-numero text-[26px] font-bold leading-tight text-texto">{l.length}</b>
            <span className="text-[13.5px] text-texto-suave">{pessoasTexto(gente(l))}</span>
          </div>
        ))}
      </div>

      <Filtros rotulo="Mostrar" className="mb-3">
        <Filtro ativo={!soFaltam} contador={reservas.length} aoClicar={() => setSoFaltam(false)}>Todas</Filtro>
        <Filtro ativo={soFaltam} contador={faltam.length} aoClicar={() => setSoFaltam(true)}>Falta chegar</Filtro>
      </Filtros>

      {!lista.length && <p className="cartao px-[18px] py-8 text-center text-[15px] text-texto-suave">{reservas.length ? "Todo mundo já chegou." : "Nenhuma reserva neste dia."}</p>}
      <ul aria-busy={indo || undefined} className={`grid gap-3 sm:grid-cols-2 lg:grid-cols-3 ${indo ? "opacity-60" : ""}`}>
        {lista.map((r) => {
          const nota = notaDaReserva(r);
          return (
            <li key={r.id} aria-label={r.nome} className={`flex min-w-0 flex-col gap-2.5 rounded-cartao px-4 py-3.5 ${r.chegou_em ? "shadow-[inset_0_0_0_1px_var(--borda-forte)]" : "cartao"}`}>
              <div className="flex items-start gap-3">
                <div className="min-w-0 flex-1">
                  <h2 className="flex items-start gap-1.5 text-lg font-semibold leading-snug text-texto">
                    {especial(r) && <Icone nome="bolo" tamanho={17} className="mt-1 shrink-0 text-texto-marca" />}<span className="min-w-0 [overflow-wrap:anywhere]">{r.nome}</span>
                  </h2>
                  <p className="text-[13.5px] text-texto-suave">{[doisTurnos ? r.turno : "", r.chegada, criancasTexto(r.criancas)].filter(Boolean).join(", ") || r.turno}</p>
                </div>
                <p className="shrink-0 text-right"><b className="block font-numero text-[26px] font-bold leading-none text-texto">{r.pessoas}</b><span className="text-[13.5px] text-texto-suave">{r.pessoas === 1 ? "pessoa" : "pessoas"}</span></p>
              </div>
              {nota && <p className="rounded-controle bg-superficie-suave px-3 py-2 text-[15px] text-texto [overflow-wrap:anywhere]">{nota}</p>}
              <div className={`mt-auto grid gap-2 ${dia <= hoje || r.chegou_em ? "grid-cols-2" : ""}`}>
                <BotaoAcao aoClicar={() => mesa(r)} className={`btn-mini !min-h-[52px] min-w-0 !text-[15px] ${temMesa(r) ? "" : "!text-urgente-texto"}`}><span className="min-w-0 [overflow-wrap:anywhere]">{temMesa(r) ? rotuloMesa(r.mesa!) : "Pôr mesa"}</span></BotaoAcao>
                {r.chegou_em
                  ? <BotaoAcao aria-label={`Chegou às ${hora(r.chegou_em)}. Desmarcar a chegada de ${r.nome}`} aoClicar={() => chegou(r, false)} className="btn-mini !min-h-[52px] !text-[15px] !text-ok-texto"><Icone nome="certo" tamanho={17} />Chegou {hora(r.chegou_em)}</BotaoAcao>
                  : dia <= hoje && <BotaoAcao aoClicar={() => chegou(r, true)} className="btn-principal !min-h-[52px]">Chegou</BotaoAcao>}
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
