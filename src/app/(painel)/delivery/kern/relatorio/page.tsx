import { exigirAcesso } from "@/lib/permissoes-server";
import { RelatorioKern } from "@/components/kern/relatorio";

export const metadata = { title: "Relatório do Kern · Delivery" };
export const dynamic = "force-dynamic";

export default async function Pagina() {
  await exigirAcesso("/delivery");
  return <RelatorioKern />;
}
