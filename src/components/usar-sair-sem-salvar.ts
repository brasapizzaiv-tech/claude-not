"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { avisar, confirmar } from "@/components/dialogo";

/** Tem coisa digitada e não gravada: pergunta antes de sair pelo menu, fechar ou
 *  recarregar a aba. (Trocar de item dentro da tela é com quem usa.)
 *  `trocaZera`: a tela recomeça quando o endereço muda depois do "?" (outro mês,
 *  outro filtro), então esses links também perguntam. */
export function useSairSemSalvar(sujo: boolean, nome: string, { trocaZera = false }: { trocaZera?: boolean } = {}) {
  const router = useRouter();
  const estado = useRef({ sujo, nome, liberado: false });
  useEffect(() => { estado.current = { sujo, nome, liberado: false }; }, [sujo, nome]);

  useEffect(() => {
    const caminho = location.pathname;
    const pende = () => estado.current.sujo && !estado.current.liberado;
    const aoFechar = (e: BeforeUnloadEvent) => { if (pende()) e.preventDefault(); };
    const aoClicar = (e: MouseEvent) => {
      if (!pende() || e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!a || (a.target && a.target !== "_self") || a.origin !== location.origin || a.hasAttribute("download")) return;
      if (a.pathname === location.pathname && (!trocaZera || a.search === location.search)) return;
      e.preventDefault();
      e.stopPropagation();
      void confirmar("Sair sem salvar?", { detalhe: `O que você mudou em ${estado.current.nome} se perde.`, okTexto: "Sair sem salvar" }).then((sim) => {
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
      const { sujo: ficou, nome: qual, liberado } = estado.current;
      setTimeout(() => {
        if (ficou && !liberado && (trocaZera || location.pathname !== caminho)) void avisar("Você saiu sem salvar.", `As mudanças em ${qual} não foram gravadas.`);
      }, 0);
    };
  }, [router, trocaZera]);
}
