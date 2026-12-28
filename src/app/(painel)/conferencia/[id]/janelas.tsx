"use client";

// As duas janelas do pedido aberto: os três pontos de um item e "veio algo que não
// estava no pedido".
import { useState } from "react";
import { Combobox } from "@/components/combobox";
import { BotaoAcao } from "@/components/enviar";
import type { Resultado } from "@/components/form-salvar";
import { QuadroJanela } from "@/components/janela";
import { JanelaForm } from "@/components/janela-form";
import { Campo } from "@/components/pecas";
import { qtdBR } from "@/lib/conferencia-tela";
import { moedaBR, numeroBR } from "@/lib/format";
import type { Digitado, ItemLinha } from "./conferir-client";

export function JanelaItemConferencia({ item: i, digitado: d, comNota, aoMudar, aoTirar, onFechar }: { item: ItemLinha; digitado: Digitado; comNota: boolean; aoMudar: (p: Partial<Digitado>) => void; aoTirar: () => Promise<void>; onFechar: () => void }) {
  const un = i.unidade || "un";
  const linhas: [string, string][] = [
    ["Pedido", `${qtdBR(i.qtd)} ${un}${i.cotado === null ? "" : ` a ${moedaBR(i.cotado)}`}`],
    ["A equipe contou", i.equipe === null ? "ainda não contou" : `${qtdBR(i.equipe)} ${un}`],
    ...(comNota ? [["Na nota", i.notaQtd === null ? "não está na nota" : `${qtdBR(i.notaQtd)} ${un}${i.notaPreco === null ? "" : ` a ${moedaBR(i.notaPreco)}`}`] as [string, string]] : []),
  ];
  return (
    <QuadroJanela titulo={i.nome} onFechar={onFechar} rodape={<button type="button" onClick={onFechar} className="btn-principal">Pronto</button>}>
      <dl className="mb-4 text-[15px]">{linhas.map(([a, b]) => <div key={a} className="flex justify-between gap-4 py-1"><dt className="text-texto-suave">{a}</dt><dd className="text-right font-semibold text-texto">{b}</dd></div>)}</dl>
      <div className="grid gap-3 sm:grid-cols-2">
        <Campo rotulo={`Chegou (${un})`}><input inputMode="decimal" value={d.chegou} onChange={(e) => aoMudar({ chegou: e.target.value })} className="campo w-full text-right font-numero" /></Campo>
        <Campo rotulo="Preço pago" dica="Vira o preço de referência do produto."><input inputMode="decimal" value={d.preco} onChange={(e) => aoMudar({ preco: e.target.value })} className="campo w-full text-right font-numero" /></Campo>
        <Campo rotulo="Observação" className="sm:col-span-2"><input value={d.obs} onChange={(e) => aoMudar({ obs: e.target.value })} placeholder="Ex.: veio avariado" className="campo w-full" /></Campo>
      </div>
      <p className="mt-3 text-[13.5px] text-texto-suave">Fica salvo quando você confirmar a conferência.</p>
      <BotaoAcao aoClicar={aoTirar} className="btn-mini mt-4">Tirar do pedido</BotaoAcao>
    </QuadroJanela>
  );
}

export function JanelaVeioAMais({ produtos, aoPor, aoSalvar, onFechar }: { produtos: { id: string; nome: string }[]; aoPor: (produto: string, qtd: number) => Promise<Resultado>; aoSalvar: () => void; onFechar: () => void }) {
  const [produto, setProduto] = useState("");
  const [qtd, setQtd] = useState("");
  return (
    <JanelaForm titulo="Veio algo que não estava no pedido" salvar="Pôr no pedido" aoSalvar={aoSalvar} onFechar={onFechar}
      acao={async () => (!produto ? { ok: false, mensagem: "Escolha o produto." } : numeroBR(qtd) > 0 ? aoPor(produto, numeroBR(qtd)) : { ok: false, mensagem: "Escreva quanto chegou." })}>
      <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_120px]">
        <Campo rotulo="Produto"><Combobox options={produtos.map((p) => ({ value: p.id, label: p.nome }))} value={produto} onChange={setProduto} placeholder="Escolher o produto" className="campo w-full" /></Campo>
        <Campo rotulo="Quanto chegou"><input inputMode="decimal" value={qtd} onChange={(e) => setQtd(e.target.value)} className="campo w-full text-right font-numero" /></Campo>
      </div>
      <p className="mt-3 text-[13.5px] text-texto-suave">Entra marcado como fora do pedido. O preço você põe na lista.</p>
      {/* A lista de produtos abre por cima: sobra altura para ela não cortar. */}
      <div aria-hidden className="h-40" />
    </JanelaForm>
  );
}
