"use client";

// Aba Pagar: uma linha por pessoa; o que se ajusta (extra, desconto, fiado, cofre,
// desfazer) abre no painel ao lado. O quadro escuro lança os marcados.
import { Icone } from "@/components/icone";
import { Tabela } from "@/components/pecas";
import { brl } from "@/lib/equipe";
import { diasENoites, plural, type FiltroTurno, type LinhaPagar } from "./linha";
import { Caixinha, LinhaValor } from "./pecas-semana";

const soma = (l: LinhaPagar[], f: (x: LinhaPagar) => number) => l.reduce((s, x) => s + f(x), 0);
const GRADE = "@[780px]:grid-cols-[44px_minmax(0,1fr)_84px_96px_84px_108px_112px]";

function Situacao({ x }: { x: LinhaPagar }) {
  if (x.pago && x.falta > 0.005) return <span className="pilula pilula-aviso">Falta {brl(x.falta)}</span>;
  if (x.pago) return <span className="pilula pilula-ok">Lançado</span>;
  if (x.total <= 0.005) return <span className="pilula pilula-neutra">Sem valor</span>;
  if (x.sugestao) return <span className="pilula pilula-info">Já recebeu?</span>;
  return <span className={`pilula ${x.marcada ? "" : "pilula-neutra"}`}>{x.marcada ? "A pagar" : "Agora não"}</span>;
}

export function ListaPagar({ linhas, escolhida, aoAbrir, aoMarcar, aoMarcarTodos }: {
  linhas: LinhaPagar[];
  escolhida: string | null;
  aoAbrir: (id: string) => void;
  aoMarcar: (id: string, v: boolean) => void;
  aoMarcarTodos: (v: boolean) => void;
}) {
  const daParaLancar = linhas.filter((x) => !x.pago && x.total > 0.005);
  const marcados = daParaLancar.filter((x) => x.marcada).length;
  return (
    <div className="cartao @container p-1.5">
      <div className={`grid grid-cols-[44px_minmax(0,1fr)] items-center gap-x-2.5 px-2 text-[13.5px] font-semibold text-texto-fraco ${GRADE}`}>
        {daParaLancar.length > 0
          ? <Caixinha rotulo={marcados === daParaLancar.length ? "Desmarcar todos" : "Marcar todos"} marcada={marcados === daParaLancar.length} meio={marcados > 0 && marcados < daParaLancar.length} aoMudar={aoMarcarTodos} className="justify-center" />
          : <span className="h-11" />}
        <span>Pessoa</span>
        <span className="hidden text-center @[780px]:block">Presença</span>
        <span className="hidden text-right @[780px]:block">Diárias</span>
        <span className="hidden text-right @[780px]:block">10%</span>
        <span className="hidden text-right @[780px]:block">Em mãos</span>
        <span className="hidden text-center @[780px]:block">Situação</span>
      </div>
      <ul>
        {linhas.map((x) => {
          const aberta = escolhida === x.p.id;
          const info = [
            x.p.funcao,
            x.extra > 0.005 && `extra ${brl(x.extra)}`,
            x.descontoSem > 0.005 && `desconto ${brl(x.descontoSem)}`,
            x.pago ? x.pago.desconto > 0.005 && `descontado ${brl(x.pago.desconto)}` : x.adiant?.tira && x.adiant.valor > 0.005 && `adiantamento ${brl(x.adiant.valor)}`,
            !x.pago && x.fiado && (x.fiado.tira ? `fiado ${brl(x.fiado.valor)}` : `deve ${brl(x.fiado.aberto)}`),
          ].filter(Boolean).join(" · ");
          return (
            <li key={x.p.id} className={`relative grid min-h-[62px] grid-cols-[44px_minmax(0,1fr)_auto] items-center gap-x-2.5 px-2 py-2 ${GRADE} ${aberta ? "rounded-controle bg-destaque ring-2 ring-primaria ring-inset" : "border-t border-borda"}`}>
              {x.pago
                ? <span className="flex justify-center text-ok-texto"><Icone nome="ok" tamanho={20} titulo="Lançado" /></span>
                : x.total > 0.005
                  ? <Caixinha rotulo={`Pagar ${x.p.nome} agora`} marcada={x.marcada} aoMudar={(v) => aoMarcar(x.p.id, v)} className="relative z-[1] justify-center" />
                  : <span />}
              <div className="min-w-0">
                {/* O nome abre a pessoa; a área de toque é a linha inteira. */}
                <button type="button" onClick={() => aoAbrir(x.p.id)} aria-expanded={aberta} className="text-left text-base font-semibold text-texto [overflow-wrap:anywhere] after:absolute after:inset-0 after:rounded-controle after:content-['']">{x.p.nome}</button>
                <span className="block text-[13.5px] text-texto-suave @[780px]:hidden">{diasENoites(x.nDias, x.nNoites)}{x.dez10 > 0.005 ? ` · 10%\u00a0${brl(x.dez10)}` : ""}</span>
                {info && <span className="block text-[13.5px] text-texto-suave">{info}</span>}
                {x.cofre?.tira && x.cofre.notas === null && <span className="block text-[13.5px] font-semibold text-urgente-texto">Faltam notas no cofre</span>}
              </div>
              <span className="hidden text-center text-[13.5px] text-texto-suave @[780px]:block">{x.nDias || x.nNoites ? `${x.nDias} e ${x.nNoites}` : "–"}<span className="sr-only"> (dias e noites)</span></span>
              <span className="hidden text-right font-numero whitespace-nowrap @[780px]:block">{x.diarias > 0.005 ? brl(x.diarias) : "–"}</span>
              <span className="hidden text-right font-numero whitespace-nowrap @[780px]:block">{x.dez10 > 0.005 ? brl(x.dez10) : "–"}</span>
              <span className="flex flex-col items-end gap-1 @[780px]:contents">
                <span className="text-right font-numero text-[17px] font-bold whitespace-nowrap text-texto">{brl(x.emMaos)}</span>
                <span className="text-center"><Situacao x={x} /></span>
              </span>
            </li>
          );
        })}
        {linhas.length === 0 && <li className="p-5 text-[15px] text-texto-suave">Ninguém a pagar nesta semana. Marque quem trabalhou na aba Presença.</li>}
      </ul>
    </div>
  );
}

