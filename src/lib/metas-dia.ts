// Metas do turno de agora pro mural do escritório (pedido do Rafael, 28/11/2026):
// almoço = pessoas no buffet + marmitas do delivery; noite = pessoas no
// rodízio + pizzas do delivery. Vem pronto do deliveryTv (o mesmo que a TV da
// cozinha usa pra comemorar), que já traz as duas linhas do turno.
import type { createAdminClient } from "@/lib/supabase/admin";
import { deliveryTv } from "@/lib/delivery-tv";
import type { LinhaMeta } from "@/lib/metas-salao";

type Admin = ReturnType<typeof createAdminClient>;
export type { LinhaMeta };
export type MetasTurno = { turno: "almoco" | "noite"; linhas: LinhaMeta[] };

export async function metasDoTurno(_admin: Admin, empresaId: string, agora = Date.now()): Promise<MetasTurno> {
  void _admin;
  const d = await deliveryTv(empresaId, agora);
  return { turno: d.turno, linhas: d.metas ?? [] };
}
