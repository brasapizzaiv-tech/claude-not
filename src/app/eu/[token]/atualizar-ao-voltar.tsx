"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

// O app fica aberto no celular de um dia pro outro. Ao voltar pra ele depois de
// um tempo, lê tudo de novo: senão "Para fazer agora" mostraria as tarefas de ontem.
const PARADO_MS = 60_000;

export function AtualizarAoVoltar() {
  const router = useRouter();
  useEffect(() => {
    let saiu = 0;
    const mudou = () => {
      if (document.visibilityState === "hidden") saiu = Date.now();
      else if (saiu && Date.now() - saiu > PARADO_MS) { saiu = 0; router.refresh(); }
    };
    document.addEventListener("visibilitychange", mudou);
    return () => document.removeEventListener("visibilitychange", mudou);
  }, [router]);
  return null;
}
