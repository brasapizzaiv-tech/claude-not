"use client";
import { Icone } from "@/components/icone";
import { dinheiroOuZero } from "@/lib/dinheiro";
import { avisar, confirmar } from "@/components/dialogo";

import { Fragment, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { dataBR } from "@/lib/format";
import { Combobox } from "@/components/combobox";
import {
  conciliar,
  conciliarVarias,
  desconciliar,
  lancamentoGeradoDoExtrato,
  gerarLancamentoDaTransacao,
  gerarVariasDaCategoria,
  lancarNotaEConciliar,
  excluirTransacao,
} from "./actions";

const moeda = (n: number) =>
  n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

// "2026-08-14..." → "2026-08" (o mês da transação, sem passar por fuso).
const mesDe = (iso: string) => String(iso).slice(0, 7);
const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const nomeMes = (m: string) => {
  const [ano, mes] = m.split("-");
  return `${MESES[Number(mes) - 1] ?? mes}/${String(ano).slice(2)}`;
};
// Até 10 dias de diferença a sugestão é confiável; acima disso é chute por
// valor (fornecedor com boleto fixo todo mês) e precisa de conferência.
const DIAS_CONFIAVEL = 10;
const sugestaoForte = (t: { sugestaoId: string | null; sugestaoDias: number | null }) =>
  !!t.sugestaoId && (t.sugestaoDias ?? 999) <= DIAS_CONFIAVEL;

const semAcento = (t: string) => (t || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");

type TransRow = {
  id: string;
  data: string;
  valor: number;
  descricao: string | null;
  banco: string | null;
  lancamento_id: string | null;
  lancamentoLabel: string | null;
  sugestaoId: string | null;
  sugestaoLabel: string | null;
  sugestaoDias: number | null; // distância em dias entre a conta e o extrato
  notaSugeridaId: string | null;
  notaSugeridaLabel: string | null;
  /** Como a mesma transação foi lançada das outras vezes (Tarifa Pix → Tarifas). */
  aprendida: { categoriaId: string; nome: string; vezes: number; direto: boolean } | null;
};
type Cat = { id: string; nome: string; tipo: string; grupo: string };
type LancOpt = { id: string; label: string; tipo: string };

export function BancoTabela({
  transacoes,
  categorias,
  lancamentos,
  meses,
  mes,
}: {
  transacoes: TransRow[];
  categorias: Cat[];
  lancamentos: LancOpt[];
  /** Meses que têm extrato (AAAA-MM, do mais novo pro mais velho). */
  meses: string[];
  /** Mês na tela (vem do endereço ?mes=; o servidor só manda as dele). */
  mes: string;
}) {
  const router = useRouter();
  const [proc, start] = useTransition();
  const [filtro, setFiltro] = useState("Todos");
  // Extrato inteiro numa tela só não dá pra trabalhar: abre no mês mais recente
  // e mostra só o que ainda falta conciliar (é o que o dia a dia pede).
  // O mês mora no endereço: trocar busca só as transações dele no servidor.
  const setMes = (m: string) => router.push(`/financeiro/banco?mes=${m}`);
  const [soFalta, setSoFalta] = useState(true);
  const [busca, setBusca] = useState("");
  const [painel, setPainel] = useState<string | null>(null);
  const [catSel, setCatSel] = useState("");
  const [obs, setObs] = useState("");
  const [lancSel, setLancSel] = useState("");
  // Rateio: um pagamento só (fatura do cartão, compra no atacado) dividido em
  // várias categorias. Vazio = lançamento único, como antes.
  const [partes, setPartes] = useState<{ uid: string; categoriaId: string; valor: string; descricao: string }[]>([]);
  const novaParte = () =>
    setPartes((l) => [...l, { uid: Math.random().toString(36).slice(2, 9), categoriaId: "", valor: "", descricao: "" }]);
  const mudarParte = (uid: string, campo: "categoriaId" | "valor" | "descricao", v: string) =>
    setPartes((l) => l.map((x) => (x.uid === uid ? { ...x, [campo]: v } : x)));
  const tirarParte = (uid: string) => setPartes((l) => l.filter((x) => x.uid !== uid));
  const [sel, setSel] = useState<Set<string>>(new Set());
  // Linhas que estão sendo gravadas agora (03/12/2026): a tela não trava mais
  // inteira esperando — só a linha mostra "Gravando..." e o resto segue livre.
  const [gravando, setGravando] = useState<Set<string>>(new Set());
  const marcar = (ids: string[], sim: boolean) =>
    setGravando((g) => {
      const n = new Set(g);
      ids.forEach((id) => (sim ? n.add(id) : n.delete(id)));
      return n;
    });

  const bancos = [...new Set(transacoes.map((t) => t.banco || "Sem banco"))].sort();
  const q = semAcento(busca.trim());
  // Do mês (e do banco) escolhido: é sobre isso que os contadores falam.
  const doMes = transacoes.filter(
    (t) => (filtro === "Todos" || (t.banco || "Sem banco") === filtro) && (mes === "todos" || mesDe(t.data) === mes),
  );
  const aConciliar = doMes.filter((t) => !t.lancamento_id).length;
  const conciliadas = doMes.length - aConciliar;
  // O que aparece na tabela (ainda passa por "só falta" e pela busca).
  const lista = doMes.filter((t) => {
    if (soFalta && t.lancamento_id) return false;
    if (!q) return true;
    const alvo = semAcento(`${t.descricao ?? ""} ${t.lancamentoLabel ?? ""} ${t.sugestaoLabel ?? ""}`);
    return alvo.includes(q) || String(Math.abs(t.valor).toFixed(2)).includes(q.replace(",", "."));
  });

  // Seleção múltipla: só transações não conciliadas que têm sugestão.
  // "Conciliar todas" só pega as sugestões confiáveis — e as que a tela
  // aprendeu (sempre lançadas na mesma categoria).
  const aprendidaDireta = (t: TransRow) => !t.lancamento_id && !!t.aprendida?.direto;
  const selecionaveis = lista.filter((t) => !t.lancamento_id && (sugestaoForte(t) || aprendidaDireta(t)));
  const todosSel =
    selecionaveis.length > 0 && selecionaveis.every((t) => sel.has(t.id));
  function toggleSel(id: string) {
    setSel((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  }
  function toggleTodos() {
    setSel((s) => {
      const n = new Set(s);
      if (todosSel) selecionaveis.forEach((t) => n.delete(t.id));
      else selecionaveis.forEach((t) => n.add(t.id));
      return n;
    });
  }
  function conciliarSelecionadas() {
    const marcadas = selecionaveis.filter((t) => sel.has(t.id));
    const pares = marcadas
      .filter((t) => sugestaoForte(t))
      .map((t) => ({ transacaoId: t.id, lancamentoId: t.sugestaoId! }));
    const novas = marcadas
      .filter((t) => !sugestaoForte(t) && aprendidaDireta(t))
      .map((t) => ({ transacaoId: t.id, categoriaId: t.aprendida!.categoriaId }));
    if (pares.length === 0 && novas.length === 0) return;
    const ids = marcadas.map((t) => t.id);
    setSel(new Set());
    marcar(ids, true);
    // Em segundo plano: dá pra seguir trabalhando nas outras linhas. A ação já
    // devolve a tela atualizada (revalidatePath) — sem router.refresh, que
    // recarregava tudo uma segunda vez.
    start(async () => {
      const erros: string[] = [];
      try {
        if (pares.length) { const r = await conciliarVarias(pares); if (r.erro) erros.push(r.erro); }
        if (novas.length) { const r = await gerarVariasDaCategoria(novas); if (r.erro) erros.push(r.erro); }
      } catch {
        erros.push("Não consegui gravar. Confira a internet e tente de novo.");
      }
      marcar(ids, false);
      if (erros.length) void avisar(erros.join(" "));
    });
  }

  function abrir(t: TransRow) {
    setPartes([]);
    setPainel(painel === t.id ? null : t.id);
    // Já vem com a categoria de sempre escolhida (dá pra trocar).
    setCatSel(t.aprendida?.categoriaId ?? "");
    setObs("");
    setLancSel("");
  }
  // Grava UMA linha em segundo plano. Fecha o painel dela na hora (antes
  // fechava no fim — e fechava o painel que a pessoa já tinha aberto em outra
  // linha enquanto esperava). A ação devolve a tela atualizada sozinha.
  function run(id: string, fn: () => Promise<unknown>) {
    if (gravando.has(id)) return;
    setPainel((p) => (p === id ? null : p));
    marcar([id], true);
    void (async () => {
      let erro: string | undefined;
      try {
        const r = await fn();
        // O servidor recusou (já conciliada, erro do banco): mostra o porquê.
        erro = r && typeof r === "object" && "erro" in r ? (r as { erro?: string }).erro : undefined;
      } catch {
        erro = "Não consegui gravar. Confira a internet e tente de novo.";
        router.refresh();
      }
      marcar([id], false);
      if (erro) void avisar(erro);
    })();
  }

  return (
    <div>
      {/* Mês do extrato (o padrão é o mais recente — a tela não abre com tudo) */}
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <span className="text-xs text-texto-fraco">Mês</span>
        {meses.map((m) => (
          <button
            key={m}
            onClick={() => { setMes(m); setSel(new Set()); }}
            className={`rounded-controle px-3 py-1.5 text-sm font-medium capitalize transition ${
              mes === m
                ? "bg-orange-500 text-marca-sobre-primaria"
                : "border border-borda-forte text-texto-suave hover:bg-superficie-suave   "
            }`}
          >
            {nomeMes(m)}
          </button>
        ))}
        <button
          onClick={() => { setMes("todos"); setSel(new Set()); }}
          className={`rounded-controle px-3 py-1.5 text-sm font-medium transition ${
            mes === "todos"
              ? "bg-orange-500 text-marca-sobre-primaria"
              : "border border-borda-forte text-texto-suave hover:bg-superficie-suave   "
          }`}
        >
          Todos
        </button>
      </div>

      {/* Busca + "só o que falta" */}
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <input aria-label="Buscar descrição ou valor"
          value={busca}
          onChange={(e) => setBusca(e.target.value)}
          placeholder="Buscar descrição ou valor…"
          className="w-64 rounded-controle border border-borda-forte bg-white px-3 py-1.5 text-sm text-texto focus:border-orange-500 dark:border-borda-forte dark:bg-zinc-950"
        />
        <label className="flex items-center gap-1.5 text-sm text-texto-suave">
          <input type="checkbox" checked={soFalta} onChange={(e) => { setSoFalta(e.target.checked); setSel(new Set()); }} />
          só o que falta conciliar
        </label>
        <span className="text-xs text-texto-fraco">{lista.length} na tela</span>
      </div>

      {/* Filtro por banco */}
      {bancos.length > 1 && (
        <div className="mb-4 flex flex-wrap gap-2">
          {["Todos", ...bancos].map((b) => (
            <button
              key={b}
              onClick={() => setFiltro(b)}
              className={`rounded-controle px-3 py-1.5 text-sm font-medium transition ${
                filtro === b
                  ? "bg-orange-500 text-marca-sobre-primaria"
                  : "border border-borda-forte text-texto-suave hover:bg-superficie-suave   "
              }`}
            >
              {b}
            </button>
          ))}
        </div>
      )}

      {sel.size > 0 && (
        <div className="mb-4 flex flex-wrap items-center gap-3 rounded-cartao border border-green-300 bg-green-50 px-4 py-2.5 dark:border-green-900 dark:bg-green-950/30">
          <span className="text-sm font-medium text-texto-suave">
            {sel.size} selecionada(s)
          </span>
          <button
            onClick={conciliarSelecionadas}
            disabled={proc}
            className="rounded-controle bg-texto px-4 py-1.5 text-sm font-semibold text-fundo hover:opacity-90 disabled:opacity-60"
          >
            {proc ? "Conciliando..." : "Conciliar selecionadas"}
          </button>
          <button
            onClick={() => setSel(new Set())}
            className="btn-mini"
          >
            Limpar
          </button>
        </div>
      )}

      <div className="mb-6 grid grid-cols-2 gap-4">
        <div className="cartao p-4">
          <p className="text-xs text-texto-suave">Conciliadas</p>
          <p className="mt-1 text-xl font-bold text-ok-texto">{conciliadas}</p>
        </div>
        <div className="cartao p-4">
          <p className="text-xs text-texto-suave">A conciliar</p>
          <p className="mt-1 text-xl font-bold text-aviso-texto">{aConciliar}</p>
        </div>
      </div>

      <div className="rounded-cartao bg-painel-cartao">
        <div className="overflow-x-auto xl:overflow-x-visible" tabIndex={0} role="region" aria-label="Tabela (role para os lados se precisar)">
          <table className="min-w-[560px] w-full text-sm">
            {/* Fica no topo enquanto a lista rola: com 225 linhas, sem isso
                não dá pra saber qual coluna é qual no meio da tela. */}
            <thead className="rotulo sticky top-0 z-10 bg-painel-cartao text-left shadow-[0_1px_0_var(--borda)]">
              <tr>
                <th className="w-8 px-3 py-3">
                  {selecionaveis.length > 0 && (
                    <input
                      type="checkbox"
                      checked={todosSel}
                      onChange={toggleTodos}
                      title="Selecionar todas com sugestão"
                    />
                  )}
                </th>
                <th className="whitespace-nowrap px-4 py-3">Data</th>
                <th className="px-4 py-3">Descrição (banco)</th>
                <th className="px-4 py-3 text-right">Valor</th>
                <th className="px-4 py-3">Lançamento</th>
                <th className="px-4 py-3 text-right"><span className="sr-only">Ações</span></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-borda">
              {lista.map((t) => {
                const conciliado = !!t.lancamento_id;
                const entrada = Number(t.valor) > 0;
                const aberto = painel === t.id;
                const ocupada = gravando.has(t.id);
                const cats = categorias.filter((c) =>
                  entrada ? c.tipo === "receita" : c.tipo !== "receita",
                );
                const lancs = lancamentos.filter((l) =>
                  entrada ? l.tipo === "receita" : l.tipo !== "receita",
                );
                return (
                  <Fragment key={t.id}>
                    <tr className={ocupada ? "opacity-60" : ""} aria-busy={ocupada || undefined}>
                      <td className="px-3 py-2">
                        {!conciliado && !ocupada && (sugestaoForte(t) || aprendidaDireta(t)) && (
                          <input
                            type="checkbox"
                            checked={sel.has(t.id)}
                            onChange={() => toggleSel(t.id)}
                          />
                        )}
                      </td>
                      <td className="whitespace-nowrap px-4 py-2 text-texto-suave">{dataBR(t.data)}</td>
                      <td className="w-full min-w-[14ch] px-4 py-2 text-texto">
                        {t.banco && (
                          <span className="mr-2 rounded bg-superficie-suave px-1.5 py-0.5 text-mini font-medium text-texto-suave">
                            {t.banco}
                          </span>
                        )}
                        {t.descricao}
                      </td>
                      <td
                        className={`whitespace-nowrap px-4 py-2 text-right font-medium ${
                          entrada ? "text-ok-texto" : "text-urgente-texto"
                        }`}
                      >
                        {moeda(Number(t.valor))}
                      </td>
                      <td className="max-w-[22ch] px-4 py-2 text-xs xl:max-w-[38ch]">
                        {ocupada ? (
                          <span role="status" className="font-semibold text-texto-suave">Gravando...</span>
                        ) : conciliado ? (
                          <span className="text-ok-texto">
                            ✓ {t.lancamentoLabel ?? "conciliado"}
                          </span>
                        ) : t.sugestaoLabel ? (
                          sugestaoForte(t) ? (
                            <span className="text-texto-suave">sugestão: {t.sugestaoLabel}</span>
                          ) : (
                            <span className="text-aviso-texto">
                              <Icone nome="alerta" tamanho={12} className="mr-1" /> confira a data: {t.sugestaoLabel}
                              <span className="block text-mini text-aviso-texto/80">
                                {t.sugestaoDias} dias de diferença do extrato — pode ser outro mês do mesmo fornecedor
                              </span>
                            </span>
                          )
                        ) : t.aprendida ? (
                          <span className="text-texto-suave">
                            sempre lançado em <b className="text-texto">{t.aprendida.nome}</b>
                            <span className="block text-mini text-texto-fraco">
                              {t.aprendida.vezes} vezes antes{t.aprendida.direto ? "" : " · boleto: confira se não tem nota antes de lançar"}
                            </span>
                          </span>
                        ) : t.notaSugeridaLabel ? (
                          <span className="text-orange-600 dark:text-orange-400">
                            nota pendente: {t.notaSugeridaLabel}
                          </span>
                        ) : (
                          <span className="text-texto-fraco">—</span>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-4 py-2 text-right">
                        {conciliado ? (
                          <button
                            disabled={ocupada}
                            onClick={async () => {
                              // Lançamento criado a partir deste extrato: pergunta se apaga junto
                              // (senão fica órfão e gerar de novo duplica — FIN-03).
                              const g = await lancamentoGeradoDoExtrato(t.id);
                              if (g.gerado) {
                                const apagar = await confirmar("Desfazer a conciliação e apagar o lançamento?", {
                                  detalhe: `"${g.descricao.slice(0, 80)}" foi criado a partir deste extrato. Se não apagar, ele fica no financeiro sem extrato, e gerar de novo duplica. Voltar mantém tudo como está.`,
                                  perigo: true,
                                  okTexto: "Desfazer e apagar",
                                });
                                if (!apagar) return;
                                run(t.id, () => desconciliar(t.id, true));
                                return;
                              }
                              if (!(await confirmar("Desfazer a conciliação?", { okTexto: "Desfazer" }))) return;
                              run(t.id, () => desconciliar(t.id));
                            }}
                            className="btn-mini"
                          >
                            Desfazer
                          </button>
                        ) : (
                          <div className="inline-flex items-center gap-2">
                            {t.sugestaoId && !sugestaoForte(t) && (
                              <button
                                onClick={async () => {
                                  if (!await confirmar(
                                    "Essa conta está a " + t.sugestaoDias + " dias da data do extrato. Conciliar mesmo assim?",
                                  )) return;
                                  run(t.id, () => conciliar(t.id, t.sugestaoId!));
                                }}
                                disabled={ocupada}
                                className="rounded-controle bg-amber-500 px-3 py-1 text-xs font-semibold text-white hover:bg-amber-600 disabled:opacity-60"
                              >
                                Conciliar assim mesmo
                              </button>
                            )}
                            {t.sugestaoId && sugestaoForte(t) && (
                              <button
                                disabled={ocupada}
                                onClick={() => run(t.id, () => conciliar(t.id, t.sugestaoId!))}
                                className="rounded-controle bg-texto px-3 py-1.5 text-xs font-medium text-fundo hover:opacity-90 disabled:opacity-60"
                              >
                                Conciliar
                              </button>
                            )}
                            {!t.sugestaoId && !t.notaSugeridaId && t.aprendida?.direto && (
                              <button
                                disabled={ocupada}
                                onClick={() => run(t.id, () => gerarLancamentoDaTransacao(t.id, t.aprendida!.categoriaId))}
                                title={`Gera o lançamento em ${t.aprendida.nome} e concilia`}
                                className="rounded-controle bg-texto px-3 py-1.5 text-xs font-medium text-fundo hover:opacity-90 disabled:opacity-60"
                              >
                                Lançar em {t.aprendida.nome.split(" / ")[0]}
                              </button>
                            )}
                            {!t.sugestaoId && t.notaSugeridaId && (
                              <button
                                disabled={ocupada}
                                onClick={() =>
                                  run(t.id, () => lancarNotaEConciliar(t.id, t.notaSugeridaId!))
                                }
                                title={t.notaSugeridaLabel ?? ""}
                                className="btn-principal min-h-9 px-3 text-xs"
                              >
                                Lançar nota e conciliar
                              </button>
                            )}
                            <button
                              onClick={() => abrir(t)}
                              className={`rounded-controle border px-2.5 py-1.5 text-xs font-medium transition ${
                                aberto
                                  ? "border-orange-500 text-orange-600"
                                  : "border-borda-forte text-texto-suave hover:bg-superficie-suave  "
                              }`}
                            >
                              Lançar ▾
                            </button>
                          </div>
                        )}
                        <button aria-label="Fechar"
                          disabled={ocupada}
                          onClick={() => run(t.id, () => {
                            const fd = new FormData();
                            fd.set("id", t.id);
                            return excluirTransacao(fd);
                          })}
                          className="btn-icone btn-perigo ml-2"
                        >
                          ×
                        </button>
                      </td>
                    </tr>
                    {aberto && !conciliado && (
                      <tr className="bg-orange-50/40 dark:bg-orange-950/10">
                        <td colSpan={6} className="px-4 py-3">
                          <div className="grid gap-4 sm:grid-cols-2">
                            {/* Gerar novo */}
                            <div className="cartao p-3">
                              <p className="mb-2 text-xs font-semibold text-texto-suave">
                                Criar lançamento novo ({entrada ? "receita" : "despesa"})
                              </p>
                              <Combobox
                                options={cats.map((c) => ({
                                  value: c.id,
                                  label: `${c.grupo} — ${c.nome}`,
                                }))}
                                value={catSel}
                                onChange={setCatSel}
                                placeholder="Buscar categoria..."
                                className="campo w-full"
                              />
                              <input
                                value={obs}
                                onChange={(e) => setObs(e.target.value)}
                                placeholder={`Observação (opcional) — padrão: ${t.descricao ?? "descrição do banco"}`}
                                className="campo mt-2 w-full"
                              />
                              {/* Rateio: fatura do cartão tem gasto de várias categorias */}
                              {partes.length === 0 ? (
                                <button
                                  type="button"
                                  onClick={novaParte}
                                  className="btn-mini mt-2 flex"
                                >
                                  ＋ dividir em várias categorias (fatura do cartão, compra grande)
                                </button>
                              ) : (
                                <div className="mt-3 space-y-2 rounded-controle border border-orange-300 p-2 dark:border-orange-900">
                                  <p className="text-mini font-semibold text-texto-suave">
                                    Dividir {moeda(Math.abs(Number(t.valor)))} entre categorias
                                  </p>
                                  {partes.map((x) => (
                                    <div key={x.uid} className="flex flex-wrap items-center gap-1.5">
                                      <div className="min-w-[180px] flex-1">
                                        <Combobox
                                          options={cats.map((c) => ({ value: c.id, label: `${c.grupo} — ${c.nome}` }))}
                                          value={x.categoriaId}
                                          onChange={(v) => mudarParte(x.uid, "categoriaId", v)}
                                          placeholder="Categoria..."
                                          className="w-full rounded-controle border border-borda-forte bg-white px-2 py-1.5 text-xs focus:border-orange-500 dark:border-borda-forte dark:bg-zinc-950 dark:text-zinc-100"
                                        />
                                      </div>
                                      <input aria-label="o que é (opcional)"
                                        value={x.descricao}
                                        onChange={(e) => mudarParte(x.uid, "descricao", e.target.value)}
                                        placeholder="o que é (opcional)"
                                        className="w-32 rounded-controle border border-borda-forte bg-white px-2 py-1.5 text-xs focus:border-orange-500 dark:border-borda-forte dark:bg-zinc-950 dark:text-zinc-100"
                                      />
                                      <input
                                        inputMode="decimal"
                                        value={x.valor}
                                        onChange={(e) => mudarParte(x.uid, "valor", e.target.value)}
                                        placeholder="0,00"
                                        className="w-24 rounded-controle border border-borda-forte bg-white px-2 py-1.5 text-right text-xs focus:border-orange-500 dark:border-borda-forte dark:bg-zinc-950 dark:text-zinc-100"
                                      />
                                      <button aria-label="Fechar" type="button" onClick={() => tirarParte(x.uid)} className="btn-icone btn-perigo">✕</button>
                                    </div>
                                  ))}
                                  <div className="flex flex-wrap items-center justify-between gap-2">
                                    <button type="button" onClick={novaParte} className="btn-mini">
                                      ＋ outra categoria
                                    </button>
                                    {(() => {
                                      const soma = partes.reduce((a, x) => a + dinheiroOuZero(x.valor), 0);
                                      const falta = Math.round((Math.abs(Number(t.valor)) - soma) * 100) / 100;
                                      return (
                                        <span className={`text-xs font-semibold ${Math.abs(falta) < 0.005 ? "text-ok-texto" : "text-aviso-texto"}`}>
                                          {Math.abs(falta) < 0.005
                                            ? "✓ fecha o valor"
                                            : falta > 0
                                              ? `falta ${moeda(falta)}`
                                              : `passou ${moeda(-falta)}`}
                                        </span>
                                      );
                                    })()}
                                  </div>
                                  <button type="button" onClick={() => setPartes([])} className="btn-mini">
                                    Cancelar a divisão
                                  </button>
                                </div>
                              )}
                              <button
                                disabled={
                                  ocupada ||
                                  (partes.length === 0
                                    ? !catSel
                                    : partes.some((x) => !x.categoriaId || dinheiroOuZero(x.valor) <= 0) ||
                                      Math.abs(partes.reduce((a, x) => a + dinheiroOuZero(x.valor), 0) - Math.abs(Number(t.valor))) > 0.005)
                                }
                                onClick={() =>
                                  run(t.id, () =>
                                    gerarLancamentoDaTransacao(
                                      t.id,
                                      catSel,
                                      obs,
                                      partes.length > 0
                                        ? partes.map((x) => ({ categoriaId: x.categoriaId, valor: dinheiroOuZero(x.valor), descricao: x.descricao }))
                                        : undefined,
                                    ),
                                  )
                                }
                                className="mt-2 btn-principal min-h-9 px-3 text-xs"
                              >
                                {partes.length > 0
                                  ? `Gerar ${partes.length} lançamentos e conciliar`
                                  : `Gerar ${moeda(Math.abs(Number(t.valor)))} e conciliar`}
                              </button>
                            </div>
                            {/* Procurar existente */}
                            <div className="cartao p-3">
                              <p className="mb-2 text-xs font-semibold text-texto-suave">
                                Vincular a um lançamento existente
                              </p>
                              <Combobox
                                options={lancs.map((l) => ({ value: l.id, label: l.label }))}
                                value={lancSel}
                                onChange={setLancSel}
                                placeholder="Buscar lançamento..."
                                className="campo w-full"
                              />
                              <button
                                disabled={ocupada || !lancSel}
                                onClick={() => run(t.id, () => conciliar(t.id, lancSel))}
                                className="mt-2 rounded-controle bg-zinc-800 px-3 py-2 text-xs font-semibold text-white hover:bg-zinc-900 disabled:opacity-60 dark:bg-zinc-700"
                              >
                                Vincular
                              </button>
                            </div>
                          </div>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
