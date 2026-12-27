import Link from "next/link";
import { cookies } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import { PedidosColab, type PedidoColab } from "../pedidos";
import { TentarDeNovo } from "../tentar-de-novo";

export const metadata = { title: "Pedidos" };

// Pedidos de fornecedor (a conferir, antigos e conferidos). Ficava no pé da tela
// inicial do app; ganhou tela própria na etapa 9 (27/12/2026).
export default async function PedidosColabPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const pin = (await cookies()).get(`eu_${token}`)?.value ?? "";
  const { data, error } = await (await createClient()).rpc("colaborador_pedidos", { p_token: token, p_pin: pin });
  const pedidos = (data?.pedidos as PedidoColab[] | undefined) ?? [];
  return (
    <main className="mx-auto max-w-md p-4 pb-10">
      <Link href={`/eu/${token}`} className="btn-mini">← Voltar</Link>
      <h1 className="titulo-pagina mb-4 mt-3">Pedidos</h1>
      {error ? (
        <TentarDeNovo>Não consegui ler os pedidos agora. Confira a internet e tente de novo.</TentarDeNovo>
      ) : !data || data.erro ? (
        <p className="text-texto-suave">Volte e entre com o seu PIN de novo para ver os pedidos.</p>
      ) : pedidos.length === 0 ? (
        <p className="cartao p-6 text-center text-sm text-texto-suave">Nenhum pedido de fornecedor agora. Quando tiver um para conferir, ele aparece aqui.</p>
      ) : (
        <PedidosColab token={token} pedidos={pedidos} produtos={(data.produtos as { id: string; nome: string }[] | undefined) ?? []} />
      )}
    </main>
  );
}
