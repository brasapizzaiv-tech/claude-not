"use client";

// Folgas (dez/2026): tudo numa tela. De um lado, o que espera resposta (ou o dia
// escolhido); do outro, o calendário com quem está de folga.
import { useMemo, useState } from "react";
import { confirmar, perguntar } from "@/components/dialogo";
import { BotaoAcao } from "@/components/enviar";
import { gravar } from "@/components/gravar";
import { Icone } from "@/components/icone";
import { QuadroJanela } from "@/components/janela";
import { PainelAoLado } from "@/components/painel-ao-lado";
import { Etiqueta } from "@/components/pecas";
import {
  contar, DIAS, dow, fmtData, GRUPOS, GRUPO_KEYS, iso, limiteDe, MESES,
  type Ajustes, type Bloqueios, type Funcionario, type GrupoKey, type Limites, type Pedido,
} from "@/lib/folgas";
import { avaliarPedido, ondeFolga, quandoPediu, ROTULO, situacaoDoDia, type Base } from "@/lib/folgas-tela";
import { decidirPedido, definirAjuste, destravarData, excluirPedido, limparAjuste, reabrirPedido, travarData } from "./actions";
import { JanelaLancar, JanelaLimites } from "./janelas";

const DIAS_INTEIROS = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];
const dm = (d: string) => fmtData(d).slice(0, 5);
const grupoDoPedido = (p: Pedido, f: Funcionario) => (p.grupo_alvo as GrupoKey) || f.grupo;

/** A bolinha do grupo (a cor é fixa, a mesma do app da equipe). */
export function Bolinha({ grupo }: { grupo: GrupoKey }) {
  return <i aria-hidden className="inline-block size-2 shrink-0 rounded-full" style={{ background: GRUPOS[grupo]?.cor }} />;
}

export function GestaoFolgas({ equipe, pedidos, limitesRows, ajustesRows, bloqueiosRows, hojeIso }: {
  equipe: Funcionario[];
  pedidos: Pedido[];
  limitesRows: { grupo: string; dia_semana: number; limite: number | null }[];
  ajustesRows: { data: string; grupo: string; limite: number }[];
  bloqueiosRows: { data: string; motivo: string }[];
  hojeIso: string;
}) {
  const [dia, setDia] = useState<string | null>(null);
  const [janela, setJanela] = useState<"limites" | "lancar" | "negados" | null>(null);

  const b: Base = useMemo(() => {
    const limites: Limites = {}, ajustes: Ajustes = {}, bloqueios: Bloqueios = {};
    for (const r of limitesRows) (limites[r.grupo] ||= {})[r.dia_semana] = r.limite;
    for (const r of ajustesRows) (ajustes[r.data] ||= {})[r.grupo] = r.limite;
    for (const r of bloqueiosRows) bloqueios[r.data] = r.motivo;
    return { equipe, pedidos, byId: new Map(equipe.map((f) => [f.id, f])), limites, ajustes, bloqueios, hojeIso };
  }, [equipe, pedidos, limitesRows, ajustesRows, bloqueiosRows, hojeIso]);
  const negados = pedidos.filter((p) => p.status === "Negado" && b.byId.has(p.funcionario_id)).slice(-15).reverse();

  return (
    <div className="pagina">
      <div className="mb-4 flex flex-wrap items-center gap-x-2 gap-y-3">
        <h1 className="titulo-pagina mr-auto">Folgas</h1>
        <div className="flex gap-2 max-sm:w-full">
          <button type="button" onClick={() => setJanela("limites")} className="btn-secundario max-sm:flex-1">Limites</button>
          <button type="button" onClick={() => setJanela("lancar")} className="btn-principal max-sm:flex-1">Lançar folga</button>
        </div>
      </div>

      <div className="grid items-start gap-4 min-[1200px]:grid-cols-[392px_minmax(0,1fr)]">
        <div className={dia ? "min-[1200px]:hidden" : ""}>
          <Esperando b={b} negados={negados.length} aoVerNegados={() => setJanela("negados")} />
        </div>
        {dia && <PainelDoDia key={dia} b={b} data={dia} aoFechar={() => setDia(null)} />}
        <Calendario b={b} dia={dia} aoEscolher={(d) => setDia(d === dia ? null : d)} />
      </div>

      {janela === "limites" && <JanelaLimites limites={b.limites} onFechar={() => setJanela(null)} />}
      {janela === "lancar" && <JanelaLancar b={b} dataInicial={dia ?? ""} onFechar={() => setJanela(null)} />}
      {janela === "negados" && (
        <QuadroJanela titulo="Negados recentes" onFechar={() => setJanela(null)} fundoFecha>
          <ul className="divide-y divide-borda">
            {negados.map((p) => (
              <li key={p.id} className="flex items-center gap-3 py-2.5">
                <div className="min-w-0 flex-1">
                  <p className="text-[15px] font-semibold text-texto">{b.byId.get(p.funcionario_id)!.nome}, {fmtData(p.data)}</p>
                  <p className="text-[13.5px] text-texto-suave [overflow-wrap:anywhere]">
                    {p.motivo_negativa || "Sem motivo escrito"}{p.criado_em ? `. Pedida em ${fmtData(p.criado_em.slice(0, 10))}` : ""}
                  </p>
                </div>
                <BotaoAcao aoClicar={() => gravar(() => reabrirPedido(p.id))} className="btn-mini shrink-0">Reabrir</BotaoAcao>
              </li>
            ))}
            {!negados.length && <li className="py-4 text-[15px] text-texto-suave">Nenhum pedido negado.</li>}
          </ul>
        </QuadroJanela>
      )}
    </div>
  );
}

