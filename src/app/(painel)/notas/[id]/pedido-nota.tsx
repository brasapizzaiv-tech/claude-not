"use client";

// O pedido desta nota: o ligado, com o que veio a mais ou a menos, ou os pedidos
// do fornecedor para escolher.
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { confirmar } from "@/components/dialogo";
import { BotaoAcao } from "@/components/enviar";
import { gravar } from "@/components/gravar";
import { Etiqueta } from "@/components/pecas";
import { dataBR, moedaBR } from "@/lib/format";
import { vincularPedido } from "../actions";

export type PedidoDaNota = { id: string; data: string; total: number };

/** "A nota veio R$ 15,00 acima." */
function Diferenca({ nota, pedido }: { nota: number; pedido: number }) {
  const dif = Math.round((nota - pedido) * 100) / 100;
  if (pedido <= 0) return <span className="text-texto-suave">Pedido sem preço para comparar.</span>;
  if (Math.abs(dif) < 0.01) return <span className="text-ok-texto">Bate com a nota.</span>;
  return <span className={dif > 0 ? "text-urgente-texto" : "text-texto-suave"}>A nota veio {moedaBR(Math.abs(dif))} {dif > 0 ? "acima" : "abaixo"}.</span>;
}

export function PedidoDaNotaCartao({ notaId, valorNota, pedidos, ligadoId, temFornecedor, abreConferencia }: {
  notaId: string;
  valorNota: number;
  pedidos: PedidoDaNota[];
  ligadoId: string | null;
  temFornecedor: boolean;
  abreConferencia: boolean;
}) {
  const router = useRouter();
  const [todos, setTodos] = useState(false);
  const ligado = pedidos.find((p) => p.id === ligadoId) ?? null;
  // O que bate mais perto do valor da nota vem primeiro nos três da lista curta.
  const perto = [...pedidos].sort((a, b) => Math.abs(a.total - valorNota) - Math.abs(b.total - valorNota));
  const lista = todos ? pedidos : perto.slice(0, 3);
  const mudar = async (id: string | null) => { if (await gravar(() => vincularPedido(notaId, id))) router.refresh(); };

  return (
    <section aria-labelledby="titulo-pedido" className="cartao px-5 py-4">
      <div className="flex items-center justify-between gap-3"><h2 id="titulo-pedido" className="font-numero text-lg font-bold text-texto">Pedido</h2>{ligadoId && <Etiqueta tom="ok">Ligado</Etiqueta>}</div>
      {ligadoId ? (
        <>
          <p className="mt-1 text-[15px] text-texto">{ligado ? <>Pedido de {dataBR(ligado.data)}, {moedaBR(ligado.total)}.<br /><Diferenca nota={valorNota} pedido={ligado.total} /></> : "Ligada a um pedido."}</p>
          <p className="mt-1 text-[13.5px] text-texto-suave">A conta provisória do pedido saiu: vale a desta nota.</p>
          <div className="mt-3 flex flex-wrap gap-2">
            {abreConferencia && <Link href={`/conferencia/${ligadoId}`} className="btn-mini">Abrir a conferência</Link>}
            <BotaoAcao className="btn-mini" aoClicar={async () => { if (await confirmar("Desligar esta nota do pedido?", { detalhe: "Os pedidos deste fornecedor voltam a aparecer aqui, para ligar no certo.", okTexto: "Desligar" })) await mudar(null); }}>Desligar</BotaoAcao>
          </div>
        </>
      ) : pedidos.length === 0 ? (
        <p className="mt-1 text-[15px] text-texto-suave">{temFornecedor ? "Nenhum pedido deste fornecedor para ligar." : "Escolha o fornecedor primeiro, para ver os pedidos dele."}</p>
      ) : (
        <>
          <p className="mt-1 text-[15px] text-texto-suave">De qual pedido é esta nota?</p>
          <ul className="mt-1">
            {lista.map((p) => (
              <li key={p.id} className="flex items-center gap-3 border-t border-borda py-2.5 first:border-t-0">
                <span className="min-w-0 flex-1 text-[14.5px] text-texto"><span className="block font-semibold">{dataBR(p.data)}, {moedaBR(p.total)}</span><Diferenca nota={valorNota} pedido={p.total} /></span>
                <BotaoAcao aria-label={`Ligar no pedido de ${dataBR(p.data)}`} aoClicar={() => mudar(p.id)} className="btn-mini">Ligar</BotaoAcao>
              </li>
            ))}
          </ul>
          {pedidos.length > 3 && <button type="button" onClick={() => setTodos((v) => !v)} className="btn-mini mt-1">{todos ? "Só os mais parecidos" : `Ver os ${pedidos.length} pedidos`}</button>}
        </>
      )}
    </section>
  );
}
