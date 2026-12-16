import Link from "next/link";
import { Icone } from "@/components/icone";

/** Um pedido anterior do mesmo cliente, com o que ele pediu. */
export type PedidoAnterior = {
  id: string;
  numero: number | null;
  criado_em: string;
  status: string;
  tipo: string;
  taxaEntrega: number;
  desconto: number;
  itens: { descricao: string; qtd: number; preco: number }[];
};

const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const SITUACAO: Record<string, string> = {
  pendente: "Pendente", aceito: "Aceito", em_preparo: "Em preparo", pronto: "Pronto", saiu: "Saiu", entregue: "Entregue", cancelado: "Cancelado",
};

// "Últimos pedidos do cliente": tocar na linha abre o que veio naquele dia, sem sair do pedido de agora.
export function HistoricoCliente({ pedidos, total }: { pedidos: PedidoAnterior[]; total: number }) {
  if (pedidos.length === 0) return null;
  return (
    <div className="cartao p-5">
      <h2 className="mb-1 flex items-center gap-1.5 font-bold"><Icone nome="relogio" tamanho={15} /> Últimos pedidos do cliente</h2>
      <p className="mb-2 text-xs text-texto-fraco">
        Toque no pedido para ver o que veio.{total > pedidos.length ? ` Aqui ficam os ${pedidos.length} mais recentes de ${total}.` : ""}
      </p>
      <div className="divide-y divide-borda">
        {pedidos.map((h) => {
          const subtotal = h.itens.reduce((s, i) => s + i.preco * i.qtd, 0);
          const valor = Math.max(0, Math.round((subtotal + h.taxaEntrega - h.desconto) * 100) / 100);
          return (
            <details key={h.id} className="group">
              <summary className="flex min-h-11 cursor-pointer list-none flex-wrap items-center gap-x-3 gap-y-0.5 py-2 text-sm [&::-webkit-details-marker]:hidden">
                <span className="inline-flex shrink-0 transition-transform group-open:rotate-90"><Icone nome="seguir" tamanho={15} /></span>
                <span className="font-semibold">#{h.numero ?? "—"} · {new Date(h.criado_em).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })}</span>
                <span className="text-texto-suave">{h.tipo === "retirada" ? "Retirada" : "Entrega"} · {SITUACAO[h.status] ?? h.status}</span>
                {h.itens.length > 0 && <span className="ml-auto font-numero">{brl(valor)}</span>}
              </summary>
              <div className="mb-3 rounded-controle bg-superficie-suave p-3 text-sm">
                {h.itens.length === 0 ? (
                  <p className="text-texto-suave">Este pedido não tem itens guardados.</p>
                ) : (
                  <div className="space-y-1.5">
                    {h.itens.map((i, n) => (
                      <div key={n} className="flex justify-between gap-2">
                        <span className="min-w-0 whitespace-pre-line break-words"><b>{i.qtd.toLocaleString("pt-BR")}x</b> {i.descricao}</span>
                        <span className="shrink-0">{brl(i.preco * i.qtd)}</span>
                      </div>
                    ))}
                    {h.taxaEntrega > 0 && <div className="flex justify-between text-texto-suave"><span>Taxa de entrega</span><span>{brl(h.taxaEntrega)}</span></div>}
                    {h.desconto > 0 && <div className="flex justify-between text-texto-suave"><span>Desconto</span><span>− {brl(h.desconto)}</span></div>}
                  </div>
                )}
                <Link href={`/delivery/${h.id}`} className="btn-mini mt-3">Abrir este pedido</Link>
              </div>
            </details>
          );
        })}
      </div>
    </div>
  );
}
