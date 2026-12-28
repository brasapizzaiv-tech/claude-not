"use client";

// Prêmio assiduidade (dez/2026): uma lista só, com o mês e o trimestre de cada um.
// Ao lado, o total do trimestre e os atestados, ou a pessoa escolhida.
import Link from "next/link";
import { useState } from "react";
import { avisar, confirmar } from "@/components/dialogo";
import { BotaoAcao } from "@/components/enviar";
import { gravar } from "@/components/gravar";
import { Icone } from "@/components/icone";
import { JanelaForm } from "@/components/janela-form";
import { PainelAoLado } from "@/components/painel-ao-lado";
import { Campo, Etiqueta } from "@/components/pecas";
import { ChaveForm } from "@/components/chave";
import { NOME_MES, type ResultadoMes } from "@/lib/assiduidade-core";
import type { ConfigAssiduidade } from "@/lib/assiduidade-server";
import { totalDoTrimestre, type EstadoMes, type PagoTrimestre } from "@/lib/assiduidade-tela";
import { diasPorExtenso, juntar } from "@/lib/colaboradores-tela";
import { MESES } from "@/lib/folgas";
import { apagarAtestado, lancarPremioTrimestre, salvarAtestado, salvarConfigAssiduidade } from "./actions";

export type LinhaPremio = { id: string; nome: string; escala: number[]; resultado: ResultadoMes; meses: EstadoMes[]; receber: number; pago: PagoTrimestre | null };
export type Atestado = { id: string; nome: string; inicio: string; fim: string; motivo: string | null };
type Trimestre = { chave: string; meses: string[]; fim: string; abertos: string[]; pagos: PagoTrimestre[] };

const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const dm = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;
const curto = (m: string) => NOME_MES[Number(m.slice(5, 7)) - 1];
const nomeMes = (m: string) => MESES[Number(m.slice(5, 7)) - 1];
const andar = (mes: string, n: number) => { const [a, m] = mes.split("-").map(Number); return new Date(Date.UTC(a, m - 1 + n, 1)).toISOString().slice(0, 7); };
const TEXTO: Record<Exclude<EstadoMes, null>, { texto: string; tom: "ok" | "urgente" }> = {
  ganhou: { texto: "Ganhou", tom: "ok" }, perdeu: { texto: "Perdeu", tom: "urgente" }, aberto: { texto: "Até agora ok", tom: "ok" },
};
const GRADE = "grid items-center gap-3.5 grid-cols-[minmax(0,1fr)_auto] @[760px]:grid-cols-[minmax(0,1.1fr)_112px_minmax(0,1.15fr)_196px_104px]";

function Selo({ e }: { e: EstadoMes }) {
  return e ? <Etiqueta tom={TEXTO[e].tom}>{TEXTO[e].texto}</Etiqueta> : <span className="text-[13.5px] text-texto-suave">Nada para contar</span>;
}
function Meses({ meses, estados }: { meses: string[]; estados: EstadoMes[] }) {
  return (
    <span className="flex flex-wrap gap-1.5">
      {meses.map((m, i) => {
        const e = estados[i];
        return (
          <span key={m} className={`inline-flex items-center gap-1 rounded-full bg-superficie-suave px-2.5 py-1 text-[13.5px] font-semibold leading-none ${e === "ganhou" ? "text-ok-texto" : e === "perdeu" ? "text-urgente-texto" : "text-texto"}`}>
            {curto(m)}{e === "ganhou" ? <Icone nome="certo" tamanho={14} titulo="ganhou" /> : e === "perdeu" ? <Icone nome="fechar" tamanho={14} titulo="perdeu" /> : null}
          </span>
        );
      })}
    </span>
  );
}
function Receber({ l }: { l: LinhaPremio }) {
  if (!l.pago) return <span className="block font-numero text-[15px] font-semibold text-texto">{brl(l.receber)}</span>;
  return <><span className="block font-numero text-[15px] font-semibold text-ok-texto">{brl(Number(l.pago.valor))}</span><span className="block text-[13.5px] text-texto-suave">na semana de {dm(l.pago.segunda)}</span></>;
}