// ---------- Esperando resposta ----------
function Esperando({ b, negados, aoVerNegados }: { b: Base; negados: number; aoVerNegados: () => void }) {
  const lista = b.pedidos.filter((p) => p.status === "Pendente" && b.byId.has(p.funcionario_id));
  return (
    <section aria-labelledby="titulo-esperando" className="cartao">
      <div className="flex items-center gap-2 px-[18px] pb-3 pt-4">
        <h2 id="titulo-esperando" className="font-numero text-lg font-bold text-texto">Esperando resposta</h2>
        {lista.length > 0 && <Etiqueta>{lista.length}</Etiqueta>}
      </div>
      {!lista.length && <p className="border-t border-borda px-[18px] py-4 text-[15px] text-texto-suave">Nada esperando decisão.</p>}
      {lista.map((p) => <PedidoEsperando key={p.id} b={b} p={p} f={b.byId.get(p.funcionario_id)!} />)}
      {negados > 0 && <div className="border-t border-borda px-[18px] py-3"><button type="button" onClick={aoVerNegados} className="btn-mini">Negados recentes ({negados})</button></div>}
    </section>
  );
}

function PedidoEsperando({ b, p, f }: { b: Base; p: Pedido; f: Funcionario }) {
  const { passa, avisos } = avaliarPedido(b, p);
  const motivo = p.motivo?.trim();

  async function negar() {
    // Recusou ou a internet caiu: volta com o que já estava escrito.
    for (let texto: string | null = ""; ;) {
      texto = await perguntar(`Negar a folga de ${f.nome} em ${dm(p.data)}?`, texto, { detalhe: "Escreva o motivo. A pessoa lê no app.", okTexto: "Negar" });
      if (texto === null || (await gravar(() => decidirPedido(p.id, false, texto!)))) return;
    }
  }

  return (
    <article aria-label={`Pedido de ${f.nome}`} className="border-t border-borda px-[18px] py-3.5">
      <div className="flex items-baseline justify-between gap-3">
        <h3 className="min-w-0 text-[15.5px] font-semibold text-texto [overflow-wrap:anywhere]">{f.nome}</h3>
        <span className="shrink-0 font-numero text-[15.5px] font-semibold text-texto">{DIAS[dow(p.data)]}, {dm(p.data)}</span>
      </div>
      <p className="mt-0.5 flex items-center gap-1.5 text-[13.5px] text-texto-suave">
        <Bolinha grupo={grupoDoPedido(p, f)} />{[ondeFolga(p, f), f.funcao, f.vinculo].filter(Boolean).join(" · ")}
      </p>
      <p className="mt-1.5 text-[15px] text-texto [overflow-wrap:anywhere]">
        {motivo ? `${motivo}${/[.!?]$/.test(motivo) ? "" : "."} ` : ""}
        <span title={p.criado_em ? `Pedida em ${fmtData(p.criado_em.slice(0, 10))}` : undefined}>{quandoPediu(p, b.hojeIso)}</span>
      </p>
      <div className="mb-2.5 mt-2 flex flex-wrap gap-2">{avisos.map((a) => <Etiqueta key={a.texto} tom={a.tom}>{a.texto}</Etiqueta>)}</div>
      <div className="flex gap-2">
        <BotaoAcao aoClicar={() => gravar(() => decidirPedido(p.id, true))} className={`${passa ? "btn-grafite" : "btn-principal"} !min-h-11 flex-[1.7] whitespace-nowrap !text-[15px]`}>{passa ? "Aprovar mesmo assim" : "Aprovar"}</BotaoAcao>
        <BotaoAcao aoClicar={negar} className="btn-mini flex-1 !text-[15px]">Negar</BotaoAcao>
      </div>
    </article>
  );
}

