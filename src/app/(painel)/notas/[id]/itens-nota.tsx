"use client";

// Os itens da nota: escolher o produto de cada um. O que se usa menos (quanto vem
// em cada caixa, para quem é, tamanho, produto novo) fica nos três pontos.
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Combobox } from "@/components/combobox";
import { gravar } from "@/components/gravar";
import { Icone } from "@/components/icone";
import { Etiqueta } from "@/components/pecas";
import { moedaBR } from "@/lib/format";
import { avisoDaQuantidade, faltaLigar, qtdBR, type ItemNota, type ProdutoNota } from "@/lib/nota-itens-tela";
import { vincularItemProduto } from "../actions";
import { JanelaItem } from "./janela-item";

const GRADE = "grid items-center gap-x-3.5 gap-y-2 grid-cols-[minmax(0,1fr)_auto_44px] @[760px]:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)_116px_100px_44px]";

export function ItensDaNota({ itens, produtos, maiores, colaboradores }: {
  itens: ItemNota[];
  produtos: ProdutoNota[];
  /** Maior quantidade contada de cada produto nos últimos 4 meses. */
  maiores: Record<string, number>;
  colaboradores: { id: string; nome: string }[];
}) {
  const router = useRouter();
  const [aberto, setAberto] = useState<string | null>(null);
  const [salvando, setSalvando] = useState<string | null>(null);
  const opcoes = produtos.map((p) => ({ value: p.id, label: p.nome }));
  const produtoDe = (i: ItemNota) => produtos.find((p) => p.id === i.produtoId) ?? null;
  const falta = itens.filter(faltaLigar).length;
  const daVez = itens.find((i) => i.id === aberto) ?? null;

  async function ligar(id: string, produto: string) {
    setSalvando(id);
    if (await gravar(() => vincularItemProduto(id, produto || null))) router.refresh();
    setSalvando(null);
  }

  return (
    <section aria-labelledby="titulo-itens" className="@container cartao min-w-0 pb-1">
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 pb-3 pt-4">
        <h2 id="titulo-itens" className="font-numero text-lg font-bold text-texto">Itens da nota</h2>
        {falta > 0 ? <Etiqueta tom="urgente">Falta ligar {falta}</Etiqueta> : <Etiqueta tom="ok">Tudo ligado</Etiqueta>}
      </div>
      <div aria-hidden className={`${GRADE} rotulo hidden border-t border-borda px-5 py-2 @[760px]:grid`}><span>Na nota</span><span>Produto</span><span>No estoque</span><span className="text-right">Valor</span><span /></div>
      <ul>
        {itens.map((i) => {
          const p = produtoDe(i), un = p?.unidade || "un", total = i.qtd * i.fator, aviso = avisoDaQuantidade(i, un, p ? maiores[p.id] ?? null : null), nome = i.descricao || "item sem nome";
          const estoque: [string, string] | null = i.destino === "socios" ? ["Ana e Rafa", "fora do estoque"]
            : i.destino === "funcionario" ? [colaboradores.find((c) => c.id === i.colaboradorId)?.nome ?? "Funcionário", "vai para Compras internas"]
            : i.produtoId ? [`${qtdBR(total)} ${un}`, "no estoque"] : null;
          return (
            <li key={i.id} className={`${GRADE} min-h-[60px] border-t border-borda px-5 py-2.5`}>
              <span className="min-w-0"><span className="block text-[15px] font-semibold text-texto [overflow-wrap:anywhere]">{nome}</span><span className="block text-[13.5px] text-texto-suave">{qtdBR(i.qtd)} {i.unidade}</span></span>
              <span className="col-span-3 row-start-2 min-w-0 @[760px]:col-span-1 @[760px]:row-start-auto">
                <Combobox options={opcoes} value={i.produtoId ?? ""} onChange={(v) => ligar(i.id, v)} disabled={salvando === i.id} placeholder={salvando === i.id ? "Salvando…" : "Escolher o produto"}
                  className={`campo w-full ${faltaLigar(i) ? "!border-urgente-texto placeholder:font-semibold placeholder:text-urgente-texto" : ""}`} />
                {aviso && (
                  <button type="button" onClick={() => setAberto(i.id)} className="btn-mini mt-1.5 !justify-start text-left !text-urgente-texto">
                    <Icone nome="alerta" tamanho={16} className="shrink-0" />{aviso === "embalagem" ? `Dizer quanto vem em cada ${i.unidade}` : "Conferir a quantidade"}
                  </button>
                )}
              </span>
              <span className="col-span-3 text-[14.5px] @[760px]:col-span-1">
                {estoque ? <><span className="font-semibold text-texto [overflow-wrap:anywhere] @[760px]:block">{estoque[0]}</span> <span className="text-[13.5px] text-texto-suave">{estoque[1]}</span></> : <span className="text-[13.5px] text-texto-suave">escolha o produto antes</span>}
              </span>
              <span className="col-start-2 row-start-1 text-right font-numero text-[15px] font-semibold text-texto @[760px]:col-start-auto @[760px]:row-start-auto">{i.valorTotal !== null ? moedaBR(i.valorTotal) : ""}</span>
              <button type="button" aria-label={`Mais sobre ${nome}`} title="Quantidade, para quem é, produto novo" onClick={() => setAberto(i.id)} className="btn-icone col-start-3 row-start-1 @[760px]:col-start-auto @[760px]:row-start-auto"><Icone nome="mais" tamanho={18} /></button>
            </li>
          );
        })}
      </ul>
      <p className="border-t border-borda px-5 py-3 text-[13.5px] text-texto-suave">Nos três pontos: quanto vem em cada caixa, para quem é o item, tamanhos e cadastrar produto novo.</p>
      {daVez && <JanelaItem key={`${daVez.id}${daVez.produtoId ?? ""}`} item={daVez} produto={produtoDe(daVez)} maior={daVez.produtoId ? maiores[daVez.produtoId] ?? null : null} colaboradores={colaboradores} onFechar={() => setAberto(null)} />}
    </section>
  );
}
