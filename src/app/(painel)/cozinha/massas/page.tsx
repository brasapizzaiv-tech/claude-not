import Link from "next/link";
import { Icone } from "@/components/icone";
import { listarMassas } from "./actions";
import { MassasClient } from "./massas-client";

export const metadata = { title: "Massas do rodízio" };
export const dynamic = "force-dynamic";

// A lista de massas e de molhos do rodízio. É a mesma lista em três lugares: a
// folha que vai na mesa, os botões do app do garçom e o que a cozinha lê na TV
// e no tablet.
export default async function MassasRodizioPage() {
  const linhas = await listarMassas();
  const ativas = linhas.filter((l) => l.ativo && l.grupo === "massa").length;
  return (
    <div className="pagina">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="titulo-pagina"><Icone nome="panela" tamanho={22} className="mr-2" /> Massas do rodízio</h1>
          <p className="mt-1 max-w-3xl text-sm text-texto-suave">
            A pessoa escolhe uma massa e um molho na folha da mesa e ganha uma porção pequena. Quem quiser pode pedir só a massa: no app do garçom já existe o botão “Sem molho”, não precisa cadastrar. O garçom lança no app (Rodízio → Massa) e o pedido aparece na TV da cozinha, na TV da saída e no tablet, junto com as pizzas.
          </p>
        </div>
        {ativas > 0 ? (
          <Link href="/cozinha/massas/folha" className="btn-principal"><Icone nome="imprimir" tamanho={16} className="mr-1.5" /> Folha da mesa</Link>
        ) : (
          <span className="pilula pilula-neutra">Cadastre uma massa pra liberar a folha da mesa</span>
        )}
      </div>
      <MassasClient linhas={linhas} />
    </div>
  );
}
