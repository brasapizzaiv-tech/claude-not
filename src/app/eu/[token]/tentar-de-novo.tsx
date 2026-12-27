"use client";

import { useState } from "react";

// Aviso de leitura que falhou, com o botão que abre a tela de novo.
export function TentarDeNovo({ className = "", children }: { className?: string; children: React.ReactNode }) {
  const [indo, setIndo] = useState(false);
  return (
    <div role="alert" className={`flex flex-wrap items-center justify-between gap-3 rounded-cartao bg-aviso-fundo p-4 ${className}`}>
      <p className="min-w-0 flex-1 basis-48 text-sm font-medium text-aviso-texto">{children}</p>
      <button type="button" disabled={indo} onClick={() => { setIndo(true); window.location.reload(); }} className="btn-mini shrink-0 bg-painel-cartao">
        {indo ? "Abrindo…" : "Tentar de novo"}
      </button>
    </div>
  );
}
