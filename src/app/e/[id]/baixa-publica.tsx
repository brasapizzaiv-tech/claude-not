"use client";

import { useState } from "react";
import { createClient } from "@/lib/supabase/client";

export function BaixaPublica({
  id,
  statusInicial,
}: {
  id: string;
  statusInicial: string;
}) {
  const [status, setStatus] = useState(statusInicial);
  const [carregando, setCarregando] = useState<"usada" | "descartada" | null>(
    null,
  );

  async function baixar(novo: "usada" | "descartada") {
    setCarregando(novo);
    const supabase = createClient();
    const { data } = await supabase.rpc("etiqueta_baixa_scan", {
      p_id: id,
      p_status: novo,
    });
    const res = data as { ok?: boolean; status?: string } | null;
    if (res?.ok) setStatus(res.status ?? novo);
    setCarregando(null);
  }

  if (status !== "ativa") {
    return (
      <div className="mt-4 rounded-controle bg-superficie-suave p-3 text-center text-sm font-semibold text-texto-suave">
        {status === "usada" ? "✓ Baixa registrada (usada)" : "Descartada"}
      </div>
    );
  }

  return (
    <div className="mt-4 flex gap-2">
      <button
        onClick={() => baixar("usada")}
        disabled={!!carregando}
        className="btn-principal flex-1"
      >
        {carregando === "usada" ? "..." : "Dar baixa"}
      </button>
      <button
        onClick={() => baixar("descartada")}
        disabled={!!carregando}
        className="rounded-controle border border-borda-forte px-4 py-3 text-sm font-medium text-texto-fraco hover:text-urgente-texto disabled:opacity-60"
      >
        {carregando === "descartada" ? "..." : "Descartar"}
      </button>
    </div>
  );
}