/** Com o filtro de turno: só a parte daquele turno, para conferir. Não lança. */
export function ListaTurno({ linhas, turno }: { linhas: LinhaPagar[]; turno: Exclude<FiltroTurno, "todos"> }) {
  const dia = turno === "dia";
  const pres = (x: LinhaPagar) => (dia ? x.nDias : x.nNoites), diarias = (x: LinhaPagar) => (dia ? x.diariasDia : x.diariasNoite), extra = (x: LinhaPagar) => (dia ? x.extraDia : x.extraNoite);
  const total = (x: LinhaPagar) => diarias(x) + extra(x) + (dia ? 0 : x.dez10);
  const v = (n: number) => (n > 0.005 ? brl(n) : "–");
  return (
    <>
      <p className="mb-3 rounded-controle bg-aviso-fundo px-4 py-3 text-[15px] text-aviso-texto">Mostrando só {dia ? "o dia" : "a noite"}, para conferir. Para pagar, volte em &quot;Todos os turnos&quot;.</p>
      <Tabela rotulo={dia ? "Só o dia" : "Só a noite"} larguraMinima={dia ? 460 : 560}>
        <thead><tr><th>Pessoa</th><th className="num">{dia ? "Dias" : "Noites"}</th><th className="num">Diárias</th>{!dia && <th className="num">10%</th>}<th className="num">Extra</th><th className="num">Total</th></tr></thead>
        <tbody>
          {linhas.map((x) => (
            <tr key={x.p.id}><td className="font-semibold">{x.p.nome}</td><td className="num">{pres(x)}</td><td className="num">{v(diarias(x))}</td>{!dia && <td className="num">{v(x.dez10)}</td>}<td className="num">{v(extra(x))}</td><td className="num font-bold">{brl(total(x))}</td></tr>
          ))}
          <tr className="bg-superficie-suave font-bold"><td>Total</td><td className="num">{soma(linhas, pres)}</td><td className="num">{brl(soma(linhas, diarias))}</td>{!dia && <td className="num">{brl(soma(linhas, (x) => x.dez10))}</td>}<td className="num">{brl(soma(linhas, extra))}</td><td className="num">{brl(soma(linhas, total))}</td></tr>
        </tbody>
      </Tabela>
    </>
  );
}

