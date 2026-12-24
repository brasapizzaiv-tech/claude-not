"use client";

import { useState } from "react";
import { dinheiroOuZero } from "@/lib/dinheiro";
import { useRouter } from "next/navigation";
import { BotaoAcao } from "@/components/enviar";
import { Icone } from "@/components/icone";
import { gruposParaCopiar, salvarAdicionais, type GrupoAdic } from "../actions";

// Editor dos adicionais de um produto (29/11/2026): grupos com nome e quantas
// opções o cliente escolhe, e as opções com o preço somado ao produto. Tudo se
// edita aqui e só grava no "Salvar adicionais" (como as etapas do combo).

const lerValor = (t: string) => {
  const v = dinheiroOuZero(t);
  return Number.isFinite(v) ? v : 0;
};
const txt = (n: number) => (Math.round(n * 100) / 100).toFixed(2).replace(".", ",");
let seq = 0;
const novaChave = () => `n${++seq}`;

type Op = { k: string; id?: string; nome: string; preco: string; ativo: boolean };
type Modo = "uma" | "varias" | "repetir";
type Grupo = { k: string; id?: string; nome: string; modo: Modo; min: string; max: string; doCardapio: boolean; qtdCardapio: number; opcoes: Op[] };
type Inicial = GrupoAdic & { doCardapio?: boolean };

const modoDe = (g: GrupoAdic): Modo => (g.max <= 1 ? "uma" : g.permite_repetir ? "repetir" : "varias");
const deInicial = (g: Inicial, manterId: boolean): Grupo => ({
  k: novaChave(),
  id: manterId ? g.id : undefined,
  nome: g.nome,
  modo: modoDe(g),
  min: String(g.min),
  max: String(g.max),
  doCardapio: !!g.doCardapio,
  qtdCardapio: g.opcoes.length,
  opcoes: g.doCardapio ? [] : g.opcoes.map((o) => ({ k: novaChave(), id: manterId ? o.id : undefined, nome: o.nome, preco: txt(o.preco), ativo: o.ativo })),
});
const mover = <T,>(lista: T[], i: number, d: number) => {
  const j = i + d;
  if (j < 0 || j >= lista.length) return lista;
  const n = [...lista];
  [n[i], n[j]] = [n[j], n[i]];
  return n;
};