// ---------- O dia escolhido ----------
const BLOCO = "border-t border-borda px-[18px] py-3";
const TITULO = "mb-1 text-[13.5px] font-semibold text-texto-suave";

function PainelDoDia({ b, data, aoFechar }: { b: Base; data: string; aoFechar: () => void }) {
  const [motivo, setMotivo] = useState("");
  const doDia = b.pedidos.filter((p) => p.data === data && p.status !== "Negado" && b.byId.has(p.funcionario_id));
  const esperando = doDia.filter((p) => p.status === "Pendente").length;
  const deFolga = doDia.length - esperando;
  const resumo = [deFolga ? `${deFolga} de folga` : "Ninguém de folga", esperando ? `${esperando} ${esperando === 1 ? "pedido" : "pedidos"} esperando` : ""].filter(Boolean).join(", ");

  async function excluir(p: Pedido) {
    const nome = b.byId.get(p.funcionario_id)!.nome;
    if (!(await confirmar(`Excluir a folga de ${nome} em ${dm(p.data)}?`, { detalhe: p.status === "Pendente" ? "O pedido some sem resposta. Para responder, use Negar." : undefined, perigo: true, okTexto: "Excluir" }))) return;
    await gravar(() => excluirPedido(p.id));
  }

  return (
    <PainelAoLado rotuladoPor="titulo-dia" aoFechar={aoFechar} esquerda>
      <div className="flex items-start gap-3 px-[18px] pb-3 pt-4">
        <div className="min-w-0 flex-1">
          <h2 id="titulo-dia" className="font-numero text-lg font-bold text-texto">{DIAS_INTEIROS[dow(data)]}, {dm(data)}</h2>
          <p className="text-[13.5px] text-texto-suave">{resumo}</p>
        </div>
        <button type="button" aria-label="Fechar" onClick={aoFechar} className="btn-icone"><Icone nome="fechar" tamanho={18} /></button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <section aria-label="Vagas de folga" className={BLOCO}>
          <h3 className={TITULO}>Vagas de folga neste dia{esperando ? ", contando os pedidos" : ""}</h3>
          <ul>
            {GRUPO_KEYS.map((g) => {
              const limite = limiteDe(data, g, b.limites, b.ajustes);
              const fecha = limite === null || limite === undefined;
              const usadas = contar(b.pedidos, data, g, true, b.byId);
              return (
                <li key={g} className="flex min-h-[52px] items-center gap-2 text-[15px]">
                  <Bolinha grupo={g} />
                  <span className={`min-w-0 flex-1 ${fecha ? "text-texto-suave" : "text-texto"}`}>{ROTULO[g]}</span>
                  {fecha ? <span className="text-[13.5px] text-texto-suave">Não trabalha</span> : (
                    <>
                      <BotaoAcao aria-label={`Uma vaga a menos em ${ROTULO[g]}`} disabled={limite <= 0} aoClicar={() => gravar(() => definirAjuste(data, g, limite - 1))} className="btn-icone"><Icone nome="menos" tamanho={18} /></BotaoAcao>
                      <b className={`w-[58px] text-center font-numero font-semibold ${usadas >= limite ? "text-urgente-texto" : "text-texto"}`}>{usadas} de {limite}</b>
                      <BotaoAcao aria-label={`Uma vaga a mais em ${ROTULO[g]}`} aoClicar={() => gravar(() => definirAjuste(data, g, limite + 1))} className="btn-icone"><Icone nome="novo" tamanho={18} /></BotaoAcao>
                    </>
                  )}
                </li>
              );
            })}
          </ul>
          {b.ajustes[data] && <BotaoAcao aoClicar={() => gravar(() => limparAjuste(data))} className="btn-mini mt-1">Voltar ao limite padrão</BotaoAcao>}
        </section>

        {doDia.length > 0 && (
          <section aria-label="De folga" className={BLOCO}>
            <h3 className={TITULO}>De folga</h3>
            <ul>
              {doDia.map((p) => {
                const f = b.byId.get(p.funcionario_id)!;
                return (
                  <li key={p.id} className="flex min-h-[52px] items-center gap-2.5 text-[15px] text-texto">
                    <span className="min-w-0 flex-1">
                      <span className="block [overflow-wrap:anywhere]">{f.nome}</span>
                      <span className="flex items-center gap-1.5 text-[13.5px] text-texto-suave"><Bolinha grupo={grupoDoPedido(p, f)} />{ondeFolga(p, f)}{p.status === "Pendente" ? ", esperando resposta" : ""}</span>
                    </span>
                    <BotaoAcao aria-label={`Excluir a folga de ${f.nome}`} aoClicar={() => excluir(p)} className="btn-icone btn-perigo"><Icone nome="lixeira" tamanho={18} /></BotaoAcao>
                  </li>
                );
              })}
            </ul>
          </section>
        )}

        <section aria-label="Travar a data" className={BLOCO}>
          {b.bloqueios[data] ? (
            <div className="flex items-center gap-3">
              <p className="min-w-0 flex-1 text-[15px] text-texto [overflow-wrap:anywhere]"><Icone nome="cadeado" tamanho={15} className="mr-1.5 inline-block align-[-2px]" />Travado: {b.bloqueios[data]}</p>
              <BotaoAcao aoClicar={() => gravar(() => destravarData(data))} className="btn-mini shrink-0">Destravar</BotaoAcao>
            </div>
          ) : (
            <>
              <h3 className={TITULO}>Travar a data</h3>
              <div className="flex gap-2">
                <input aria-label="Motivo da trava" value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Motivo (ex.: evento)" className="campo min-w-0 flex-1" />
                <BotaoAcao disabled={!motivo.trim()} aoClicar={() => gravar(() => travarData(data, motivo))} className="btn-mini shrink-0">Travar</BotaoAcao>
              </div>
            </>
          )}
          <p className="mt-2 text-[13.5px] text-texto-suave">{b.bloqueios[data] ? "Ninguém pede esta data pelo app. Você ainda pode lançar." : "Travada, ninguém pede a data pelo app. Você ainda pode lançar."}</p>
        </section>
      </div>
    </PainelAoLado>
  );
}

