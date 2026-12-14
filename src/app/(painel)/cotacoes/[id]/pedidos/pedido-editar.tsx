"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { BotaoAcao } from "@/components/enviar";
import { Icone } from "@/components/icone";
import { avisar, confirmar } from "@/components/dialogo";
import { adicionarItemPedido, alterarQtdItemPedido, buscarProdutosParaPedido, excluirPedidoDaCotacao, tirarItemPedido, type ProdutoParaPedido } from "../../actions";

export type ItemPedidoTela = {
  id: string;
  nome: string;
  unidade: string;
  qtd: number;
  preco_unit: number | null;
  /** Colocado à mão no pedido, fora da cotação. */
  avulso?: boolean;
};

const moeda = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const numero = (s: string) => {
  const t = s.trim();
  return Number(t.includes(",") ? t.replace(/\./g, "").replace(",", ".") : t);
};

/** Itens do pedido. `mexivel` = ainda não chegou: dá pra mudar a quantidade e tirar item. */
export function ItensPedido({ itens, mexivel }: { itens: ItemPedidoTela[]; mexivel: boolean }) {
  return (
    <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Itens do pedido (role para os lados se precisar)">
      <table className="w-full text-sm">
        <tbody className="divide-y divide-borda">
          {itens.map((i) => <Linha key={i.id} item={i} mexivel={mexivel} />)}
        </tbody>
      </table>
    </div>
  );
}

function Linha({ item, mexivel }: { item: ItemPedidoTela; mexivel: boolean }) {
  const router = useRouter();
  const [texto, setTexto] = useState(String(item.qtd).replace(".", ","));
  const qtd = numero(texto);
  const mudou = Number.isFinite(qtd) && Math.abs(qtd - item.qtd) > 0.0005;

  return (
    <tr>
      <td className="py-1.5 text-texto">
        {item.nome}
        {item.avulso && <span className="pilula pilula-neutra ml-2 align-middle">colocado à mão</span>}
      </td>
      <td className="py-1.5 text-right text-texto-suave">
        {mexivel ? (
          <span className="inline-flex items-center justify-end gap-2">
            <input
              aria-label={`Quantidade de ${item.nome}`}
              inputMode="decimal"
              value={texto}
              onChange={(e) => setTexto(e.target.value)}
              className="campo w-24 text-right font-numero"
            />
            <span className="w-8 text-left">{item.unidade}</span>
            {mudou && (
              <BotaoAcao
                className="btn-principal min-h-11 px-3 text-sm"
                aoClicar={async () => {
                  const r = await alterarQtdItemPedido(item.id, qtd);
                  if (!r.ok) return avisar(r.erro);
                  router.refresh();
                }}
              >
                Salvar
              </BotaoAcao>
            )}
          </span>
        ) : (
          <>{item.qtd} {item.unidade}</>
        )}
      </td>
      <td className="py-1.5 text-right text-texto-suave">{item.preco_unit != null ? moeda(item.preco_unit) : "—"}</td>
      <td className="py-1.5 text-right text-texto">{item.preco_unit != null ? moeda(item.preco_unit * item.qtd) : "—"}</td>
      {mexivel && (
        <td className="py-1.5 pl-2 text-right">
          <BotaoAcao
            className="btn-secundario min-h-11 px-3 text-sm"
            aria-label={`Tirar ${item.nome} do pedido`}
            title={item.avulso ? "Tirar do pedido" : "Tirar do pedido (sai da cotação também)"}
            aoClicar={async () => {
              const ok = await confirmar(`Tirar ${item.nome} do pedido?`, {
                detalhe: item.avulso ? "Ele foi colocado à mão: sai só deste pedido." : "Sai do pedido e da cotação, pra não voltar quando gerar os pedidos de novo.",
                okTexto: "Tirar",
              });
              if (!ok) return;
              const r = await tirarItemPedido(item.id);
              if (!r.ok) return avisar(r.erro);
              router.refresh();
            }}
          >
            <Icone nome="fechar" tamanho={14} />
          </BotaoAcao>
        </td>
      )}
    </tr>
  );
}

/**
 * Lembrou de mais um produto pra comprar desse fornecedor: busca no cadastro
 * (sempre no banco), diz a quantidade e ele entra no pedido, sem preço.
 */