export function EditorAdicionais({ itemId, inicial, origens }: { itemId: string; inicial: Inicial[]; origens: { id: string; nome: string }[] }) {
  const router = useRouter();
  const [grupos, setGrupos] = useState<Grupo[]>(() => inicial.map((g) => deInicial(g, true)));
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const [mexeu, setMexeu] = useState(false);
  const [origem, setOrigem] = useState("");

  const muda = (k: string, f: (g: Grupo) => Grupo) => {
    setMsg(null);
    setMexeu(true);
    setGrupos((c) => c.map((g) => (g.k === k ? f(g) : g)));
  };
  const lista = (f: (c: Grupo[]) => Grupo[]) => {
    setMsg(null);
    setMexeu(true);
    setGrupos(f);
  };

  function paraSalvar(): GrupoAdic[] {
    return grupos.map((g) => {
      const max = g.modo === "uma" ? 1 : Math.max(1, Math.round(lerValor(g.max)));
      const min = g.modo === "uma" ? Math.min(1, Math.round(lerValor(g.min))) : Math.round(lerValor(g.min));
      return {
        id: g.id,
        nome: g.nome,
        min,
        max,
        permite_repetir: g.modo === "repetir",
        opcoes: g.opcoes.map((o) => ({ id: o.id, nome: o.nome, preco: lerValor(o.preco), ativo: o.ativo })),
      };
    });
  }

  async function salvar() {
    setMsg(null);
    const r = await salvarAdicionais(itemId, paraSalvar());
    if (!r.ok) {
      setMsg({ ok: false, t: r.mensagem });
      return;
    }
    setMsg({ ok: true, t: "Adicionais salvos. Já valem no garçom, na comanda e no app." });
    setMexeu(false);
    router.refresh();
  }

  async function copiar() {
    if (!origem) return;
    const gs = await gruposParaCopiar(origem);
    if (!gs.length) {
      setMsg({ ok: false, t: "Esse produto não tem adicionais pra copiar." });
      return;
    }
    lista((c) => [...c, ...gs.map((g) => deInicial(g, false))]);
    setOrigem("");
    setMsg({ ok: true, t: `${gs.length} grupo${gs.length > 1 ? "s" : ""} copiado${gs.length > 1 ? "s" : ""}. Confira e clique em “Salvar adicionais”.` });
  }

  const novoGrupo = () =>
    lista((c) => [...c, { k: novaChave(), nome: "", modo: "uma", min: "0", max: "1", doCardapio: false, qtdCardapio: 0, opcoes: [{ k: novaChave(), nome: "", preco: "0,00", ativo: true }] }]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-2">
        <button type="button" onClick={novoGrupo} className="btn-principal min-h-11 px-4 text-sm">
          + Novo grupo
        </button>
        {origens.length > 0 && (
          <div className="flex flex-wrap items-end gap-2">
            <label className="text-sm">
              <span className="mb-1 block text-texto-suave">Ou copiar de outro produto</span>
              <select value={origem} onChange={(e) => setOrigem(e.target.value)} className="campo w-64">
                <option value="">Escolha o produto</option>
                {origens.map((o) => (
                  <option key={o.id} value={o.id}>{o.nome}</option>
                ))}
              </select>
            </label>
            <BotaoAcao aoClicar={copiar} disabled={!origem} className="btn-secundario min-h-11 px-4 text-sm">
              Copiar
            </BotaoAcao>
          </div>
        )}
      </div>

      {grupos.length === 0 && (
        <p className="cartao p-6 text-center text-sm text-texto-suave">
          Este produto ainda não tem adicionais. Crie o primeiro grupo em “+ Novo grupo” (ex.: “Qual sabor?” com as opções Limão,
          Morango…) ou copie de outro produto.
        </p>
      )}

      {grupos.map((g, i) => (
        <GrupoCard
          key={g.k}
          g={g}
          n={i + 1}
          total={grupos.length}
          muda={(f) => muda(g.k, f)}
          subir={() => lista((c) => mover(c, i, -1))}
          descer={() => lista((c) => mover(c, i, 1))}
          excluir={() => lista((c) => c.filter((x) => x.k !== g.k))}
        />
      ))}

      <div className="sticky bottom-0 z-10 -mx-1 flex flex-wrap items-center gap-3 rounded-cartao bg-painel-fundo/95 px-1 py-3 backdrop-blur">
        {msg && <span role="status" className={msg.ok ? "pilula pilula-ok" : "pilula pilula-urgente"}>{msg.t}</span>}
        {mexeu && !msg && <span className="text-sm text-texto-suave">Tem mudança sem salvar.</span>}
        <BotaoAcao aoClicar={salvar} className="btn-principal ml-auto min-h-11 px-6">
          Salvar adicionais
        </BotaoAcao>
      </div>
    </div>
  );
}