// ---------- Calendário ----------
function Calendario({ b, dia, aoEscolher }: { b: Base; dia: string | null; aoEscolher: (data: string) => void }) {
  const [{ ano, mes }, setMes] = useState({ ano: Number(b.hojeIso.slice(0, 4)), mes: Number(b.hojeIso.slice(5, 7)) - 1 });
  const navega = (n: number) => setMes((x) => { const d = new Date(x.ano, x.mes + n, 1); return { ano: d.getFullYear(), mes: d.getMonth() }; });
  const total = new Date(ano, mes + 1, 0).getDate();
  const vazios = new Date(ano, mes, 1).getDay();

  return (
    <section aria-labelledby="titulo-calendario" className="cartao min-w-0 px-2.5 py-4 sm:px-[18px]">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 id="titulo-calendario" className="font-numero text-lg font-bold text-texto max-sm:px-1.5">Quem está de folga</h2>
        <div className="flex items-center gap-2 max-sm:w-full max-sm:justify-between">
          <button type="button" aria-label="Mês anterior" onClick={() => navega(-1)} className="btn-icone"><Icone nome="voltar" tamanho={18} /></button>
          <span aria-live="polite" className="min-w-[136px] text-center font-numero text-[17px] font-semibold text-texto">{MESES[mes]} {ano}</span>
          <button type="button" aria-label="Próximo mês" onClick={() => navega(1)} className="btn-icone"><Icone nome="seguir" tamanho={18} /></button>
        </div>
      </div>
      <div className="grid grid-cols-7 gap-1 sm:gap-1.5">
        {DIAS.map((d) => <span key={d} aria-hidden className="pb-1 text-center text-[13.5px] font-semibold text-texto-suave">{d}</span>)}
        {Array.from({ length: vazios }, (_, i) => <span key={`v${i}`} />)}
        {Array.from({ length: total }, (_, i) => <Dia key={i} b={b} data={iso(ano, mes, i + 1)} aberto={dia === iso(ano, mes, i + 1)} aoEscolher={aoEscolher} />)}
      </div>
      <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[13.5px] text-texto-suave max-sm:px-1.5">
        {GRUPO_KEYS.map((g) => <span key={g} className="inline-flex items-center gap-1.5"><Bolinha grupo={g} />{ROTULO[g]}</span>)}
        <span className="max-sm:hidden">? = esperando resposta</span>
      </div>
    </section>
  );
}

