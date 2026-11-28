// Metas do turno de agora pro mural do escritório (pedido do Rafael, 28/11/2026):
// almoço = pessoas no buffet + marmitas do delivery; noite = pessoas no
// rodízio + pizzas do delivery. As metas moram em delivery_config.config.metaTv
// (padrão + por dia da semana, ver meta-tv.ts); a contagem do delivery é a
// mesma da TV da cozinha (delivery-tv.ts).
import type { createAdminClient } from "@/lib/supabase/admin";
import { deliveryTv } from "@/lib/delivery-tv";
import { lerMetaTv, metaDoDia, type ChaveMeta } from "@/lib/meta-tv";

type Admin = ReturnType<typeof createAdminClient>;
export type LinhaMeta = { chave: ChaveMeta; rotulo: string; contador: number; meta: number | null };
export type MetasTurno = { turno: "almoco" | "noite"; linhas: LinhaMeta[] };

const SP_MS = 3 * 3600 * 1000;

export async function metasDoTurno(admin: Admin, empresaId: string, agora = Date.now()): Promise<MetasTurno> {
  const local = new Date(agora - SP_MS);
  const hora = local.getUTCHours();
  const turno: "almoco" | "noite" = hora >= 6 && hora < 16 ? "almoco" : "noite";
  // A noite que passa da meia-noite é do dia em que começou.
  const dia = hora < 6 ? new Date(local.getTime() - 86400000).toISOString().slice(0, 10) : local.toISOString().slice(0, 10);
  const amanha = new Date(Date.parse(`${dia}T12:00:00Z`) + 86400000).toISOString().slice(0, 10);
  const dow = new Date(`${dia}T12:00:00Z`).getUTCDay();

  const [{ data: cfg }, del] = await Promise.all([
    admin.from("delivery_config").select("config").eq("empresa_id", empresaId).maybeSingle(),
    deliveryTv(empresaId, agora).catch(() => null),
  ]);
  const metas = lerMetaTv((cfg as { config?: unknown } | null)?.config);

  if (turno === "almoco") {
    // Pessoas no buffet: cada comanda do almoço com buffet (a quilo ou livre).
    const { count } = await admin.from("pdv_comandas").select("id", { count: "exact", head: true })
      .eq("empresa_id", empresaId)
      .gte("aberta_em", `${dia}T06:00:00-03:00`).lt("aberta_em", `${dia}T16:00:00-03:00`)
      .or("valor_buffet.gt.0,livre.eq.true");
    return {
      turno,
      linhas: [
        { chave: "buffet", rotulo: "pessoas no buffet", contador: count ?? 0, meta: metaDoDia(metas, dow, "buffet") },
        { chave: "almoco", rotulo: "marmitas no delivery", contador: del?.turno === "almoco" ? del.contador : 0, meta: metaDoDia(metas, dow, "almoco") },
      ],
    };
  }

  // Pessoas no rodízio: itens da categoria Rodízio lançados na noite (kids
  // contam; rodízio dividido em partes "(1/3)" soma 1/3 cada).
  const { data: its } = await admin.from("pdv_comanda_itens")
    .select("qtd, descricao, pdv_itens!inner(categoria)")
    .eq("empresa_id", empresaId)
    .eq("pdv_itens.categoria", "Rodízio")
    .gte("criado_em", `${dia}T16:00:00-03:00`).lt("criado_em", `${amanha}T06:00:00-03:00`)
    .limit(1000);
  let rodizio = 0;
  for (const i of (its as { qtd: number; descricao: string }[] | null) ?? []) {
    const fr = String(i.descricao || "").match(/\((\d+)\/(\d+)\)/);
    rodizio += Number(i.qtd) * (fr ? 1 / Math.max(1, Number(fr[2])) : 1);
  }
  return {
    turno,
    linhas: [
      { chave: "rodizio", rotulo: "pessoas no rodízio", contador: Math.round(rodizio), meta: metaDoDia(metas, dow, "rodizio") },
      { chave: "noite", rotulo: "pizzas no delivery", contador: del?.turno === "noite" ? del.contador : 0, meta: metaDoDia(metas, dow, "noite") },
    ],
  };
}
