import { exigirAcesso } from "@/lib/permissoes-server";
import { CardapioKern } from "@/components/kern/cardapio";

export const metadata = { title: "Cardápio do Kern · Delivery" };
export const dynamic = "force-dynamic";

export default async function Pagina() {
  await exigirAcesso("/delivery");
  return <CardapioKern />;
}
