"use client";

// Lado esquerdo da comanda: o que dá pra lançar. Um toque lança; pizza e marmita
// abrem o montador; vendido por kg pede o peso.
import { useMemo, useRef, useState } from "react";
import { avisar, perguntar } from "@/components/dialogo";
import { ComboModal, PizzaModal, type Grupo, type Opcao, type PizzaData } from "@/components/delivery-pedido-ui";
import { Icone } from "@/components/icone";
import { Filtro, Filtros } from "@/components/pecas";
import { bate, buscarPizzas } from "@/lib/busca-cardapio";
import type { ItemComanda } from "@/lib/comanda-tela";
import type { LinhaPedido } from "@/lib/delivery-core";
import { fmtKg, lerPesoKg } from "@/lib/peso-kg";

export type Produto = { id: string; nome: string; categoria: string; preco: number; porKg: boolean; cozinha: boolean };
export type Menu = {
  produtos: Produto[];
  categorias: string[];
  /** Ids, do que mais sai pro que menos sai. */
  maisPedidos: string[];
  grupos: Grupo[];
  opcoes: Opcao[];
  pizza: PizzaData;
  /** Alguma impressora da cozinha recebe pizza montada. */
  pizzaCozinha: boolean;
};
/** O que aparece na hora (`item`) e o que vai para o servidor (`linha`). */
export type Lancamento = { item: Pick<ItemComanda, "item_id" | "descricao" | "qtd" | "preco" | "cozinha">; linha: LinhaPedido };

const MAIS = "Mais pedidos";
const PIZZAS = "Pizzas";
const valor = (n: number) => n.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const temMouse = () => window.matchMedia?.("(pointer: fine)").matches;

function Cartao({ nome, preco, noPedido, aoTocar }: { nome: string; preco: string; noPedido: number; aoTocar: () => void }) {
  return (
    <button
      type="button"
      onClick={aoTocar}
      className={`flex min-h-[88px] flex-col justify-between gap-2 rounded-cartao px-3.5 py-3 text-left baixa:min-h-[74px] ${noPedido > 0 ? "bg-destaque shadow-[inset_0_0_0_2px_var(--marca-primaria)]" : "bg-painel-cartao shadow-cartao hover:bg-superficie-suave"}`}
    >
      <span className="text-[15px] font-semibold leading-tight text-texto [overflow-wrap:anywhere]">{nome}</span>
      <span className={`font-numero text-[15px] font-bold ${noPedido > 0 ? "text-texto-marca-pilula" : "text-texto-suave"}`}>{preco}{noPedido > 0 ? ` · ${noPedido} no pedido` : ""}</span>
    </button>
  );
}

