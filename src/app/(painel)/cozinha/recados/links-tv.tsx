"use client";

// OS LINKS QUE ABREM AS TVs DO RODÍZIO (05/12/2026)
//
// A TV abre sem login, por um endereço com chave. O Rafael perguntou "onde eu
// acho o link da TV?" — é aqui: copiar e colar no navegador da TV. Só o dono vê.
import { useState } from "react";
import { Icone } from "@/components/icone";

export type LinkTv = { nome: string; paraQue: string; url: string };

export function LinksDasTvs({ links }: { links: LinkTv[] }) {
  const [copiado, setCopiado] = useState<string | null>(null);

  async function copiar(l: LinkTv) {
    try {
      await navigator.clipboard.writeText(l.url);
      setCopiado(l.nome);
      setTimeout(() => setCopiado(null), 3000);
    } catch {
      // Sem permissão de copiar: o campo fica ali pra selecionar e copiar na mão.
    }
  }

  return (
    <section className="cartao mb-4 p-5">
      <h2 className="rotulo">Links das TVs</h2>
      <p className="mb-4 mt-1 text-sm text-texto-suave">
        Cole o endereço no navegador da TV. Ele abre sem pedir senha — quem tiver o link entra, então mande só pra quem precisa.
      </p>
      <div className="grid gap-4 xl:grid-cols-2">
        {links.map((l) => (
          <div key={l.nome} className="rounded-cartao bg-superficie-suave p-4">
            <p className="font-semibold text-texto"><Icone nome="tv" tamanho={16} className="mr-1" /> {l.nome}</p>
            <p className="mb-3 mt-1 text-sm text-texto-suave">{l.paraQue}</p>
            <input
              readOnly
              aria-label={`Link da ${l.nome}`}
              value={l.url}
              onFocus={(e) => e.currentTarget.select()}
              className="campo mb-2 w-full text-sm"
            />
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => copiar(l)} className="btn-mini">
                <Icone nome="copiar" tamanho={14} /> {copiado === l.nome ? "Copiado" : "Copiar link"}
              </button>
              <a href={l.url} target="_blank" rel="noopener noreferrer" className="btn-mini">Abrir aqui</a>
              {l.url.includes("/tv/saida") && (
                <a href={`${l.url}&exemplo=1`} target="_blank" rel="noopener noreferrer" className="btn-mini">Ver com dados de exemplo</a>
              )}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