export function AdicionarItem({ pedidoId, fornecedor }: { pedidoId: string; fornecedor: string }) {
  const router = useRouter();
  const [aberto, setAberto] = useState(false);
  const [q, setQ] = useState("");
  const [res, setRes] = useState<ProdutoParaPedido[]>([]);
  const [buscando, setBuscando] = useState(false);
  const [buscou, setBuscou] = useState(false);
  const [escolhido, setEscolhido] = useState<ProdutoParaPedido | null>(null);
  const [qtdTexto, setQtdTexto] = useState("");

  useEffect(() => {
    if (!aberto || escolhido) return;
    let vivo = true;
    const t = setTimeout(async () => {
      if (q.trim().length < 2) { setRes([]); setBuscou(false); return; }
      setBuscando(true);
      const r = await buscarProdutosParaPedido(pedidoId, q).catch(() => [] as ProdutoParaPedido[]);
      if (vivo) { setRes(r); setBuscando(false); setBuscou(true); }
    }, 250);
    return () => { vivo = false; clearTimeout(t); };
  }, [q, aberto, escolhido, pedidoId]);

  const fechar = () => { setAberto(false); setQ(""); setRes([]); setBuscou(false); setEscolhido(null); setQtdTexto(""); };

  if (!aberto) {
    return (
      <button type="button" className="btn-mini mt-3" onClick={() => setAberto(true)}>
        <Icone nome="novo" tamanho={15} /> Adicionar produto
      </button>
    );
  }

  return (
    <div className="mt-3 rounded-controle bg-superficie-suave p-3">
      <p className="rotulo">Adicionar produto ao pedido do {fornecedor}</p>
      {escolhido ? (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <span className="font-semibold text-texto">{escolhido.nome}</span>
          <input
            aria-label={`Quantidade de ${escolhido.nome}`}
            inputMode="decimal"
            placeholder="Quantidade"
            value={qtdTexto}
            onChange={(e) => setQtdTexto(e.target.value)}
            className="campo w-28 text-right font-numero"
            autoFocus
          />
          <span className="text-texto-suave">{escolhido.unidade}</span>
          <BotaoAcao
            className="btn-principal min-h-11 px-4 text-sm"
            aoClicar={async () => {
              const qtd = numero(qtdTexto);
              if (!Number.isFinite(qtd) || qtd <= 0) return avisar("Digite a quantidade (maior que zero).");
              const r = await adicionarItemPedido(pedidoId, escolhido.id, qtd);
              if (!r.ok) return avisar(r.erro);
              fechar();
              router.refresh();
            }}
          >
            Adicionar ao pedido
          </BotaoAcao>
          <button type="button" className="btn-mini" onClick={() => { setEscolhido(null); setQtdTexto(""); }}>Trocar produto</button>
          <button type="button" className="btn-mini" onClick={fechar}>Cancelar</button>
          {escolhido.naCotacao && (
            <p className="w-full text-sm text-texto-suave">Esse produto já está nesta cotação. Confira se ele não vai sair também no pedido de outro fornecedor.</p>
          )}
        </div>
      ) : (
        <>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Buscar produto pelo nome"
              aria-label="Buscar produto pelo nome"
              className="campo w-full sm:w-80"
              autoFocus
            />
            <button type="button" className="btn-mini" onClick={fechar}>Cancelar</button>
            {buscando && <span className="text-sm text-texto-fraco">buscando…</span>}
          </div>
          {res.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {res.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  disabled={p.noPedido}
                  title={p.noPedido ? "Já está neste pedido: mude a quantidade na linha dele" : undefined}
                  onClick={() => setEscolhido(p)}
                  className="min-h-11 rounded-full bg-painel-cartao px-3 text-left text-sm text-texto shadow-sm disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {p.nome} <span className="text-xs text-texto-fraco">· {p.noPedido ? "já está no pedido" : p.unidade}</span>
                </button>
              ))}
            </div>
          )}
          {buscou && !buscando && res.length === 0 && (
            <p className="mt-2 text-sm text-texto-suave">Nenhum produto com esse nome. Se ele ainda não existe, cadastre em Produtos e volte aqui.</p>
          )}
        </>
      )}
    </div>
  );
}

export function ExcluirPedido({ pedidoId, fornecedor }: { pedidoId: string; fornecedor: string }) {
  const router = useRouter();
  return (
    <BotaoAcao
      className="btn-secundario text-sm"
      aoClicar={async () => {
        const ok = await confirmar(`Excluir o pedido do ${fornecedor}?`, {
          detalhe: "O pedido some de vez. Os itens continuam na cotação: se gerar os pedidos de novo, ele volta.",
          okTexto: "Excluir",
          perigo: true,
        });
        if (!ok) return;
        const r = await excluirPedidoDaCotacao(pedidoId);
        if (!r.ok) return avisar(r.erro);
        router.refresh();
      }}
    >
      <Icone nome="lixeira" tamanho={15} /> Excluir pedido
    </BotaoAcao>
  );
}
