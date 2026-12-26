import type { Db } from "@/lib/delivery-core";
import { buscarTodas } from "@/lib/supabase/todas";

// "Mais pedidos" do salão: quanto cada produto saiu em 30 dias. São milhares de
// linhas e a tela da comanda se redesenha a cada toque: a conta fica guardada por
// uma hora, por empresa (a ordem dos mais pedidos não muda de um minuto pro outro).
const HORA = 3600_000;
const guardado = new Map<string, { em: number; ids: string[] }>();

/** Ids dos produtos, do que mais sai pro que menos sai (só os que saíram). */
export async function maisPedidos(db: Db, empresaId: string | null): Promise<string[]> {
  const agora = Date.now();
  const tem = empresaId ? guardado.get(empresaId) : undefined;
  if (tem && agora - tem.em < HORA) return tem.ids;
  const desde = new Date(agora - 30 * 24 * HORA).toISOString();
  const linhas = await buscarTodas<{ item_id: string; qtd: number }>((de, ate) =>
    db.from("pdv_comanda_itens").select("item_id, qtd").gte("criado_em", desde).not("item_id", "is", null).order("id").range(de, ate));
  const soma = new Map<string, number>();
  for (const l of linhas) soma.set(l.item_id, (soma.get(l.item_id) ?? 0) + Number(l.qtd || 0));
  const ids = [...soma].sort((a, b) => b[1] - a[1]).map(([id]) => id);
  // Consulta que falhou volta vazia: não guarda, tenta de novo na próxima.
  if (empresaId && ids.length) guardado.set(empresaId, { em: agora, ids });
  return ids;
}
