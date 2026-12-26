"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { avisar, confirmar } from "@/components/dialogo";

// Quem sai da comanda sem mandar para a cozinha é avisado (escolha do Rafael,
// 24/12/2026). `n` = quantos itens ainda não foram.
export function useAvisoDeSaida(n: number, numero: number) {
  const router = useRouter();
  const falta = `${n} ${n === 1 ? "item ainda não foi" : "itens ainda não foram"} para a cozinha`;
  // O aviso de saída roda fora do desenho da tela: lê o estado mais novo daqui.
  const estado = useRef({ n, falta, liberado: false });
  useEffect(() => { estado.current = { n, falta, liberado: false }; }, [n, falta]);

  useEffect(() => {
    const caminho = location.pathname;
    // Fechar ou recarregar a aba: o navegador faz a pergunta dele.
    const aoFechar = (e: BeforeUnloadEvent) => { if (estado.current.n > 0 && !estado.current.liberado) e.preventDefault(); };
    // Link do sistema (menu, "Receber no caixa", "Salão"): pergunta antes de ir.
    const aoClicar = (e: MouseEvent) => {
      if (estado.current.n === 0 || e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!a || (a.target && a.target !== "_self") || a.origin !== location.origin || a.pathname === location.pathname) return;
      e.preventDefault();
      e.stopPropagation();
      void confirmar(`${estado.current.falta}. Sair assim mesmo?`, {
        detalhe: "Para mandar, volte e toque em \"Mandar para a cozinha\".",
        okTexto: "Sair sem mandar",
      }).then((sim) => {
        if (!sim) return;
        estado.current.liberado = true;
        router.push(a.pathname + a.search + a.hash);
      });
    };
    window.addEventListener("beforeunload", aoFechar);
    document.addEventListener("click", aoClicar, true);
    return () => {
      window.removeEventListener("beforeunload", aoFechar);
      document.removeEventListener("click", aoClicar, true);
      // Saiu por outro caminho (botão de voltar do navegador): avisa logo depois.
      const { n: ficou, falta: texto, liberado } = estado.current;
      setTimeout(() => {
        if (ficou > 0 && !liberado && location.pathname !== caminho) void avisar(`Comanda ${numero}: ${texto}.`, "Abra a comanda de novo e toque em \"Mandar para a cozinha\".");
      }, 0);
    };
  }, [router, numero]);

  /** A própria comanda deixou de existir (excluída): não tem mais o que mandar. */
  return () => { estado.current.liberado = true; };
}
