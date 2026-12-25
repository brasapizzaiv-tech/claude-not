"use client";

import { useState, useTransition } from "react";
import { emitirNotaTeste } from "./actions";

type Res = Awaited<ReturnType<typeof emitirNotaTeste>>;

export function TesteNota() {
  const [proc, start] = useTransition();
  const [res, setRes] = useState<Res | null>(null);

  function testar() {
    setRes(null);
    start(async () => {
      const r = await emitirNotaTeste();
      setRes(r);
    });
  }

  return (
    <section className="cartao p-4">
      <h2 className="mb-1 text-sm font-semibold text-texto">Testar emissão (só em homologação)</h2>
      <p className="mb-3 text-mini text-texto-fraco">
        Emite uma <b>NFC-e de teste</b> (sem valor fiscal) para conferir se o token, o
        certificado (no Focus) e o CSC estão certos. Salve a configuração antes. Em produção
        este botão não roda: o teste é uma venda real de R$ 1 no caixa.
      </p>
      <button
        type="button"
        onClick={testar}
        disabled={proc}
        className="btn-principal"
      >
        {proc ? "Emitindo..." : "Emitir nota de teste"}
      </button>

      {res && (
        <div
          className={`mt-3 rounded-cartao p-3 text-sm ${
            res.ok
              ? "bg-ok-fundo text-ok-texto"
              : "bg-urgente-fundo text-urgente-texto"
          }`}
        >
          {res.ok ? (
            <>
              <p className="font-semibold">✓ Autorizada! (status: {res.status})</p>
              {res.numero && <p>Número: {res.numero}</p>}
              {res.chave && <p className="break-all text-xs">Chave: {res.chave}</p>}
              {res.urlDanfe && (
                <a href={res.urlDanfe} target="_blank" rel="noopener noreferrer" className="btn-mini mt-1">
                  Abrir DANFE (PDF)
                </a>
              )}
            </>
          ) : (
            <>
              <p className="font-semibold">✗ Não autorizou {res.status ? `(${res.status})` : ""}</p>
              {res.mensagem && <p role="status" className="mt-1">{res.mensagem}</p>}
              {res.erros && <p role="alert" className="mt-1 break-all text-xs opacity-80">{res.erros}</p>}
              <p className="mt-1 text-xs opacity-70">HTTP {res.statusHttp}</p>
            </>
          )}
        </div>
      )}
    </section>
  );
}
