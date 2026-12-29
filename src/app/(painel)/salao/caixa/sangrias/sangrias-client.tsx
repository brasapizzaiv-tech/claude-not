"use client";

// Sangrias com a categoria do financeiro (migration 0252): marca várias e lança de uma
// vez; avisa quando já existe conta de mesmo valor perto da data.
import { useId, useState } from "react";
import { useRouter } from "next/navigation";
import { avisar, confirmar } from "@/components/dialogo";
import { BotaoAcao } from "@/components/enviar";
import { Foco, Topo } from "@/components/financeiro-pecas";
import { gravar } from "@/components/gravar";
import { QuadroJanela } from "@/components/janela";
import { ListaComResumo, useAosPoucos, Vazio } from "@/components/lista-com-resumo";
import { BLOCO, Escolha } from "@/components/painel-pecas";
import { Campo, Etiqueta, Filtro, Filtros } from "@/components/pecas";
import { diaCurto, diaValido } from "@/lib/caixa-historico";
import { moedaBR } from "@/lib/format";
import type { CategoriaSangria } from "@/lib/sangria-financeiro";
import { desfazerSangria, lancarSangrias } from "./actions";

export type LinhaSangria = { id: string; descricao: string; valor: number; dia: string; categoria: string | null; parecido: string | null };
type Ver = "todas" | "sem" | "com";

const semAcento = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
const GRADE = "grid items-center gap-x-3 pl-3 pr-5 grid-cols-[44px_minmax(0,1fr)_auto] @[640px]:grid-cols-[44px_52px_minmax(0,1fr)_112px_minmax(0,.9fr)]";
const somar = (l: LinhaSangria[]) => l.reduce((s, x) => s + x.valor, 0);
const sangrias = (n: number) => `${n.toLocaleString("pt-BR")} ${n === 1 ? "sangria" : "sangrias"}`;

function Marcar({ nome, ligado, aoMudar }: { nome: string; ligado: boolean; aoMudar: () => void }) {
  return <label className="flex size-11 cursor-pointer items-center justify-center"><input type="checkbox" aria-label={nome} checked={ligado} onChange={aoMudar} className="size-5 accent-primaria" /></label>;
}

