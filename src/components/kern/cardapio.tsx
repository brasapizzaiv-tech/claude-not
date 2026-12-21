"use client";

import { useState } from "react";
import { confirmar } from "@/components/dialogo";
import { BotaoAcao } from "@/components/enviar";
import { Icone } from "@/components/icone";
import { addDias } from "@/lib/marmitas-regras";
import { dm, juntarDias, type CardapioDia, type DiaFechado } from "@/lib/kern-painel";
import { Chave, Esperando, FaixaErro, Lateral, TITULO, mensagem, useDados, useKern } from "./comum";

type Semana = { id: string; nome: string; dias: Record<string, CardapioDia> };
type Cardapios = { semanas: Semana[]; hoje: string; proximas: { inicio: string; id: string | null }[]; excecoes: Record<string, CardapioDia>; fechados: DiaFechado[] };
const DIAS: [string, string][] = [["seg", "Segunda"], ["ter", "Terça"], ["qua", "Quarta"], ["qui", "Quinta"], ["sex", "Sexta"], ["sab", "Sábado"]];
const motivoCurto = (m: string) => m.replace(/^Feriado \((.*)\)$/, "$1");

export function CardapioKern() {
  const { chamar, avisa } = useKern();
  const { dados: c, erro, recarregar } = useDados<Cardapios>("cardapios");
  const [escolhida, setEscolhida] = useState<string | null>(null);
  const [aberto, setAberto] = useState<{ dia: string } | "semana" | "fechar" | null>(null);
  if (!c) return <Esperando erro={erro} tentar={recarregar} />;

  // De sábado em diante o que interessa é a semana que vem.
  const fimDeSemana = c.hoje >= addDias(c.proximas[0].inicio, 5);
  const atual = c.semanas.find((s) => s.id === (escolhida ?? c.proximas[fimDeSemana ? 1 : 0].id)) ?? c.semanas[0];
  const inicioDe = (id: string) => c.proximas.find((p) => p.id === id)?.inicio ?? null;
  const inicio = inicioDe(atual.id);
  const quando = (id: string) => {
    const i = c.proximas.findIndex((p) => p.id === id);
    return i < 0 ? "fora da ordem" : i === 0 ? "esta semana" : `a partir de ${dm(c.proximas[i].inicio)}`;
  };
  const pronto = (texto: string) => {
    setAberto(null);
    avisa(texto);
    void recarregar().catch(() => {});
  };
  const fechadoEm = new Map(c.fechados.map((f) => [f.data, f]));
  const futuros = c.fechados.filter((f) => f.data >= c.hoje);
  const listaFechados = [...juntarDias(futuros.filter((f) => f.feriado)), ...futuros.filter((f) => !f.feriado).map((f) => ({ de: f.data, ate: f.data, motivo: f.motivo, feriado: false }))].sort((a, b) => a.de.localeCompare(b.de));

  async function liberar(data: string) {
    if (!(await confirmar(`Voltar a ter marmita em ${dm(data)}?`, { detalhe: "O aplicativo volta a aceitar pedido para esse dia.", okTexto: "Liberar o dia" }))) return;
    try {
      await chamar(`bloqueios?data=${data}`, undefined, "DELETE");
      pronto(`${dm(data)} liberado`);
    } catch (e) {
      avisa(mensagem(e), true);
    }
  }

  return (
    <>
      <FaixaErro erro={erro} />
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div role="group" aria-label="Escolher a semana" className="flex min-w-0 gap-2 overflow-x-auto px-0.5 pb-1.5 [scrollbar-width:thin]">
          {c.semanas.map((s) => (
            <button key={s.id} type="button" aria-pressed={s.id === atual.id} onClick={() => setEscolhida(s.id)} className="filtro shrink-0">{s.nome}<span className="text-[12.5px] font-normal opacity-80">{quando(s.id)}</span></button>
          ))}
        </div>
        <button type="button" className="btn-secundario text-sm" onClick={() => setAberto("semana")}>Trocar a semana que vale</button>
      </div>

      <section className="cartao mb-4 p-5">
        <div className="mb-4 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <h2 className={TITULO}>{atual.nome}, segunda a sábado</h2>
          <p className="text-sm text-texto-suave">As quatro semanas se repetem sozinhas.</p>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
          {DIAS.map(([d, nome], i) => {
            const data = inicio ? addDias(inicio, i) : null;
            const troca = data ? c.excecoes[data] : undefined, fechado = data ? fechadoEm.get(data) : undefined;
            const x = troca ?? atual.dias[d] ?? { pratos: [], proteinas: [], salada: "" };
            return (
              <article key={d} className={`flex flex-col gap-3 rounded-controle p-4 text-sm ${data === c.hoje ? "bg-destaque" : "bg-superficie-suave"}`}>
                <div className="flex items-baseline justify-between gap-2"><h3 className="font-semibold">{nome}</h3>{data && <span className="font-numero text-[13px] text-texto-suave">{dm(data)}</span>}</div>
                {(fechado || troca) && (
                  <div className="flex flex-wrap gap-1.5">
                    {fechado && <span className="pilula pilula-urgente !whitespace-normal">Sem marmita: {motivoCurto(fechado.motivo)}</span>}
                    {troca && <span className="pilula pilula-info">Só nesta data</span>}
                  </div>
                )}
                {x.pratos.length ? <ul className="flex flex-col gap-1">{x.pratos.map((p, k) => <li key={k}>{p}</li>)}</ul> : <p className="text-texto-suave">Sem cardápio. O aplicativo não aceita pedido até alguém preencher.</p>}
                {x.proteinas.length > 0 && <div><div className="rotulo mb-1 !text-texto-suave">Proteína</div>{x.proteinas.map((p, k) => <div key={k}>{p}</div>)}</div>}
                {x.salada && <div><div className="rotulo mb-1 !text-texto-suave">Salada</div>{x.salada}</div>}
                <button type="button" className="btn-mini mt-auto" aria-label={`Editar ${nome}`} onClick={() => setAberto({ dia: d })}><Icone nome="editar" tamanho={16} /> Editar</button>
              </article>
            );
          })}
        </div>
      </section>

      <section className="cartao p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0 flex-1 basis-60"><h2 className={TITULO}>Dias sem marmita</h2><p className="text-sm text-texto-suave">O feriado marcado como fechado na tela Feriados entra aqui sozinho.</p></div>
          <button type="button" className="btn-mini" onClick={() => setAberto("fechar")}><Icone nome="novo" tamanho={16} /> Fechar um dia</button>
        </div>
        {listaFechados.length === 0 && <p className="mt-3 text-sm text-texto-suave">Nenhum dia fechado daqui para a frente.</p>}
        <ul className="mt-2 divide-y divide-borda">
          {listaFechados.map((f) => (
            <li key={f.de + f.motivo} className="flex min-h-14 items-center justify-between gap-3 py-2 text-sm">
              <span><b className="font-numero">{f.de === f.ate ? dm(f.de) : `${dm(f.de)} a ${dm(f.ate)}`}</b>&ensp;{motivoCurto(f.motivo)}</span>
              {f.feriado ? <span className="pilula pilula-neutra">vem dos Feriados</span> : <BotaoAcao className="btn-mini" aoClicar={() => liberar(f.de)}>Liberar o dia</BotaoAcao>}
            </li>
          ))}
        </ul>
      </section>

      {aberto === "semana" && <SemanaLateral c={c} fechar={() => setAberto(null)} pronto={pronto} />}
      {aberto === "fechar" && <FecharDia hoje={c.hoje} fechar={() => setAberto(null)} pronto={pronto} />}
      {aberto && typeof aberto === "object" && (
        <DiaLateral semana={atual} dia={aberto.dia} data={inicio ? addDias(inicio, DIAS.findIndex((x) => x[0] === aberto.dia)) : null} hoje={c.hoje} excecoes={c.excecoes} fechar={() => setAberto(null)} pronto={pronto} />
      )}
    </>
  );
}

