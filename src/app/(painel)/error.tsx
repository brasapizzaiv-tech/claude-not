"use client";

import Link from "next/link";
import { Icone } from "@/components/icone";
import { useTentarDeNovo } from "@/components/tentar-de-novo";

// Erro numa tela do painel: o menu continua no lugar. Uma leitura que falha cai
// aqui, em vez de mostrar "mesa livre" ou uma soma pela metade (27/12/2026).
export default function ErroDoPainel({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  useTentarDeNovo(error, retry);
  return (
    <div className="pagina">
      <div role="alert" className="cartao flex max-w-xl flex-col items-start gap-4 p-6">
        <Icone nome="alerta" tamanho={36} className="text-aviso-texto" />
        <div>
          <h1 className="titulo-pagina">Não consegui abrir esta tela</h1>
          <p className="mt-2 text-texto-suave">
            Pode ser a internet. O que já foi salvo continua salvo. O sistema tenta de novo sozinho em alguns segundos.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => window.location.reload()} className="btn-principal">Tentar de novo</button>
          <Link href="/dashboard" className="btn-secundario">Ir para o Início</Link>
        </div>
        {error?.digest && <p className="text-mini text-texto-fraco">código {error.digest}</p>}
      </div>
    </div>
  );
}
