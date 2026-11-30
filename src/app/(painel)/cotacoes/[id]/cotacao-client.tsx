"use client";
import { Icone } from "@/components/icone";
import { PrazoCotacao } from "../prazo-cotacao";
import { confirmar } from "@/components/dialogo";

import { Fragment, useEffect, useMemo, useRef, useState, useTransition } from "react";
import Link from "next/link";
import type { Cotacao } from "@/lib/types";
import { dataBR } from "@/lib/format";
import {
  salvarCotacaoItens,
  fecharCotacao,
  reabrirCotacao,
  gerarPedidosExclusivos,
  reverterCotacao,
} from "../actions";

export type LinhaProduto = {
  id: string;
  nome: string;
  unidade: string;
  categoria: string;
  contado: number;
  /** Item "precisa comprar?" da contagem: true/false; undefined = contado em número. */
  precisaComprar?: boolean;
  ideal: number;
  sugestao: number;
  fardo: number; // unidades por fardo (0 = por unidade)
  /** Consumo médio por semana (últimas 8 semanas); null = sem contagens suficientes. */
  consumoSemana: number | null;
  qtd: number;
};

// "12" / "1,5": arredonda conforme o tamanho.
function numConsumo(v: number) {
  const f = v >= 10 ? Math.round(v) : Math.round(v * 10) / 10;
  return f.toLocaleString("pt-BR");
}

const campo =
  "campo";
const numInput =
  "w-24 rounded-controle border border-borda-forte bg-white px-2 py-1.5 text-right text-sm text-texto focus:border-orange-500 dark:border-borda-forte dark:bg-zinc-950 dark:text-zinc-100";

