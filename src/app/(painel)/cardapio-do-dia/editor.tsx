"use client";

import { useMemo, useState, useTransition } from "react";
import { confirmar, perguntar } from "@/components/dialogo";
import { useRouter } from "next/navigation";
import { dataBR } from "@/lib/format";
import {
  apagarCardapio,
  apagarItem,
  corrigirAnalisePrato,
  criarItens,
  despublicarCardapio,
  marcarAlertaVisto,
  publicarCardapio,
  salvarCardapio,
  type Grupo,
} from "./actions";
import { statusCardapio, type CardapioDia, type IdeiasDia, type ItemCatalogo, type PrecosBuffet } from "@/lib/cardapio-dia-core";
import { CardapioIdeias } from "@/components/cardapio-ideias";
import { BotaoAcao } from "@/components/enviar";
import { MARMITAS, marcarPratoNovo, marcasDoDia, type QualMarmita } from "@/lib/marmitas-marcas";
import { PREPAROS, chavePrato, conflitosDaResposta, conflitosDoDia, textoConflito, type Analise, type Conflito } from "@/lib/cardapio-conflitos";

// Publicar com prato repetido: o servidor devolve os conflitos e a pessoa decide.
async function decidirRepetidos(lista: Conflito[]): Promise<{ manterRepetidos: true; motivo: string } | null> {
  const motivo = await perguntar("Tem prato repetido neste dia", "", {
    detalhe: `${lista.map(textoConflito).join("\n")}\n\nO melhor é trocar um deles. Se for manter, escreva o motivo (o responsável recebe um aviso).`,
    okTexto: "Publicar mesmo assim",
  });
  return motivo === null ? null : { manterRepetidos: true, motivo };
}

export type Cardapio = CardapioDia;
export type ItemCat = ItemCatalogo;
/** Custo por kg do prato pela ficha técnica (0320). */
export type CustoPrato = { custoKg: number; fichaId: string; pendencias: number };
/** Publicação com prato repetido que alguém decidiu manter (0318). */
export type AlertaCardapio = { id: number; data: string; conflitos: Conflito[]; motivo: string | null; por_nome: string | null; criado_em: string; visto_em: string | null };

const quando = (ts: string | null) =>
  ts ? new Date(ts).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "";

const SEMANA = [
  "domingo",
  "segunda-feira",
  "terça-feira",
  "quarta-feira",
  "quinta-feira",
  "sexta-feira",
  "sábado",
];
const BLOCOS: { grupo: Grupo; titulo: string }[] = [
  { grupo: "proteinas", titulo: "Proteínas" },
  { grupo: "carboidratos", titulo: "Carboidratos" },
  { grupo: "especial", titulo: "Especial do dia" },
];

const campo =
  "campo";
const rotulo = "mb-1 block text-xs font-medium text-orange-600";
const btn =
  "rounded-controle border border-borda-forte px-3 py-1.5 text-xs font-medium text-texto-suave hover:bg-superficie-suave dark:border-borda-forte  ";

function addDias(iso: string, n: number) {
  const [a, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(a, m - 1, d + n)).toISOString().slice(0, 10);
}
function diaSemanaN(iso: string) {
  const [a, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(a, m - 1, d)).getUTCDay();
}
const moeda = (n: number | null) =>
  n == null ? "—" : n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const numero = (s: string) => {
  const t = s.trim();
  if (!t) return null;
  return Number(t.replace(/\./g, "").replace(",", ".")) || null;
};
const texto = (n: number | null) =>
  n == null ? "" : String(n.toFixed(2)).replace(".", ",");
// Busca sem acento e sem caixa: "sui" acha "Suíno".
const norm = (s: string) =>
  (s || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "");
const paraLinhas = (t: string | null) =>
  (t ?? "")
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);

