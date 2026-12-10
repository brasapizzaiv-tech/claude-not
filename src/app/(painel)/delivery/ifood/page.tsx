import Link from "next/link";
import { Icone } from "@/components/icone";
import { dadosIfood } from "../ifood-actions";
import { LojasIfood } from "./lojas";

export const metadata = { title: "iFood · Delivery" };
export const dynamic = "force-dynamic";

// Ligar a loja do iFood: o pedido feito no iFood entra sozinho no board do
// Delivery. As chaves do aplicativo ficam nas variáveis do servidor; aqui só
// se diz QUAL loja do iFood é deste restaurante e se aceita sozinho.
export default async function IfoodPage() {
  const d = await dadosIfood();
  // Momento do último "estou aqui" do iFood (ele chama de 30 em 30 segundos).
  const presenca = d.presencaEm
    ? new Date(d.presencaEm).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })
    : null;

  return (
    <div className="pagina">
      <h1 className="mb-1 flex items-center gap-2 titulo-pagina"><Icone nome="viagem" tamanho={19} /> iFood</h1>
      <p className="mb-4 text-sm text-texto-suave">O pedido feito no iFood entra sozinho em Delivery → Pedidos, com a etiqueta iFood. Aceitar, pronto, saiu e cancelar são avisados ao iFood daqui.</p>

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="cartao p-5">
          <h2 className="mb-3 font-bold">Ligação com o iFood</h2>
          <ul className="space-y-2 text-sm">
            <li className="flex items-start gap-2">
              <span className={`pilula ${d.configurado ? "pilula-ok" : "pilula-urgente"}`}>{d.configurado ? "ok" : "falta"}</span>
              <span>{d.configurado ? "As chaves do aplicativo estão no servidor." : "O servidor ainda não tem as chaves do aplicativo do iFood. Enquanto isso nenhum pedido entra."}</span>
            </li>
            <li className="flex items-start gap-2">
              <span className={`pilula ${presenca ? "pilula-ok" : "pilula-neutra"}`}>{presenca ? "ok" : "ainda não"}</span>
              <span>{presenca ? `O iFood falou com o sistema pela última vez em ${presenca}.` : "O iFood ainda não chamou o sistema (o endereço do sistema precisa estar cadastrado no aplicativo, no portal do iFood)."}</span>
            </li>
          </ul>
          <div className="mt-4 border-t border-borda pt-4">
            <Link href="/delivery/ifood/avaliacoes" className="btn-secundario"><Icone nome="estrela" tamanho={16} /> Avaliações dos clientes</Link>
            <p className="mt-2 text-xs text-texto-suave">Veja as notas e os comentários do iFood e responda daqui.</p>
          </div>
        </div>

        <LojasIfood lojas={d.lojas} configurado={d.configurado} />
      </div>
    </div>
  );
}
