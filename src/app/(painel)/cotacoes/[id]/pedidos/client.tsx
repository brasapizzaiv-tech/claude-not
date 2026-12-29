"use client";

// Passo 4 da cotação: um pedido por fornecedor. A lista mostra o que falta mandar;
// o pedido tocado abre ao lado, com os itens. Enquanto não chegou, dá para mudar.
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { avisar } from "@/components/dialogo";
import { Icone } from "@/components/icone";
import { Mais, type ItemMais } from "@/components/mais";
import { useNomeEmpresa } from "@/components/nome-empresa";
import { Etiqueta, Filtro, Filtros } from "@/components/pecas";
import { textoDoPedido } from "@/lib/comparar-tela";
import { linkWhatsWeb } from "@/lib/conferencia-cobranca";
import { prazoCurto, type Etapas } from "@/lib/cotacoes-tela";
import { moedaBR } from "@/lib/format";
import { temWhatsApp } from "@/lib/fornecedores-tela";
import { desmarcarPedidoEnviado, marcarPedidoEnviado } from "../../actions";
import { gravar } from "@/components/gravar";
import { Cabecalho, type CotacaoTopo } from "../cabecalho";
import { excluirPedido, PedidoAberto } from "./pedido-aberto";

export type ItemPedido = { id: string; nome: string; unidade: string; /** Só quando a escolhida foi a de outra marca. */ marca: string | null; qtd: number; preco: number | null; /** Colocado à mão, fora da cotação. */ avulso: boolean };
export type PedidoTela = {
  id: string; fornecedor: string; whatsapp: string | null; entrega: string | null; enviadoEm: string | null; enviadoPor: string | null;
  /** Já chegou ou foi conferido: não muda mais por aqui. */
  chegou: boolean;
  itens: ItemPedido[];
};
export const totalDe = (p: PedidoTela) => p.itens.reduce((s, i) => s + (i.preco ?? 0) * i.qtd, 0);

type FiltroPedidos = "todos" | "enviar" | "enviados";
const GRADE = "grid items-center gap-x-3.5 gap-y-1.5 grid-cols-[minmax(0,1fr)_auto] @[820px]:grid-cols-[minmax(0,1.4fr)_56px_112px_164px_212px]";

