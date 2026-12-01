"use client";

// Cardápio do dia no celular, na cozinha: letra grande, botões altos, três
// abas (Buffet, Saladas, Marmitas). O dia abre no próximo a ser servido.
import { useMemo, useState, useTransition } from "react";
import { confirmar, perguntar } from "@/components/dialogo";
import { useRouter } from "next/navigation";
import { addDiasIso, diaSemanaIso, rotuloDiaLongo } from "@/lib/dia-cardapio";
import {
  CATEGORIAS_SALADA, GRUPOS, chaveNome, limparNomePrato, linhas, statusCardapio,
  type CardapioDia, type EstatPrato, type Grupo, type IdeiasDia, type ItemCatalogo, type PrecosBuffet, type Publicacao, type SaladaBase,
} from "@/lib/cardapio-dia-core";
import type { KernDia } from "@/lib/marmitas-cardapio";
import { MarmitaDiaForm, type PodeMarmita } from "@/components/marmita-dia-form";
import { CardapioHistorico } from "@/components/cardapio-historico";
import { CardapioIdeias } from "@/components/cardapio-ideias";
import { MARMITAS, marcarPratoNovo, marcasDoDia, type QualMarmita } from "@/lib/marmitas-marcas";
import { publicarApp, salvarBuffetApp, salvarEPublicarApp, salvarMarmitaApp, salvarSaladasApp } from "./actions";
import { chavePrato, conflitosDaResposta, conflitosDoDia, conflitosPorPrato, textoConflito, type Analise, type Conflito } from "@/lib/cardapio-conflitos";

const TITULO: Record<Grupo, string> = { proteinas: "Proteínas", carboidratos: "Acompanhamentos", especial: "Especial do dia" };
const DIA_NOME = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];
type Aba = "buffet" | "saladas" | "marmitas";

const DIA_CURTO = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
// "seg 15/09" pra última vez que o prato entrou.
const diaCurto = (iso: string) => {
  const [a, m, d] = iso.split("-").map(Number);
  return `${DIA_CURTO[new Date(Date.UTC(a, m - 1, d)).getUTCDay()]} ${String(d).padStart(2, "0")}/${String(m).padStart(2, "0")}`;
};
const quando = (ts: string | null) =>
  ts ? new Date(ts).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "";
const norm = chaveNome;

