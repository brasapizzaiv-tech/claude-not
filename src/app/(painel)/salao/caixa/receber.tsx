"use client";

import { Janela } from "@/components/janela";
import { useEffect } from "react";
import type { Convenio } from "@/lib/convenios";
import { EmitirNotaCaixa } from "./emitir-nota-caixa";
import { JuntarComandas } from "./juntar-comandas";
import type { FormaOpcao } from "@/lib/formas-pagamento";
import type { ColabMini } from "./pagamentos";
import { TelaPagamento } from "@/components/caixa/tela-pagamento";
import { Icone } from "@/components/icone";
import { PagarParte } from "./pagar-parte";
import { linhaParaTirar } from "@/lib/itens-iguais";
import { useContaCaixa, type Comanda, type ItemMenu } from "./usar-conta";

const brl = (n: number) =>
  n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

export type { ClienteMini, Comanda, ItemComanda, ItemMenu } from "./usar-conta";

export function ReceberComandas({
  comandas,
  formas,
  servPercent,
  autoAbrir,
  menu = [],
  pixAtivo = false,
  nfceAuto = false,
  colaboradores = [],
  convenios = [],
}: {
  comandas: Comanda[];
  formas: FormaOpcao[];
  servPercent: number;
  autoAbrir?: string;
  menu?: ItemMenu[];
  pixAtivo?: boolean;
  nfceAuto?: boolean;
  colaboradores?: ColabMini[];
  /** Convênios de empresa (pdv_config "convenios"): botão que dá o desconto. */
  convenios?: Convenio[];
}) {
  // A conta (comandas, linhas, avulsos, parte, cliente, recebimento) mora em usar-conta.ts.
  const {
    router, proc, setSel, busca, setBusca, tratarLeitura, carrinho, setCarrinho, dividirItem, cortesiaItem, excluirItem, infoPagos, setInfoPagos,
    extras, setExtras, novoProd, setNovoProd, novoQtd, setNovoQtd, clienteSel, setClienteSel, buscaCli, setBuscaCli, abrirCli, setAbrirCli, msg,
    setMsg, pagas, autoIds, autoNaFila, etapa, setEtapa, recebimentoId, docNota, setDocNota, notaMsg, notaProc, recibo, cobrarServico,
    setCobrarServico, parte, setParte, parteAberta, setParteAberta, selComandas, contaTexto, sugestoes, linhas, gruposCarrinho, dobroImpar,
    completarDobro, baseCarrinho, servicoCarrinho, servicoParte, subtotalBruto, faltaSem, faltaCom, temAlgo, totalBaseSel, pagoDinheiroSel, servFrac,
    consumoBase, pixDescricao, fiadoCli, itensFuncionario, linhasResumo, cliFiltrados, buscandoCli, addExtra, tirarExtra, addComanda, virarLivre,
    removeComanda, mover, tirar, pagarTudo, limparCarrinho, receberConta, contaRecebida, emitirNota, fecharNota,
  } = useContaCaixa({ comandas, formas, servPercent, autoAbrir, menu, nfceAuto });

  // Enter na tela da conta abre o pagamento (fora de campos de texto, pra não
  // atrapalhar a busca de comanda nem o leitor de QR).
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key !== "Enter" || etapa !== "conta") return;
      const alvo = e.target as HTMLElement | null;
      if (alvo && (alvo.tagName === "INPUT" || alvo.tagName === "TEXTAREA" || alvo.tagName === "SELECT")) return;
      if (!temAlgo || selComandas.length === 0) return;
      e.preventDefault();
      setEtapa("pagamento");
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [etapa, temAlgo, selComandas.length, setEtapa]);

  const inputCls =
    "campo";
  const titulo = "text-center text-base font-bold text-texto";

  return (
    <>
    {parteAberta && (
      <PagarParte
        totalBase={totalBaseSel}
        pagoDinheiro={pagoDinheiroSel}
        faltaBase={Math.round(linhas.reduce((a, l) => a + l.valorSem, 0) * 100) / 100}
        servPercent={servPercent}
        onCancelar={() => setParteAberta(false)}
        onSalvar={(p) => {
          setParteAberta(false);
          setCarrinho(new Set());
          setExtras([]);
          setParte(p);
          setMsg(null);
        }}
      />
    )}
    <div>
      {/* Topo: comandas selecionadas + busca para adicionar mais + cliente */}
      <div className="cartao mb-3 p-4">
        <div className="mb-1 flex items-center justify-between">
          <p className="text-xs font-semibold text-texto-fraco">Comandas</p>
          <div className="relative">
            {clienteSel ? (
              <span className="pilula pilula-info flex items-center gap-1">
                <Icone nome="pessoa" tamanho={14} /> {clienteSel.nome}
                {clienteSel.cpfCnpj ? ` · ${clienteSel.cpfCnpj}` : ""}
                <button aria-label="Fechar" onClick={() => setClienteSel(null)} className="btn-icone btn-perigo ml-1">
                  ✕
                </button>
              </span>
            ) : (
              <button
                onClick={() => setAbrirCli((v) => !v)}
                className="btn-mini text-info-texto"
              >
                <span className="inline-flex items-center gap-1.5"><Icone nome="pessoa" tamanho={14} /> Vincular Cliente</span>
              </button>
            )}
            {abrirCli && !clienteSel && (
              <div className="absolute right-0 z-30 mt-1 w-72 cartao p-2">
                <input aria-label="Buscar cliente por nome ou CNPJ/CPF"
                  autoFocus
                  value={buscaCli}
                  onChange={(e) => setBuscaCli(e.target.value)}
                  placeholder="Buscar cliente por nome ou CNPJ/CPF…"
                  className="mb-1 w-full rounded-controle border border-borda-forte bg-painel-cartao px-2 py-1.5 text-sm"
                />
                <div className="max-h-56 overflow-y-auto">
                  {cliFiltrados.map((c) => (
                    <button
                      key={c.id}
                      onClick={() => {
                        setClienteSel(c);
                        setAbrirCli(false);
                        setBuscaCli("");
                      }}
                      className="block min-h-11 w-full rounded-controle px-2 py-1.5 text-left text-sm hover:bg-superficie-suave"
                    >
                      <span className="font-medium text-texto">{c.nome}</span>
                      {c.cpfCnpj && <span className="ml-1 text-xs text-texto-fraco">{c.cpfCnpj}</span>}
                    </button>
                  ))}
                  {cliFiltrados.length === 0 && (
                    <p className="px-2 py-3 text-center text-xs text-texto-fraco">
                      {buscaCli.trim().length < 2 ? "Digite ao menos 2 letras." : buscandoCli ? "Buscando…" : "Nenhum cliente."}
                    </p>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {selComandas.map((c) => (
            <span
              key={c.id}
              className="pilula pilula-ok flex items-center gap-1"
            >
              Comanda {c.numero}
              {c.mesa ? ` · ${c.mesa}` : ""}
              {c.livre && <span className="ml-1 rounded bg-orange-500 px-1.5 text-mini font-bold text-marca-sobre-primaria">LIVRE</span>}
              {c.pesada && !c.livre && !c.buffetPago && (
                <button
                  onClick={() => virarLivre(c)}
                  title="Cliente vai comer à vontade: troca o valor do peso pelo buffet livre do dia"
                  className="ml-1 rounded-full bg-orange-500 px-2 py-0.5 text-mini font-bold text-marca-sobre-primaria hover:brightness-105"
                >
                  <span className="inline-flex items-center gap-1"><Icone nome="salao" tamanho={12} /> Virar livre</span>
                </button>
              )}
              <button aria-label="Fechar" onClick={() => removeComanda(c.id)} className="btn-icone btn-perigo ml-1">
                ✕
              </button>
            </span>
          ))}
          {/* Mesma pessoa com vários cupons. Com pagamento na conta, não mexe. */}
          {selComandas.length >= 2 && infoPagos.qtd === 0 && !parte && (
            <JuntarComandas
              ids={selComandas.map((c) => c.id)}
              aoJuntar={(id, numero, valor) => {
                setSel(new Set([id]));
                setCarrinho(new Set());
                setMsg(`✓ Comandas juntadas na #${numero}. Buffet: ${brl(valor)}.`);
                router.refresh();
              }}
            />
          )}
          <div className="relative min-w-[220px] flex-1">
            <input aria-label="Digite o nº, a mesa, ou passe o leitor no QR do cupom"
              value={busca}
              autoFocus
              onChange={(e) => { if (!tratarLeitura(e.target.value)) setBusca(e.target.value); }}
              onKeyDown={(e) => {
                if (e.key !== "Enter") return;
                e.preventDefault();
                const q = busca.trim();
                // Campo vazio: Enter não faz nada (antes puxava a próxima comanda
                // aberta da lista a cada Enter repetido).
                if (!q) return;
                if (tratarLeitura(q)) return;
                // Número exato tem preferência sobre "começa com" (12 ≠ 120).
                const exata = sugestoes.find((c) => String(c.numero) === q);
                const alvo = exata ?? sugestoes[0];
                if (alvo) addComanda(alvo.id);
              }}
              placeholder="Digite o nº, a mesa, ou passe o leitor no QR do cupom…"
              className={`${inputCls} w-full`}
            />
            {busca.trim() && sugestoes.length > 0 && (
              <div className="absolute z-20 mt-1 max-h-56 w-full overflow-y-auto rounded-controle border border-borda bg-painel-cartao">
                {sugestoes.map((c) => (
                  <button
                    key={c.id}
                    onClick={() => addComanda(c.id)}
                    className="flex w-full items-center justify-between px-3 py-2 text-left text-sm hover:bg-superficie-suave"
                  >
                    <span className="font-medium text-texto">
                      Comanda {c.numero} {c.mesa ? `· ${c.mesa}` : ""}
                    </span>
                    <span className="text-texto-suave">{brl(c.restante)}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Recado da conta (comanda fechada, virou livre, cupom que não achou). */}
      {msg && etapa !== "pagamento" && (
        <p role="status" className="mb-3 rounded-controle bg-destaque px-3 py-2 text-sm text-texto">{msg}</p>
      )}

      {selComandas.length === 0 ? (
        <p className="rounded-cartao bg-painel-cartao p-8 text-center text-sm text-texto-fraco">
          Busque uma comanda acima (ou use o “Pagamento rápido” no salão / leia o QR) para começar.
        </p>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {/* Coluna 1 — Consumo */}
          <div className="cartao flex min-h-[320px] flex-col p-4">
            <p className={titulo}>Consumo</p>
            <div className="mt-3 flex-1 space-y-1">
              {linhas.length === 0 ? (
                <p className="py-8 text-center text-sm text-texto-fraco">Nada a pagar nessas comandas.</p>
              ) : (
                linhas.map((l) => {
                  const noCarrinho = carrinho.has(l.key);
                  return (
                    <div
                      key={l.key}
                      className={`flex items-center gap-2 rounded-controle px-2 py-1.5 text-sm ${
                        noCarrinho ? "opacity-40" : "hover:bg-superficie-suave "
                      }`}
                    >
                      <span className={`flex-1 truncate ${noCarrinho ? "line-through" : ""} text-texto`}>
                        {l.tipo === "item" && l.qtd > 1 ? `${l.qtd}× ` : ""}
                        {l.nome}
                        <span className="ml-1 text-mini text-texto-fraco">#{l.numero}</span>
                      </span>
                      <span className={`${noCarrinho ? "line-through" : ""} text-texto-suave`}>
                        {brl(l.valorSem)}
                      </span>
                      <button aria-label="Mais um"
                        onClick={() => mover(l.key)}
                        disabled={noCarrinho}
                        title="Adicionar ao pagamento"
                        className="btn-grafite"
                      >
                        +
                      </button>
                      {l.tipo === "item" && (
                        <button
                          onClick={() => dividirItem(l)}
                          disabled={noCarrinho || proc}
                          title="Dividir este item em partes (cada pessoa paga a sua)"
                          className="rounded-controle px-1.5 text-xs font-bold text-info-texto hover:bg-info-fundo disabled:opacity-30"
                        >
                          ÷
                        </button>
                      )}
                      {l.tipo === "item" && (
                        <button
                          onClick={() => cortesiaItem(l)}
                          disabled={noCarrinho || proc}
                          title="Cortesia: a casa dá este item (aniversário, brinde). Pede quantos e o motivo."
                          className="rounded-controle px-1.5 text-texto-marca hover:bg-destaque disabled:opacity-30"
                        >
                          <Icone nome="presente" tamanho={15} titulo="Dar como cortesia" />
                        </button>
                      )}
                      {l.tipo === "item" && (
                        <button
                          onClick={() => excluirItem(l)}
                          disabled={noCarrinho || proc}
                          title="Excluir este item da comanda (pede o motivo)"
                          className="rounded-controle px-1.5 text-urgente-texto hover:bg-urgente-fundo disabled:opacity-30"
                        >
                          <Icone nome="lixeira" tamanho={15} titulo="Excluir item" />
                        </button>
                      )}
                    </div>
                  );
                })
              )}
            </div>
            <div className="mt-3 border-t border-borda pt-3">
              {servPercent > 0 && faltaCom - faltaSem > 0.005 && (
                <>
                  <div className="flex items-center justify-between text-sm">
                    <span className="text-texto-suave">Consumo</span>
                    <span className="text-texto">{brl(faltaSem)}</span>
                  </div>
                  <div className="flex items-center justify-between text-sm">
                    <span className="text-texto-suave">Serviço ({servPercent}%)</span>
                    <span className="text-texto">{brl(Math.round((faltaCom - faltaSem) * 100) / 100)}</span>
                  </div>
                </>
              )}
              <div className="mb-2 flex items-center justify-between text-sm">
                <span className="text-texto-suave">Falta (com serviço)</span>
                <span className="font-bold text-texto">{brl(faltaCom)}</span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  onClick={() => setParteAberta(true)}
                  disabled={linhas.length === 0}
                  title="Dividir por pessoas ou pagar um valor (cada parte escolhe os 10%)"
                  className="btn-secundario min-h-11 text-sm disabled:opacity-40"
                >
                  Pagar parte
                </button>
                <button
                  onClick={pagarTudo}
                  className="btn-grafite"
                >
                  Pagar tudo
                </button>
              </div>
            </div>
          </div>

          {/* Coluna 2 — Resumo de Pagamento */}
          <div className="cartao flex min-h-[320px] flex-col p-4">
            <p className={titulo}>Resumo de Pagamento</p>
            <div className="mt-3 flex-1 space-y-1">
              {!temAlgo ? (
                <p className="py-8 text-center text-sm text-texto-fraco">
                  Toque no “+” dos itens (ou em “Pagar tudo”) para trazer aqui o que vai receber.
                </p>
              ) : (
                <>
                  {parte && (
                    <div className="rounded-controle bg-destaque px-3 py-2 text-sm">
                      <div className="flex items-center gap-2">
                        <span className="flex-1 font-semibold text-texto">
                          Parte da conta{parte.pessoas ? ` (1 de ${parte.pessoas} pessoas)` : ""}
                        </span>
                        <span className="font-numero font-bold text-texto">{brl(parte.valor)}</span>
                        <button onClick={() => setParte(null)} title="Tirar" className="rounded-controle px-1.5 text-urgente-texto hover:bg-urgente-fundo">
                          <Icone nome="lixeira" tamanho={15} titulo="Tirar a parte" />
                        </button>
                      </div>
                      <p className="mt-0.5 text-xs text-texto-suave">
                        {parte.comServico && servPercent > 0
                          ? `Inclui ${servPercent}% de serviço: ${brl(servicoParte)}`
                          : servPercent > 0 ? `Sem os ${servPercent}% de serviço` : ""}
                      </p>
                    </div>
                  )}
                  {gruposCarrinho.map((g) => (
                    <div key={g.chave} className="flex items-center gap-2 rounded-controle px-2 py-1.5 text-sm">
                      <span className="min-w-0 flex-1 truncate text-texto" title={g.comandas.map((n) => `#${n}`).join(", ")}>
                        {g.qtd > 1 ? <b className="font-numero">{g.qtd.toLocaleString("pt-BR")}× </b> : ""}
                        {g.nome}
                        <span className="ml-1 text-mini text-texto-fraco">
                          {g.comandas.length > 3 ? `${g.comandas.length} comandas` : g.comandas.map((n) => `#${n}`).join(", ")}
                        </span>
                      </span>
                      <span className="font-numero text-texto-suave">{brl(g.valorSem)}</span>
                      {g.linhas.length > 1 && (
                        <button
                          onClick={() => tirar([linhaParaTirar(g).key])}
                          title="Tirar só um lançamento desta conta (continua na comanda)"
                          aria-label={`Tirar um: ${g.nome.split("\n")[0]}`}
                          className="btn-icone"
                        >
                          −
                        </button>
                      )}
                      <button
                        onClick={() => tirar(g.linhas.map((l) => l.key))}
                        title={g.linhas.length > 1 ? "Tirar todos desta conta (continuam nas comandas)" : "Tirar desta conta (continua na comanda)"}
                        className="btn-icone"
                      >
                        <Icone nome="fechar" tamanho={15} titulo={g.linhas.length > 1 ? "Tirar todos desta conta" : "Tirar desta conta"} />
                      </button>
                    </div>
                  ))}
                  {extras.map((e) => (
                    <div key={e.uid} className="flex items-center gap-2 rounded-controle px-2 py-1.5 text-sm">
                      <span className="flex-1 truncate text-texto">
                        {e.qtd > 1 ? `${e.qtd}× ` : ""}
                        {e.nome}
                        <span className="ml-1 rounded bg-info-fundo px-1 text-mini text-info-texto">
                          avulso
                        </span>
                      </span>
                      <span className="text-texto-suave">{brl(e.preco * e.qtd)}</span>
                      <button
                        onClick={() => tirarExtra(e.uid)}
                        title="Tirar desta conta (continua na comanda)"
                        className="rounded-controle px-1.5 text-texto-suave hover:bg-superficie-suave"
                      >
                        <Icone nome="fechar" tamanho={15} titulo="Tirar desta conta" />
                      </button>
                    </div>
                  ))}
                </>
              )}
            </div>

            {/* Item em dobro com número ímpar: o último copo paga inteiro. */}
            {dobroImpar.map(({ m, copos }) => (
              <div key={m.id} role="status" className="mt-2 rounded-controle bg-destaque px-3 py-2 text-sm">
                <p className="font-semibold text-texto">
                  {m.nome}: {copos} {copos === 1 ? "copo" : "copos"} (número ímpar)
                </p>
                <p className="mt-0.5 text-xs text-texto-suave">O copo que ficou sozinho paga inteiro. Lance mais 1 pra fechar o par.</p>
                <button onClick={() => completarDobro(m)} className="btn-principal mt-2 w-full text-sm">
                  Lançar mais 1 ({brl(m.preco)})
                </button>
              </div>
            ))}

            {/* Inserir Produto avulso */}
            {menu.length > 0 && (
              <div className="mt-2 flex items-end gap-2 border-t border-borda pt-2">
                <div className="min-w-0 flex-1">
                  <label className="mb-1 block text-mini text-texto-suave">Inserir produto</label>
                  <select
                    value={novoProd}
                    onChange={(e) => setNovoProd(e.target.value)}
                    className={`${inputCls} w-full`}
                  >
                    <option value="">Escolher…</option>
                    {menu.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.nome} — {brl(m.preco)}
                      </option>
                    ))}
                  </select>
                </div>
                <input
                  inputMode="numeric"
                  value={novoQtd}
                  onChange={(e) => setNovoQtd(e.target.value)}
                  className={`${inputCls} w-14 text-center`}
                  title="Quantidade"
                />
                <button aria-label="Mais um"
                  onClick={addExtra}
                  disabled={!novoProd}
                  className="btn-grafite"
                >
                  +
                </button>
              </div>
            )}

            {temAlgo && (
              <>
                {!parte && servPercent > 0 && servicoCarrinho > 0.005 && (
                  <div className="mt-2 border-t border-borda pt-2">
                    <div className="flex items-center justify-between text-sm">
                      <span className="text-texto-suave">Consumo</span>
                      <span className="text-texto">{brl(baseCarrinho)}</span>
                    </div>
                    <label className="mt-1 flex min-h-11 cursor-pointer items-center justify-between gap-2 rounded-controle bg-superficie-suave px-3 text-sm">
                      <span className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={cobrarServico}
                          onChange={(e) => setCobrarServico(e.target.checked)}
                          className="h-5 w-5 accent-[var(--marca-primaria)]"
                        />
                        <span className="text-texto">Cobrar serviço ({servPercent}%)</span>
                      </span>
                      <span className={cobrarServico ? "font-semibold text-texto" : "text-texto-fraco line-through"}>
                        {brl(servicoCarrinho)}
                      </span>
                    </label>
                    {!cobrarServico && <p className="mt-1 text-xs text-texto-suave">Cliente não quis pagar os {servPercent}%: este pagamento sai sem o serviço.</p>}
                  </div>
                )}
                <div className="mt-2 flex items-center justify-between border-t border-borda pt-2 text-sm">
                  <button onClick={limparCarrinho} className="btn-mini">
                    Limpar itens
                  </button>
                  <span className="font-bold text-texto">{brl(subtotalBruto)}</span>
                </div>
                <button
                  onClick={() => setEtapa("pagamento")}
                  className="btn-principal mt-3 w-full text-base"
                >
                  Receber {brl(subtotalBruto)} →
                  <span className="ml-2 rounded bg-marca-escuro/10 px-1.5 py-0.5 text-mini font-semibold">Enter</span>
                </button>
              </>
            )}
          </div>

        </div>
      )}


      {/* ---------- Tela cheia: PAGAMENTO (a mesma do delivery e do PDV) ---------- */}
      <TelaPagamento
        aberta={etapa === "pagamento"}
        conta={{
          conta: contaTexto,
          subtitulo: [selComandas.map((c) => `Comanda ${c.numero}`).join(" · "), clienteSel?.nome].filter(Boolean).join(" · "),
          bruto: subtotalBruto,
          consumo: consumoBase,
          servFrac,
          linhas: linhasResumo,
          itens: itensFuncionario,
        }}
        formas={formas}
        colaboradores={colaboradores}
        convenios={convenios}
        fiado={fiadoCli}
        avisoFiado="Saldo cliente: volte e vincule o cliente (no alto da conta) pra ir pro fiado dele."
        pix={pixAtivo ? { descricao: pixDescricao, origem: "caixa" } : null}
        dinheiro5Padrao
        pronta={temAlgo && selComandas.length > 0}
        receber={receberConta}
        aoReceber={contaRecebida}
        aoVoltar={() => setEtapa("conta")}
        aoMudarPagos={setInfoPagos}
        aoAtualizar={() => router.refresh()}
      />

      {/* ---------- Tela cheia: NOTA FISCAL ---------- */}
      {etapa === "nota" && (
        <Janela rotulo="Nota fiscal" onFechar={() => { if (!notaProc) fecharNota(); }} escuro="bg-black/60">
          <div className="w-full max-w-md rounded-cartao bg-painel-cartao p-5">
            <p className="text-center text-sm font-semibold text-ok-texto">Recebido</p>
            <p className="mb-1 text-center text-3xl font-black text-texto">{brl(recibo?.total ?? 0)}</p>
            {(recibo?.troco ?? 0) > 0.005 && (
              <p className="mb-1 text-center text-lg font-bold text-ok-texto">Troco: {brl(recibo?.troco ?? 0)}</p>
            )}
            <p className="mb-4 text-center text-xs text-texto-suave">
              {pagas.map((c) => `Comanda ${c.numero}`).join(" · ")}
            </p>

            <p className="mb-2 text-center text-lg font-bold text-texto">O cliente quer nota fiscal?</p>
            <input aria-label="CPF ou CNPJ (se ele pedir)"
              autoFocus
              value={docNota}
              onChange={(e) => setDocNota(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter" && docNota.trim()) emitirNota(docNota); }}
              inputMode="numeric"
              placeholder="CPF ou CNPJ (se ele pedir)"
              className={`${inputCls} mb-2 w-full text-center text-lg`}
            />
            <div className="grid gap-2">
              <button
                onClick={() => emitirNota(docNota)}
                disabled={notaProc || !docNota.trim()}
                className="btn-principal w-full text-base"
              >
                <span className="inline-flex items-center justify-center gap-2"><Icone nome="imprimir" tamanho={18} /> Sim, com CPF/CNPJ</span>
              </button>
              <button
                onClick={() => emitirNota(docNota, false)}
                disabled={notaProc || !docNota.trim()}
                className="btn-secundario w-full text-base disabled:opacity-40"
              >
                <span className="inline-flex items-center justify-center gap-2"><Icone nome="cupom" tamanho={18} /> Com CPF/CNPJ, sem imprimir</span>
              </button>
              <button
                onClick={() => emitirNota("")}
                disabled={notaProc}
                className="rounded-cartao border-2 border-ok-texto py-3 text-base font-bold text-ok-texto hover:bg-ok-fundo disabled:opacity-40"
              >
                <span className="inline-flex items-center justify-center gap-2"><Icone nome="imprimir" tamanho={18} /> Sim, sem CPF</span>
              </button>
              <button
                onClick={fecharNota}
                disabled={notaProc}
                className="btn-secundario w-full text-base"
              >
                Não precisa
              </button>
            </div>
            {notaMsg && <p role="status" className="mt-3 text-center text-sm text-texto-suave">{notaMsg}</p>}
            {autoNaFila && !notaMsg && (
              <p className="mt-3 text-center text-xs text-texto-fraco">
                Se disser &quot;não precisa&quot;, a nota sai sozinha em alguns minutos, sem imprimir.
              </p>
            )}
            <button
              type="button"
              onClick={() => { try { window.print(); } catch {} }}
              className="btn-mini mt-3 w-full text-center"
            >
              Imprimir recibo (sem valor fiscal)
            </button>
          </div>
        </Janela>
      )}

      {/* Após receber: recibo (sem valor fiscal) e NFC-e */}
      {recibo && (
        <div className="cartao mt-3 flex flex-wrap items-center gap-2 p-3 text-sm">
          <span className="text-texto-suave">Recebido {brl(recibo.total)}{recibo.troco > 0 ? ` · troco ${brl(recibo.troco)}` : ""}</span>
          <button
            type="button"
            onClick={() => { try { window.print(); } catch {} }}
            className="btn-mini"
          >
            <span className="inline-flex items-center gap-1.5"><Icone nome="cupom" tamanho={15} /> Imprimir recibo (sem valor fiscal)</span>
          </button>
        </div>
      )}
      {pagas.length > 0 && autoNaFila && (
        <p className="mt-3 rounded-cartao border border-ok-texto/40 bg-ok-fundo p-3 text-sm text-ok-texto">
          <Icone nome="cupom" tamanho={14} className="mr-1.5" /> A nota sai sozinha em alguns minutos, sem imprimir. Se o cliente quiser o papel ou CPF, use lá em cima, em
          &quot;Notas saindo automaticamente&quot; — <b>Emitir e imprimir</b>.
        </p>
      )}
      {pagas.length > 0 && !autoNaFila && <EmitirNotaCaixa comandas={pagas} autoIds={autoIds} juntas recebimentoId={recebimentoId} />}

      {/* Cupom de recebimento (só na impressão — térmica) */}
      {recibo && (
        <div className="cupom-caixa">
          <div style={{ textAlign: "center", fontWeight: "bold", fontSize: "14pt" }}>BRASA — Recebimento</div>
          <div>{recibo.quando}</div>
          <div style={{ borderTop: "1px dashed #000", margin: "2mm 0" }} />
          {recibo.itens.map((i) => (
            <div key={i.numero} style={{ display: "flex", justifyContent: "space-between" }}>
              <span>Comanda #{i.numero}</span>
              <span>{brl(i.total)}</span>
            </div>
          ))}
          <div style={{ borderTop: "1px dashed #000", margin: "2mm 0" }} />
          {recibo.servico > 0 && (
            <div style={{ display: "flex", justifyContent: "space-between" }}>
              <span>Serviço incluso</span>
              <span>{brl(recibo.servico)}</span>
            </div>
          )}
          {recibo.servicoTirado > 0 && <div>Serviço não cobrado</div>}
          {(recibo.desconto > 0 || recibo.acrescimo > 0) && (
            <div style={{ display: "flex", justifyContent: "space-between" }}>
              <span>Subtotal</span>
              <span>{brl(recibo.subtotal)}</span>
            </div>
          )}
          {recibo.desconto > 0 && (
            <div style={{ display: "flex", justifyContent: "space-between" }}>
              <span>Desconto</span>
              <span>− {brl(recibo.desconto)}</span>
            </div>
          )}
          {recibo.acrescimo > 0 && (
            <div style={{ display: "flex", justifyContent: "space-between" }}>
              <span>Acréscimo</span>
              <span>+ {brl(recibo.acrescimo)}</span>
            </div>
          )}
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: "16pt", fontWeight: "bold" }}>
            <span>TOTAL</span>
            <span>{brl(recibo.total)}</span>
          </div>
          <div style={{ marginTop: "2mm" }}>
            {recibo.pagamentos.map((p) => (
              <div key={p.forma} style={{ display: "flex", justifyContent: "space-between" }}>
                <span>{p.forma}</span>
                <span>{brl(p.valor)}</span>
              </div>
            ))}
            {recibo.troco > 0 && (
              <div style={{ display: "flex", justifyContent: "space-between", fontWeight: "bold" }}>
                <span>Troco</span>
                <span>{brl(recibo.troco)}</span>
              </div>
            )}
          </div>
          <div style={{ textAlign: "center", marginTop: "3mm" }}>Obrigado! Volte sempre.</div>
        </div>
      )}
      <style>{`
        .cupom-caixa { display: none; }
        @media print {
          @page { size: 72mm auto; margin: 0; }
          html, body { margin: 0 !important; background: #fff !important; }
          body * { visibility: hidden; }
          .cupom-caixa, .cupom-caixa * { visibility: visible; color: #000 !important; }
          .cupom-caixa {
            display: block; position: absolute; left: 0; top: 0;
            width: 72mm; box-sizing: border-box; padding: 3mm 3mm;
            font-family: 'Courier New', monospace; font-size: 11pt; line-height: 1.3;
          }
        }
      `}</style>
    </div>
    </>
  );
}
