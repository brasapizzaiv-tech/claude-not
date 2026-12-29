"use client";
import { Icone } from "@/components/icone";

import { useState } from "react";
import { ONDES, ONDE_ROTULO, type Onde } from "@/lib/contagem-parcelas";
import { textoTamanho, totalReal } from "@/lib/embalagens";
import { semPontoDeMilhar } from "@/lib/numero-contado";

// Calcula uma expressão simples (+ - * /), aceitando vírgula decimal.
// Só permite números e operadores — nada de código.
export function calcular(raw: string, unidade?: string | null): number {
  const s = semPontoDeMilhar(raw || "", unidade).replace(/,/g, ".").replace(/[^0-9.+\-*/() ]/g, "").trim();
  if (!s) return 0;
  try {
    const v = Function(`"use strict";return (${s})`)() as unknown;
    return typeof v === "number" && isFinite(v) ? Math.round(v * 1000) / 1000 : 0;
  } catch {
    return 0;
  }
}

// Uma CAIXA do campo: o número digitado, onde aquela parte está (congelado,
// resfriado, ambiente — ou sem dizer) e, se veio de uma etiqueta lida, qual.
export type Caixa = { v: string; onde: Onde | null; etiqueta?: { id: string; numero: number } | null; tam?: number | null };

// Aceita o formato antigo (só o texto) e o novo.
export function normalizarCaixas(cs?: (string | Caixa)[] | null): Caixa[] {
  if (!cs || cs.length === 0) return [{ v: "", onde: null }];
  return cs.map((c) => (typeof c === "string" ? { v: c, onde: null } : { v: c.v ?? "", onde: c.onde ?? null, etiqueta: c.etiqueta ?? null, tam: c.tam ?? null }));
}

// Resultado com vírgula, sem zeros sobrando (61 · 2,5 · 0,333).
const formatar = (n: number) => String(Math.round(n * 1000) / 1000).replace(".", ",");

const TECLAS = ["7", "8", "9", "÷", "4", "5", "6", "×", "1", "2", "3", "−", "C", "0", ".", "+"];
const MAPA: Record<string, string> = { "÷": "/", "×": "*", "−": "-" };

const boxCls =
  "w-full rounded-controle border border-borda-forte bg-painel-cartao px-3 py-2 text-right text-base text-texto focus:border-orange-500 disabled:opacity-60";

