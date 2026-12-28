"use client";

// O painel de edição ao lado da lista (Etapa 7, dez/2026; vale para os cadastros a
// partir da Etapa 8). No computador fica à direita e acompanha a rolagem; em tela
// menor vira uma gaveta por cima. Dentro: título, conteúdo que rola e, no pé, os
// botões. Use com `flex gap-4` em volta e a lista em `min-w-0 flex-1`.
import { useEffect, useRef, useSyncExternalStore } from "react";
import { TelaCheia } from "@/components/janela";

const LARGA = "(min-width: 1200px)";
const assinar = (f: () => void) => { const m = window.matchMedia(LARGA); m.addEventListener("change", f); return () => m.removeEventListener("change", f); };

/** Agora o painel está ao lado (e não por cima)? Para o que roda fora do desenho da tela. */
export const painelCabeAoLado = () => window.matchMedia(LARGA).matches;

export function PainelAoLado({ rotuladoPor, aoFechar, solto = false, esquerda = false, children }: {
  /** id do título visível. */
  rotuladoPor: string;
  aoFechar: () => void;
  /** Numa coluna com outras coisas embaixo: altura do conteúdo, e quem acompanha a rolagem é a coluna. */
  solto?: boolean;
  /** O painel vem antes da lista (Folgas): o botão de Ajuda fica onde sempre esteve. */
  esquerda?: boolean;
  children: React.ReactNode;
}) {
  const larga = useSyncExternalStore(assinar, painelCabeAoLado, () => true);
  const lateral = useRef<HTMLElement>(null);

  // Ao lado da lista: vai de onde está até o pé da janela, para o botão de gravar
  // estar sempre à vista (no alto da página sobra menos altura).
  useEffect(() => {
    if (!larga || solto) return;
    const mede = () => {
      const e = lateral.current;
      if (e) e.style.maxHeight = `${Math.max(320, window.innerHeight - Math.max(16, e.parentElement!.getBoundingClientRect().top) - 16)}px`;
    };
    mede();
    window.addEventListener("scroll", mede, { passive: true });
    window.addEventListener("resize", mede);
    return () => { window.removeEventListener("scroll", mede); window.removeEventListener("resize", mede); };
  }, [larga, solto]);

  if (larga)
    return (
      <aside ref={lateral} aria-labelledby={rotuladoPor} className={`painel-ao-lado ${esquerda ? "painel-a-esquerda" : ""} cartao flex shrink-0 flex-col overflow-hidden ${solto ? "w-full" : "sticky top-4 w-[392px] self-start"}`}>
        {children}
      </aside>
    );
  return (
    <TelaCheia onFechar={aoFechar} rotuladaPor={rotuladoPor} className="z-50 flex justify-end bg-black/50">
      <div className="area-segura flex h-full w-full flex-col bg-painel-cartao sm:max-w-[440px]">{children}</div>
    </TelaCheia>
  );
}