export function SangriasClient({ linhas, categorias, de }: { linhas: LinhaSangria[]; categorias: CategoriaSangria[]; de: string }) {
  const router = useRouter();
  const [ver, setVer] = useState<Ver>("todas"), [busca, setBusca] = useState(""), [desde, setDesde] = useState(de);
  const [marcadas, setMarcadas] = useState<Set<string>>(new Set()), [cat, setCat] = useState(""), [escolhendo, setEscolhendo] = useState(false);
  const { cabem, mais } = useAosPoucos();

  const q = semAcento(busca.trim());
  const achadas = linhas.filter((l) => !q || semAcento(`${l.descricao} ${l.categoria ?? ""}`).includes(q));
  const sem = achadas.filter((l) => !l.categoria), com = achadas.filter((l) => l.categoria);
  const abertas = ver === "com" ? [] : sem, lancadas = ver === "sem" ? [] : com;
  const vistas = cabem([...abertas, ...lancadas]);
  const doFora = linhas.filter((l) => !l.categoria), asMarcadas = doFora.filter((l) => marcadas.has(l.id));
  const todas = abertas.length > 0 && abertas.every((l) => marcadas.has(l.id));
  const alternar = (id: string) => setMarcadas((m) => { const n = new Set(m); if (!n.delete(id)) n.add(id); return n; });

  async function lancar() {
    const iguais = asMarcadas.filter((l) => l.parecido).length;
    if (iguais && !(await confirmar(iguais === 1 ? "Uma delas já parece ter conta no financeiro. Lançar mesmo assim?" : `${iguais} delas já parecem ter conta no financeiro. Lançar mesmo assim?`, { detalhe: "Tem conta com o mesmo valor, perto da data. Lançando, a despesa pode contar duas vezes.", okTexto: "Lançar mesmo assim" }))) return;
    const r = await gravar(() => lancarSangrias(asMarcadas.map((l) => l.id), cat));
    router.refresh();
    if (!r) return;
    // As que não entraram continuam marcadas, para tentar de novo.
    setMarcadas(new Set(r.faltaram));
    setEscolhendo(false);
    if (r.faltaram.length) await avisar(r.feitas ? `${r.feitas} ${r.feitas === 1 ? "foi lançada" : "foram lançadas"}, ${r.faltaram.length} não.` : "Nenhuma foi lançada.", `${r.motivo} As que faltam continuam marcadas.`);
  }
  async function desfazer(l: LinhaSangria) {
    if (!(await confirmar("Tirar essa sangria do financeiro?", { detalhe: `${l.descricao}, ${moedaBR(l.valor)}. A despesa que ela criou é apagada; a sangria continua no caixa.`, okTexto: "Tirar do financeiro" }))) return;
    await gravar(() => desfazerSangria(l.id));
    router.refresh();
  }

  const escolher = <EscolherCategoria categorias={categorias} cat={cat} setCat={setCat} />;
  const nomeCat = categorias.find((c) => c.id === cat)?.nome;
  const botao = <BotaoAcao aoClicar={lancar} disabled={!asMarcadas.length || !cat} className="btn-principal w-full"><span className="py-2">{nomeCat ? `Lançar ${asMarcadas.length} como ${nomeCat}` : "Escolha a categoria"}</span></BotaoAcao>;
  const nota = <p className="mt-3 text-[13.5px] leading-snug text-texto-suave">Viram despesa paga no dia de cada sangria. O dinheiro do cofre e do troco fica sem categoria.</p>;

  return (
    <div className="pagina">
      <Topo titulo="Sangrias">
        <form className="flex flex-wrap items-center gap-2 text-[14.5px] text-texto-suave" onSubmit={(e) => { e.preventDefault(); if (diaValido(desde)) router.push(`/salao/caixa/sangrias?de=${desde}`); }}>
          <label className="flex items-center gap-2">Desde <input type="date" value={desde} onChange={(e) => setDesde(e.target.value)} className="campo" /></label>
          {desde !== de && <button className="btn-grafite" disabled={!diaValido(desde)}>Ver</button>}
        </form>
      </Topo>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <Filtros rotulo="Mostrar" rola className="max-w-full">
          <Filtro ativo={ver === "todas"} contador={achadas.length} aoClicar={() => setVer("todas")}>Todas</Filtro>
          <Filtro ativo={ver === "sem"} contador={sem.length} aoClicar={() => setVer("sem")}>Sem categoria</Filtro>
          <Filtro ativo={ver === "com"} contador={com.length} aoClicar={() => setVer("com")}>No financeiro</Filtro>
        </Filtros>
        <input type="search" aria-label="Buscar pelo motivo da sangria" placeholder="Motivo da sangria" value={busca} onChange={(e) => setBusca(e.target.value)} className="campo min-w-0 flex-1 basis-56" />
      </div>
      <ListaComResumo
        foco={<Foco nome="Fora do DRE" valor={moedaBR(somar(doFora))} sobre={`${sangrias(doFora.length)} sem categoria desde ${diaCurto(de)}.`} />}
        painel={asMarcadas.length > 0 && (
          <section aria-label="Lançar as marcadas" className="cartao shrink-0 max-[1199px]:hidden">
            <h2 className="flex justify-between gap-4 px-5 py-4 font-numero text-lg font-bold text-texto"><span>{asMarcadas.length} {asMarcadas.length === 1 ? "marcada" : "marcadas"}</span><span>{moedaBR(somar(asMarcadas))}</span></h2>
            <div className={BLOCO}>{escolher}</div>
            <div className={BLOCO}>{botao}{nota}</div>
          </section>
        )}>
        <section aria-label="Sangrias" className="cartao @container overflow-hidden">
          <div className={`${GRADE} rotulo min-h-11`}>
            {abertas.length ? <Marcar nome="Marcar todas as sem categoria" ligado={todas} aoMudar={() => setMarcadas(todas ? new Set() : new Set(abertas.map((l) => l.id)))} /> : <span />}
            <span aria-hidden className="@max-[640px]:hidden">Dia</span><span aria-hidden>Motivo</span><span aria-hidden className="text-right">Valor</span><span aria-hidden className="@max-[640px]:hidden">Financeiro</span>
          </div>
          {!vistas.length && <Vazio texto={q ? "Nenhuma sangria com esse motivo." : ver === "com" ? "Nenhuma sangria no financeiro ainda." : ver === "sem" ? "Nenhuma sangria sem categoria." : "Nenhuma sangria neste período."}
            outros={q ? [{ nome: "Sem categoria", n: ver === "com" ? sem.length : 0, ir: () => setVer("sem") }, { nome: "No financeiro", n: ver === "sem" ? com.length : 0, ir: () => setVer("com") }] : []} />}
          <ul>
            {vistas.filter((l) => !l.categoria).map((l) => {
              const on = marcadas.has(l.id);
              const situacao = l.parecido ? <span className="font-semibold text-urgente-texto">Já tem conta igual: {l.parecido}</span> : <span className="text-texto-suave">Só retirada</span>;
              return (
                <li key={l.id} className={`${GRADE} min-h-[52px] py-1 ${on ? "rounded-controle bg-destaque shadow-[inset_0_0_0_1.5px_var(--marca-primaria)]" : "border-t border-borda"}`}>
                  <Marcar nome={`Marcar ${l.descricao}, ${moedaBR(l.valor)}`} ligado={on} aoMudar={() => alternar(l.id)} />
                  <span className="text-[14.5px] text-texto-suave @max-[640px]:hidden">{diaCurto(l.dia)}</span>
                  <div className="min-w-0 text-[15.5px] font-semibold text-texto [overflow-wrap:anywhere]">{l.descricao}<p className="text-[13.5px] font-normal @[640px]:hidden"><span className="text-texto-suave">{diaCurto(l.dia)}, </span>{situacao}</p></div>
                  <span className="text-right font-numero text-[15.5px] font-semibold text-texto">{moedaBR(l.valor)}</span>
                  <span className="text-[14px] [overflow-wrap:anywhere] @max-[640px]:hidden">{situacao}</span>
                </li>
              );
            })}
          </ul>
          {vistas.some((l) => l.categoria) && <>
            <h2 className="border-t border-borda bg-superficie-suave px-5 py-2.5 text-[15px] font-semibold text-texto">Já no financeiro</h2>
            <ul>
              {vistas.filter((l) => l.categoria).map((l) => (
                <li key={l.id} className={`${GRADE} min-h-[56px] border-t border-borda py-1.5 first:border-t-0`}>
                  <span />
                  <span className="text-[14.5px] text-texto-suave @max-[640px]:hidden">{diaCurto(l.dia)}</span>
                  <div className="min-w-0 text-[15.5px] font-semibold text-texto [overflow-wrap:anywhere]">{l.descricao}<p className="text-[13.5px] font-normal text-texto-suave @[640px]:hidden">{diaCurto(l.dia)}</p></div>
                  <span className="text-right font-numero text-[15.5px] font-semibold text-texto">{moedaBR(l.valor)}</span>
                  <div className="flex flex-wrap items-center gap-2 @max-[640px]:col-span-2 @max-[640px]:col-start-2 @max-[640px]:mt-1"><Etiqueta tom="ok" className="max-w-full !whitespace-normal">{l.categoria}</Etiqueta><BotaoAcao aoClicar={() => desfazer(l)} className="btn-mini">Desfazer</BotaoAcao></div>
                </li>
              ))}
            </ul>
          </>}
          {mais([...abertas, ...lancadas])}
        </section>
      </ListaComResumo>
      {/* Em tela menor as marcadas ficam numa barra presa embaixo, e a categoria abre numa janela. */}
      {asMarcadas.length > 0 && (
        <div className="cartao sticky bottom-3 z-20 mt-4 flex flex-wrap items-center justify-between gap-3 py-3 pl-5 pr-3 shadow-foco-cartao min-[1200px]:hidden">
          <p className="font-numero text-base font-bold text-texto">{asMarcadas.length} {asMarcadas.length === 1 ? "marcada" : "marcadas"}, {moedaBR(somar(asMarcadas))}</p>
          <button type="button" onClick={() => setEscolhendo(true)} className="btn-principal">Escolher a categoria</button>
        </div>
      )}
      {escolhendo && asMarcadas.length > 0 && <QuadroJanela titulo={`Lançar ${sangrias(asMarcadas.length)}, ${moedaBR(somar(asMarcadas))}`} onFechar={() => setEscolhendo(false)} rodape={botao}>{escolher}{nota}</QuadroJanela>}
    </div>
  );
}

function EscolherCategoria({ categorias, cat, setCat }: { categorias: CategoriaSangria[]; cat: string; setCat: (c: string) => void }) {
  const id = useId();
  const maisUsadas = categorias.filter((c) => c.usos > 0).sort((a, b) => b.usos - a.usos).slice(0, 6);
  if (!categorias.length) return <p role="alert" className="text-[14.5px] text-aviso-texto">Não consegui ler as categorias. Atualize a tela.</p>;
  return (
    <>
      {maisUsadas.length > 0 && <div role="group" aria-labelledby={id} className="mb-3"><p id={id} className="mb-2 text-[13.5px] font-semibold text-texto-suave">Mais usadas</p><div className="flex flex-wrap gap-2">{maisUsadas.map((c) => <Escolha key={c.id} ligado={cat === c.id} aoTocar={() => setCat(cat === c.id ? "" : c.id)}>{c.nome}</Escolha>)}</div></div>}
      <Campo rotulo={maisUsadas.length ? "Ou escolha outra" : "Categoria"}><select value={cat} onChange={(e) => setCat(e.target.value)} className="campo w-full"><option value="">Escolha…</option>{categorias.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}</select></Campo>
    </>
  );
}
