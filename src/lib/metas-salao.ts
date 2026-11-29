// Metas do salão (28/11/2026): pessoas no buffet (almoço) e pessoas no rodízio
// (noite), com a hora em que a meta foi batida — a TV da cozinha comemora com
// o vídeo, igual à meta do delivery.
import type { createAdminClient } from "@/lib/supabase/admin";
import { lerMetaTv, metaDoDia, type ChaveMeta } from "@/lib/meta-tv";
import { buscarTodas } from "@/lib/supabase/todas";

type Admin = ReturnType<typeof createAdminClient>;
export type LinhaMeta = { chave: ChaveMeta; rotulo: string; contador: number; meta: number | null; batidaEm: string | null };

const SP_MS = 3 * 3600 * 1000;

export async function metaDoSalao(admin: Admin, empresaId: string | null, config: unknown, agora = Date.now()): Promise<LinhaMeta> {
  const local = new Date(agora - SP_MS);
  const hora = local.getUTCHours();
  const almoco = hora >= 6 && hora < 16;
  // A noite que passa da meia-noite é do dia em que começou.
  const dia = hora < 6 ? new Date(local.getTime() - 86400000).toISOString().slice(0, 10) : local.toISOString().slice(0, 10);
  const amanha = new Date(Date.parse(`${dia}T12:00:00Z`) + 86400000).toISOString().slice(0, 10);
  const dow = new Date(`${dia}T12:00:00Z`).getUTCDay();
  const metas = lerMetaTv(config);

  if (almoco) {
    // Pessoas no buffet: cada comanda do almoço com buffet (a quilo ou livre).
    const meta = metaDoDia(metas, dow, "buffet");
    const base = () => {
      let q = admin.from("pdv_comandas").select("aberta_em", { count: "exact" })
        .gte("aberta_em", `${dia}T06:00:00-03:00`).lt("aberta_em", `${dia}T16:00:00-03:00`)
        .or("valor_buffet.gt.0,livre.eq.true")
        .order("aberta_em");
      if (empresaId) q = q.eq("empresa_id", empresaId);
      return q;
    };
    // Primeiro o total; a linha da meta-ésima comanda (a hora em que bateu) só
    // depois de bater — pedir uma posição além do fim dá erro 416 e o total
    // voltava vazio (contador em 0 até faltar 1; revisão 29/11/2026).
    const { count } = await base().limit(1);
    const total = count ?? 0;
    let batidaEm: string | null = null;
    if (meta && total >= meta) {
      const { data } = await base().range(meta - 1, meta - 1);
      batidaEm = (data as { aberta_em: string }[] | null)?.[0]?.aberta_em ?? null;
    }
    return { chave: "buffet", rotulo: "pessoas no buffet", contador: total, meta, batidaEm };
  }

  // Pessoas no rodízio: itens da categoria Rodízio lançados na noite (kids
  // contam; rodízio dividido em partes "(1/3)" soma 1/3 cada).
  const meta = metaDoDia(metas, dow, "rodizio");
  // Paginado: a Supabase corta em 1000 linhas por busca.
  const its = await buscarTodas<{ qtd: number; descricao: string; criado_em: string }>((de, ate) => {
    let q = admin.from("pdv_comanda_itens")
      .select("qtd, descricao, criado_em, pdv_itens!inner(categoria)")
      .eq("pdv_itens.categoria", "Rodízio")
      .gte("criado_em", `${dia}T16:00:00-03:00`).lt("criado_em", `${amanha}T06:00:00-03:00`)
      .order("criado_em").order("id")
      .range(de, ate);
    if (empresaId) q = q.eq("empresa_id", empresaId);
    return q;
  }, 10000);
  let soma = 0;
  let batidaEm: string | null = null;
  for (const i of its) {
    const fr = String(i.descricao || "").match(/\((\d+)\/(\d+)\)/);
    soma += Number(i.qtd) * (fr ? 1 / Math.max(1, Number(fr[2])) : 1);
    if (meta && !batidaEm && Math.round(soma) >= meta) batidaEm = i.criado_em;
  }
  return { chave: "rodizio", rotulo: "pessoas no rodízio", contador: Math.round(soma), meta, batidaEm };
}
