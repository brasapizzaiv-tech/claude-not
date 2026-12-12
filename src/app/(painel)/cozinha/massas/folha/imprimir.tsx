"use client";

import { Icone } from "@/components/icone";

export function ImprimirFolha() {
  return (
    <button type="button" onClick={() => window.print()} className="btn-principal">
      <Icone nome="imprimir" tamanho={16} /> Imprimir
    </button>
  );
}
