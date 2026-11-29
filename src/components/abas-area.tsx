"use client";
// Fileira de abas no topo de uma área do painel (Etapa 3 do plano dos menus).
// Mesmo formato dos filtros em pílula: ativa em grafite, as outras brancas com
// sombra. No celular a fileira rola pro lado; a aba ativa entra na tela sozinha.
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { abaAtual, SEM_ABAS, type ConjuntoAbas } from "@/lib/abas-areas";

export function AbasArea({ conjuntos }: { conjuntos: ConjuntoAbas[] }) {
  const pathname = usePathname() ?? "";
  const atual = abaAtual(conjuntos, pathname);
  const ativa = useRef<HTMLAnchorElement | null>(null);
  useEffect(() => {
    ativa.current?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [pathname]);
  // Uma aba só (a pessoa só pode ver esta tela da área): não precisa de fileira.
  if (!atual || atual.conjunto.abas.length < 2 || SEM_ABAS.some((r) => r.test(pathname))) return null;
  return (
    <nav aria-label={atual.conjunto.nome} className="abas-area">
      <div className="flex gap-2 overflow-x-auto pb-1 [scrollbar-width:thin]">
        {atual.conjunto.abas.map((a) => {
          const eh = a.href === atual.aba.href;
          return (
            <Link
              key={a.href}
              href={a.href}
              ref={eh ? ativa : undefined}
              aria-current={eh ? "page" : undefined}
              className={`filtro shrink-0 whitespace-nowrap ${eh ? "filtro-ativo" : ""}`}
            >
              {a.rotulo}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
