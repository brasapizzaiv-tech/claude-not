"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { KernBase } from "./comum";
import { ABA_KERN } from "./entrada";

const ABAS = [["", "Pedidos"], ["/cardapio", "Cardápio"], ["/funcionarios", "Funcionários"], ["/relatorio", "Relatório"], ["/pesquisa", "Pesquisa"], ["/ajustes", "Ajustes"]] as const;

/** Título e abas de Delivery → Kern, iguais em todas as telas da área. */
export function CascaKern({ children }: { children: React.ReactNode }) {
  const aqui = usePathname() ?? "";
  return (
    <KernBase entrada="painel">
      <div className="pagina">
        <h1 className="titulo-pagina">Marmitas do Kern</h1>
        <nav aria-label="Marmitas do Kern" className="mb-5 mt-3 flex overflow-x-auto border-b border-borda-forte [scrollbar-width:none]">
          {ABAS.map(([rota, rotulo]) => {
            const href = `/delivery/kern${rota}`, on = aqui === href;
            return <Link key={href} href={href} aria-current={on ? "page" : undefined} className={`${ABA_KERN} ${on ? "border-primaria text-texto" : "border-transparent text-texto-suave"}`}>{rotulo}</Link>;
          })}
        </nav>
        {children}
      </div>
    </KernBase>
  );
}