function Dia({ b, data, aberto, aoEscolher }: { b: Base; data: string; aberto: boolean; aoEscolher: (data: string) => void }) {
  const s = situacaoDoDia(b, data);
  const gente = b.pedidos.filter((p) => p.data === data && p.status !== "Negado").flatMap((p) => { const f = b.byId.get(p.funcionario_id); return f ? [{ p, f, g: grupoDoPedido(p, f) }] : []; });
  const n = Number(data.slice(8, 10));
  const nomes = (st: Pedido["status"]) => gente.filter((x) => x.p.status === st).map((x) => x.f.nome).join(", ");
  const falado = [`${DIAS_INTEIROS[dow(data)]}, ${n}`, data === b.hojeIso && "hoje", nomes("Aprovado") && `de folga: ${nomes("Aprovado")}`, nomes("Pendente") && `esperando resposta: ${nomes("Pendente")}`, s.texto].filter(Boolean).join(". ");
  return (
    <button type="button" aria-label={falado} aria-pressed={aberto} onClick={() => aoEscolher(data)}
      className={`flex min-h-[58px] min-w-0 flex-col gap-[3px] rounded-controle p-1.5 text-left text-[13.5px] max-sm:items-center sm:min-h-[92px] sm:px-2 ${aberto ? "bg-destaque shadow-[inset_0_0_0_2px_var(--marca-primaria)]" : s.tipo === "fechado" ? "shadow-[inset_0_0_0_1px_var(--borda)] hover:bg-superficie-suave" : "bg-superficie-suave hover:shadow-[inset_0_0_0_1px_var(--borda-forte)]"}`}>
      <span className={`font-numero text-[15px] font-semibold ${data === b.hojeIso ? "rounded-full bg-texto px-2 text-painel-cartao sm:self-start" : "text-texto"}`}>{n}</span>
      {/* No celular não cabe o nome: uma bolinha por pessoa. */}
      <span className="flex flex-wrap justify-center gap-[3px] sm:hidden">{gente.map((x) => <Bolinha key={x.p.id} grupo={x.g} />)}</span>
      {gente.map(({ p, f, g }) => (
        <span key={p.id} title={f.nome} className={`hidden w-full items-center gap-[5px] sm:flex ${p.status === "Pendente" ? "text-texto-suave" : "font-semibold text-texto"}`}>
          <Bolinha grupo={g} /><span className="truncate">{f.nome.split(" ")[0]}{p.status === "Pendente" ? " ?" : ""}</span>
        </span>
      ))}
      {s.tipo === "cheio" && <span className="text-[12.5px] font-semibold text-urgente-texto sm:hidden">cheio</span>}
      {s.tipo === "travado" && <Icone nome="cadeado" tamanho={14} className="text-texto sm:hidden" />}
      {s.texto && (
        <span className={`mt-auto hidden items-start gap-1 text-[12.5px] leading-snug sm:flex ${s.tipo === "fechado" ? "text-texto-suave" : s.tipo === "cheio" ? "font-semibold text-urgente-texto" : "font-semibold text-texto"}`}>
          {s.tipo === "travado" && <Icone nome="cadeado" tamanho={13} className="mt-0.5 shrink-0" />}<span className="min-w-0 [overflow-wrap:anywhere]">{s.texto}</span>
        </span>
      )}
    </button>
  );
}
