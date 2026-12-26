"use client";

// "Últimos pedidos": o que a equipe lançou por último, com quem lançou.
import { useEffect, useState } from "react";
import { TelaCheia } from "@/components/janela";
import { pareceVersaoVelha, recarregarUmaVez } from "@/components/vigia-versao";
import { ultimosPedidosGarcom } from "./actions";

const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
type Pedidos = Extract<Awaited<ReturnType<typeof ultimosPedidosGarcom>>, { ok: true }>["pedidos"];

export function UltimosPedidos({ fechar }: { fechar: () => void }) {
  const [pedidos, setPedidos] = useState<Pedidos | null>(null);
  const [erro, setErro] = useState("");
  const [vez, setVez] = useState(0);
  useEffect(() => {
    let vivo = true;
    ultimosPedidosGarcom()
      .then((r) => { if (!vivo) return; if (r.ok) setPedidos(r.pedidos); else setErro(r.mensagem); })
      .catch((e) => { if (pareceVersaoVelha(e)) recarregarUmaVez(); if (vivo) setErro("Não deu para carregar. Confira a internet e tente de novo."); });
    return () => { vivo = false; };
  }, [vez]);

  return (
    <TelaCheia rotulo="Últimos pedidos" onFechar={fechar} className="area-segura z-[65] flex flex-col bg-painel-fundo text-texto">
      <div className="flex items-center gap-2.5 p-4 pb-3">
        <button type="button" aria-label="Fechar" onClick={fechar} className="btn-icone">‹</button>
        <h2 className="font-numero text-[22px] font-bold leading-tight">Últimos pedidos</h2>
      </div>
      <div className="flex-1 overflow-y-auto px-4 pb-4">
        {erro ? (
          <div className="cartao flex flex-col items-center gap-3 px-5 py-8 text-center">
            <p role="alert" className="text-sm text-texto-suave">{erro}</p>
            <button type="button" onClick={() => { setErro(""); setVez((v) => v + 1); }} className="btn-secundario">Tentar de novo</button>
          </div>
        ) : !pedidos ? (
          <p role="status" className="py-10 text-center text-sm text-texto-suave">Carregando…</p>
        ) : pedidos.length === 0 ? (
          <p className="py-10 text-center text-sm text-texto-suave">Nenhum pedido ainda.</p>
        ) : (
          <div className="space-y-2.5">
            {pedidos.map((g) => (
              <div key={g.chave} className="cartao p-4">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-[15px] font-semibold">{g.mesa}{g.numero ? ` · Comanda ${g.numero}` : ""}</span>
                  <span className="shrink-0 font-numero text-[15px] font-bold">{g.quando}</span>
                </div>
                {g.quem && <p className="text-[13px] text-texto-suave">{g.quem}</p>}
                <ul className="mt-2 space-y-1 text-[15px] leading-snug">
                  {g.itens.map((it, i) => (
                    <li key={i} className="flex justify-between gap-3">
                      <span className="min-w-0 flex-1 whitespace-pre-line">{Number.isInteger(it.qtd) ? `${it.qtd}× ` : ""}{it.desc}</span>
                      {it.preco > 0 && <span className="shrink-0 text-texto-suave">{brl(it.qtd * it.preco)}</span>}
                    </li>
                  ))}
                </ul>
                {g.total > 0 && <p className="mt-2 border-t border-borda pt-2 text-right font-numero text-[15px] font-bold">{brl(g.total)}</p>}
              </div>
            ))}
          </div>
        )}
      </div>
    </TelaCheia>
  );
}