// Campo de estoque com CAIXAS separadas (um por local/lugar) que somam,
// mais uma calculadora. O total vai num input escondido (name) para salvar.
// Pode ser CONTROLADO de fora (caixas + onCaixasChange): assim o valor vive no
// pai e NÃO se perde quando o campo sai da tela (ex.: filtro de busca).
// Com `comLocal`, cada caixa ganha o "onde" (congelado/resfriado/ambiente).
export function EstoqueInput({
  name,
  defaultValue,
  disabled,
  caixas: caixasProp,
  onCaixasChange,
  comLocal,
  tamanhos,
  medida,
  unidade,
}: {
  name: string;
  defaultValue?: string;
  disabled?: boolean;
  caixas?: (string | Caixa)[];
  onCaixasChange?: (caixas: Caixa[]) => void;
  comLocal?: boolean;
  /** Produto em vários tamanhos (migration 0245): cada caixa diz o tamanho. */
  tamanhos?: number[] | null;
  medida?: string | null;
  /** "un", "kg"…: decide se "1.200" é mil e duzentos ou 1,2. */
  unidade?: string | null;
}) {
  const [caixasInterno, setCaixasInterno] = useState<Caixa[]>([{ v: defaultValue ?? "", onde: null }]);
  const controlado = caixasProp !== undefined;
  const caixas = controlado ? normalizarCaixas(caixasProp) : caixasInterno;
  const setCaixas = (fn: (cs: Caixa[]) => Caixa[]) => {
    if (controlado) onCaixasChange?.(fn(caixas));
    else setCaixasInterno(fn);
  };
  const [calc, setCalc] = useState(false);
  const [ativo, setAtivo] = useState(0);

  const total = Math.round(caixas.reduce((s, b) => s + calcular(b.v, unidade), 0) * 1000) / 1000;
  const comTamanhos = (tamanhos?.length ?? 0) > 0;
  const real = comTamanhos ? totalReal(caixas.map((c) => ({ qtd: calcular(c.v, unidade), tam: c.tam }))) : null;

  const setCaixa = (i: number, patch: Partial<Caixa>) =>
    setCaixas((cs) => cs.map((c, idx) => (idx === i ? { ...c, ...patch } : c)));
  const addCaixa = () => setCaixas((cs) => [...cs, { v: "", onde: null }]);
  const remCaixa = (i: number) =>
    setCaixas((cs) => (cs.length > 1 ? cs.filter((_, idx) => idx !== i) : cs));
  const tecla = (t: string) => {
    if (t === "C") return setCaixa(ativo, { v: "" });
    // "=": a conta vira o resultado (48+12+1 → 61), que é o que fica no campo.
    if (t === "=") {
      const atual = caixas[ativo]?.v ?? "";
      return setCaixa(ativo, { v: atual.trim() ? formatar(calcular(atual, unidade)) : "" });
    }
    if (t === "⌫") return setCaixas((cs) => cs.map((c, idx) => (idx === ativo ? { ...c, v: c.v.slice(0, -1) } : c)));
    setCaixas((cs) => cs.map((c, idx) => (idx === ativo ? { ...c, v: c.v + (MAPA[t] ?? t) } : c)));
  };
  // Tem conta no campo (não só um número)? Mostra o resultado embaixo.
  const temConta = (v: string) => /[0-9.,]\s*[-+*/]\s*[0-9.,(]/.test(v);
  function abrirCalc() {
    // Fecha o teclado do celular: com a calculadora aberta ele só atrapalha.
    if (!calc && typeof document !== "undefined") (document.activeElement as HTMLElement | null)?.blur?.();
    setCalc((v) => !v);
  }

  return (
    <div>
      {/* total (salvo) */}
      <input type="hidden" name={name} value={String(total)} readOnly />

      <div className="space-y-2">
        {caixas.map((c, i) => (
          <div key={i} className="flex items-center gap-2">
            {/* Veio de uma etiqueta lida: mostra o número; o valor pode ser corrigido. */}
            {c.etiqueta && (
              <span className="shrink-0 rounded-controle bg-ok-fundo px-1.5 py-1 text-mini font-semibold text-ok-texto" title="Lido da etiqueta">
                nº {c.etiqueta.numero}
              </span>
            )}
            <input
              value={c.v}
              onChange={(e) => setCaixa(i, { v: e.target.value })}
              onFocus={() => setAtivo(i)}
              // Calculadora aberta: o teclado do celular não abre por cima dela.
              inputMode={calc ? "none" : "decimal"}
              readOnly={calc}
              onClick={() => setAtivo(i)}
              // Ao sair, mostra como foi lido: "1.200" vira 1200 (ou 1,2 em kg).
              onBlur={() => { if (!calc && c.v.includes(".") && !temConta(c.v)) setCaixa(i, { v: formatar(calcular(c.v, unidade)) }); }}
              disabled={disabled}
              placeholder={caixas.length > 1 ? `lugar ${i + 1}` : "0"}
              className={boxCls}
            />
            {comTamanhos && (
              <select
                value={c.tam ?? ""}
                onChange={(e) => setCaixa(i, { tam: e.target.value ? Number(e.target.value) : null })}
                disabled={disabled}
                title="Tamanho de cada unidade"
                aria-label="Tamanho"
                className={`shrink-0 rounded-controle border px-2 py-2 text-sm ${c.tam ? "border-borda-forte text-texto" : "border-aviso-texto/40 text-aviso-texto"} bg-painel-cartao`}
              >
                <option value="">tamanho?</option>
                {(tamanhos ?? []).map((t) => <option key={t} value={t}>{textoTamanho(t, medida)}</option>)}
              </select>
            )}
            {comLocal && (
              <select
                value={c.onde ?? ""}
                onChange={(e) => setCaixa(i, { onde: (e.target.value || null) as Onde | null })}
                disabled={disabled}
                title="Onde essa parte está"
                className="shrink-0 rounded-controle border border-borda-forte bg-painel-cartao px-2 py-2 text-sm text-texto"
              >
                <option value="">onde?</option>
                {ONDES.map((o) => <option key={o} value={o}>{ONDE_ROTULO[o]}</option>)}
              </select>
            )}
            {caixas.length > 1 && !disabled && (
              <button aria-label="Fechar"
                type="button"
                onClick={() => remCaixa(i)}
                title="Tirar a caixa"
                className="btn-mini btn-perigo shrink-0"
              >
                ×
              </button>
            )}
          </div>
        ))}
      </div>

      <div className="mt-2 flex items-center gap-2">
        <button
          type="button"
          onClick={addCaixa}
          disabled={disabled}
          className="btn-mini text-texto-marca"
        >
          + caixa
        </button>
        <button
          type="button"
          onClick={abrirCalc}
          disabled={disabled}
          title="Calculadora"
          className={`rounded-controle border px-3 py-1.5 text-base disabled:opacity-60 ${
            calc
              ? "border-orange-500 bg-destaque"
              : "border-borda-forte hover:bg-superficie-suave"
          }`}
        >
          <Icone nome="calculadora" tamanho={16} titulo="Somar" />
        </button>
        {caixas.length > 1 && (
          <span className="ml-auto text-sm text-texto-fraco">
            Total: <b className="text-texto">{total}</b>
          </span>
        )}
      </div>
      {real && real.total > 0 && (
        <p className="mt-1 text-sm text-texto-fraco">
          Dá <b className="text-texto">{textoTamanho(real.total, medida)}</b> no total
          {real.semTamanho > 0 ? <span className="text-aviso-texto"> (+ {real.semTamanho} sem tamanho — escolha o tamanho)</span> : null}
        </p>
      )}
      {comTamanhos && caixas.length === 1 && !real?.total && (
        <p className="mt-1 text-xs text-texto-fraco">Vem em vários tamanhos: escolha o tamanho; tem de mais de um? toque em “+ caixa” pra cada tamanho.</p>
      )}

      {calc && caixas.some((c) => temConta(c.v)) && (
        <p className="mt-1 text-right text-sm text-texto-fraco">
          = <b className="text-texto">{formatar(calcular(caixas[ativo]?.v ?? "", unidade))}</b>
          <span className="ml-1 text-xs">(toque em = pra ficar só o resultado)</span>
        </p>
      )}
      {calc && !disabled && (
        <div className="mt-2 grid grid-cols-4 gap-1.5 rounded-controle border border-borda bg-superficie-suave p-2">
          {TECLAS.map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => tecla(t)}
              className={`rounded-controle py-3 text-lg font-medium ${
                t === "C"
                  ? "bg-urgente-fundo text-urgente-texto"
                  : "÷×−+".includes(t)
                    ? "bg-destaque text-texto-marca-pilula"
                    : "bg-painel-cartao text-texto"
              }`}
            >
              {t}
            </button>
          ))}
          <button type="button" onClick={() => tecla("⌫")} aria-label="Apagar o último" className="rounded-controle bg-painel-cartao py-3 text-lg font-medium text-texto">⌫</button>
          <button type="button" onClick={() => tecla("=")} className="col-span-3 rounded-controle bg-orange-500 py-3 text-lg font-bold text-marca-sobre-primaria">=</button>
        </div>
      )}
    </div>
  );
}