export function PedidosClient({ cotacao, etapas, pedidos }: { cotacao: CotacaoTopo; etapas: Etapas; pedidos: PedidoTela[] }) {
  const router = useRouter(), { nome: empresa } = useNomeEmpresa();
  const [filtro, setFiltro] = useState<FiltroPedidos>("todos");
  const [aberto, setAberto] = useState<string | null>(null);
  const enviar = pedidos.filter((p) => !p.enviadoEm), enviados = pedidos.filter((p) => p.enviadoEm);
  const lista = filtro === "enviar" ? enviar : filtro === "enviados" ? enviados : pedidos, escolhido = pedidos.find((p) => p.id === aberto) ?? null;

  const texto = (p: PedidoTela) => textoDoPedido(empresa, p.fornecedor, p.itens);
  const zap = (p: PedidoTela) => linkWhatsWeb(p.whatsapp, texto(p));
  // Abrir o WhatsApp marca como enviado (migration 0334): o link abre na hora e a marca grava em seguida.
  const marcar = async (p: PedidoTela) => { if (await gravar(() => marcarPedidoEnviado(p.id))) router.refresh(); };
  const desmarcar = async (p: PedidoTela) => { if (await gravar(() => desmarcarPedidoEnviado(p.id))) router.refresh(); };
  const copiar = (p: PedidoTela) => navigator.clipboard.writeText(texto(p)).then(() => avisar("Pedido copiado.", "Se mandar por fora, toque em Já enviei nos três pontos."), () => avisar("Não deu para copiar.", texto(p)));
  const maisDe = (p: PedidoTela): ItemMais[] => [
    { nome: "Copiar o texto", icone: "copiar", fazer: () => void copiar(p) },
    ...(p.enviadoEm
      ? [{ nome: "Enviar de novo", icone: "zap" as const, fazer: () => { window.open(zap(p), "_blank", "noopener"); void marcar(p); } }, { nome: "Não enviei", icone: "desfazer" as const, dica: "Abriu o WhatsApp mas não mandou.", fazer: () => void desmarcar(p) }]
      : [{ nome: "Já enviei", icone: "ok" as const, dica: "Mandou por fora do sistema.", fazer: () => void marcar(p) }]),
    ...(p.chegou ? [] : [{ nome: "Excluir o pedido", icone: "lixeira" as const, perigo: true, fazer: () => void excluirPedido(p, () => { setAberto(null); router.refresh(); }) }]),
  ];

  return (
    <div className="pagina">
      <Cabecalho cotacao={cotacao} etapas={{ ...etapas, pedidos: pedidos.length }} passo={3}>
        <Link href={`/cotacoes/${cotacao.id}/comparar`} className={`${pedidos.length ? "btn-secundario" : "btn-principal"} max-sm:w-full`}>{pedidos.length ? "Voltar a comparar" : "Comparar preços"}</Link>
      </Cabecalho>
      {pedidos.length === 0 ? <p className="cartao p-10 text-center text-texto-suave">Nenhum pedido ainda. No passo Comparar, escolha os preços e toque em Gerar pedidos.</p> : (
        <>
          <Filtros rotulo="Quais pedidos" rola className="mb-3.5 max-w-full">
            <Filtro ativo={filtro === "todos"} contador={pedidos.length} aoClicar={() => setFiltro("todos")}>Todos</Filtro>
            <Filtro ativo={filtro === "enviar"} contador={enviar.length} urgente={enviar.length > 0} aoClicar={() => setFiltro("enviar")}>Falta enviar</Filtro>
            <Filtro ativo={filtro === "enviados"} contador={enviados.length} aoClicar={() => setFiltro("enviados")}>Enviados</Filtro>
          </Filtros>
          <div className="flex gap-4">
            <div className="@container cartao min-w-0 flex-1 self-start p-2">
              {lista.length === 0 && <p className="p-8 text-center text-texto-suave">{filtro === "enviar" ? "Todos os pedidos já foram enviados." : "Nenhum pedido enviado ainda."}</p>}
              {lista.length > 0 && <div aria-hidden className={`${GRADE} rotulo hidden px-3 pb-2 pt-2 @[820px]:grid`}><span>Fornecedor</span><span className="text-right">Itens</span><span className="text-right">Total</span><span>Situação</span><span /></div>}
              <ul>
                {lista.map((p) => {
                  const este = p.id === aberto, total = totalDe(p);
                  return (
                    <li key={p.id} className={`${GRADE} relative min-h-[60px] px-3 py-2.5 ${este ? "rounded-controle bg-destaque shadow-[inset_0_0_0_1.5px_var(--marca-primaria)]" : "border-t border-borda first:border-t-0 hover:bg-superficie-suave"}`}>
                      <span className="min-w-0">
                        <button type="button" aria-expanded={este} onClick={() => setAberto(este ? null : p.id)} className="block w-full text-left text-[15.5px] font-semibold text-texto [overflow-wrap:anywhere] after:absolute after:inset-0 after:rounded-controle after:content-['']">{p.fornecedor}</button>
                        <span className="block text-[13.5px] text-texto-suave">{[p.entrega && `Entrega ${p.entrega}`, !temWhatsApp(p) && "sem WhatsApp no cadastro"].filter(Boolean).join(", ")}</span>
                      </span>
                      <span className="text-right text-[15px] text-texto @max-[820px]:hidden">{p.itens.length}</span>
                      <span className="text-right"><b className="font-numero text-base font-semibold text-texto">{total > 0 ? moedaBR(total) : "Sem preço"}</b><span className="block text-[13.5px] text-texto-suave @[820px]:hidden">{p.itens.length === 1 ? "1 item" : `${p.itens.length} itens`}</span></span>
                      <span className="@max-[820px]:col-start-1"><Etiqueta tom={p.enviadoEm ? "ok" : "urgente"}>{p.enviadoEm ? `Enviado ${prazoCurto(p.enviadoEm)}` : "Falta enviar"}</Etiqueta></span>
                      <span className="relative flex justify-end gap-2 @max-[820px]:row-start-2 @max-[820px]:col-start-2">
                        {p.enviadoEm ? <button type="button" onClick={() => setAberto(este ? null : p.id)} aria-label={`Abrir o pedido de ${p.fornecedor}`} className="btn-mini flex-1">Abrir</button>
                          : <a href={zap(p)} target="_blank" rel="noopener noreferrer" onClick={() => void marcar(p)} aria-label={`Enviar o pedido de ${p.fornecedor}`} className="btn-grafite flex-1"><Icone nome="zap" tamanho={16} /> <span className="whitespace-nowrap @max-[820px]:hidden">Enviar pedido</span><span className="@[820px]:hidden">Enviar</span></a>}
                        <Mais sobre={p.fornecedor} itens={maisDe(p)} />
                      </span>
                    </li>
                  );
                })}
              </ul>
            </div>
            {escolhido && <PedidoAberto key={escolhido.id} p={escolhido} zap={zap(escolhido)} aoEnviar={() => void marcar(escolhido)} aoFechar={() => setAberto(null)} />}
          </div>
        </>
      )}
    </div>
  );
}
