"use server";

// Caixa novo ou antigo NESTE computador (Etapa 3 da atualização, 25/12/2026):
// na primeira semana dá pra voltar pelo botão da própria tela. Fica num cookie,
// sem mexer no banco nem nos outros caixas.
import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { exigirAcesso } from "@/lib/permissoes-server";

export async function escolherCaixa(antigo: boolean) {
  await exigirAcesso("/salao");
  const c = await cookies();
  if (antigo) c.set("caixa_antigo", "1", { path: "/", maxAge: 60 * 60 * 24 * 365, sameSite: "lax", httpOnly: true });
  else c.delete("caixa_antigo");
  revalidatePath("/salao/caixa");
}
