import Link from "next/link";
import { Icone } from "@/components/icone";
import { fraseDoPasso, fraseDoPrazo, PASSOS, type Etapas } from "@/lib/cotacoes-tela";

export type CotacaoTopo = { id: string; nome: string; fechada: boolean; ate: string | null };

/** O alto das quatro telas da cotação: voltar, nome, prazo, botões e os passos. */
export function Cabecalho({ cotacao, etapas, passo, faltaEscolher, children }: {
  cotacao: CotacaoTopo;
  etapas: Etapas;
  /** 0 Itens, 1 Fornecedores, 2 Comparar, 3 Pedidos. */
  passo: number;
  /** Só a tela Comparar sabe quantos faltam escolher. */
  faltaEscolher?: number;
  /** Os botões desta tela. O principal por último. */
  children?: React.ReactNode;
}) {
  const feito = [etapas.itens > 0, etapas.convidados > 0 && etapas.responderam === etapas.convidados, etapas.gerada, etapas.gerada];
  return (
    <>
      <Link href="/cotacoes" className="btn-mini mb-3"><Icone nome="voltar" tamanho={16} /> Cotações</Link>
      <div className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-3">
        <div className="mr-auto min-w-0">
          <h1 className="titulo-pagina [overflow-wrap:anywhere]">{cotacao.nome}</h1>
          <p className="mt-0.5 flex items-center gap-1.5 text-[15px] text-texto-suave"><Icone nome="relogio" tamanho={16} className="shrink-0" /> {fraseDoPrazo(cotacao)}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2 max-sm:w-full">{children}</div>
      </div>
      <nav aria-label="Passos da cotação" className="mb-4 grid grid-cols-2 gap-2 lg:grid-cols-4">
        {PASSOS.map(([nome, caminho], i) => {
          const este = i === passo;
          return (
            <Link key={nome} href={`/cotacoes/${cotacao.id}${caminho}`} aria-current={este ? "step" : undefined}
              className={`flex min-h-[52px] min-w-0 items-center gap-2.5 rounded-controle py-1.5 pl-2 pr-3 ${este ? "bg-destaque shadow-[inset_0_0_0_1.5px_var(--marca-primaria)]" : "cartao !rounded-controle hover:bg-superficie-suave"}`}>
              <span className={`grid size-[34px] shrink-0 place-items-center rounded-full font-numero font-bold ${este ? "bg-primaria text-marca-sobre-primaria" : feito[i] ? "bg-superficie-suave text-ok-texto" : "bg-superficie-suave text-texto"}`}>
                {!este && feito[i] ? <><Icone nome="ok" tamanho={18} /><span className="sr-only">Pronto</span></> : i + 1}
              </span>
              <span className="min-w-0 leading-tight"><span className="block text-[15px] font-bold text-texto">{nome}</span><span className="block text-[13.5px] text-texto-suave">{fraseDoPasso(etapas, i, faltaEscolher)}</span></span>
            </Link>
          );
        })}
      </nav>
    </>
  );
}