function DiaLateral({ semana, dia, data, hoje, excecoes, fechar, pronto }: { semana: Semana; dia: string; data: string | null; hoje: string; excecoes: Record<string, CardapioDia>; fechar: () => void; pronto: (t: string) => void }) {
  const { chamar, avisa } = useKern();
  const base = semana.dias[dia] ?? { pratos: [], proteinas: [], salada: "" };
  const troca = data ? excecoes[data] : undefined;
  const [so, setSo] = useState(!!troca);
  const [v, setV] = useState<CardapioDia>(troca ?? base);
  const nome = DIAS.find((x) => x[0] === dia)![1];
  const nPratos = Math.max(5, so ? v.pratos.length : 5), nProt = Math.max(2, so ? v.proteinas.length : 2);
  const muda = (k: "pratos" | "proteinas", i: number, t: string) => setV((a) => { const l = [...a[k]]; while (l.length <= i) l.push(""); l[i] = t; return { ...a, [k]: l }; });
  const campos = (k: "pratos" | "proteinas", n: number, rotulo: string) => (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-1.5 text-sm font-semibold">{k === "pratos" ? "Pratos" : "Proteínas"}, até {n}</legend>
      {Array.from({ length: n }, (_, i) => <input key={i} className="campo w-full" aria-label={`${rotulo} ${i + 1}`} placeholder={`${rotulo} ${i + 1}`} value={v[k][i] ?? ""} onChange={(e) => muda(k, i, e.target.value)} />)}
    </fieldset>
  );
  async function salvar() {
    if (so) await chamar("cardapio-data", { data, ...v });
    else await chamar("cardapio-dia", { semana: semana.id, dia, ...v });
    pronto(so ? `Cardápio de ${dm(data!)} salvo` : `Cardápio de ${nome.toLowerCase()} da ${semana.nome} salvo`);
  }
  return (
    <Lateral titulo={`${nome}, ${semana.nome}`} fechar={fechar} salvar={salvar} okTexto="Salvar o dia">
      {campos("pratos", nPratos, "Prato")}
      {campos("proteinas", nProt, "Proteína")}
      <div><label htmlFor="k-salada" className="mb-1.5 block text-sm font-semibold">Salada</label><input id="k-salada" className="campo w-full" value={v.salada} onChange={(e) => setV({ ...v, salada: e.target.value })} /></div>
      {data && data >= hoje && (
        <Chave ligada={so} trocar={(x) => { setSo(x); if (troca) setV(x ? troca : base); }} titulo={`Mudar só em ${dm(data)}`} detalhe={so ? "Dá para mudar até a hora em que os pedidos desse dia abrem." : `Desligado, muda toda vez que a ${semana.nome} voltar.`} />
      )}
      {troca && so && (
        <BotaoAcao className="btn-mini self-start" aoClicar={async () => {
          if (!(await confirmar(`Voltar ${dm(data!)} para o cardápio da ${semana.nome}?`, { okTexto: "Voltar ao da semana" }))) return;
          try {
            await chamar("cardapio-data", { data, voltar: true });
            pronto(`${dm(data!)} voltou ao cardápio da ${semana.nome}`);
          } catch (e) {
            avisa(mensagem(e), true);
          }
        }}><Icone nome="desfazer" tamanho={16} /> Voltar ao cardápio da semana</BotaoAcao>
      )}
    </Lateral>
  );
}

