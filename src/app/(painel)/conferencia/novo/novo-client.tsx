"use client";

// Compra feita direto, sem cotação: monta o pedido, manda no WhatsApp se quiser e
// já abre a conferência.
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Combobox } from "@/components/combobox";
import { BotaoAcao } from "@/components/enviar";
import { gravar } from "@/components/gravar";
import { Icone } from "@/components/icone";
import { useNomeEmpresa } from "@/components/nome-empresa";
import { Campo } from "@/components/pecas";
import { linkWhatsWeb } from "@/lib/conferencia-cobranca";
import { campoDinheiro, dinheiroOuZero } from "@/lib/dinheiro";
import { moedaBR, numeroBR } from "@/lib/format";
import { criarPedidoManual } from "../actions";

export type Forn = { id: string; nome: string; whatsapp: string | null };
export type Prod = { id: string; nome: string; unidade: string; preco_referencia: number | null };
type Item = { id: string; nome: string; unidade: string; qtd: string; preco: string };

const GRADE = "grid items-center gap-x-3.5 gap-y-2 grid-cols-[repeat(2,minmax(0,1fr))_auto_44px] @[640px]:grid-cols-[minmax(0,1fr)_110px_120px_110px_44px]";

export function NovoPedidoClient({ hoje, fornecedores, produtos }: { hoje: string; fornecedores: Forn[]; produtos: Prod[] }) {
  const router = useRouter();
  const { nome: empresa } = useNomeEmpresa();
  const [fornId, setFornId] = useState("");
  const [dia, setDia] = useState(hoje);
  const [itens, setItens] = useState<Item[]>([]);
  const forn = fornecedores.find((f) => f.id === fornId) ?? null;
  const temZap = (forn?.whatsapp ?? "").replace(/\D/g, "").length >= 10;
  const total = itens.reduce((s, i) => s + numeroBR(i.qtd) * dinheiroOuZero(i.preco), 0);

  function por(id: string) {
    const p = produtos.find((x) => x.id === id);
    if (p) setItens((s) => [...s, { id: p.id, nome: p.nome, unidade: p.unidade || "un", qtd: "1", preco: campoDinheiro(p.preco_referencia) }]);
  }
  const mudar = (id: string, parte: Partial<Item>) => setItens((s) => s.map((i) => (i.id === id ? { ...i, ...parte } : i)));
  const mensagem = `Olá! Pedido do ${empresa}:\n\n${itens.map((i) => `- ${i.qtd} ${i.unidade} ${i.nome}`).join("\n")}\n\nData prevista: ${dia.split("-").reverse().join("/")}\nObrigado!`;

  async function criar() {
    const r = await gravar(() => criarPedidoManual(fornId, dia, itens.map((i) => ({ produto_id: i.id, qtd: numeroBR(i.qtd), preco_unit: i.preco.trim() ? dinheiroOuZero(i.preco) : null }))));
    if (r) router.push(`/conferencia/${r.id}`);
  }

  return (
    <div className="pagina">
      <Link href="/conferencia" className="btn-mini mb-3">← Conferência</Link>
      <h1 className="titulo-pagina">Pedido manual</h1>
      <p className="mb-4 text-[15px] text-texto-suave">Para compra feita direto, sem cotação. Depois de criar, a conferência já abre.</p>

      <div className="grid items-start gap-4 min-[1200px]:grid-cols-[minmax(0,1fr)_392px]">
        <section aria-labelledby="titulo-itens" className="@container cartao min-w-0">
          <h2 id="titulo-itens" className="px-5 pb-3 pt-4 font-numero text-lg font-bold text-texto">O que comprou</h2>
          <div className="px-5 pb-4">
            <Campo rotulo="Pôr um produto"><Combobox options={produtos.filter((p) => !itens.some((i) => i.id === p.id)).map((p) => ({ value: p.id, label: `${p.nome} (${p.unidade || "un"})` }))} value="" onChange={por} placeholder="Escreva o nome do produto" className="campo w-full" /></Campo>
          </div>
          {itens.length === 0 ? <p className="border-t border-borda px-5 py-8 text-center text-texto-suave">Nenhum produto ainda. Escolha o primeiro no campo aqui em cima.</p> : (
            <>
              <div aria-hidden className={`${GRADE} rotulo hidden border-t border-borda px-5 py-2 @[640px]:grid`}><span>Produto</span><span className="text-right">Quantidade</span><span className="text-right">Preço</span><span className="text-right">Total</span><span /></div>
              <ul>
                {itens.map((i) => (
                  <li key={i.id} className={`${GRADE} min-h-[60px] border-t border-borda px-5 py-2.5`}>
                    <span className="col-span-3 min-w-0 text-[15.5px] font-semibold text-texto [overflow-wrap:anywhere] @[640px]:col-span-1">{i.nome} <span className="text-[13.5px] font-normal text-texto-suave">{i.unidade}</span></span>
                    <input inputMode="decimal" aria-label={`Quantidade de ${i.nome}`} value={i.qtd} onChange={(e) => mudar(i.id, { qtd: e.target.value })} className="campo w-full text-right font-numero @max-[640px]:order-1" />
                    <input inputMode="decimal" aria-label={`Preço de ${i.nome}`} placeholder="Preço" value={i.preco} onChange={(e) => mudar(i.id, { preco: e.target.value })} className="campo w-full text-right font-numero @max-[640px]:order-1" />
                    <span className="text-right font-numero text-[15px] font-semibold text-texto @max-[640px]:order-1 @max-[640px]:col-span-2">{moedaBR(numeroBR(i.qtd) * dinheiroOuZero(i.preco))}</span>
                    <button type="button" aria-label={`Tirar ${i.nome}`} onClick={() => setItens((s) => s.filter((x) => x.id !== i.id))} className="btn-icone"><Icone nome="fechar" tamanho={17} /></button>
                  </li>
                ))}
              </ul>
              <p className="flex items-center justify-between gap-3 border-t border-borda px-5 py-4 text-[15px] text-texto"><span>{itens.length} {itens.length === 1 ? "produto" : "produtos"}</span><b className="font-numero text-lg">{moedaBR(total)}</b></p>
            </>
          )}
        </section>

        <section aria-labelledby="titulo-pedido" className="cartao px-5 py-4">
          <h2 id="titulo-pedido" className="mb-3 font-numero text-lg font-bold text-texto">Pedido</h2>
          <div className="grid gap-3">
            <Campo rotulo="Fornecedor"><Combobox options={fornecedores.map((f) => ({ value: f.id, label: f.nome }))} value={fornId} onChange={setFornId} placeholder="Escolher o fornecedor" className="campo w-full" /></Campo>
            <Campo rotulo="Dia"><input type="date" value={dia} onChange={(e) => setDia(e.target.value)} className="campo w-full" /></Campo>
          </div>
          <div className="mt-4 grid gap-2">
            <BotaoAcao aoClicar={criar} disabled={!fornId || itens.length === 0} className="btn-principal w-full">Criar e conferir</BotaoAcao>
            {temZap && itens.length > 0 && <a href={linkWhatsWeb(forn?.whatsapp, mensagem)} target="_blank" rel="noopener noreferrer" className="btn-secundario w-full"><Icone nome="zap" tamanho={17} />Mandar no WhatsApp</a>}
          </div>
          <p className="mt-3 text-[13.5px] text-texto-suave">{forn && !temZap ? "Este fornecedor está sem WhatsApp. Ponha o número em Fornecedores para mandar o pedido daqui." : !forn || itens.length === 0 ? "Escolha o fornecedor e pelo menos um produto." : "Mandar no WhatsApp só abre a mensagem. O pedido entra no sistema em Criar e conferir."}</p>
        </section>
      </div>
    </div>
  );
}
