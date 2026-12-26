"use client";

// A parte dos produtos: busca, categorias e os cartões. Tocar põe no pedido;
// Enter na busca põe o primeiro da lista.
import { useMemo, useState, type RefObject } from "react";
import type { CartLine, PizzaData } from "@/components/delivery-pedido-ui";
import { bate, buscarPizzas } from "@/lib/busca-cardapio";
import { contarItens } from "@/lib/garcom-rascunho";
import { fmtKg } from "@/lib/peso-kg";
import { MAIS_VENDIDOS, PIZZAS, TODOS, maisVendidos, type Produto } from "@/lib/pdv-pedido";

const valor = (n: number) => n.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

function Cartao({ nome, preco, noPedido, aoTocar }: { nome: string; preco: string; noPedido: string | null; aoTocar: () => void }) {
  return (
    <button type="button" onClick={aoTocar} className={`flex min-h-[88px] flex-col justify-between gap-2 rounded-[16px] px-3.5 py-3 text-left baixa:min-h-[72px] baixa:py-2.5 ${noPedido ? "bg-destaque shadow-[inset_0_0_0_2px_var(--marca-primaria)]" : "bg-painel-cartao shadow-controle hover:bg-superficie-suave"}`}>
      <span className="text-[15px] font-semibold leading-tight text-texto [overflow-wrap:anywhere]">{nome}</span>
      <span className={`font-numero text-[15px] font-bold ${noPedido ? "text-texto-marca-pilula" : "text-texto"}`}>{preco}{noPedido && <> · {noPedido}</>}</span>
    </button>
  );
}

