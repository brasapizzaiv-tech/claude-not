import { exigirAcesso } from "@/lib/permissoes-server";
import { PessoasKern } from "@/components/kern/pessoas";

export const metadata = { title: "Funcionários do Kern · Delivery" };
export const dynamic = "force-dynamic";

export default async function Pagina() {
  await exigirAcesso("/delivery");
  return <PessoasKern />;
}
