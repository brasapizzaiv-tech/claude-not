"use client";

import { BotaoAcao } from "@/components/enviar";
import { Icone } from "@/components/icone";
import { escolherCaixa } from "./qual-caixa";

/** Troca entre o caixa novo e o antigo, só neste computador. */
export function TrocarCaixa({ antigo, desligado = false }: { antigo: boolean; desligado?: boolean }) {
  return (
    <BotaoAcao aoClicar={() => escolherCaixa(!antigo)} disabled={desligado} className="btn-mini" title="Vale só neste computador">
      <Icone nome={antigo ? "brilho" : "desfazer"} tamanho={15} /> {antigo ? "Usar o caixa novo" : "Voltar ao caixa antigo"}
    </BotaoAcao>
  );
}
