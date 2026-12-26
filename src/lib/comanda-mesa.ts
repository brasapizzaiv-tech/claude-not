import type { Db } from "@/lib/delivery-core";
import { explicarErro } from "@/lib/erro-amigavel";

// Trocar a comanda de mesa. Uma regra só para o app do garçom e para a tela da
// comanda no painel: só comanda aberta muda, e ela leva junto os itens, a
// observação e a atenção (tudo mora nela).
export async function moverComanda(db: Db, comandaId: string, novaMesa: string) {
  const cid = (comandaId || "").trim();
  const mesa = (novaMesa || "").trim();
  if (!cid || !mesa) return { ok: false as const, mensagem: "Escolha a comanda e a mesa." };
  const { data: mov, error } = await db.from("pdv_comandas").update({ mesa }).eq("id", cid).eq("status", "aberta").select("id");
  if (error) return { ok: false as const, mensagem: explicarErro(error) };
  if (!mov?.length) return { ok: false as const, mensagem: "Essa comanda já foi fechada — não dá mais pra mover." };
  return { ok: true as const };
}