function Turno({ nome, icone, presencas, valor, partes }: { nome: string; icone: "dia" | "noite"; presencas: number; valor: number; partes: [string, number][] }) {
  return (
    <section aria-label={nome} className="cartao p-5">
      <h2 className="flex items-center gap-2 text-[15px] font-semibold text-texto-suave"><Icone nome={icone} tamanho={18} /> {nome}</h2>
      <p className="numero-grande mt-1.5 text-2xl text-texto">{brl(valor)}</p>
      <p className="mt-1 text-[13.5px] text-texto-suave">{plural(presencas, "presença")}{partes.filter(([, v]) => v > 0.005).map(([n, v]) => ` · ${n} ${brl(v)}`).join("")}</p>
    </section>
  );
}

/** Embaixo da lista: a conta da semana e quanto custou cada turno. */
export function ContaDaSemana({ linhas, dia, noite }: { linhas: LinhaPagar[]; dia: { presencas: number; diarias: number; extras: number }; noite: { presencas: number; diarias: number; dez: number; extras: number } }) {
  const total = soma(linhas, (x) => x.total), maos = soma(linhas, (x) => x.emMaos), desconto = soma(linhas, (x) => x.descontoSem), extras = soma(linhas, (x) => x.extra);
  // Lançado antes e mudado depois: o que foi na mão não é o total de agora menos o descontado.
  const tirado = soma(linhas, (x) => (x.pago ? x.pago.desconto : (x.adiant?.tira ? x.adiant.valor : 0) + (x.fiado?.tira ? x.fiado.valor : 0)));
  const aMais = Math.round((maos - (total - tirado)) * 100) / 100;
  return (
    <div className="grid gap-4 @[560px]:grid-cols-2 @[560px]:grid-rows-2">
      <section aria-label="A conta da semana" className="cartao p-5 @[560px]:row-span-2">
        <h2 className="text-[15px] font-semibold text-texto-suave">A conta da semana</h2>
        <div className="mt-1">
          <LinhaValor nome="Diárias">{brl(dia.diarias + noite.diarias)}</LinhaValor>
          <LinhaValor nome="10%">{brl(noite.dez)}</LinhaValor>
          {extras > 0.005 && <LinhaValor nome="Extras">{brl(extras)}</LinhaValor>}
          {desconto > 0.005 && <LinhaValor nome="Descontos" tom="text-urgente-texto">− {brl(desconto)}</LinhaValor>}
          <LinhaValor nome="Total" forte>{brl(total)}</LinhaValor>
          {tirado > 0.005 && <LinhaValor nome="Adiantamento e fiado" tom="text-urgente-texto">− {brl(tirado)}</LinhaValor>}
          {aMais > 0.005 && <LinhaValor nome="Pago a mais que a conta">{brl(aMais)}</LinhaValor>}
          {aMais < -0.005 && <LinhaValor nome="Diferença ainda não lançada" tom="text-urgente-texto">− {brl(-aMais)}</LinhaValor>}
          {maos !== total && <LinhaValor nome="Em mãos" forte>{brl(maos)}</LinhaValor>}
        </div>
      </section>
      <Turno nome="Dia" icone="dia" presencas={dia.presencas} valor={dia.diarias + dia.extras} partes={[["diárias", dia.diarias], ["extras", dia.extras]]} />
      <Turno nome="Noite" icone="noite" presencas={noite.presencas} valor={noite.diarias + noite.dez + noite.extras} partes={[["diárias", noite.diarias], ["10%", noite.dez], ["extras", noite.extras]]} />
    </div>
  );
}

