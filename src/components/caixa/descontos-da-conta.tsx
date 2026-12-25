"use client";

// Convênio, funcionário, desconto em R$ ou %, 5% no dinheiro e acréscimo. Saiu
// de tela-pagamento.tsx (25/12/2026) para a tela cheia e o caixa novo usarem o
// mesmo bloco.
import { Icone } from "@/components/icone";
import { rotuloConvenio, type Convenio } from "@/lib/convenios";
import type { ContaPagamento, PagamentoDaConta } from "@/components/caixa/usar-pagamento";

const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const r2 = (n: number) => Math.round(n * 100) / 100;

export function DescontosDaConta({ p, conta, convenios, semAcrescimo = false }: { p: PagamentoDaConta; conta: ContaPagamento; convenios: Convenio[]; semAcrescimo?: boolean }) {
  const {
    desconto, setDesconto, descontoPct, setDescontoPct, convenio, setConvenio, funcionario, itemFunc, setItemFuncKey, funcLigado,
    dinheiro5, setDinheiro5, acrescimo, setAcrescimo, c, escolherConvenio, alternarFuncionario,
  } = p;
  const pilula = (ativo: boolean) => `inline-flex min-h-11 items-center gap-1.5 rounded-full px-4 text-sm font-semibold ${ativo ? "bg-texto text-painel-fundo" : "btn-secundario"}`;
  return (
    <>
      {/* ---------- descontos de um toque: convênio e funcionário ---------- */}
      {(convenios.length > 0 || conta.itens.length > 0) && (
        <div>
          <div className="flex flex-wrap gap-2">
            {convenios.map((cv) => {
              const ativo = convenio?.nome === cv.nome && !funcLigado;
              return (
                <button key={cv.nome} type="button" aria-pressed={ativo} onClick={() => escolherConvenio(cv)} className={pilula(ativo)}>
                  <Icone nome={ativo ? "certo" : "cracha"} tamanho={15} /> {rotuloConvenio(cv)}
                </button>
              );
            })}
            {conta.itens.length > 0 && (
              <button type="button" aria-pressed={funcionario} onClick={alternarFuncionario} className={pilula(funcionario)}>
                <Icone nome={funcionario ? "certo" : "pessoa"} tamanho={15} /> Funcionário
              </button>
            )}
          </div>
          {convenio && !funcLigado && <p className="mt-1 text-xs font-semibold text-texto-marca">Confira o crachá {convenio.nome} antes de receber. Não acumula com os 5% do dinheiro.</p>}
          {funcLigado && (
            <div className="mt-2 rounded-controle bg-superficie-suave p-2">
              <p className="text-xs text-texto-suave">
                Desconto de funcionário em <b>um</b> item: 30% no dinheiro e na Compra da equipe, 20% no cartão e no Pix. Em qual item?
              </p>
              <div role="radiogroup" aria-label="Item que ganha o desconto de funcionário" className="mt-1 max-h-44 space-y-1 overflow-y-auto">
                {conta.itens.map((i) => {
                  const sel = itemFunc?.key === i.key;
                  return (
                    <button key={i.key} type="button" role="radio" aria-checked={sel} onClick={() => setItemFuncKey(i.key)}
                      className={`flex min-h-11 w-full items-center justify-between gap-2 rounded-controle px-3 py-1.5 text-left text-sm ${sel ? "bg-destaque text-texto-marca-pilula shadow-[inset_0_0_0_2px_var(--marca-primaria)]" : "bg-painel-cartao text-texto"}`}>
                      <span className="min-w-0 truncate font-medium">{i.nome.split("\n")[0]}</span>
                      <span className="shrink-0 font-numero font-semibold">{brl(i.preco)}</span>
                    </button>
                  );
                })}
              </div>
              <p className="mt-1 text-xs text-texto-suave">
                No dinheiro: − {brl(r2(itemFunc!.preco * 0.3))} · no cartão ou Pix: − {brl(r2(itemFunc!.preco * 0.2))}. Não acumula com outro desconto.
              </p>
            </div>
          )}
        </div>
      )}

      {/* ---------- desconto digitado e acréscimo ---------- */}
      <div className={`grid gap-2 ${semAcrescimo ? "" : "grid-cols-2"}`}>
        <div>
          <div className="mb-1 flex items-center justify-between">
            <label htmlFor="pag-desconto" className="text-xs text-texto-suave">Desconto</label>
            <span className="flex overflow-hidden rounded-controle border border-borda-forte text-mini" role="radiogroup" aria-label="Desconto em reais ou em percentual">
              <button type="button" role="radio" aria-checked={!descontoPct} disabled={funcLigado} onClick={() => { setDescontoPct(false); setConvenio(null); }} className={`min-h-8 px-3 ${!descontoPct ? "bg-orange-500 text-marca-sobre-primaria" : "text-texto-suave"}`}>R$</button>
              <button type="button" role="radio" aria-checked={descontoPct} disabled={funcLigado} onClick={() => setDescontoPct(true)} className={`min-h-8 px-3 ${descontoPct ? "bg-orange-500 text-marca-sobre-primaria" : "text-texto-suave"}`}>%</button>
            </span>
          </div>
          <input
            id="pag-desconto"
            inputMode="decimal"
            value={funcLigado ? "" : desconto}
            disabled={funcLigado}
            onChange={(e) => { setDesconto(e.target.value); setConvenio(null); }}
            placeholder={funcLigado ? "funcionário" : descontoPct ? "0" : "0,00"}
            className="campo w-full text-right disabled:opacity-50"
          />
          <label className={`mt-1 flex min-h-11 items-center gap-2 rounded-controle bg-superficie-suave px-2 text-xs text-texto ${funcLigado ? "opacity-50" : "cursor-pointer"}`}>
            <input type="checkbox" checked={dinheiro5 && !funcLigado} disabled={funcLigado} onChange={(e) => setDinheiro5(e.target.checked)} className="h-4 w-4 accent-[var(--marca-primaria)]" />
            <span className="inline-flex items-center gap-1.5"><Icone nome="dinheiro" tamanho={14} /> 5% no dinheiro (só no consumo)</span>
          </label>
          {descontoPct && c.desc > 0 && <p className="mt-0.5 text-right text-mini text-texto-suave">= {brl(c.desc)}</p>}
        </div>
        {!semAcrescimo && (
          <div>
            <label htmlFor="pag-acrescimo" className="mb-1 block text-xs text-texto-suave">Acréscimo (R$)</label>
            <input id="pag-acrescimo" inputMode="decimal" value={acrescimo} onChange={(e) => setAcrescimo(e.target.value)} placeholder="0,00" className="campo w-full text-right" />
          </div>
        )}
      </div>
    </>
  );
}
