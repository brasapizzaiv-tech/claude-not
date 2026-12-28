import Link from "next/link";
import { Icone } from "@/components/icone";

/** ‹ 21/11 a 20/12 › — sem endereço, a seta fica apagada (não há ciclo depois do de hoje). */
export function Periodo({ rotulo, anterior, proximo, nome }: { rotulo: string; anterior: string; proximo: string | null; nome: "mês" | "dia" }) {
  return (
    <div className="flex items-center gap-2">
      <Link href={anterior} aria-label={nome === "mês" ? "Mês anterior" : "Dia anterior"} className="btn-icone"><Icone nome="voltar" tamanho={18} /></Link>
      <span className="min-w-[128px] text-center font-numero text-[17px] font-semibold text-texto">{rotulo}</span>
      {proximo
        ? <Link href={proximo} aria-label={nome === "mês" ? "Próximo mês" : "Próximo dia"} className="btn-icone"><Icone nome="seguir" tamanho={18} /></Link>
        : <button type="button" disabled aria-label="Próximo mês" className="btn-icone"><Icone nome="seguir" tamanho={18} /></button>}
    </div>
  );
}