export function EditorCardapio({
  dia,
  hoje,
  dias,
  atual,
  itens,
  precos: PRECOS,
  comPrecoAdicional = {},
  ideias,
  alertas = [],
  custos = null,
}: {
  dia: string;
  hoje: string;
  dias: Cardapio[];
  atual: Cardapio | null;
  itens: ItemCat[];
  /** Tabela de preços do buffet (a mesma da balança e do caixa). */
  precos: PrecosBuffet;
  /** Pratos com preço nos Adicionais de cada marmita (nome sem acento/caixa). */
  comPrecoAdicional?: Partial<Record<QualMarmita, string[]>>;
  /** Sobras do dia anterior e pratos que faz tempo que não saem. */
  ideias: IdeiasDia;
  /** Últimas publicações com prato repetido mantido. */
  alertas?: AlertaCardapio[];
  /** Custo por kg dos pratos com ficha técnica (null = login sem a permissão das fichas). */
  custos?: Record<string, CustoPrato> | null;
}) {
  const router = useRouter();
  const [proc, start] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);
  const dow = diaSemanaN(dia);
  const sugerido = PRECOS[dow];

  const [sel, setSel] = useState<Record<Grupo, string[]>>({
    proteinas: paraLinhas(atual?.proteinas ?? null),
    carboidratos: paraLinhas(atual?.carboidratos ?? null),
    especial: paraLinhas(atual?.especial ?? null),
  });
  // Em quais marmitas do delivery vai cada prato (do lado do prato; 0265).
  const [marcas, setMarcas] = useState(() => marcasDoDia(atual?.marmitas, [...paraLinhas(atual?.proteinas ?? null), ...paraLinhas(atual?.carboidratos ?? null)], dow));
  // Pratos fora do buffet: não entram no bloco Cardápio do dia da TV nem no site (só marmita; 0335).
  const [fora, setFora] = useState<string[]>(() => atual?.fora_do_buffet ?? []);
  const alternarBuffet = (nome: string) => setFora((f) => (f.includes(nome) ? f.filter((n) => n !== nome) : [...f, nome]));
  function mudarBloco(g: Grupo, novos: string[]) {
    const antes = sel[g];
    setSel((s) => ({ ...s, [g]: novos }));
    const saiu = antes.filter((n) => !novos.includes(n));
    if (saiu.length) setFora((f) => f.filter((n) => !saiu.includes(n)));
    if (g === "especial") return;
    setMarcas((m) => {
      let r = m;
      for (const n of novos) if (!antes.includes(n)) r = marcarPratoNovo(r, n, dow);
      const fora = antes.filter((n) => !novos.includes(n));
      if (fora.length) r = { tradicional: r.tradicional.filter((n) => !fora.includes(n)), dia: r.dia.filter((n) => !fora.includes(n)), premium: r.premium.filter((n) => !fora.includes(n)) };
      return r;
    });
  }
  const alternarMarca = (k: QualMarmita, nome: string) =>
    setMarcas((m) => ({ ...m, [k]: m[k].includes(nome) ? m[k].filter((n) => n !== nome) : [...m[k], nome] }));
  const [precos, setPrecos] = useState({
    livre: texto(sugerido?.livre ?? atual?.preco_livre ?? null),
    kg: texto(sugerido?.kg ?? atual?.preco_kg ?? null),
  });

  const irPara = (v: string) => router.push(`/cardapio-do-dia?dia=${v}`);
  const domingo = dow === 0;
  const vazio =
    sel.proteinas.length === 0 &&
    sel.carboidratos.length === 0 &&
    sel.especial.length === 0;

  function salvar(publicar: boolean) {
    setMsg(null);
    start(async () => {
      let r = await salvarCardapio(
        dia,
        {
          proteinas: sel.proteinas.join("\n"),
          carboidratos: sel.carboidratos.join("\n"),
          especial: sel.especial.join("\n"),
          preco_livre: numero(precos.livre),
          preco_kg: numero(precos.kg),
          marmitas: marcas,
          fora_do_buffet: fora,
        },
        publicar,
      );
      if (conflitosDaResposta(r).length) {
        const manter = await decidirRepetidos(conflitosDaResposta(r));
        if (!manter) { setMsg("Salvo, mas NÃO publicado: troque o prato repetido e publique de novo."); router.refresh(); return; }
        r = await publicarCardapio(dia, manter);
      }
      setMsg(
        r.ok
          ? publicar
            ? "✓ Publicado — já está no site e na TV."
            : atual?.publicado
              ? "✓ Salvo. O site continua com a versão publicada até você apertar Publicar."
              : "✓ Salvo como rascunho (não aparece no site)."
          : (r.erro ?? "Não salvou."),
      );
      router.refresh();
    });
  }
  function publicarSo() {
    setMsg(null);
    start(async () => {
      let r = await publicarCardapio(dia);
      if (conflitosDaResposta(r).length) {
        const manter = await decidirRepetidos(conflitosDaResposta(r));
        if (!manter) { setMsg("Não publicado: troque o prato repetido e publique de novo."); return; }
        r = await publicarCardapio(dia, manter);
      }
      setMsg(r.ok ? "✓ Publicado — já está no site e na TV." : (r.erro ?? "Não publicou."));
      router.refresh();
    });
  }
  const status = statusCardapio(atual);
  // Prato repetido, pelo que a IA já leu (prato novo é lido ao publicar).
  const analises = useMemo(() => {
    const m = new Map<string, Analise>();
    for (const i of itens) if (i.analise_em) m.set(chavePrato(i.grupo, i.nome), { destaques: i.destaques ?? null, preparo: i.preparo ?? null });
    return m;
  }, [itens]);
  const conflitos = useMemo(() => conflitosDoDia(sel, analises), [sel, analises]);

  // Copia o cardápio de um dia já preenchido (mesmo dia da semana primeiro).
  function copiarDe(origem: Cardapio) {
    const p = PRECOS[diaSemanaN(dia)];
    setSel({
      proteinas: paraLinhas(origem.proteinas),
      carboidratos: paraLinhas(origem.carboidratos),
      especial: paraLinhas(origem.especial),
    });
    setMarcas(marcasDoDia(origem.marmitas, [...paraLinhas(origem.proteinas), ...paraLinhas(origem.carboidratos)], dow));
    setFora(origem.fora_do_buffet ?? []);
    setPrecos({
      livre: texto(p?.livre ?? origem.preco_livre ?? null),
      kg: texto(p?.kg ?? origem.preco_kg ?? null),
    });
    setMsg("Copiado de " + dataBR(origem.data) + " — ajuste e publique.");
  }
  const preenchidos = dias
    .filter((c) => c.data !== dia && (c.proteinas || c.carboidratos))
    .sort((a, b) => (a.data < b.data ? 1 : -1));
  const mesmoDiaSemana = preenchidos.find((c) => diaSemanaN(c.data) === dow);

  return (
    <div>
      <h1 className="titulo-pagina">
        Cardápio do dia
      </h1>
      <p className="mt-1 text-texto-suave">
        Clique nos pratos para montar o dia. O que você publicar aparece em{" "}
        <span className="font-medium text-texto-suave">
          brasarestaurante.com.br/cardapio
        </span>
        .
      </p>

      <div className="mt-5 grid gap-5 lg:grid-cols-[1.6fr_1fr] lg:items-start">
        <div>
          {/* Dia */}
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <button aria-label="Anterior" onClick={() => irPara(addDias(dia, -1))} className={btn}>
              ←
            </button>
            <input
              type="date"
              value={dia}
              onChange={(e) => e.target.value && irPara(e.target.value)}
              className={campo}
            />
            <button aria-label="Próximo" onClick={() => irPara(addDias(dia, 1))} className={btn}>
              →
            </button>
            <span className="text-sm font-semibold text-texto">
              {SEMANA[dow]}
              {dia === hoje ? " · hoje" : ""}
            </span>
            {status === "publicado" && (
              <span className="pilula pilula-ok">
                no ar{atual?.publicado_por ? ` · ${atual.publicado_por} ${quando(atual.publicado_em)}` : ""}
              </span>
            )}
            {status === "alterado" && (
              <span className="pilula pilula-aviso">
                no ar · com alterações não publicadas ({atual?.alterado_por ?? "?"} {quando(atual?.alterado_em ?? null)})
              </span>
            )}
            {status === "rascunho" && (
              <span className="rounded-full bg-superficie-suave px-2.5 py-0.5 text-mini font-medium text-texto-suave">
                rascunho{atual?.alterado_por ? ` · ${atual.alterado_por} ${quando(atual.alterado_em)}` : ""}
              </span>
            )}
          </div>

          {domingo && (
            <p className="mb-3 rounded-controle bg-amber-50 px-3 py-2 text-xs text-aviso-texto dark:bg-amber-950 dark:text-amber-300">
              Domingo a casa não abre — normalmente não precisa de cardápio.
            </p>
          )}

          {/* Atalhos de cópia */}
          {vazio && (mesmoDiaSemana || preenchidos[0]) && (
            <div className="mb-3 flex flex-wrap items-center gap-2 text-xs text-texto-suave">
              <span>Começar a partir de:</span>
              {mesmoDiaSemana && (
                <button onClick={() => copiarDe(mesmoDiaSemana)} className={btn}>
                  {SEMANA[dow]} de {dataBR(mesmoDiaSemana.data).slice(0, 5)}
                </button>
              )}
              {preenchidos[0] && preenchidos[0] !== mesmoDiaSemana && (
                <button onClick={() => copiarDe(preenchidos[0])} className={btn}>
                  último preenchido ({dataBR(preenchidos[0].data).slice(0, 5)})
                </button>
              )}
            </div>
          )}

          {/* Blocos */}
          <div className="space-y-4">
            {BLOCOS.map((b) => (
              <BlocoItens
                key={b.grupo}
                titulo={b.titulo}
                grupo={b.grupo}
                catalogo={itens.filter((i) => i.grupo === b.grupo)}
                escolhidos={sel[b.grupo]}
                aoMudar={(novos) => mudarBloco(b.grupo, novos)}
                marmitas={b.grupo === "especial" ? undefined : { marcas, alternar: alternarMarca, sabado: dow === 6 }}
                tvSite={{ fora, alternar: alternarBuffet }}
                custoDe={custos ? (nome) => custos[chavePrato(b.grupo, nome)] : undefined}
              />
            ))}
          </div>

          {/* Marmitas do delivery: quantos pratos vão em cada uma */}
          <div className="mt-4 cartao p-4 text-sm">
            <div className="rotulo mb-1">Marmitas do delivery</div>
            <p className="text-xs text-texto-suave">Do lado de cada prato, marque em quais marmitas ele vai. Ao publicar o cardápio de hoje, as marmitas do app e do delivery já mostram esses pratos. Prato que vai só na marmita (do delivery ou da Kern): desligue o <b>Buffet</b> dele. Ele sai do bloco Cardápio do dia da TV e do site; marmitas e saladas da TV continuam iguais.</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {MARMITAS.filter((m) => !m.soSabado || dow === 6).map((m) => {
                const n = marcas[m.k].length;
                const naoMarcado = m.k === "dia" && n === 0 && !atual?.marmitas;
                return <span key={m.k} className={n === 0 && !naoMarcado ? "pilula pilula-urgente" : "pilula pilula-neutra"}>{m.rotulo}: {naoMarcado ? "ainda não marcado (fica como estava)" : n === 0 ? "nenhum prato (não dá pra pedir)" : `${n} prato${n > 1 ? "s" : ""}`}</span>;
              })}
            </div>
          </div>

          {/* Adicionais das marmitas: prato do dia sem preço não entra */}
          {(["tradicional", "premium"] as const).filter((k) => k === "tradicional" || dow === 6).map((k) => {
            const tem = new Set(comPrecoAdicional[k] ?? []);
            const falta = [...sel.proteinas, ...sel.carboidratos].filter((n) => !tem.has(norm(n).replace(/\s+/g, " ").trim()));
            if (!comPrecoAdicional[k] || falta.length === 0) return null;
            return (
              <p key={k} className="mt-2 rounded-controle bg-superficie-suave px-3 py-2 text-xs text-texto-suave">
                <b className="text-texto">Adicionais da {k === "tradicional" ? "Tradicional" : "Premium"}:</b> {falta.join(", ")} {falta.length > 1 ? "estão" : "está"} sem preço e não {falta.length > 1 ? "entram" : "entra"} como adicional. Ponha o preço em Salão → Cardápio → Marmita {k === "tradicional" ? "Tradicional" : "Premium"} → Adicionais e clique em Mostrar.
              </p>
            );
          })}

          {custos && <CustoDoDia sel={sel} custos={custos} precoKg={numero(precos.kg)} />}

          {conflitos.length > 0 && (
            <div role="alert" className="mt-4 cartao border-l-4 border-urgente-texto p-4">
              <p className="text-sm font-bold text-urgente-texto">⚠ Prato repetido</p>
              <ul className="mt-1 space-y-0.5 text-sm text-texto">
                {conflitos.map((c) => <li key={c.tipo + c.chave}>{textoConflito(c)}</li>)}
              </ul>
              <p className="mt-1 text-xs text-texto-suave">Troque um deles. Se precisar manter, o sistema pede o motivo ao publicar e avisa o responsável.</p>
            </div>
          )}

          {/* Preços e ações */}
          <div className="mt-4 cartao p-4">
            <div className="flex flex-wrap gap-3">
              <div>
                <label className={rotulo}>LIVRE (R$)</label>
                <input
                  inputMode="decimal"
                  value={precos.livre}
                  onChange={(e) => setPrecos((s) => ({ ...s, livre: e.target.value }))}
                  className={`${campo} w-28 text-right`}
                />
              </div>
              <div>
                <label className={rotulo}>KG (R$)</label>
                <input
                  inputMode="decimal"
                  value={precos.kg}
                  onChange={(e) => setPrecos((s) => ({ ...s, kg: e.target.value }))}
                  className={`${campo} w-28 text-right`}
                />
              </div>
              <p className="self-end pb-2 text-mini text-texto-fraco">
                Da tabela de preços do buffet, a mesma da balança e do caixa ({moeda(sugerido?.livre ?? null)} e{" "}
                {moeda(sugerido?.kg ?? null)}). O site e a TV mostram sempre a tabela.
              </p>
            </div>

            <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-borda pt-3">
              <button
                disabled={proc}
                onClick={() => salvar(true)}
                className="btn-principal min-h-11 px-5 text-sm"
              >
                {proc
                  ? "Salvando..."
                  : atual?.publicado
                    ? "Salvar e publicar"
                    : "Publicar no site"}
              </button>
              <button disabled={proc} onClick={() => salvar(false)} className={btn}>
                {atual?.publicado ? "Salvar sem publicar" : "Salvar rascunho"}
              </button>
              {status === "alterado" && (
                <button disabled={proc} onClick={publicarSo} className="rounded-controle border border-amber-500 px-3 py-1.5 text-xs font-semibold text-aviso-texto hover:bg-amber-50 dark:text-amber-300">
                  Publicar o que está salvo
                </button>
              )}
              {atual?.publicado && (
                <button
                  disabled={proc}
                  onClick={() =>
                    start(async () => {
                      await despublicarCardapio(dia);
                      setMsg("Tirado do ar.");
                      router.refresh();
                    })
                  }
                  className={btn}
                >
                  Tirar do ar
                </button>
              )}
              {atual && (
                <button
                  disabled={proc}
                  onClick={async () => {
                    if (await confirmar(`Apagar o cardápio de ${dataBR(dia)}?`))
                      start(async () => {
                        await apagarCardapio(dia);
                        setSel({ proteinas: [], carboidratos: [], especial: [] });
                        setMsg("Apagado.");
                        router.refresh();
                      });
                  }}
                  className="rounded-controle px-3 py-1.5 text-xs text-texto-fraco hover:text-urgente-texto"
                >
                  Apagar
                </button>
              )}
            </div>
            {msg && (
              <p role="status" className="mt-2 text-xs text-texto-suave">{msg}</p>
            )}
          </div>
        </div>

        {/* Coluna da direita */}
        <div className="space-y-5">
          <CardapioIdeias
            ideias={ideias}
            itens={itens}
            sel={sel}
            adicionar={(g, nome) => { if (!sel[g].some((x) => norm(x) === norm(nome))) mudarBloco(g, [...sel[g], nome]); }}
          />
          {alertas.length > 0 && <AlertasCardapio alertas={alertas} />}
          <div className="cartao p-4">
            <h2 className="mb-3 text-sm font-semibold text-texto">
              Próximos dias
            </h2>
            <div className="space-y-1">
              {Array.from({ length: 14 }, (_, i) => addDias(hoje, i))
                .filter((v) => diaSemanaN(v) !== 0)
                .map((v) => {
                  const c = dias.find((x) => x.data === v);
                  return (
                    <button
                      key={v}
                      onClick={() => irPara(v)}
                      className={`flex w-full items-center justify-between gap-2 rounded-controle px-2 py-1.5 text-left text-xs ${
                        v === dia
                          ? "bg-orange-50 dark:bg-orange-950/30"
                          : "hover:bg-superficie-suave "
                      }`}
                    >
                      <span className="text-texto-suave">
                        {SEMANA[diaSemanaN(v)].slice(0, 3)}, {dataBR(v).slice(0, 5)}
                        {v === hoje ? " · hoje" : ""}
                      </span>
                      <span
                        className={
                          c?.publicado
                            ? "font-medium text-ok-texto"
                            : c
                              ? "text-texto-fraco"
                              : "text-zinc-300 dark:text-zinc-600"
                        }
                      >
                        {c?.publicado ? "no ar" : c ? "rascunho" : "vazio"}
                      </span>
                    </button>
                  );
                })}
            </div>
          </div>

          {/* Prévia igual à do site */}
          <div className="overflow-hidden rounded-cartao bg-painel-cartao">
            <div className="bg-marca-escuro p-5 text-marca-sobre-escuro">
              <p className="text-center text-mini tracking-[.2em] text-orange-500">
                Cardápio
              </p>
              <p className="mb-4 text-center text-lg font-bold text-white">
                {SEMANA[dow]}
              </p>
              {BLOCOS.map((b) =>
                sel[b.grupo].length > 0 ? (
                  <div key={b.grupo} className="mb-3">
                    <span className="inline-block bg-orange-500 px-2 py-0.5 text-mini font-bold text-marca-escuro">
                      {b.titulo}
                    </span>
                    <ul className="mt-1.5 space-y-0.5 text-sm">
                      {sel[b.grupo].map((l, i) => (
                        <li key={i}>{l}</li>
                      ))}
                    </ul>
                  </div>
                ) : null,
              )}
              <div className="mt-4 flex justify-center gap-3">
                <span className="rounded-controle bg-orange-500 px-4 py-1.5 text-center text-marca-escuro">
                  <b className="block text-mini">Livre</b>
                  <b className="text-sm">{moeda(numero(precos.livre))}</b>
                </span>
                <span className="rounded-controle bg-orange-500 px-4 py-1.5 text-center text-marca-escuro">
                  <b className="block text-mini">KG</b>
                  <b className="text-sm">{moeda(numero(precos.kg))}</b>
                </span>
              </div>
            </div>
            <p className="bg-superficie-suave px-3 py-2 text-mini text-texto-fraco">
              Prévia de como fica no site.
            </p>
          </div>

          <GerenciarCatalogo itens={itens} proc={proc} />
        </div>
      </div>
    </div>
  );
}

