"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { definirNfceAuto } from "@/app/(painel)/salao/fiscal-actions";

// Interruptor "NFC-e automática": com ele ligado, venda paga em Pix ou cartão
// emite a nota sozinha (caixa e PDV). Dinheiro continua manual.
export function NfceAutoToggle({ ligado, producao, compacto, rotulo }: { ligado: boolean; producao: boolean; compacto?: boolean; /** Nome curto (caixa novo): a chave já diz ligada ou desligada. */ rotulo?: string }) {
  const router = useRouter();
  const [pend, start] = useTransition();
  function alternar() {
    start(async () => {
      await definirNfceAuto(!ligado);
      router.refresh();
    });
  }
  return (
    <button
      type="button"
      role="switch"
      aria-checked={ligado}
      onClick={alternar}
      disabled={pend}
      title={producao ? "Pix e cartão emitem a NFC-e sozinhos. Clique pra ligar/desligar." : "Só funciona com o fiscal em produção."}
      className={`flex min-h-11 items-center gap-2 rounded-controle border px-3 py-2 text-sm disabled:opacity-60 ${
        ligado && producao
          ? "border-ok-texto/40 bg-ok-fundo text-ok-texto"
          : "border-borda-forte text-texto-fraco"
      }`}
    >
      <span className={`inline-block h-4 w-7 rounded-full p-0.5 transition ${ligado ? "bg-ok-texto" : "bg-texto-fraco"}`}>
        <span className={`block h-3 w-3 rounded-full bg-painel-cartao transition ${ligado ? "translate-x-3" : ""}`} />
      </span>
      {rotulo ?? (compacto ? "Nota auto" : `NFC-e automática (Pix/cartão): ${ligado ? "ligada" : "desligada"}`)}
      {!producao && !compacto && <span className="text-mini text-aviso-texto">só em produção</span>}
    </button>
  );
}

// Forma de pagamento que dispara a nota automática.
export function formaEmiteAuto(forma: string) {
  const f = (forma || "").toLowerCase();
  return f.includes("pix") || f.includes("cart") || f.includes("débito") || f.includes("debito") || f.includes("crédito") || f.includes("credito") || f.includes("vale");
}