export type Pagamento = { data: string; forma: string; jaPago: boolean };

/** O quadro escuro: quanto vai lançar, a data, a forma e o botão. */
export function QuadroLancar({ marcados, total, emMaos, cofre, pagamento, aoMudar, ocupado, fiado, retro, aoLancar }: {
  marcados: number; total: number; emMaos: number;
  cofre: { valor: number; n: number } | null;
  pagamento: Pagamento;
  aoMudar: (p: Pagamento) => void;
  ocupado: boolean;
  /** Quantos devem fiado e se já estão todos marcados para descontar. */
  fiado: { n: number; todos: boolean; aoMudar: () => void } | null;
  /** Já pagos em dinheiro que ainda não saíram do cofre. */
  retro: { n: number; valor: number; aoTirar: () => void } | null;
  aoLancar: () => void;
}) {
  return (
    <section aria-label="Lançar os pagamentos" className="cartao-foco p-5">
      <p className="text-[15px] font-semibold text-painel-foco-rotulo">{plural(marcados, "pagamento marcado", "pagamentos marcados")}</p>
      <p className="numero-grande mt-1 text-[34px]">{brl(total)}</p>
      {total - emMaos > 0.005 && <p className="mt-1 text-[13.5px] opacity-85">{brl(emMaos)} em mãos, já sem adiantamento e fiado</p>}
      {cofre && <p className="mt-1 text-[13.5px] opacity-85">Sai do cofre {brl(cofre.valor)}, em {plural(cofre.n, "envelope")}</p>}
      <div className="mt-3.5 grid grid-cols-2 gap-2.5">
        <input type="date" aria-label="Data do pagamento" value={pagamento.data} onChange={(e) => aoMudar({ ...pagamento, data: e.target.value })} className="campo w-full min-w-0" />
        <select aria-label="Forma de pagamento" value={pagamento.forma} onChange={(e) => aoMudar({ ...pagamento, forma: e.target.value })} className="campo w-full min-w-0">
          <option value="Dinheiro">Dinheiro</option>
          <option value="Pix">Pix</option>
          <option value="Transferência">Transferência</option>
          <option value="">Sem forma</option>
        </select>
      </div>
      <Caixinha marcada={pagamento.jaPago} aoMudar={(v) => aoMudar({ ...pagamento, jaPago: v })} className="my-1.5 text-[15px]">Já paguei (entra como pago)</Caixinha>
      <button type="button" onClick={aoLancar} disabled={ocupado || marcados === 0} className="btn-principal min-h-[52px] w-full text-base">{marcados === 0 ? "Ninguém marcado" : `Lançar ${plural(marcados, "pagamento")}`}</button>
      <p className="mt-2.5 text-[13.5px] opacity-85">Entra no Contas a pagar com o valor cheio, em CMO Eventual / Diaristas.</p>
      {fiado && <button type="button" onClick={fiado.aoMudar} className="btn-foco mt-3 w-full text-sm">{fiado.todos ? "Não descontar fiado de ninguém" : `Descontar o fiado de todos (${fiado.n})`}</button>}
      {retro && <button type="button" onClick={retro.aoTirar} disabled={ocupado} className="btn-foco mt-3 w-full py-2 text-sm">Tirar do cofre {plural(retro.n, "já pago", "já pagos")} em dinheiro: {brl(retro.valor)}</button>}
    </section>
  );
}