/* ---------------- um bloco (proteínas, carboidratos, especial) ---------------- */
function BlocoItens({
  titulo,
  grupo,
  catalogo,
  escolhidos,
  aoMudar,
  marmitas,
  tvSite,
  custoDe,
}: {
  titulo: string;
  grupo: Grupo;
  catalogo: ItemCat[];
  escolhidos: string[];
  aoMudar: (novos: string[]) => void;
  /** R$/kg pela ficha técnica (só aparece pra quem pode ver as fichas). */
  custoDe?: (nome: string) => CustoPrato | undefined;
  /** Proteínas e acompanhamentos: em quais marmitas do delivery o prato vai. */
  marmitas?: { marcas: Record<QualMarmita, string[]>; alternar: (k: QualMarmita, nome: string) => void; sabado: boolean };
  /** Se o prato aparece no bloco Cardápio do dia da TV e no site (desligado = só marmita). */
  tvSite?: { fora: string[]; alternar: (nome: string) => void };
}) {
  const [busca, setBusca] = useState("");

  const sugestoes = useMemo(() => {
    const q = norm(busca.trim());
    const livres = catalogo.filter((i) => !escolhidos.includes(i.nome));
    const achados = q
      ? livres.filter((i) => norm(i.nome).includes(q))
      : livres;
    return achados
      .sort((a, b) => b.usos - a.usos || a.nome.localeCompare(b.nome))
      .slice(0, q ? 24 : 12);
  }, [busca, catalogo, escolhidos]);

  const add = (nome: string) => {
    const n = nome.trim();
    if (!n || escolhidos.includes(n)) return;
    aoMudar([...escolhidos, n]);
    setBusca("");
  };
  const remover = (i: number) => aoMudar(escolhidos.filter((_, idx) => idx !== i));
  const mover = (i: number, passo: number) => {
    const j = i + passo;
    if (j < 0 || j >= escolhidos.length) return;
    const novos = [...escolhidos];
    [novos[i], novos[j]] = [novos[j], novos[i]];
    aoMudar(novos);
  };
  const novoItem =
    busca.trim() &&
    !catalogo.some((i) => norm(i.nome) === norm(busca.trim())) &&
    !escolhidos.some((e) => norm(e) === norm(busca.trim()));

  return (
    <div className="cartao p-4">
      <div className="mb-2 flex items-baseline justify-between">
        <span className="inline-block bg-orange-500 px-2 py-0.5 text-mini font-bold text-marca-sobre-primaria">
          {titulo}
        </span>
        <span className="text-mini text-texto-fraco">
          {escolhidos.length} no cardápio · {catalogo.length} no catálogo
        </span>
      </div>

      {/* Escolhidos */}
      {escolhidos.length > 0 && (
        <ol className="mb-3 space-y-1">
          {escolhidos.map((nome, i) => (
            <li
              key={nome}
              className="flex items-center gap-2 rounded-controle bg-superficie-suave px-2.5 py-1.5 text-sm text-zinc-800 dark:text-zinc-200"
            >
              <span className={`flex-1 ${tvSite?.fora.includes(nome) ? "text-texto-fraco" : ""}`}>{nome}</span>
              {tvSite && (() => {
                const on = !tvSite.fora.includes(nome);
                return (
                  <button type="button" onClick={() => tvSite.alternar(nome)} aria-pressed={on}
                    title={on ? "Aparece no Cardápio do dia da TV e no site. Clique se vai só na marmita." : "Só marmita: não aparece no Cardápio do dia da TV nem no site. Clique pra mostrar."}
                    className={`min-h-8 rounded-full px-2 text-mini font-semibold ${on ? "bg-painel-foco-fundo text-painel-foco-texto" : "border border-dashed border-borda-forte text-texto-fraco line-through"}`}>
                    Buffet
                  </button>
                );
              })()}
              {custoDe && (() => {
                const c = custoDe(nome);
                return c
                  ? <a href={`/fichas-tecnicas/${c.fichaId}`} target="_blank" rel="noreferrer" title={c.pendencias ? "Custo pela ficha técnica (tem ingrediente com preço de 2025)" : "Custo pela ficha técnica"} className="font-numero text-xs font-semibold text-texto-suave hover:text-texto-marca">{moeda(c.custoKg)}/kg{c.pendencias ? "*" : ""}</a>
                  : <span className="text-mini text-texto-fraco" title="Este prato não tem ficha técnica ligada">sem ficha</span>;
              })()}
              {marmitas && MARMITAS.filter((m) => !m.soSabado || marmitas.sabado).map((m) => {
                const on = marmitas.marcas[m.k].includes(nome);
                return (
                  <button key={m.k} type="button" onClick={() => marmitas.alternar(m.k, nome)} aria-pressed={on} title={`${on ? "Vai" : "Não vai"} na marmita ${m.rotulo}`}
                    className={`min-h-8 rounded-full px-2 text-mini font-semibold ${on ? "bg-primaria text-marca-sobre-primaria" : "border border-borda-forte text-texto-fraco"}`}>
                    {m.rotulo}
                  </button>
                );
              })}
              <button aria-label="Subir"
                onClick={() => mover(i, -1)}
                title="Subir"
                className="btn-icone"
              >
                ↑
              </button>
              <button aria-label="Descer"
                onClick={() => mover(i, 1)}
                title="Descer"
                className="btn-icone"
              >
                ↓
              </button>
              <button aria-label="Fechar"
                onClick={() => remover(i)}
                title="Tirar do cardápio"
                className="btn-icone btn-perigo"
              >
                ✕
              </button>
            </li>
          ))}
        </ol>
      )}

      {/* Busca */}
      <input
        value={busca}
        onChange={(e) => setBusca(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            add(sugestoes[0]?.nome ?? busca);
          }
        }}
        placeholder={`Buscar em ${titulo.toLowerCase()}... (ou digite um prato novo)`}
        className={`${campo} w-full`}
      />

      {/* Sugestões */}
      <div className="mt-2 flex flex-wrap gap-1.5">
        {novoItem && (
          <button
            onClick={() => add(busca)}
            className="rounded-full border border-dashed border-orange-400 px-2.5 py-1 text-xs font-medium text-orange-600 hover:bg-orange-50 dark:hover:bg-orange-950/30"
          >
            + criar “{busca.trim()}”
          </button>
        )}
        {sugestoes.map((i) => (
          <button
            key={i.id}
            onClick={() => add(i.nome)}
            title={i.usos > 0 ? `usado ${i.usos}x` : "ainda não usado"}
            className="rounded-full border border-borda px-2.5 py-1 text-xs text-texto-suave hover:border-orange-400 hover:text-orange-600 dark:border-borda-forte"
          >
            {i.nome}
          </button>
        ))}
        {sugestoes.length === 0 && !novoItem && (
          <span className="text-xs text-texto-fraco">Tudo já está no cardápio de hoje.</span>
        )}
      </div>
      <p className="mt-2 text-mini text-texto-fraco">
        {busca
          ? "Enter põe o primeiro da lista."
          : `Mostrando os mais usados de ${grupo === "especial" ? "especial do dia" : titulo.toLowerCase()} — digite para buscar o resto.`}
      </p>
    </div>
  );
}