export function TelaAssiduidade({ mes, hoje, periodo, cfg, linhas, atestados, trimestre, pessoas }: {
  mes: string;
  hoje: string;
  periodo: { de: string; ate: string };
  cfg: ConfigAssiduidade;
  linhas: LinhaPremio[];
  atestados: Atestado[];
  trimestre: Trimestre;
  pessoas: { id: string; nome: string }[];
}) {
  const [aberta, setAberta] = useState<string | null>(null);
  const [janela, setJanela] = useState<"regras" | "atestado" | null>(null);
  const pessoa = linhas.find((l) => l.id === aberta) ?? null;
  const doMes = (l: LinhaPremio) => l.meses[trimestre.meses.indexOf(mes)];

  return (
    <div className="pagina">
      <div className="mb-4 flex flex-wrap items-center gap-x-2 gap-y-3">
        <h1 className="titulo-pagina mr-auto">Prêmio assiduidade</h1>
        <div className="flex items-center gap-2 max-sm:order-last max-sm:w-full max-sm:justify-between">
          <Link href={`/colaboradores/assiduidade?mes=${andar(mes, -1)}`} aria-label="Mês anterior" className="btn-icone"><Icone nome="voltar" tamanho={18} /></Link>
          <span className="min-w-[150px] text-center font-numero text-[17px] font-semibold text-texto">{nomeMes(mes)} {mes.slice(0, 4)}</span>
          <Link href={`/colaboradores/assiduidade?mes=${andar(mes, 1)}`} aria-label="Próximo mês" className="btn-icone"><Icone nome="seguir" tamanho={18} /></Link>
        </div>
        <div className="flex gap-2 max-sm:w-full">
          <button type="button" onClick={() => setJanela("regras")} className="btn-secundario max-sm:flex-1">Regras</button>
          <button type="button" onClick={() => setJanela("atestado")} className="btn-principal whitespace-nowrap max-sm:flex-auto">Registrar atestado</button>
        </div>
      </div>
      {!cfg.ativo && <p className="mb-4 rounded-controle bg-aviso-fundo px-4 py-3 text-[15px] text-aviso-texto">O prêmio está desligado. Para ligar, abra as Regras.</p>}

      <div className="flex flex-col gap-4 min-[1200px]:grid min-[1200px]:grid-cols-[minmax(0,1fr)_372px] min-[1200px]:items-start">
        <div className="@container min-w-0">
          <div className="cartao p-2">
            <div aria-hidden className={`${GRADE} rotulo hidden px-3 pb-2 pt-2 @[760px]:grid`}>
              <span>Pessoa</span><span>Atraso</span><span>{nomeMes(mes)}</span><span>Trimestre</span><span className="text-right">A receber</span>
            </div>
            <ul>
              {linhas.map((l) => {
                const r = l.resultado, esta = aberta === l.id, passou = r.atrasoTotal > cfg.tolerancia_min;
                const atraso = `${r.atrasoTotal} de ${cfg.tolerancia_min} min`;
                return (
                  <li key={l.id} className="border-t border-borda first:border-t-0">
                    <button type="button" aria-expanded={esta} onClick={() => setAberta(esta ? null : l.id)}
                      className={`${GRADE} min-h-[60px] w-full rounded-controle px-3 py-2 text-left ${esta ? "bg-destaque shadow-[inset_0_0_0_1.5px_var(--marca-primaria)]" : "hover:bg-superficie-suave"}`}>
                      <span className="min-w-0">
                        <span className="block text-[15.5px] font-semibold text-texto [overflow-wrap:anywhere]">{l.nome}</span>
                        <span className="block text-[13.5px] text-texto-suave">{diasPorExtenso(l.escala) || "Sem dias no cadastro"}<span className={`@[760px]:hidden ${passou ? "font-semibold text-urgente-texto" : ""}`}>, {atraso}</span></span>
                        <span className="mt-1.5 block @[760px]:hidden"><Meses meses={trimestre.meses} estados={l.meses} /></span>
                      </span>
                      <span className={`hidden font-numero text-[15px] font-semibold @[760px]:block ${passou ? "text-urgente-texto" : "text-texto"}`}>{atraso}</span>
                      <span className="min-w-0 @max-[760px]:text-right">
                        <Selo e={doMes(l)} />
                        {r.motivos.length > 0 && <span className="mt-0.5 hidden text-[13.5px] text-texto-suave @[760px]:block">{r.motivos.join(", ")}</span>}
                        <span className="mt-1.5 block @[760px]:hidden"><Receber l={l} /></span>
                      </span>
                      <span className="hidden @[760px]:block"><Meses meses={trimestre.meses} estados={l.meses} /></span>
                      <span className="hidden text-right @[760px]:block"><Receber l={l} /></span>
                    </button>
                  </li>
                );
              })}
              {!linhas.length && <li className="px-4 py-8 text-center text-[15px] text-texto-suave">Ninguém marcado “Bate ponto no relógio” em <Link href="/colaboradores" className="link">Colaboradores</Link>.</li>}
            </ul>
          </div>
          <p className="mt-3 px-1 text-[13.5px] text-texto-suave">
            {brl(cfg.valor_mes)} por mês sem falta, folga pedida ou atestado, e com até {cfg.tolerancia_min} min de atraso somados. O prêmio entra no acerto da <Link href="/colaboradores/semana" className="link">Semana e 10%</Link> a cada 3 meses.
          </p>
          <p className="mt-1 px-1 text-[13.5px] text-texto-suave">Período de {dm(periodo.de)} a {dm(periodo.ate)}{cfg.inicio ? `, contando desde ${dm(cfg.inicio)}` : ""}. Falta só conta em dia que já passou.</p>
        </div>

        <div className={`contents ${pessoa ? "min-[1200px]:hidden" : "min-[1200px]:grid"} min-[1200px]:gap-4`}>
          <Total trimestre={trimestre} linhas={linhas} hoje={hoje} />
          <Atestados lista={atestados} />
        </div>
        {pessoa && <PainelPessoa key={pessoa.id} l={pessoa} mes={mes} estado={doMes(pessoa)} trimestre={trimestre} tolerancia={cfg.tolerancia_min} aoFechar={() => setAberta(null)} />}
      </div>

      {janela === "regras" && <JanelaRegras cfg={cfg} onFechar={() => setJanela(null)} />}
      {janela === "atestado" && (
        <JanelaForm titulo="Registrar atestado" salvar="Registrar" onFechar={() => setJanela(null)}
          acao={async (fd) => { const r = await salvarAtestado(fd); return r.ok ? r : { ok: false, mensagem: r.erro }; }}>
          <div className="grid gap-4 sm:grid-cols-2">
            <Campo rotulo="Pessoa" className="sm:col-span-2">
              <select name="colaborador_id" required defaultValue="" className="campo w-full">
                <option value="" disabled>Escolha a pessoa</option>
                {pessoas.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
              </select>
            </Campo>
            <Campo rotulo="De"><input type="date" name="inicio" required defaultValue={hoje} className="campo w-full" /></Campo>
            <Campo rotulo="Até"><input type="date" name="fim" defaultValue={hoje} className="campo w-full" /></Campo>
            <Campo rotulo="Motivo (opcional)" className="sm:col-span-2"><input name="motivo" maxLength={200} className="campo w-full" /></Campo>
          </div>
        </JanelaForm>
      )}
    </div>
  );
}

// ---------- O total do trimestre ----------
function Total({ trimestre, linhas, hoje }: { trimestre: Trimestre; linhas: LinhaPremio[]; hoje: string }) {
  const acabou = hoje > trimestre.fim;
  const t = totalDoTrimestre(linhas, trimestre.pagos);
  const abertos = juntar(trimestre.abertos.map((m) => nomeMes(m).toLowerCase()));
  const quem = t.pessoas ? `para ${t.pessoas} ${t.pessoas === 1 ? "pessoa" : "pessoas"}` : "Ninguém ganhou ainda";
  async function lancar() {
    if (!(await confirmar("Lançar o prêmio deste trimestre no acerto desta semana?", { detalhe: "Entra como extra de cada pessoa na Semana e 10%. Quem já recebeu não recebe de novo.", okTexto: "Lançar" }))) return;
    const r = await gravar(() => lancarPremioTrimestre(trimestre.chave));
    if (r) await avisar(r.n ? `Lançado para ${r.n} ${r.n === 1 ? "pessoa" : "pessoas"}: ${brl(r.total)}.` : "Ninguém a receber.", r.n ? `Está no acerto da semana de ${dm(r.segunda)}, na Semana e 10%.` : "Quem ganhou já teve o prêmio lançado.");
  }
  return (
    <section aria-label="Trimestre" className="cartao-foco px-5 py-[18px] max-[1199px]:order-first">
      <p className="text-sm font-semibold text-painel-foco-rotulo">Trimestre: {juntar(trimestre.meses.map(curto))}</p>
      <p className="my-1 font-numero text-[32px] font-bold leading-tight">{brl(t.valor)}</p>
      <p className="text-[14.5px] opacity-85">
        {t.lancado ? `Já lançado ${quem}.` : acabou ? `${quem}.` : `${quem}, sem contar ${abertos}. Dá para lançar depois de ${dm(trimestre.fim)}.`}
      </p>
      <BotaoAcao aoClicar={lancar} disabled={!acabou || t.lancado || !t.pessoas} className={`${acabou && !t.lancado && t.pessoas ? "btn-principal" : "btn-foco"} mt-3.5 w-full`}>Lançar no acerto da semana</BotaoAcao>
    </section>
  );
}

function Atestados({ lista }: { lista: Atestado[] }) {
  async function excluir(a: Atestado) {
    if (await confirmar(`Excluir o atestado de ${a.nome}?`, { detalhe: "Os dias voltam a contar como falta, se não houver batida.", perigo: true, okTexto: "Excluir" })) await gravar(() => apagarAtestado(a.id));
  }
  return (
    <section aria-label="Atestados" className="cartao px-[18px] pb-2 pt-4 max-[1199px]:order-last">
      <h2 className="mb-2 font-numero text-lg font-bold text-texto">Atestados</h2>
      <ul>
        {lista.map((a) => (
          <li key={a.id} className="flex min-h-[56px] items-center gap-3 border-t border-borda py-1.5">
            <div className="min-w-0 flex-1">
              <p className="text-[15.5px] font-semibold leading-snug text-texto [overflow-wrap:anywhere]">{a.nome}</p>
              <p className="text-[13.5px] text-texto-suave [overflow-wrap:anywhere]">{dm(a.inicio)}{a.fim !== a.inicio ? ` a ${dm(a.fim)}` : ""}{a.motivo ? `, ${a.motivo}` : ""}</p>
            </div>
            <BotaoAcao aria-label={`Excluir o atestado de ${a.nome}`} title="Excluir" aoClicar={() => excluir(a)} className="btn-icone btn-perigo"><Icone nome="lixeira" tamanho={18} /></BotaoAcao>
          </li>
        ))}
        {!lista.length && <li className="border-t border-borda py-3.5 text-[15px] text-texto-suave">Nenhum atestado registrado.</li>}
      </ul>
    </section>
  );
}

// ---------- A pessoa escolhida ----------
function Dado({ nome, cor = "text-texto", children }: { nome: string; cor?: string; children: React.ReactNode }) {
  return <div className="flex items-baseline justify-between gap-4 py-1 text-[15px]"><dt className="shrink-0 text-texto-suave">{nome}</dt><dd className={`min-w-0 text-right font-semibold ${cor}`}>{children}</dd></div>;
}
const BLOCO = "border-t border-borda px-5 py-3.5";
const TITULO = "mb-1.5 text-[13.5px] font-semibold text-texto-suave";

function PainelPessoa({ l, mes, estado, trimestre, tolerancia, aoFechar }: { l: LinhaPremio; mes: string; estado: EstadoMes; trimestre: Trimestre; tolerancia: number; aoFechar: () => void }) {
  const r = l.resultado;
  const datas = (d: string[], nenhuma: string) => (d.length ? juntar(d.map(dm)) : nenhuma);
  return (
    <PainelAoLado rotuladoPor="titulo-premio" aoFechar={aoFechar} solto>
      <div className="flex items-start gap-3 px-5 pb-3 pt-4">
        <div className="min-w-0 flex-1">
          <h2 id="titulo-premio" className="font-numero text-lg font-bold text-texto [overflow-wrap:anywhere]">{l.nome}</h2>
          <p className="text-[13.5px] text-texto-suave">{nomeMes(mes)}: {estado ? TEXTO[estado].texto.toLowerCase() : "nada para contar"}{r.motivos.length ? `, ${r.motivos.join(", ")}` : ""}</p>
        </div>
        <button type="button" aria-label="Fechar" onClick={aoFechar} className="btn-icone"><Icone nome="fechar" tamanho={18} /></button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <section aria-label="Atrasos" className={BLOCO}>
          <h3 className={TITULO}>Atrasos, {r.atrasoTotal} min somados de {tolerancia}</h3>
          <dl>
            {r.atrasos.map((a) => <Dado key={a.dia} nome={`${dm(a.dia)}, chegou ${a.chegou}`} cor="text-urgente-texto">{a.min} min</Dado>)}
            {!r.atrasos.length && <p className="text-[15px] text-texto">Nenhum atraso.</p>}
          </dl>
        </section>
        <dl className={BLOCO}>
          <Dado nome="Dias na escala">{r.esperados}</Dado>
          <Dado nome="Faltas" cor={r.faltas.length ? "text-urgente-texto" : undefined}>{datas(r.faltas, "Nenhuma")}</Dado>
          <Dado nome="Folgas pedidas">{datas(r.folgas, "Nenhuma")}</Dado>
          <Dado nome="Atestados">{datas(r.atestados, "Nenhum")}</Dado>
        </dl>
        <section aria-label="Trimestre" className={BLOCO}>
          <h3 className={TITULO}>Trimestre</h3>
          <dl>
            {trimestre.meses.map((m, i) => { const e = l.meses[i]; return <Dado key={m} nome={nomeMes(m)} cor={e === "perdeu" ? "text-urgente-texto" : e ? "text-ok-texto" : undefined}>{e ? TEXTO[e].texto : "—"}</Dado>; })}
            {l.pago ? <Dado nome={`Pago na semana de ${dm(l.pago.segunda)}`} cor="text-ok-texto">{brl(Number(l.pago.valor))}</Dado> : <Dado nome="A receber">{brl(l.receber)}</Dado>}
          </dl>
        </section>
        <div className={BLOCO}><Link href={`/colaboradores/ponto?p=${l.id}`} className="btn-mini w-full">Ver o ponto</Link></div>
      </div>
    </PainelAoLado>
  );
}

// ---------- Regras ----------
function JanelaRegras({ cfg, onFechar }: { cfg: ConfigAssiduidade; onFechar: () => void }) {
  const numero = (nome: string, valor: number, modo: "numeric" | "decimal" = "numeric") => <input name={nome} defaultValue={String(valor).replace(".", ",")} inputMode={modo} required className="campo w-full" />;
  return (
    <JanelaForm titulo="Regras do prêmio" largura="g" salvar="Salvar regras" onFechar={onFechar} acao={salvarConfigAssiduidade}>
      <ChaveForm nome="ativo" inicial={cfg.ativo} rotulo="Prêmio ligado" />
      <div className="grid gap-4 border-t border-borda pt-4 sm:grid-cols-2">
        <Campo rotulo="Prêmio por mês (R$)">{numero("valor_mes", cfg.valor_mes, "decimal")}</Campo>
        <Campo rotulo="Atraso somado que pode no mês (min)">{numero("tolerancia_min", cfg.tolerancia_min)}</Campo>
        <Campo rotulo="Atraso que não conta no dia (min)" dica="Passou disso, conta inteiro. Vale no prêmio e no ponto.">{numero("tolerancia_batida_min", cfg.tolerancia_batida_min)}</Campo>
        <Campo rotulo="Limite do dia no ponto (min)" dica="Se o dia somar mais que isso, os minutinhos também contam. Não mexe no prêmio.">{numero("limite_diario_min", cfg.limite_diario_min)}</Campo>
        <Campo rotulo="O mês começa no dia">{numero("dia_inicio_mes", cfg.dia_inicio_mes)}</Campo>
        <Campo rotulo="Contar desde"><input type="date" name="inicio" defaultValue={cfg.inicio ?? ""} className="campo w-full" /></Campo>
      </div>
      <h3 className="mt-6 text-[15px] font-semibold text-texto">Horário do dia</h3>
      <p className="mb-3 text-[13.5px] text-texto-suave">Vale para quem não tem horário próprio na aba Horários do Ponto. Em branco, não trabalha nesse dia.</p>
      <div className="grid gap-x-3 gap-y-2 sm:grid-cols-2">
        {[1, 2, 3, 4, 5, 6, 0].map((d) => (
          <div key={d} className="flex items-center gap-2">
            <span className="w-10 text-[15px] font-semibold text-texto">{["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"][d]}</span>
            <input type="time" name={`entrada_${d}`} aria-label={`Entrada, ${["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"][d]}`} defaultValue={cfg.entradas[String(d)] ?? ""} className="campo min-w-0 flex-1" />
            <span className="text-[13.5px] text-texto-suave">às</span>
            <input type="time" name={`saida_${d}`} aria-label={`Saída, ${["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"][d]}`} defaultValue={cfg.saidas[String(d)] ?? ""} className="campo min-w-0 flex-1" />
          </div>
        ))}
      </div>
    </JanelaForm>
  );
}