function GrupoCard({ g, n, total, muda, subir, descer, excluir }: {
  g: Grupo;
  n: number;
  total: number;
  muda: (f: (g: Grupo) => Grupo) => void;
  subir: () => void;
  descer: () => void;
  excluir: () => void;
}) {
  const setOps = (f: (o: Op[]) => Op[]) => muda((x) => ({ ...x, opcoes: f(x.opcoes) }));
  const mudaOp = (k: string, campo: Partial<Op>) => setOps((os) => os.map((o) => (o.k === k ? { ...o, ...campo } : o)));

  return (
    <div className="cartao p-4">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-numero text-xl font-bold text-texto-marca">{n}</span>
        <input
          aria-label="Nome do grupo"
          value={g.nome}
          onChange={(e) => muda((x) => ({ ...x, nome: e.target.value }))}
          placeholder="Nome do grupo (ex.: Qual sabor?)"
          maxLength={100}
          className="campo min-w-0 flex-1"
        />
        <div className="flex gap-1">
          <button type="button" onClick={subir} disabled={n === 1} aria-label="Subir grupo" className="btn-secundario size-11 p-0 disabled:opacity-30">▲</button>
          <button type="button" onClick={descer} disabled={n === total} aria-label="Descer grupo" className="btn-secundario size-11 p-0 disabled:opacity-30">▼</button>
          {!g.doCardapio && (
            <button type="button" onClick={excluir} className="btn-secundario min-h-11 px-3 text-sm text-urgente-texto">
              <Icone nome="lixeira" tamanho={14} className="mr-1" /> Excluir grupo
            </button>
          )}
        </div>
      </div>

      <div className="mt-3 grid gap-2 sm:grid-cols-3">
        {([["uma", "Escolhe uma"], ["varias", "Escolhe várias, sem repetir"], ["repetir", "Escolhe várias, pode repetir"]] as const).map(([m, rot]) => (
          <label key={m} className={`flex min-h-11 items-center gap-2 rounded-controle border px-3 text-sm ${g.modo === m ? "border-primaria bg-destaque" : "border-borda"}`}>
            <input type="radio" checked={g.modo === m} onChange={() => muda((x) => ({ ...x, modo: m, max: m === "uma" ? "1" : Number(x.max) > 1 ? x.max : "2" }))} className="size-5" /> {rot}
          </label>
        ))}
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-2 text-sm text-texto-suave">
        {g.modo === "uma" ? (
          <label className="inline-flex min-h-11 items-center gap-2">
            <input type="checkbox" checked={g.min !== "0"} onChange={(e) => muda((x) => ({ ...x, min: e.target.checked ? "1" : "0" }))} className="size-5" /> Obrigatório escolher
          </label>
        ) : (
          <>
            O cliente escolhe de
            <input value={g.min} onChange={(e) => muda((x) => ({ ...x, min: e.target.value }))} inputMode="numeric" className="campo w-16 text-center font-numero" aria-label="Mínimo" />
            até
            <input value={g.max} onChange={(e) => muda((x) => ({ ...x, max: e.target.value }))} inputMode="numeric" className="campo w-16 text-center font-numero" aria-label="Máximo" />
            opções (de 0 = não é obrigatório)
          </>
        )}
      </div>

      {g.doCardapio ? (
        <p className="mt-3 rounded-cartao bg-superficie-suave p-3 text-sm text-texto-suave">
          As {g.qtdCardapio} opções deste grupo vêm do <b className="text-texto">cardápio do dia</b> e mudam sozinhas todo dia. Aqui dá pra
          mudar só o nome e quantas o cliente escolhe.
        </p>
      ) : (
        <>
          <div className="mt-3 flex items-center justify-between">
            <span className="rotulo">Opções ({g.opcoes.length})</span>
            <span className="rotulo pr-[150px]">Preço a mais</span>
          </div>
          <ul className="divide-y divide-borda">
            {g.opcoes.map((o, i) => (
              <li key={o.k} className="flex flex-wrap items-center gap-2 py-1.5">
                <div className="flex gap-1">
                  <button type="button" onClick={() => setOps((os) => mover(os, i, -1))} disabled={i === 0} aria-label="Subir opção" className="btn-secundario size-11 p-0 disabled:opacity-30">▲</button>
                  <button type="button" onClick={() => setOps((os) => mover(os, i, 1))} disabled={i === g.opcoes.length - 1} aria-label="Descer opção" className="btn-secundario size-11 p-0 disabled:opacity-30">▼</button>
                </div>
                <input value={o.nome} onChange={(e) => mudaOp(o.k, { nome: e.target.value })} placeholder="Nome da opção (ex.: Limão)" className={`campo min-w-40 flex-1 ${o.ativo ? "" : "text-texto-fraco line-through"}`} aria-label="Nome da opção" />
                <span className="text-xs text-texto-suave">+ R$</span>
                <input value={o.preco} onChange={(e) => mudaOp(o.k, { preco: e.target.value })} inputMode="decimal" className="campo w-24 text-right font-numero" aria-label={`Preço a mais de ${o.nome || "opção"}`} />
                <button
                  type="button"
                  role="switch"
                  aria-checked={o.ativo}
                  onClick={() => mudaOp(o.k, { ativo: !o.ativo })}
                  title="Desligada não aparece pra escolher (ex.: acabou)"
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-controle px-1.5 text-xs font-semibold text-texto-suave hover:bg-superficie-suave"
                >
                  <span className={`relative inline-block h-5 w-9 shrink-0 rounded-full transition-colors ${o.ativo ? "bg-ok-texto" : "bg-borda-forte"}`}>
                    <span className={`absolute top-0.5 size-4 rounded-full bg-white shadow-sm transition-all ${o.ativo ? "left-[18px]" : "left-0.5"}`} />
                  </span>
                  <span className={`w-12 text-left ${o.ativo ? "text-texto" : ""}`}>{o.ativo ? "Ativa" : "Oculta"}</span>
                </button>
                <button type="button" onClick={() => setOps((os) => os.filter((x) => x.k !== o.k))} aria-label={`Tirar ${o.nome || "opção"}`} className="btn-secundario size-11 p-0 text-urgente-texto">
                  <Icone nome="lixeira" tamanho={14} />
                </button>
              </li>
            ))}
          </ul>
          <button type="button" onClick={() => setOps((os) => [...os, { k: novaChave(), nome: "", preco: "0,00", ativo: true }])} className="btn-secundario mt-2 min-h-11 px-4 text-sm">
            + Adicionar opção
          </button>
        </>
      )}
    </div>
  );
}