/* ---------------- catálogo de pratos ---------------- */
function GerenciarCatalogo({ itens, proc }: { itens: ItemCat[]; proc: boolean }) {
  const router = useRouter();
  const [ocupado, start] = useTransition();
  const [grupo, setGrupo] = useState<Grupo>("proteinas");
  const [novos, setNovos] = useState("");
  const [busca, setBusca] = useState("");
  const [msg, setMsg] = useState<string | null>(null);

  // Corrige à mão o que a IA leu (vale daqui pra frente; a IA não mexe mais).
  async function corrigir(i: ItemCat) {
    const d = await perguntar(`Ingredientes de destaque de “${i.nome}”`, (i.destaques ?? []).join(", "), {
      detalhe: "Separe por vírgula (ex.: berinjela, abobrinha). Deixe vazio se o prato não tem destaque. Frango, carne, arroz, feijão, batata e massa não contam.",
      okTexto: "Continuar",
    });
    if (d === null) return;
    const p = await perguntar(`Jeito de preparo de “${i.nome}”`, i.preparo ?? "", {
      detalhe: `Só se for marcante, pra não repetir no mesmo dia: ${PREPAROS.join(", ")}. Deixe vazio se não for nenhum.`,
      okTexto: "Salvar",
    });
    if (p === null) return;
    start(async () => {
      const r = await corrigirAnalisePrato(i.id, d, p);
      setMsg(r.ok ? `✓ “${i.nome}” corrigido.` : (r.erro ?? "Não deu."));
      router.refresh();
    });
  }

  const lista = useMemo(() => {
    const q = norm(busca.trim());
    return itens
      .filter((i) => i.grupo === grupo && (!q || norm(i.nome).includes(q)))
      .sort((a, b) => a.nome.localeCompare(b.nome));
  }, [itens, grupo, busca]);

  return (
    <details className="cartao p-4">
      <summary className="cursor-pointer text-sm font-semibold text-texto">
        Catálogo de pratos ({itens.length})
      </summary>

      <div className="mt-3 space-y-3">
        <div className="flex gap-2">
          {BLOCOS.map((b) => (
            <button
              key={b.grupo}
              onClick={() => setGrupo(b.grupo)}
              className={`rounded-controle px-3 py-1.5 text-xs font-medium ${
                grupo === b.grupo
                  ? "bg-orange-500 text-marca-sobre-primaria"
                  : "border border-borda-forte text-texto-suave  "
              }`}
            >
              {b.titulo}
            </button>
          ))}
        </div>

        <div>
          <label className={rotulo}>Cadastrar vários (um por linha)</label>
          <textarea
            rows={3}
            value={novos}
            onChange={(e) => setNovos(e.target.value)}
            placeholder={"Frango ao curry\nTilápia grelhada"}
            className={`${campo} w-full`}
          />
          <button
            disabled={proc || !novos.trim()}
            onClick={() =>
              start(async () => {
                const r = await criarItens(grupo, novos);
                setMsg(r.ok ? `✓ ${r.total} item(ns) no catálogo.` : (r.erro ?? "Não deu."));
                if (r.ok) setNovos("");
                router.refresh();
              })
            }
            className="mt-2 rounded-controle bg-zinc-800 px-3 py-1.5 text-xs font-semibold text-white hover:bg-zinc-900 disabled:opacity-60 dark:bg-zinc-700"
          >
            Cadastrar
          </button>
          {msg && <p role="status" className="mt-1 text-mini text-texto-suave">{msg}</p>}
        </div>

        <input aria-label="Procurar no catálogo"
          value={busca}
          onChange={(e) => setBusca(e.target.value)}
          placeholder="Procurar no catálogo..."
          className={`${campo} w-full`}
        />
        <div className="max-h-72 space-y-1 overflow-y-auto">
          {lista.map((i) => (
            <div
              key={i.id}
              className="flex items-center justify-between gap-2 rounded-controle px-2 py-1 text-xs text-texto-suave hover:bg-superficie-suave"
            >
              <span className="min-w-0">
                {i.nome}
                {i.usos > 0 && (
                  <span className="ml-1 text-texto-fraco">· {i.usos}x</span>
                )}
                <button
                  type="button"
                  disabled={ocupado}
                  title="Corrigir o que a IA leu deste prato"
                  onClick={() => corrigir(i)}
                  className="link block text-left"
                >
                  {!i.analise_em
                    ? "ingredientes: ainda não lidos"
                    : `${(i.destaques ?? []).length ? (i.destaques ?? []).join(", ") : "sem destaque"}${i.preparo ? ` · ${i.preparo}` : ""}${i.analise_por && i.analise_por !== "ia" ? " · corrigido" : ""}`}
                </button>
              </span>
              <button aria-label="Fechar" disabled={ocupado}
                onClick={async () => {
                  if (await confirmar(`Tirar “${i.nome}” do catálogo?`))
                    start(async () => {
                      await apagarItem(i.id);
                      router.refresh();
                    });
                }}
                className="btn-icone btn-perigo"
              >
                ✕
              </button>
            </div>
          ))}
          {lista.length === 0 && (
            <p className="text-xs text-texto-fraco">Nada encontrado nesse grupo.</p>
          )}
        </div>
        <p className="text-mini text-texto-fraco">
          Tirar do catálogo não mexe nos cardápios já publicados. Para mudar um
          prato de grupo, apague aqui e cadastre no grupo certo.
        </p>
      </div>
    </details>
  );
}