export function CotacaoClient({
  cotacao,
  temContagem,
  linhas,
}: {
  cotacao: Cotacao;
  temContagem: boolean;
  linhas: LinhaProduto[];
}) {
  const [busca, setBusca] = useState("");
  const [categoria, setCategoria] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [salvando, startSave] = useTransition();
  const formRef = useRef<HTMLFormElement>(null);
  const fechada = cotacao.status === "fechada";

  const categorias = useMemo(
    () => [...new Set(linhas.map((l) => l.categoria))].sort(),
    [linhas],
  );

  const porCategoria = useMemo(() => {
    const m = new Map<string, LinhaProduto[]>();
    for (const l of linhas) {
      const arr = m.get(l.categoria) ?? [];
      arr.push(l);
      m.set(l.categoria, arr);
    }
    return m;
  }, [linhas]);

  const visivel = (l: LinhaProduto) =>
    (!categoria || l.categoria === categoria) &&
    (!busca || l.nome.toLowerCase().includes(busca.toLowerCase()));

  const ler = (name: string) => {
    const el = formRef.current?.elements.namedItem(name) as
      | HTMLInputElement
      | undefined;
    const v = Number((el?.value ?? "").replace(",", "."));
    return isNaN(v) ? 0 : v;
  };

  function montarItens() {
    return linhas.map((l) => ({ produto_id: l.id, qtd: ler(`qtd_${l.id}`) }));
  }

  function usarSugestao() {
    const form = formRef.current;
    if (!form) return;
    for (const l of linhas) {
      const el = form.elements.namedItem(`qtd_${l.id}`) as
        | HTMLInputElement
        | null;
      if (el) el.value = l.sugestao ? String(l.sugestao) : "";
    }
    setMsg("Quantidades preenchidas com a sugestão. Revise e salve.");
    setTimeout(() => setMsg(null), 4000);
  }

  // Salva sozinho 1,5 s depois de parar de digitar: dá pra começar num PC e
  // terminar em outro sem ter apertado "Salvar" (Rafael, 19/10/2026). O
  // primeiro salvamento da visita guarda o backup do "Desfazer".
  const [autoMsg, setAutoMsg] = useState<string | null>(null);
  const autoTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const backupFeito = useRef(false);
  function aoDigitar() {
    if (fechada) return;
    if (autoTimer.current) clearTimeout(autoTimer.current);
    autoTimer.current = setTimeout(async () => {
      setAutoMsg("Salvando…");
      try {
        await salvarCotacaoItens(cotacao.id, montarItens(), backupFeito.current);
        backupFeito.current = true;
        setAutoMsg("Salvo sozinho");
      } catch {
        setAutoMsg("Não salvou — confira a internet e aperte Salvar");
      }
    }, 1500);
  }
  useEffect(() => () => { if (autoTimer.current) clearTimeout(autoTimer.current); }, []);

  function salvar() {
    startSave(async () => {
      const r = await salvarCotacaoItens(cotacao.id, montarItens(), backupFeito.current);
      backupFeito.current = true;
      setMsg(`Salvo! (${r?.gravados ?? 0} itens para cotar)`);
      setTimeout(() => setMsg(null), 4000);
    });
  }

  function gerarExclusivos() {
    startSave(async () => {
      // Salva as quantidades atuais antes de gerar os pedidos.
      await salvarCotacaoItens(cotacao.id, montarItens(), backupFeito.current);
      backupFeito.current = true;
      const ex = await gerarPedidosExclusivos(cotacao.id);
      const aviso = ex.ok && ex.semFornecedor.length
        ? ` Sem fornecedor ativo (ligue um em Produtos → Fornecedores): ${ex.semFornecedor.join(", ")}.`
        : "";
      if (ex.ok && ex.gerados > 0)
        setMsg(`✓ ${ex.gerados} fornecedor(es) exclusivo(s) com pedido pronto — envie em “Ver pedidos”.${aviso}`);
      else if (ex.ok)
        setMsg(`Nenhum item exclusivo pronto (confira se o produto tem 1 fornecedor só e quantidade > 0).${aviso}`);
      // A ação devolve `travada` quando os pedidos já foram gerados uma vez.
      // A mensagem antiga chutava "a cotação já pode estar fechada" — e quem
      // batia nela normalmente estava com a cotação ABERTA, procurando o erro
      // no lugar errado.
      else if ("travada" in ex && ex.travada)
        setMsg("Os pedidos desta cotação já foram gerados. Para refazer, apague os pedidos em “Ver pedidos” e reabra a cotação.");
      else setMsg("Não consegui gerar os pedidos. Tente de novo em instantes.");
      setTimeout(() => setMsg(null), 7000);
    });
  }

  async function desfazer() {
    if (!await confirmar("Desfazer o último salvamento e voltar as quantidades como estavam antes dele?")) return;
    startSave(async () => {
      const r = await reverterCotacao(cotacao.id);
      if (r.ok) window.location.reload();
      else {
        setMsg("Nada para desfazer (não há salvamento anterior guardado).");
        setTimeout(() => setMsg(null), 5000);
      }
    });
  }

  function alternarStatus() {
    startSave(async () => {
      const fd = new FormData();
      fd.set("id", cotacao.id);
      if (fechada) await reabrirCotacao(fd);
      else await fecharCotacao(fd);
    });
  }

  return (
    <div className="pagina">
      <Link
        href="/cotacoes"
        className="btn-mini"
      >
        ← Voltar para cotações
      </Link>

      <div className="mt-2 mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="titulo-pagina">
            {cotacao.descricao}
          </h1>
          <p className="mt-1 text-sm text-texto-suave">
            {dataBR(cotacao.data)} ·{" "}
            {fechada ? "Fechada" : "Aberta"} ·{" "}
            {temContagem
              ? "cotando só os itens da contagem (sugestão = ideal − contado)"
              : "sem contagem (sugestão = ideal)"}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {!fechada && (
            <>
              <button
                onClick={usarSugestao}
                disabled={salvando}
                className="rounded-controle border border-borda-forte px-4 py-2 text-sm font-medium text-texto-suave hover:bg-superficie-suave disabled:opacity-60 dark:border-borda-forte"
              >
                Preencher com a sugestão
              </button>
              <button
                onClick={salvar}
                disabled={salvando}
                className="rounded-controle bg-zinc-800 px-4 py-2 text-sm font-medium text-white hover:bg-zinc-900 disabled:opacity-60 dark:bg-zinc-700"
              >
                {salvando ? "Salvando..." : "Salvar"}
              </button>
              <button
                onClick={desfazer}
                disabled={salvando}
                title="Volta as quantidades como estavam antes do último salvamento"
                className="rounded-controle border border-borda-forte px-4 py-2 text-sm font-medium text-texto-suave hover:bg-superficie-suave disabled:opacity-60 dark:border-borda-forte"
              >
                <Icone nome="desfazer" tamanho={14} className="mr-1.5" /> Desfazer salvamento
              </button>
              <button
                onClick={gerarExclusivos}
                disabled={salvando}
                title="Gera o pedido dos itens exclusivos (1 fornecedor) para você já enviar"
                className="rounded-controle border border-emerald-500 px-4 py-2 text-sm font-medium text-ok-texto hover:bg-emerald-50 disabled:opacity-60 dark:hover:bg-emerald-950"
              >
                <Icone nome="rapido" tamanho={14} className="mr-1.5" /> Gerar pedidos exclusivos
              </button>
            </>
          )}
          <Link
            href={`/cotacoes/${cotacao.id}/fornecedores`}
            className="btn-principal min-h-11 px-4 text-sm"
          >
            Fornecedores →
          </Link>
          <Link
            href={`/cotacoes/${cotacao.id}/comparar`}
            className="rounded-controle border border-orange-500 px-4 py-2 text-sm font-medium text-orange-600 hover:bg-orange-50 dark:hover:bg-orange-950"
          >
            Comparar preços →
          </Link>
          <Link
            href={`/cotacoes/${cotacao.id}/pedidos`}
            className="rounded-controle border border-emerald-500 px-4 py-2 text-sm font-medium text-ok-texto hover:bg-emerald-50 dark:hover:bg-emerald-950"
          >
            Ver pedidos →
          </Link>
          <button
            onClick={alternarStatus}
            disabled={salvando}
            className="rounded-controle border border-borda-forte px-4 py-2 text-sm font-medium text-texto-suave hover:bg-superficie-suave disabled:opacity-60 dark:border-borda-forte"
          >
            {fechada ? "Reabrir" : "Fechar"}
          </button>
        </div>
      </div>

      <div className="mb-4">
        <PrazoCotacao cotacaoId={cotacao.id} respostasAte={cotacao.respostas_ate ?? null} fechada={fechada} />
      </div>

      {msg && (
        <div role="status" className="mb-4 rounded-controle bg-green-50 px-3 py-2 text-sm text-ok-texto dark:bg-green-950 dark:text-green-300">
          {msg}
        </div>
      )}

      <div className="mb-4 flex flex-wrap gap-3">
        <input aria-label="Buscar produto"
          placeholder="Buscar produto..."
          value={busca}
          onChange={(e) => setBusca(e.target.value)}
          className={`${campo} max-w-xs`}
        />
        <select
          value={categoria}
          onChange={(e) => setCategoria(e.target.value)}
          className={`${campo} max-w-xs`}
        >
          <option value="">Todas as categorias</option>
          {categorias.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
      </div>

      {autoMsg && <p className="mb-1 text-right text-xs text-texto-suave" aria-live="polite">{autoMsg}</p>}
      <form ref={formRef} onInput={aoDigitar}>
        <div className="overflow-x-auto rounded-cartao bg-painel-cartao" tabIndex={0} role="region" aria-label="Tabela (role para os lados se precisar)">
          <table className="min-w-[820px] w-full text-sm">
            <thead className="rotulo text-left">
              <tr>
                <th className="px-4 py-3">Produto</th>
                <th className="px-4 py-3">Un.</th>
                <th className="px-4 py-3 text-right">Contado</th>
                <th className="px-4 py-3 text-right" title="Média das últimas 8 semanas, pelas contagens e entradas">Gasta por semana</th>
                <th className="px-4 py-3 text-right">Ideal</th>
                <th className="px-4 py-3 text-right">Sugestão</th>
                <th className="px-4 py-3 text-right">A cotar</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-borda">
              {[...porCategoria.entries()].map(([cat, itensCat]) => {
                const algumVisivel = itensCat.some(visivel);
                return (
                  <Fragment key={cat}>
                    <tr className={algumVisivel ? "" : "hidden"}>
                      <td
                        colSpan={7}
                        className="bg-superficie-suave px-4 py-2 text-xs font-semibold text-texto-suave"
                      >
                        {cat} ({itensCat.length})
                      </td>
                    </tr>
                    {itensCat.map((l) => (
                      <tr
                        key={l.id}
                        className={`bg-painel-cartao ${
                          visivel(l) ? "" : "hidden"
                        }`}
                      >
                        <td className="px-4 py-2 font-medium text-texto">
                          {l.nome}
                        </td>
                        <td className="px-4 py-2 text-texto-suave">{l.unidade}</td>
                        <td className="px-4 py-2 text-right text-texto-fraco">
                          {!temContagem ? "—" : l.precisaComprar === true ? <span className="font-semibold text-orange-600">precisa</span> : l.precisaComprar === false ? <span className="text-ok-texto">tem</span> : l.contado}
                        </td>
                        <td className="px-4 py-2 text-right font-numero text-texto">
                          {l.consumoSemana != null && l.consumoSemana >= 0.05 ? (
                            <>
                              ~{numConsumo(l.consumoSemana)}
                              {temContagem && l.precisaComprar === undefined && (
                                <span className="block text-mini font-normal text-texto-fraco">
                                  {l.contado > 0 ? `contado dá ~${numConsumo(l.contado / l.consumoSemana)} sem.` : "acabou"}
                                </span>
                              )}
                            </>
                          ) : (
                            <span className="text-texto-fraco">—</span>
                          )}
                        </td>
                        <td className="px-4 py-2 text-right text-texto-fraco">
                          {l.ideal > 0 ? l.ideal : "—"}
                        </td>
                        <td className="px-4 py-2 text-right font-medium text-texto-suave">
                          {l.sugestao > 0 ? l.sugestao : "—"}
                          {l.fardo > 1 && l.sugestao > 0 && (
                            <span className="ml-1 block text-mini font-normal text-texto-fraco">
                              {l.sugestao / l.fardo} fardo{l.sugestao / l.fardo === 1 ? "" : "s"} de {l.fardo}
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-2 text-right">
                          <input
                            name={`qtd_${l.id}`}
                            inputMode="decimal"
                            disabled={fechada}
                            defaultValue={l.qtd ? l.qtd : ""}
                            className={`${numInput} font-semibold text-orange-600`}
                          />
                        </td>
                      </tr>
                    ))}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      </form>
    </div>
  );
}
