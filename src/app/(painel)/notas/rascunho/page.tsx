import Link from "next/link";
import { fornecedoresDoRascunho } from "../actions";
import { LerRascunho } from "./ler-rascunho";

export const metadata = { title: "Rascunho à mão" };

// Compra sem nota (fruteira paga em dinheiro): foto do rascunho → IA lê →
// a pessoa confere → entra em Notas como nota pendente.
export default async function RascunhoPage() {
  const { ia, fornecedores } = await fornecedoresDoRascunho();
  return (
    <div className="pagina">
      <Link href="/notas" className="btn-mini mb-3">← Notas</Link>
      <h1 className="titulo-pagina">Rascunho à mão</h1>
      <p className="mb-4 max-w-[75ch] text-[15px] text-texto-suave">
        Para compra sem nota, só com a folha escrita à mão. Tire a foto de cada folha, confira o que o sistema leu e salve: a compra entra em Notas, para lançar como as outras.
      </p>
      {ia ? (
        <LerRascunho fornecedores={fornecedores} />
      ) : (
        <p className="cartao p-5 text-[15px] text-texto-suave">A leitura por IA ainda não está ligada neste sistema.</p>
      )}
    </div>
  );
}