export function CardapioApp({
  token, dia, cardapio, itens, base, marcadas, padrao, historico, kern, podeMarmita, estat, precos, ideias,
}: {
  token: string; dia: string; cardapio: CardapioDia | null; itens: ItemCatalogo[]; base: SaladaBase[];
  marcadas: string[]; padrao: string[]; historico: Publicacao[]; kern: KernDia | null; podeMarmita: PodeMarmita;
  estat: Record<string, EstatPrato>;
  /** Tabela de preços do buffet (a mesma da balança e do caixa). */
  precos: PrecosBuffet;
  /** Sobras do dia anterior e pratos que faz tempo que não saem. */
  ideias: IdeiasDia;
}) {
  const router = useRouter();
  const [proc, start] = useTransition();
  const [aba, setAba] = useState<Aba>("buffet");
  const [msg, setMsg] = useState<string | null>(null);
  const dow = diaSemanaIso(dia);
  const sugerido = precos[dow];

  // ---- buffet
  const [sel, setSel] = useState<Record<Grupo, string[]>>({
    proteinas: linhas(cardapio?.proteinas), carboidratos: linhas(cardapio?.carboidratos), especial: linhas(cardapio?.especial),
  });
  const [sujoBuffet, setSujoBuffet] = useState(false);
  // Em quais marmitas do delivery vai cada prato (botões do lado do prato; 0265).
  const [marcas, setMarcas] = useState(() => marcasDoDia(cardapio?.marmitas, [...linhas(cardapio?.proteinas), ...linhas(cardapio?.carboidratos)], dow));
  const alternarMarca = (k: QualMarmita, nome: string) => {
    setMarcas((m) => ({ ...m, [k]: m[k].includes(nome) ? m[k].filter((n) => n !== nome) : [...m[k], nome] }));
    setSujoBuffet(true);
  };
  // Pratos fora do buffet: não entram no bloco Cardápio do dia da TV nem no site (só marmita; 0335).
  const [fora, setFora] = useState<string[]>(() => cardapio?.fora_do_buffet ?? []);
  const alternarBuffet = (nome: string) => {
    setFora((f) => (f.includes(nome) ? f.filter((n) => n !== nome) : [...f, nome]));
    setSujoBuffet(true);
  };
  const [busca, setBusca] = useState<Record<Grupo, string>>({ proteinas: "", carboidratos: "", especial: "" });
  const status = statusCardapio(cardapio);
  // Prato repetido (mesmo ingrediente de destaque ou preparo), pelo que a IA
  // já leu de cada prato. Prato novo é lido na hora de publicar.
  const analises = useMemo(() => {
    const m = new Map<string, Analise>();
    for (const i of itens) if (i.analise_em) m.set(chavePrato(i.grupo, i.nome), { destaques: i.destaques ?? null, preparo: i.preparo ?? null });
    return m;
  }, [itens]);
  const conflitos = useMemo(() => conflitosDoDia(sel, analises), [sel, analises]);
  const repetidoDe = useMemo(() => conflitosPorPrato(conflitos), [conflitos]);
  // O servidor achou repetido (inclui prato novo): pergunta se mantém.
  async function decidirRepetidos(lista: Conflito[]): Promise<{ manterRepetidos: true; motivo: string } | null> {
    const motivo = await perguntar("Tem prato repetido neste dia", "", {
      detalhe: `${lista.map(textoConflito).join("\n")}\n\nO melhor é trocar um deles. Se for manter, escreva o motivo (o responsável recebe um aviso).`,
      okTexto: "Publicar mesmo assim",
    });
    return motivo === null ? null : { manterRepetidos: true, motivo };
  }
  const dados = () => ({
    proteinas: sel.proteinas.join("\n"), carboidratos: sel.carboidratos.join("\n"), especial: sel.especial.join("\n"),
    preco_livre: sugerido?.livre ?? cardapio?.preco_livre ?? null, preco_kg: sugerido?.kg ?? cardapio?.preco_kg ?? null,
    marmitas: marcas,
    fora_do_buffet: fora,
  });
  function addItem(g: Grupo, nome: string) {
    const n = limparNomePrato(nome);
    if (!n || sel[g].some((x) => norm(x) === norm(n))) return;
    setSel((s) => ({ ...s, [g]: [...s[g], n] }));
    if (g !== "especial") setMarcas((m) => marcarPratoNovo(m, n, dow));
    setBusca((b) => ({ ...b, [g]: "" }));
    setSujoBuffet(true);
  }
  function tirarItem(g: Grupo, i: number) {
    const nome = sel[g][i];
    setSel((s) => ({ ...s, [g]: s[g].filter((_, j) => j !== i) }));
    setMarcas((m) => ({ tradicional: m.tradicional.filter((n) => n !== nome), dia: m.dia.filter((n) => n !== nome), premium: m.premium.filter((n) => n !== nome) }));
    setFora((f) => f.filter((n) => n !== nome));
    setSujoBuffet(true);
  }
  // Sugestões: antes de digitar, os mais usados do grupo; digitando, filtra.
  // Cada uma traz vezes na semana/mês e a última data (dias publicados).
  const estatDe = (g: Grupo, nome: string): EstatPrato | undefined => estat[g + "|" + norm(nome)];
  function sugestoes(g: Grupo) {
    const q = norm(busca[g].trim());
    const ja = new Set(sel[g].map(norm));
    return itens
      .filter((i) => i.grupo === g && !ja.has(norm(i.nome)) && (!q || norm(i.nome).includes(q)))
      .sort((a, b) => b.usos - a.usos || a.nome.localeCompare(b.nome, "pt-BR"))
      .slice(0, 8);
  }
  const rotuloEstat = (e: EstatPrato | undefined) =>
    !e ? "nunca publicado" : `${e.semana}× na semana · ${e.mes}× no mês · último: ${e.ultimo ? diaCurto(e.ultimo) : "—"}`;
  async function salvarBuffet(publicar: boolean) {
    if (publicar && !await confirmar(`Publicar o cardápio de ${rotuloDiaLongo(dia)}? Site e TV passam a mostrar.`)) return;
    setMsg(null);
    start(async () => {
      let r = publicar ? await salvarEPublicarApp(token, dia, dados()) : await salvarBuffetApp(token, dia, dados());
      if (conflitosDaResposta(r).length) {
        const manter = await decidirRepetidos(conflitosDaResposta(r));
        if (!manter) { setSujoBuffet(false); setMsg("Salvo, mas NÃO publicado: troque o prato repetido e publique de novo."); router.refresh(); return; }
        r = await publicarApp(token, dia, manter);
      }
      if (!r.ok) { setMsg(r.mensagem); return; }
      setSujoBuffet(false);
      setMsg(publicar ? "✓ Publicado! Site e TV já mostram." : cardapio?.publicado ? "✓ Salvo. O site continua com a versão publicada até você apertar Publicar." : "✓ Salvo como rascunho.");
      router.refresh();
    });
  }
  async function publicarSo() {
    if (!await confirmar(`Publicar o cardápio de ${rotuloDiaLongo(dia)}? Site e TV passam a mostrar.`)) return;
    setMsg(null);
    start(async () => {
      let r = await publicarApp(token, dia);
      if (conflitosDaResposta(r).length) {
        const manter = await decidirRepetidos(conflitosDaResposta(r));
        if (!manter) { setMsg("Não publicado: troque o prato repetido e publique de novo."); return; }
        r = await publicarApp(token, dia, manter);
      }
      setMsg(r.ok ? "✓ Publicado! Site e TV já mostram." : r.mensagem);
      router.refresh();
    });
  }

  // ---- saladas
  const temExcecao = marcadas.length > 0;
  const [selSal, setSelSal] = useState<Set<string>>(() => new Set(temExcecao ? marcadas : padrao));
  const [sujoSal, setSujoSal] = useState(false);
  const porCategoria = useMemo(
    () => CATEGORIAS_SALADA.map((c) => ({ categoria: c, itens: base.filter((s) => s.categoria === c) })).filter((g) => g.itens.length > 0),
    [base],
  );
  function alternarSalada(id: string) {
    setSelSal((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
    setSujoSal(true);
  }
  function salvarSaladas(ids: string[]) {
    setMsg(null);
    start(async () => {
      const r = await salvarSaladasApp(token, dia, ids);
      if (!r.ok) { setMsg(r.mensagem); return; }
      setSujoSal(false);
      if (ids.length === 0) setSelSal(new Set(padrao));
      setMsg(ids.length === 0 ? `✓ Voltou ao padrão de ${DIA_NOME[dow]}.` : `✓ ${ids.length} salada(s) marcada(s). A TV já mostra.`);
      router.refresh();
    });
  }

  const irPara = (v: string) => router.push(`/eu/${token}/cardapio?dia=${v}`);
  const abaCls = (a: Aba) =>
    `flex-1 rounded-cartao py-3 text-base font-bold ${aba === a ? "bg-zinc-900 text-white dark:bg-white dark:text-zinc-900" : "bg-painel-cartao text-texto-suave  "}`;
  const chip = (on: boolean) =>
    `rounded-full border px-4 py-2.5 text-base font-medium ${on ? "border-green-600 bg-texto text-fundo" : "border-borda-forte bg-painel-cartao text-texto-suave   "}`;
  const input = "h-12 w-full rounded-cartao border border-borda-forte bg-white px-3 text-base text-texto focus:border-orange-500 dark:border-borda-forte dark:bg-zinc-950 dark:text-zinc-100";

  return (
    <div>
      {/* dia + setas */}
      <div className="mt-2 flex items-center justify-between gap-2">
        <button type="button" onClick={() => irPara(addDiasIso(dia, -1))} className="h-12 w-12 rounded-cartao bg-painel-cartao text-2xl font-bold text-texto-suave" aria-label="dia anterior">‹</button>
        <div className="text-center">
          <p className="text-lg font-bold capitalize text-texto">{rotuloDiaLongo(dia)}</p>
          <p className="text-xs text-texto-fraco">{dia === new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" }) ? "hoje" : dow === 0 ? "domingo — casa fechada" : "cardápio do dia"}</p>
        </div>
        <button type="button" onClick={() => irPara(addDiasIso(dia, 1))} className="h-12 w-12 rounded-cartao bg-painel-cartao text-2xl font-bold text-texto-suave" aria-label="dia seguinte">›</button>
      </div>

      {/* status */}
      <div className="mt-3 cartao p-3 text-center">
        {status === "publicado" && <p className="text-base font-bold text-ok-texto dark:text-green-400">● Publicado</p>}
        {status === "alterado" && <p className="text-base font-bold text-aviso-texto dark:text-amber-300">● Publicado — com alterações não publicadas</p>}
        {status === "rascunho" && <p className="text-base font-bold text-texto-suave">○ Rascunho (não está no site)</p>}
        {status === "vazio" && <p className="text-base font-bold text-texto-fraco">○ Ainda sem cardápio</p>}
        {cardapio?.publicado_em && <p className="mt-0.5 text-xs text-texto-fraco">publicado por {cardapio.publicado_por ?? "?"} em {quando(cardapio.publicado_em)}</p>}
        {status === "alterado" && cardapio?.alterado_em && <p className="text-xs text-aviso-texto">alterado por {cardapio.alterado_por ?? "?"} em {quando(cardapio.alterado_em)}</p>}
      </div>

      {/* abas */}
      <div className="mt-3 flex gap-2">
        <button type="button" onClick={() => setAba("buffet")} className={abaCls("buffet")}>Buffet</button>
        <button type="button" onClick={() => setAba("saladas")} className={abaCls("saladas")}>Saladas</button>
        <button type="button" onClick={() => setAba("marmitas")} className={abaCls("marmitas")}>Marmitas</button>
      </div>

      {msg && <p role="status" className="mt-3 rounded-cartao bg-superficie-suave px-3 py-2 text-base text-texto-suave">{msg}</p>}

      {/* ---- BUFFET */}
      {aba === "buffet" && (
        <div className="mt-3 space-y-4">
          <CardapioIdeias ideias={ideias} itens={itens} sel={sel} adicionar={addItem} grande />
          {GRUPOS.map((g) => (
            <div key={g} className="cartao p-3">
              <p className="mb-2 text-xs font-bold text-orange-600">{TITULO[g]} <span className="text-texto-fraco">({sel[g].length})</span></p>
              <ul className="space-y-1.5">
                {sel[g].map((nome, i) => (
                  <li key={i} className="rounded-cartao bg-superficie-suave px-3 py-2 text-base text-texto">
                    <div className="flex items-center justify-between gap-2">
                      <span className={fora.includes(nome) ? "text-texto-fraco" : ""}>
                        {nome}
                        {repetidoDe.get(norm(nome))?.map((c) => (
                          <span key={c.tipo + c.chave} className="pilula-urgente ml-2 align-middle text-xs">repete {c.chave}</span>
                        ))}
                      </span>
                      <button type="button" onClick={() => tirarItem(g, i)} className="h-9 w-9 shrink-0 rounded-controle text-lg text-urgente-texto" aria-label="tirar">✕</button>
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5">
                      <button type="button" onClick={() => alternarBuffet(nome)} aria-pressed={!fora.includes(nome)}
                        className={`min-h-11 rounded-full px-3 text-sm font-semibold ${!fora.includes(nome) ? "bg-painel-foco-fundo text-painel-foco-texto" : "border border-dashed border-borda-forte text-texto-fraco line-through"}`}>
                        {!fora.includes(nome) ? "✓ " : ""}Buffet
                      </button>
                      {!fora.includes(nome) ? null : <span className="text-xs text-texto-fraco">só marmita</span>}
                    </div>
                    {g !== "especial" && (
                      <div className="mt-1 flex flex-wrap items-center gap-1.5">
                        <span className="text-xs text-texto-fraco">marmita:</span>
                        {MARMITAS.filter((m) => !m.soSabado || dow === 6).map((m) => {
                          const on = marcas[m.k].includes(nome);
                          return (
                            <button key={m.k} type="button" onClick={() => alternarMarca(m.k, nome)} aria-pressed={on}
                              className={`min-h-11 rounded-full px-3 text-sm font-semibold ${on ? "bg-primaria text-marca-sobre-primaria" : "border border-borda-forte text-texto-fraco"}`}>
                              {on ? "✓ " : ""}{m.rotulo}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </li>
                ))}
                {sel[g].length === 0 && <li className="text-sm text-texto-fraco">nenhum item</li>}
              </ul>
              <div className="mt-2 flex gap-2">
                <input aria-label="+ buscar ou digitar novo"
                  value={busca[g]}
                  onChange={(e) => setBusca((b) => ({ ...b, [g]: e.target.value }))}
                  onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addItem(g, busca[g]); } }}
                  placeholder="+ buscar ou digitar novo"
                  className={input}
                />
                <button type="button" onClick={() => addItem(g, busca[g])} disabled={!busca[g].trim()} className="btn-principal h-12 shrink-0 text-base">Add</button>
              </div>
              {sugestoes(g).length > 0 && (
                <div className="mt-2 space-y-1.5">
                  <p className="text-mini text-texto-fraco">
                    {busca[g].trim() ? "encontrados" : "mais usados"} · <span className="text-aviso-texto">amarelo</span> = entrou nos últimos 2 dias
                  </p>
                  {sugestoes(g).map((s) => {
                    const e = estatDe(g, s.nome);
                    const recente = !!e?.recente;
                    return (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => addItem(g, s.nome)}
                        className={`flex w-full flex-col items-start gap-0.5 rounded-cartao border px-3 py-2 text-left ${recente ? "border-amber-400 bg-amber-50 dark:border-amber-600 dark:bg-amber-950/40" : "border-orange-200 bg-orange-50 dark:border-orange-800 dark:bg-orange-950/30"}`}
                      >
                        <span className={`text-base font-medium ${recente ? "text-amber-900 dark:text-amber-100" : "text-orange-900 dark:text-orange-100"}`}>+ {s.nome}</span>
                        <span className={`text-xs leading-tight ${recente ? "text-aviso-texto dark:text-amber-300" : "text-texto-suave"}`}>{rotuloEstat(e)}</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          ))}

          {conflitos.length > 0 && (
            <div role="alert" className="cartao border-l-4 border-urgente-texto p-3">
              <p className="text-base font-bold text-urgente-texto">⚠ Prato repetido</p>
              <ul className="mt-1 space-y-1 text-base text-texto">
                {conflitos.map((c) => <li key={c.tipo + c.chave}>{textoConflito(c)}</li>)}
              </ul>
              <p className="mt-1 text-sm text-texto-suave">Troque um deles. Se precisar manter, o sistema pede o motivo ao publicar.</p>
            </div>
          )}

          <div className="sticky bottom-0 -mx-4 space-y-2 bg-painel-fundo/95 px-4 pb-3 pt-2 backdrop-blur">
            <button type="button" onClick={() => salvarBuffet(false)} disabled={proc || !sujoBuffet} className="btn-principal h-14 w-full text-lg">
              {proc ? "Salvando…" : "Salvar"}
            </button>
            {sujoBuffet ? (
              <button type="button" onClick={() => salvarBuffet(true)} disabled={proc} className="btn-secundario h-14 w-full text-lg">
                Salvar e publicar
              </button>
            ) : status === "alterado" || status === "rascunho" ? (
              <button type="button" onClick={publicarSo} disabled={proc} className="btn-secundario h-14 w-full text-lg">
                Publicar
              </button>
            ) : null}
          </div>
        </div>
      )}

      {/* ---- SALADAS */}
      {aba === "saladas" && (
        <div className="mt-3 space-y-3">
          <p className="text-sm text-texto-suave">
            <b>{selSal.size}</b> marcada(s) ·{" "}
            {temExcecao ? <span className="text-aviso-texto">seleção própria deste dia</span> : <>seguindo o padrão de {DIA_NOME[dow]}</>}
          </p>
          {porCategoria.map((g) => (
            <div key={g.categoria} className="cartao p-3">
              <p className="mb-2 text-xs font-bold text-ok-texto">{g.categoria}</p>
              <div className="flex flex-wrap gap-2">
                {g.itens.map((s) => (
                  <button key={s.id} type="button" onClick={() => alternarSalada(s.id)} className={chip(selSal.has(s.id))} disabled={proc}>
                    {selSal.has(s.id) ? "✓ " : ""}{s.nome}
                  </button>
                ))}
              </div>
            </div>
          ))}
          <div className="sticky bottom-0 -mx-4 space-y-2 bg-painel-fundo/95 px-4 pb-3 pt-2 backdrop-blur">
            <button type="button" onClick={() => salvarSaladas([...selSal])} disabled={proc || !sujoSal} className="btn-secundario h-14 w-full text-lg">
              {proc ? "Salvando…" : "Salvar saladas deste dia"}
            </button>
            {temExcecao && (
              <button type="button" onClick={async () => { if (await confirmar(`Voltar ao padrão de ${DIA_NOME[dow]}?`)) salvarSaladas([]); }} disabled={proc} className="h-12 w-full rounded-cartao border border-borda-forte bg-painel-cartao text-base font-semibold text-texto-suave">
                Voltar ao padrão de {DIA_NOME[dow]}
              </button>
            )}
          </div>
        </div>
      )}

      {/* ---- MARMITAS */}
      {aba === "marmitas" && (
        <div className="mt-3 cartao p-3">
          <p className="mb-2 text-xs font-bold text-orange-600">Marmitas {kern?.nomeConvenio ?? "Kern"}</p>
          <MarmitaDiaForm dia={dia} kern={kern} pode={podeMarmita} salvar={(d, dados) => salvarMarmitaApp(token, d, dados)} grande />
        </div>
      )}

      {/* histórico do dia */}
      <div className="mt-6 cartao p-3">
        <p className="mb-1 text-xs font-bold text-texto-fraco">Histórico deste dia</p>
        <CardapioHistorico itens={historico} mostrarDia={false} />
      </div>
    </div>
  );
}
