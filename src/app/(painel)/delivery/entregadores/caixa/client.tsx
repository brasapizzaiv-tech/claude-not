"use client";

// Caixa dos motoboys (dez/2026): escolhe quem voltou da rua, confere e fecha.
import { useState } from "react";
import { Cartao, Explicacao } from "@/components/painel-pecas";
import { Botao, Filtro, Filtros } from "@/components/pecas";
import { FechamentoMotoboy, type PedidoDoBoy } from "./fechamento";

export type Fechado = { id: string; nome: string; quando: string; valores: string; obs: string | null; resultado: string; bateu: boolean };
type Boy = { id: string; nome: string; troco: number; pedidos: PedidoDoBoy[] };

export function CaixaMotoboys({ boys, formas, fechados }: { boys: Boy[]; formas: { nome: string; dinheiro: boolean }[]; fechados: Fechado[] }) {
  const [quem, setQuem] = useState<string | null>(null);
  const atual = boys.find((b) => b.id === quem)?.id ?? boys[0]?.id;
  const hoje = fechados.length > 0 && (
    <Cartao titulo="Fechados hoje">
      <ul>
        {fechados.map((f) => (
          <li key={f.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-borda px-5 py-3">
            <div className="min-w-0 flex-1 basis-52"><p className="text-[15.5px] font-semibold text-texto">{f.nome}</p><p className="text-[13.5px] text-texto-suave">{f.quando}</p><p className="text-[13.5px] text-texto-suave">{f.valores}</p>{f.obs && <p className="text-[13.5px] text-texto [overflow-wrap:anywhere]">{f.obs}</p>}</div>
            <b className={`text-[14.5px] ${f.bateu ? "text-ok-texto" : "text-urgente-texto"}`}>{f.resultado}</b>
          </li>
        ))}
      </ul>
    </Cartao>
  );
  return (
    <div className="pagina">
      <div className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-3">
        <div className="mr-auto min-w-0"><h1 className="titulo-pagina">Caixa dos motoboys</h1><p className="mt-0.5 text-[15px] text-texto-suave">O caixa do salão só fecha depois que todos os motoboys fecharem.</p></div>
        <Explicacao botao="Como funciona" className="btn-mini">
          <p>No fim do turno ele devolve as maquininhas e o dinheiro: o troco que levou mais as teles pagas em dinheiro.</p>
          <p>Confira o dinheiro e os comprovantes. Se ele marcou errado como um pedido foi pago, troque aqui. Ao fechar, cada pedido entra no caixa.</p>
          <p>O Pix pago no app já sai pago e não aparece aqui.</p>
        </Explicacao>
        <Botao tipo="mini" href="/delivery/entregadores/acerto">Ver o acerto</Botao>
      </div>
      {boys.length === 0 ? <div className="grid gap-4"><p className="cartao p-10 text-center text-texto-suave">Nenhum pedido com motoboy esperando conferência.</p>{hoje}</div> : (
        <>
          <Filtros rotulo="Qual motoboy" rola className="mb-3.5">{boys.map((b) => <Filtro key={b.id} ativo={b.id === atual} contador={b.pedidos.length} aoClicar={() => setQuem(b.id)}>{b.nome}</Filtro>)}</Filtros>
          {/* Todos ficam montados: trocar de motoboy não perde o que já foi contado. */}
          {boys.map((b) => (
            <div key={b.id} hidden={b.id !== atual}>
              <FechamentoMotoboy key={b.pedidos.map((p) => p.id).join()} boy={b} formas={formas} pedidos={b.pedidos}>{b.id === atual && hoje}</FechamentoMotoboy>
            </div>
          ))}
        </>
      )}
    </div>
  );
}
