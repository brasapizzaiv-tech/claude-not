"use client";

// O pedido aberto ao lado da lista: quantidade de cada item, tirar um item,
// colocar um produto que faltou, enviar e excluir.
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { avisar, confirmar } from "@/components/dialogo";
import { BotaoAcao } from "@/components/enviar";
import { gravar } from "@/components/gravar";
import { Icone } from "@/components/icone";
import { QuadroJanela } from "@/components/janela";
import { PainelAoLado } from "@/components/painel-ao-lado";
import { Campo } from "@/components/pecas";
import { campoDinheiro, lerDinheiro } from "@/lib/dinheiro";
import { moedaBR } from "@/lib/format";
import { adicionarItemPedido, alterarQtdItemPedido, buscarProdutosParaPedido, excluirPedidoDaCotacao, tirarItemPedido, type ProdutoParaPedido } from "../../actions";
import { totalDe, type ItemPedido, type PedidoTela } from "./client";

const qtdBR = (n: number) => n.toLocaleString("pt-BR", { maximumFractionDigits: 3 });

export async function excluirPedido(p: PedidoTela, depois: () => void) {
  if (!(await confirmar(`Excluir o pedido de ${p.fornecedor}?`, { detalhe: "O pedido some de vez. Os itens continuam na cotação: se gerar os pedidos de novo, ele volta.", okTexto: "Excluir o pedido", perigo: true }))) return;
  if (await gravar(() => excluirPedidoDaCotacao(p.id))) depois();
}

export function PedidoAberto({ p, zap, aoEnviar, aoFechar }: { p: PedidoTela; zap: string; aoEnviar: () => void; aoFechar: () => void }) {
  const router = useRouter(), total = totalDe(p), semPreco = p.itens.filter((i) => i.preco == null).length;
  const [juntar, setJuntar] = useState(false);
  return (
    <PainelAoLado rotuladoPor="titulo-pedido" aoFechar={aoFechar}>
      <div className="flex items-start gap-3 px-5 pb-3 pt-5">
        <div className="min-w-0 flex-1">
          <h2 id="titulo-pedido" className="font-numero text-xl font-bold leading-tight text-texto [overflow-wrap:anywhere]">{p.fornecedor}</h2>
          <p className="mt-0.5 text-[15px] text-texto-suave">{p.itens.length === 1 ? "1 item" : `${p.itens.length} itens`}, {moedaBR(total)}{semPreco ? `, ${semPreco} sem preço` : ""}</p>
          {p.enviadoEm && <p className="text-sm text-texto-suave">Enviado em {new Date(p.enviadoEm).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}{p.enviadoPor ? ` por ${p.enviadoPor}` : ""}</p>}
        </div>
        <button type="button" aria-label="Fechar" onClick={aoFechar} className="btn-icone -mr-1 -mt-1"><Icone nome="fechar" tamanho={18} /></button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {p.chegou && <p className="mx-5 mb-3 rounded-controle bg-superficie-suave px-3.5 py-2.5 text-sm text-texto">Este pedido já chegou ou foi conferido: não muda mais por aqui. Veja em Conferência.</p>}
        <ul>{p.itens.map((i) => <Item key={`${i.id} ${i.qtd}`} i={i} fixo={p.chegou} />)}</ul>
        {!p.chegou && <div className="border-t border-borda px-5 py-4"><button type="button" onClick={() => setJuntar(true)} className="btn-mini"><Icone nome="novo" tamanho={16} /> Colocar outro produto</button></div>}
      </div>
      <div className="flex flex-wrap items-center gap-2 border-t border-borda px-5 py-4">
        {!p.chegou && <BotaoAcao aoClicar={() => excluirPedido(p, () => { aoFechar(); router.refresh(); })} className="btn-mini btn-perigo">Excluir o pedido</BotaoAcao>}
        <a href={zap} target="_blank" rel="noopener noreferrer" onClick={aoEnviar} className="btn-principal ml-auto">{p.enviadoEm ? "Enviar de novo" : "Enviar pedido"}</a>
      </div>
      {juntar && <JanelaJuntar p={p} onFechar={() => setJuntar(false)} />}
    </PainelAoLado>
  );
}