/* ---------------- avisos de prato repetido mantido ---------------- */
function AlertasCardapio({ alertas }: { alertas: AlertaCardapio[] }) {
  const router = useRouter();
  const novos = alertas.filter((a) => !a.visto_em).length;
  return (
    <div className="cartao p-4">
      <h2 className="mb-2 flex items-center gap-2 text-sm font-semibold text-texto">
        Publicados com prato repetido
        {novos > 0 && <span className="pilula-urgente-solido text-xs">{novos} novo{novos > 1 ? "s" : ""}</span>}
      </h2>
      <ul className="space-y-2">
        {alertas.map((a) => (
          <li key={a.id} className={`rounded-controle px-3 py-2 text-xs ${a.visto_em ? "bg-painel-fundo text-texto-suave" : "bg-destaque text-texto"}`}>
            <p className="font-semibold">{dataBR(a.data).slice(0, 5)} · {a.por_nome ?? "?"} <span className="font-normal text-texto-fraco">em {quando(a.criado_em)}</span></p>
            {(a.conflitos ?? []).map((c) => <p key={c.tipo + c.chave}>{textoConflito(c)}</p>)}
            {a.motivo && <p className="mt-0.5 text-texto-suave">Motivo: {a.motivo}</p>}
            {!a.visto_em && (
              <BotaoAcao
                aoClicar={async () => { await marcarAlertaVisto(a.id); router.refresh(); }}
                className="btn-secundario mt-1.5 min-h-9 px-3 text-xs"
              >
                Visto
              </BotaoAcao>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

/* ---------------- custo do dia pelas fichas técnicas ---------------- */
// Média simples do R$/kg dos pratos com ficha (proteínas e acompanhamentos;
// a sobremesa fica de fora) comparada com o preço do quilo do buffet.
function CustoDoDia({ sel, custos, precoKg }: { sel: Record<Grupo, string[]>; custos: Record<string, CustoPrato>; precoKg: number | null }) {
  const pratos = (["proteinas", "carboidratos"] as Grupo[]).flatMap((g) => sel[g].map((nome) => ({ nome, c: custos[chavePrato(g, nome)] })));
  const com = pratos.filter((p) => p.c);
  if (pratos.length === 0) return null;
  const media = com.length ? com.reduce((s, p) => s + p.c!.custoKg, 0) / com.length : null;
  const pct = media != null && precoKg ? (media / precoKg) * 100 : null;
  const caros = [...com].sort((a, b) => b.c!.custoKg - a.c!.custoKg).slice(0, 3);
  return (
    <div className="mt-4 cartao p-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="rotulo">Custo médio do quilo hoje</p>
          <p className="numero-grande text-3xl text-texto">{media != null ? `${moeda(media)}/kg` : "—"}</p>
          <p className="text-xs text-texto-suave">{com.length} de {pratos.length} pratos com ficha técnica · sobremesa fora da conta</p>
        </div>
        {pct != null && (
          <div className="rounded-controle bg-destaque px-4 py-2 text-right">
            <p className="rotulo">Do preço do quilo ({moeda(precoKg)})</p>
            <p className="numero-grande text-2xl text-texto">{pct.toFixed(0)}%</p>
          </div>
        )}
      </div>
      {caros.length > 0 && (
        <p className="mt-2 text-xs text-texto-suave">Mais caros: {caros.map((p) => `${p.nome} ${moeda(p.c!.custoKg)}`).join(" · ")}</p>
      )}
      <p className="mt-1 text-mini text-texto-fraco">Média simples dos pratos, sem pesar quanto sai de cada um. * = ficha com ingrediente ainda no preço de 2025.</p>
    </div>
  );
}
