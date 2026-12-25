"use client";

import { BotaoAcao } from "@/components/enviar";
import { Icone } from "@/components/icone";
import { escolherCaixa } from "./qual-caixa";

/** Troca entre o caixa novo e o antigo, só neste computador. */
export function TrocarCaixa({ antigo }: { antigo: boolean }) {
  return (
    <BotaoAcao aoClicar={() => escolherCaixa(!antigo)} className="btn-mini !min-h-[46px]" title={antigo ? "Vale só neste computador" : "Volta para a tela antiga, só neste computador"}>
      <Icone nome={antigo ? "brilho" : "desfazer"} tamanho={15} /> {antigo ? "Usar o caixa novo" : "Caixa antigo"}
    </BotaoAcao>
  );
}