function Item({ i, fixo }: { i: ItemPedido; fixo: boolean }) {
  const router = useRouter(), [t, setT] = useState(campoDinheiro(i.qtd)), [espera, setEspera] = useState(false);
  // Grava ao sair do campo ou no Enter.
  async function sair() {
    const n = lerDinheiro(t);
    if (n === i.qtd) return setT(campoDinheiro(i.qtd));
    if (n === null || n <= 0) { setT(campoDinheiro(i.qtd)); return void avisar("Digite a quantidade (maior que zero).", "Para não comprar este item, use o ✕ ao lado."); }
    setEspera(true);
    if (await gravar(() => alterarQtdItemPedido(i.id, n))) router.refresh(); else setT(campoDinheiro(i.qtd));
    setEspera(false);
  }
  async function tirar() {
    if (!(await confirmar(`Tirar ${i.nome} do pedido?`, { detalhe: i.avulso ? "Ele foi colocado à mão: sai só deste pedido." : "Sai do pedido e da cotação, para não voltar quando gerar os pedidos de novo.", okTexto: "Tirar" }))) return;
    if (await gravar(() => tirarItemPedido(i.id))) router.refresh();
  }
  return (
    <li className="flex min-h-[60px] items-center gap-2.5 border-t border-borda px-5 py-2">
      <span className="min-w-0 flex-1">
        <span className="block text-[15px] font-semibold text-texto [overflow-wrap:anywhere]">{i.nome}</span>
        <span className="block text-[13.5px] text-texto-suave [overflow-wrap:anywhere]">{i.marca ? `${i.marca}, ` : ""}{i.preco != null ? `${moedaBR(i.preco)} / ${i.unidade}` : "sem preço"}{i.avulso ? ", colocado à mão" : ""}</span>
      </span>
      {fixo ? <span className="font-numero font-semibold text-texto">{qtdBR(i.qtd)} {i.unidade}</span> : (
        <>
          <input value={t} readOnly={espera} onChange={(e) => setT(e.target.value)} onBlur={() => void sair()} onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }} onFocus={(e) => e.target.select()} inputMode="decimal" aria-label={`Quantidade de ${i.nome}`} className="campo w-[76px] text-right font-numero font-semibold" />
          <span className="w-7 shrink-0 text-[13.5px] text-texto-suave">{i.unidade}</span>
          <BotaoAcao aoClicar={tirar} aria-label={`Tirar ${i.nome} do pedido`} className="btn-icone"><Icone nome="fechar" tamanho={16} /></BotaoAcao>
        </>
      )}
    </li>
  );
}

/** Lembrou de mais um produto deste fornecedor: busca no cadastro e entra no pedido, sem preço. */
function JanelaJuntar({ p, onFechar }: { p: PedidoTela; onFechar: () => void }) {
  const router = useRouter();
  const [q, setQ] = useState(""), [res, setRes] = useState<ProdutoParaPedido[] | null>(null), [erro, setErro] = useState(false);
  const [produto, setProduto] = useState<ProdutoParaPedido | null>(null), [qtd, setQtd] = useState("");
  useEffect(() => {
    if (produto) return;
    let vivo = true;
    const t = setTimeout(async () => {
      if (q.trim().length < 2) return setRes(null);
      const r = await buscarProdutosParaPedido(p.id, q).catch(() => null);
      if (vivo) { setErro(!r); setRes(r); }
    }, 250);
    return () => { vivo = false; clearTimeout(t); };
  }, [q, produto, p.id]);
  async function juntar() {
    const n = lerDinheiro(qtd);
    if (!produto || n === null || n <= 0) return avisar("Digite a quantidade (maior que zero).");
    if (await gravar(() => adicionarItemPedido(p.id, produto.id, n))) { onFechar(); router.refresh(); }
  }
  return (
    <QuadroJanela titulo="Colocar outro produto" sobre={p.fornecedor} onFechar={onFechar} rodape={<><button type="button" onClick={onFechar} className="btn-secundario max-sm:flex-1">Voltar</button><BotaoAcao aoClicar={juntar} disabled={!produto} className="btn-principal max-sm:flex-1">Colocar no pedido</BotaoAcao></>}>
      {produto ? (
        <>
          <p className="flex items-center gap-3 text-[15.5px] font-semibold text-texto"><span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{produto.nome}</span><button type="button" onClick={() => { setProduto(null); setQtd(""); }} className="btn-mini">Trocar</button></p>
          <Campo rotulo={`Quantidade (${produto.unidade})`} dica="Entra sem preço." className="mt-3"><input autoFocus value={qtd} onChange={(e) => setQtd(e.target.value)} inputMode="decimal" className="campo w-32 text-right font-numero font-semibold" /></Campo>
          {produto.naCotacao && <p className="mt-3 text-sm text-aviso-texto">Este produto já está na cotação. Veja se ele não vai sair também no pedido de outro fornecedor.</p>}
        </>
      ) : (
        <>
          <Campo rotulo="Produto"><input autoFocus type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar pelo nome" className="campo w-full" /></Campo>
          <ul className="mt-2">
            {(res ?? []).map((x) => (
              <li key={x.id} className="border-t border-borda first:border-t-0">
                <button type="button" disabled={x.noPedido} onClick={() => setProduto(x)} className="flex min-h-12 w-full items-center justify-between gap-3 rounded-controle px-2 text-left text-[15px] text-texto hover:bg-superficie-suave disabled:cursor-not-allowed disabled:opacity-60">
                  <span className="min-w-0 [overflow-wrap:anywhere]">{x.nome}</span><span className="shrink-0 text-[13.5px] text-texto-suave">{x.noPedido ? "já está no pedido" : x.unidade}</span>
                </button>
              </li>
            ))}
          </ul>
          {erro ? <p role="alert" className="mt-2 text-sm text-urgente-texto">Não deu para buscar. Confira a internet e tente de novo.</p> : res?.length === 0 && <p className="mt-2 text-sm text-texto-suave">Nenhum produto com esse nome. Se ele ainda não existe, cadastre em Produtos e volte aqui.</p>}
        </>
      )}
    </QuadroJanela>
  );
}
