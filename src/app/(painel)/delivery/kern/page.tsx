import { exigirAcesso } from "@/lib/permissoes-server";
import { PedidosKern } from "@/components/kern/pedidos";

export const metadata = { title: "Kern · Delivery" };
export const dynamic = "force-dynamic";

export default async function Pagina() {
  await exigirAcesso("/delivery");
  return <PedidosKern />;
}
