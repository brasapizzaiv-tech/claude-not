"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { avisar } from "@/components/dialogo";
import { BotaoAcao } from "@/components/enviar";
import { Etiqueta } from "@/components/pecas";
import { perguntarPedido } from "../itens-que-faltam";
import { manifestarEBaixar } from "../sefaz-actions";

/** A nota veio só com o valor: pedir os itens (Ciência da Operação) e baixar. */
export function PedirItens({ notaId, pedidos }: { notaId: string; pedidos: boolean }) {
  const router = useRouter();
  const [diag, setDiag] = useState<string | null>(null);

  async function pedir() {
    if (!(await perguntarPedido(1))) return;
    const r = await manifestarEBaixar(notaId).catch(() => null);
    router.refresh();
    if (!r) return avisar("A resposta não chegou.", "Confira a internet. O pedido pode ter ido: olhe de novo em alguns minutos.");
    setDiag(r.erro || r.completa ? null : (r.diag ?? null));
    if (r.erro) return avisar("A SEFAZ não aceitou o pedido.", r.erro);
    return avisar(r.completa ? "Os itens chegaram." : "Itens pedidos.", r.completa ? undefined : "A SEFAZ libera com um pequeno atraso: eles entram sozinhos, sem pedir de novo. Se precisar, dá para lançar já pelo valor total.");
  }

  return (
    <section aria-labelledby="titulo-itens" className="cartao px-5 py-4">
      <div className="flex flex-wrap items-center justify-between gap-3"><h2 id="titulo-itens" className="font-numero text-lg font-bold text-texto">Itens da nota</h2>{pedidos ? <Etiqueta tom="info">Itens a caminho</Etiqueta> : <Etiqueta>Sem itens</Etiqueta>}</div>
      <p className="mt-1 max-w-[60ch] text-[15px] text-texto-suave">{pedidos ? "Os itens já foram pedidos à SEFAZ e entram sozinhos. Se estiver demorando, peça de novo." : "Esta nota veio só com o valor. Peça os itens à SEFAZ para conferir e ligar nos produtos."} Também dá para lançar pelo valor total: aí ela entra em “Compras”.</p>
      <BotaoAcao aoClicar={pedir} className="btn-grafite mt-3">{pedidos ? "Pedir de novo" : "Pedir os itens"}</BotaoAcao>
      {diag && (
        <details className="mt-3">
          <summary className="btn-mini w-fit cursor-pointer">Detalhe técnico</summary>
          <pre className="mt-2 max-h-40 overflow-auto whitespace-pre-wrap break-all rounded-controle bg-superficie-suave p-2 text-mini text-texto">{diag}</pre>
        </details>
      )}
    </section>
  );
}