export function Produtos({ menu, soltos, aoLancar }: { menu: Menu; soltos: ItemComanda[]; aoLancar: (l: Lancamento) => void }) {
  const { produtos, pizza } = menu;
  const [busca, setBusca] = useState("");
  const buscaRef = useRef<HTMLInputElement>(null);
  const [combo, setCombo] = useState<Produto | null>(null);
  const [montar, setMontar] = useState<{ tamanho?: string; sabor?: string } | null>(null);

  // Só o tamanho que tem algum sabor com preço.
  const tamanhos = useMemo(() => {
    const menor = new Map<string, number>();
    for (const p of pizza.saborPrecos) if (p.preco > 0) menor.set(p.tamanho_id, Math.min(menor.get(p.tamanho_id) ?? Infinity, p.preco));
    return pizza.tamanhos.filter((t) => menor.has(t.id)).map((t) => ({ ...t, aPartir: menor.get(t.id)! }));
  }, [pizza]);
  const abas = [...(menu.maisPedidos.length ? [MAIS] : []), ...(tamanhos.length && !menu.categorias.includes(PIZZAS) ? [PIZZAS] : []), ...menu.categorias];
  const [aba, setAba] = useState(abas[0] ?? "");

  const achados = useMemo(() => {
    const porId = new Map(produtos.map((p) => [p.id, p]));
    if (busca.trim()) {
      const pz = buscarPizzas(busca, tamanhos, pizza.sabores);
      return { produtos: produtos.filter((p) => bate(p.nome, busca)), ...pz };
    }
    const nada = { sabores: [], tamanhoId: null };
    if (aba === MAIS) return { produtos: menu.maisPedidos.slice(0, 16).flatMap((id) => porId.get(id) ?? []), tamanhos: [], ...nada };
    return { produtos: produtos.filter((p) => p.categoria === aba), tamanhos: aba === PIZZAS ? tamanhos : [], ...nada };
  }, [aba, busca, menu, pizza.sabores, produtos, tamanhos]);

  // Quanto de cada um já está no pedido e ainda não foi mandado.
  const conta = (serve: (i: ItemComanda) => boolean) => soltos.filter(serve).reduce((s, i) => s + (Number.isInteger(i.qtd) ? i.qtd : 1), 0);
  const menorDoSabor = (id: string) => Math.min(...pizza.saborPrecos.filter((p) => p.sabor_id === id && p.preco > 0 && (!achados.tamanhoId || p.tamanho_id === achados.tamanhoId)).map((p) => p.preco));
  const temEtapas = (id: string) => menu.grupos.some((g) => g.item_id === id);
  const depois = () => { if (busca) setBusca(""); if (temMouse()) buscaRef.current?.focus(); };

  async function tocar(p: Produto) {
    if (temEtapas(p.id)) { setCombo(p); return; }
    let qtd = 1, descricao = p.nome;
    if (p.porKg) {
      const txt = await perguntar(`Peso — ${p.nome}`, "", { detalhe: "Em kg (ex.: 0,452) ou em gramas (452).", obrigatorio: true, okTexto: "Lançar" });
      if (txt == null) return;
      const kg = lerPesoKg(txt);
      if (!kg) { void avisar("Peso inválido. Ex.: 0,452 ou 452."); return; }
      qtd = kg;
      descricao = `${p.nome} (${fmtKg(kg)})`;
    }
    aoLancar({ item: { item_id: p.id, descricao, qtd, preco: p.preco, cozinha: p.cozinha }, linha: { kind: "item", itemId: p.id, qtd } });
    depois();
  }

  const nada = achados.produtos.length + achados.tamanhos.length + achados.sabores.length === 0;
  // Enter na busca: só quando sobrou UM (não lança o produto errado).
  function enter() {
    if (!busca.trim() || achados.produtos.length + achados.tamanhos.length + achados.sabores.length !== 1) return;
    if (achados.produtos[0]) void tocar(achados.produtos[0]);
    else if (achados.tamanhos[0]) setMontar({ tamanho: achados.tamanhos[0].id });
    else setMontar({ sabor: achados.sabores[0].id, tamanho: achados.tamanhoId ?? undefined });
  }

  return (
    <>
      <div className="relative shrink-0">
        <Icone nome="buscar" tamanho={18} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-texto-fraco" />
        <input
          ref={buscaRef}
          aria-label="Buscar produto ou sabor"
          value={busca}
          onChange={(e) => setBusca(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); enter(); } }}
          placeholder="Buscar produto ou sabor"
          autoComplete="off"
          className="campo !h-12 w-full pl-10 pr-12 text-[15px]"
        />
        {busca && <button type="button" onClick={() => { setBusca(""); buscaRef.current?.focus(); }} aria-label="Limpar busca" className="absolute right-0.5 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full text-texto-suave">✕</button>}
      </div>
      <Filtros rotulo="Categorias" rola className="-mx-1 -my-0.5 shrink-0 px-1 py-0.5">
        {abas.map((a) => <Filtro key={a} ativo={!busca.trim() && aba === a} aoClicar={() => { setBusca(""); setAba(a); }}>{a}</Filtro>)}
      </Filtros>
      <div className="-m-1 min-h-0 flex-1 p-1 lg:overflow-y-auto" tabIndex={-1}>
        {nada && <p className="cartao px-5 py-8 text-center text-sm text-texto-suave">{busca.trim() ? `Nada com “${busca.trim()}”. Confira a escrita ou escolha uma categoria.` : "Nada para lançar aqui. Os produtos são cadastrados em Cardápio."}</p>}
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
          {achados.produtos.map((p) => (
            <Cartao key={p.id} nome={p.nome} preco={p.porKg ? `${valor(p.preco)} o kg` : valor(p.preco)} noPedido={conta((i) => i.item_id === p.id)} aoTocar={() => void tocar(p)} />
          ))}
          {achados.tamanhos.map((t) => (
            <Cartao key={t.id} nome={t.nome} preco={`a partir de ${valor(t.aPartir)}`} noPedido={conta((i) => !i.item_id && i.descricao.startsWith(`${t.nome} — `))} aoTocar={() => setMontar({ tamanho: t.id })} />
          ))}
          {achados.sabores.filter((s) => Number.isFinite(menorDoSabor(s.id))).map((s) => (
            <Cartao key={s.id} nome={`Pizza de ${s.nome}`} preco={`a partir de ${valor(menorDoSabor(s.id))}`} noPedido={0} aoTocar={() => setMontar({ sabor: s.id, tamanho: achados.tamanhoId ?? undefined })} />
          ))}
        </div>
      </div>

      {combo && (
        <ComboModal
          item={combo}
          grupos={menu.grupos.filter((g) => g.item_id === combo.id)}
          opcoesDe={(g) => menu.opcoes.filter((o) => o.grupo_id === g)}
          comObs
          onClose={() => setCombo(null)}
          onAdd={(l) => { aoLancar({ item: { item_id: combo.id, descricao: l.descricao, qtd: 1, preco: l.preco, cozinha: combo.cozinha }, linha: l.payload }); setCombo(null); depois(); }}
        />
      )}
      {montar && (
        <PizzaModal
          pizza={{ ...pizza, tamanhos: montar.sabor ? tamanhos.filter((t) => pizza.saborPrecos.some((p) => p.sabor_id === montar.sabor && p.tamanho_id === t.id)) : tamanhos }}
          tamanhoInicial={montar.tamanho}
          saborInicial={montar.sabor}
          comObs
          onClose={() => setMontar(null)}
          onAdd={(l) => { aoLancar({ item: { item_id: null, descricao: l.descricao, qtd: 1, preco: l.preco, cozinha: menu.pizzaCozinha }, linha: l.payload }); setMontar(null); depois(); }}
        />
      )}
    </>
  );
}
