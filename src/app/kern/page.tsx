import type { Metadata } from "next";
import { createAdminClient } from "@/lib/supabase/admin";
import { getCfg } from "@/lib/marmitas-cfg";
import { acessoDoKern } from "@/lib/kern-acesso";
import { KernDentro, KernEntrar } from "@/components/kern/entrada";

export const metadata: Metadata = { title: "Marmitas do Kern", description: "Entrada do administrativo.", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

// Endereço do administrativo do Kern. Aqui só se decide qual tela abrir: cada
// consulta confere a senha de novo em /api/marmitas (src/lib/kern-acesso.ts).
export default async function KernPage() {
  const acesso = await acessoDoKern(await getCfg(createAdminClient()));
  return acesso ? <KernDentro nome={acesso.nome} permissoes={acesso.permissoes} /> : <KernEntrar />;
}
