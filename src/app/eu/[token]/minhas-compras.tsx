"use client";

import { useState } from "react";
import { QuadroJanela } from "@/components/janela";
import { moedaBR } from "@/lib/format";

export type MinhaCompra = { item: string; valor: number; data: string; status: string; data_pagamento: string | null; obs_pagamento: string | null };
const fData = (s: string) => `${s.slice(8, 10)}/${s.slice(5, 7)}`;

// Compras internas da pessoa (só leitura): o botão mostra quanto falta pagar, a
// janela mostra a lista.
export function MinhasCompras({ compras, aberto, className, children }: { compras: MinhaCompra[]; aberto: number; className: string; children: React.ReactNode }) {
  const [ver, setVer] = useState(false);
  return (
    // A caixa em volta: sem ela a janela aberta contaria como mais um botão da grade.
    <div className="grid">
      <button type="button" onClick={() => setVer(true)} className={className}>{children}</button>
      {ver && (
        <QuadroJanela titulo="Minhas compras" sobre={aberto > 0 ? `Em aberto: ${moedaBR(aberto)}` : "Tudo pago"} onFechar={() => setVer(false)} fundoFecha>
          <ul className="divide-y divide-borda">
            {compras.map((r, i) => (
              <li key={i} className="flex items-start justify-between gap-3 py-2.5 text-sm">
                <span className="min-w-0">
                  <span className="block font-medium text-texto">{r.item}</span>
                  <span className="block text-xs text-texto-fraco">
                    {fData(r.data)}
                    {r.status === "pago" && r.data_pagamento ? ` · pago em ${fData(r.data_pagamento)}` : ""}
                    {r.status === "pago" && r.obs_pagamento ? ` · ${r.obs_pagamento}` : ""}
                  </span>
                </span>
                <span className="shrink-0 text-right">
                  <span className="block font-numero font-bold text-texto">{moedaBR(Number(r.valor))}</span>
                  <span className={`text-xs font-semibold ${r.status === "pago" ? "text-ok-texto" : "text-aviso-texto"}`}>{r.status === "pago" ? "pago" : "em aberto"}</span>
                </span>
              </li>
            ))}
          </ul>
        </QuadroJanela>
      )}
    </div>
  );
}