export function Produtos({ itens, categorias, ranking, pizza, cart, buscaRef, aoPor, aoMontar }: {
  itens: Produto[];
  categorias: string[];
  ranking: string[];
  pizza: PizzaData;
  cart: CartLine[];
  buscaRef: RefObject<HTMLInputElement | null>;
  aoPor: (i: Produto) => void;
  aoMontar: (p: { tamanho?: string; sabor?: string }) => void;
}) {
  const [aba, setAba] = useState(MAIS_VENDIDOS);
  const [busca, setBusca] = useState("");
  const procurando = !!busca.trim();

  // Só o tamanho que tem algum sabor com preço.
  const tamanhos = useMemo(() => {
    const menor = new Map<string, number>();
    for (const p of pizza.saborPrecos) if (p.preco > 0) menor.set(p.tamanho_id, Math.min(menor.get(p.tamanho_id) ?? Infinity, p.preco));
    return pizza.tamanhos.filter((t) => menor.has(t.id)).map((t) => ({ ...t, aPartir: menor.get(t.id)! }));
  }, [pizza]);
  const abas = [MAIS_VENDIDOS, TODOS, ...(tamanhos.length && !categorias.includes(PIZZAS) ? [PIZZAS] : []), ...categorias];

  const lista = useMemo(() => {
    if (procurando) return { produtos: itens.filter((i) => bate(i.nome, busca)), ...buscarPizzas(busca, tamanhos, pizza.sabores) };
    const nada = { sabores: [] as PizzaData["sabores"], tamanhoId: null as string | null };
    if (aba === MAIS_VENDIDOS) return { produtos: maisVendidos(itens, ranking), tamanhos, ...nada };
    if (aba === TODOS) return { produtos: itens, tamanhos, ...nada };
    return { produtos: itens.filter((i) => i.categoria === aba), tamanhos: aba === PIZZAS ? tamanhos : [], ...nada };
  }, [aba, busca, procurando, itens, ranking, pizza.sabores, tamanhos]);
  const menorDoSabor = (id: string) => Math.min(...pizza.saborPrecos.filter((p) => p.sabor_id === id && p.preco > 0 && (!lista.tamanhoId || p.tamanho_id === lista.tamanhoId)).map((p) => p.preco));
  const sabores = lista.sabores.filter((s) => Number.isFinite(menorDoSabor(s.id)));

  const noPedido = (serve: (l: CartLine) => boolean) => {
    const minhas = cart.filter(serve);
    if (!minhas.length) return null;
    return minhas.every((l) => l.porKg) ? `${fmtKg(minhas.reduce((s, l) => s + l.qtd, 0))} no pedido` : `${contarItens(minhas)} no pedido`;
  };
  const nomeTamanho = (n: string) => (/pizza/i.test(n) ? n : `Pizza ${n.toLowerCase()}`);

  const cartoes = [
    ...lista.produtos.map((i) => ({
      chave: i.id, nome: i.nome, preco: i.preco > 0 ? `${valor(i.preco)}${i.porKg ? " o kg" : ""}` : "conforme a escolha",
      noPedido: noPedido((l) => "itemId" in l.payload && l.payload.itemId === i.id), tocar: () => aoPor(i),
    })),
    ...lista.tamanhos.map((t) => ({
      chave: t.id, nome: nomeTamanho(t.nome), preco: `a partir de ${valor(t.aPartir)}`,
      noPedido: noPedido((l) => l.payload.kind === "pizza" && l.payload.tamanhoId === t.id), tocar: () => aoMontar({ tamanho: t.id }),
    })),
    ...sabores.map((s) => ({
      chave: s.id, nome: `Pizza de ${s.nome}`, preco: `a partir de ${valor(menorDoSabor(s.id))}`, noPedido: null, tocar: () => aoMontar({ sabor: s.id, tamanho: lista.tamanhoId ?? undefined }),
    })),
  ];

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-3.5 baixa:gap-2.5">
      <div className="relative shrink-0">
        <input
          ref={buscaRef}
          aria-label="Buscar produto"
          value={busca}
          onChange={(e) => setBusca(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Escape" && busca) { e.preventDefault(); setBusca(""); }
            if (e.key !== "Enter" || e.repeat || !procurando || !cartoes[0]) return;
            e.preventDefault();
            cartoes[0].tocar();
            setBusca("");
          }}
          placeholder="Buscar produto ou sabor"
          autoComplete="off"
          className="campo !h-12 w-full pr-12 !text-[15px]"
        />
        {busca && <button type="button" onClick={() => { setBusca(""); buscaRef.current?.focus(); }} aria-label="Limpar busca" className="absolute right-0.5 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center text-texto-suave">✕</button>}
      </div>
      <div role="group" aria-label="Categorias" className="-mx-4 flex shrink-0 gap-2 overflow-x-auto px-4 py-1 [scrollbar-width:none] sm:-mx-6 sm:px-6 lg:mx-0 lg:flex-wrap lg:overflow-visible lg:px-0 lg:py-0 [&::-webkit-scrollbar]:hidden">
        {abas.map((a) => (
          <button key={a} type="button" aria-pressed={!procurando && aba === a} onClick={() => { setBusca(""); setAba(a); }} className="filtro shrink-0 !text-sm !font-semibold baixa:!px-3">{a}</button>
        ))}
      </div>
      {/* A folga dos lados deixa a sombra dos cartões aparecer dentro da área que rola. */}
      <div className="-mx-1.5 min-h-0 flex-1 px-1.5 pb-2 lg:overflow-y-auto" key={procurando ? "busca" : aba}>
        {cartoes.length === 0 ? (
          <p className="py-10 text-center text-[15px] text-texto-suave">{procurando ? `Nada com “${busca.trim()}”. Confira a escrita ou escolha uma categoria.` : "Nenhum produto ligado no PDV aqui. Ligue em Cardápio e config."}</p>
        ) : (
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-[repeat(auto-fill,minmax(168px,1fr))]">
            {cartoes.map((c) => <Cartao key={c.chave} nome={c.nome} preco={c.preco} noPedido={c.noPedido} aoTocar={c.tocar} />)}
          </div>
        )}
      </div>
    </div>
  );
}