function SemanaLateral({ c, fechar, pronto }: { c: Cardapios; fechar: () => void; pronto: (t: string) => void }) {
  const { chamar } = useKern();
  const [v, setV] = useState<Record<string, string>>({});
  return (
    <Lateral titulo="Trocar a semana que vale" fechar={fechar} okTexto="Salvar" salvar={async () => {
      if (!Object.keys(v).length) return fechar();
      await chamar("semana", { semanas: v });
      pronto("Semana trocada");
    }}>
      <p className="text-sm text-texto-suave">As semanas seguintes continuam a ordem a partir da que você escolher.</p>
      {c.proximas.slice(0, 2).map((p, i) => (
        <div key={p.inicio}>
          <label htmlFor={`k-sem-${i}`} className="mb-1 block text-sm font-semibold">{i ? "Próxima semana" : "Esta semana"}, {dm(p.inicio)} a {dm(addDias(p.inicio, 5))}</label>
          <select id={`k-sem-${i}`} className="campo w-full" value={v[p.inicio] ?? p.id ?? ""} onChange={(e) => setV({ ...v, [p.inicio]: e.target.value })}>
            {c.semanas.map((s) => <option key={s.id} value={s.id}>{s.nome}</option>)}
          </select>
        </div>
      ))}
      <p className="text-sm text-texto-suave">Quem já pediu continua com o que escolheu. A tela de Pedidos avisa se ficar algo fora do cardápio.</p>
    </Lateral>
  );
}

function FecharDia({ hoje, fechar, pronto }: { hoje: string; fechar: () => void; pronto: (t: string) => void }) {
  const { chamar } = useKern();
  const [data, setData] = useState("");
  const [motivo, setMotivo] = useState("");
  return (
    <Lateral titulo="Fechar um dia" fechar={fechar} okTexto="Fechar o dia" salvar={async () => {
      if (!data) throw new Error("Escolha a data.");
      const r = await chamar<{ pedidos: number }>("bloqueios", { data, motivo });
      pronto(r.pedidos ? `${dm(data)} fechado. Atenção: já havia ${r.pedidos} ${r.pedidos === 1 ? "pedido" : "pedidos"} para esse dia.` : `${dm(data)} fechado`);
    }}>
      <div><label htmlFor="k-data" className="mb-1 block text-sm font-semibold">Data</label><input id="k-data" type="date" min={hoje} className="campo w-full" value={data} onChange={(e) => setData(e.target.value)} /></div>
      <div><label htmlFor="k-motivo" className="mb-1 block text-sm font-semibold">Motivo</label><input id="k-motivo" maxLength={60} className="campo w-full" placeholder="Ex.: o mercado não abre" value={motivo} onChange={(e) => setMotivo(e.target.value)} /><p className="mt-1 text-[13px] text-texto-suave">Os funcionários veem o motivo no aplicativo.</p></div>
    </Lateral>
  );
}
