import { lerMesasPuladas, numerosDasMesas } from "@/lib/mesas";
import { createClient } from "@/lib/supabase/server";
import { buscarTodasOuErro, conferir } from "@/lib/supabase/todas";
import { servicoAgora } from "../../util";
import { MesaDetalhe, type ComandaMesa } from "./mesa-detalhe";

// (fora do componente por causa da regra de pureza do React)
const relogio = () => Date.now();

export default async function MesaPage({
  params,
}: {
  params: Promise<{ mesa: string }>;
}) {
  const { mesa: mesaRaw } = await params;
  // O mapa do Início e a busca mandam só o número: "5" é a "Mesa 5".
  const pedida = decodeURIComponent(mesaRaw).trim();
  const mesa = /^\d+$/.test(pedida) ? `Mesa ${Number(pedida)}` : pedida;
  const supabase = await createClient();

  const { data: cfgRows } = await supabase.from("pdv_config").select("chave, valor").then(conferir);
  const cfg: Record<string, string> = {};
  for (const r of cfgRows ?? []) cfg[r.chave] = r.valor;
  const fator = 1 + servicoAgora(cfg) / 100;

  const { data: comandas } = await supabase
    .from("pdv_comandas")
    .select("id, numero, aberta_em, valor_buffet, buffet_pago, buffet_valor_pago, buffet_base_pago, conta_pedida_em, conta_pedida_por, obs_mesa, atencao_mesa")
    .eq("mesa", mesa)
    .eq("status", "aberta")
    .order("numero")
    // Leitura que falhou não pode parecer "mesa livre".
    .then(conferir);

  const comIds = (comandas ?? []).map((c) => c.id as string);
  const itensPorCom = new Map<string, ComandaMesa["itens"]>();
  if (comIds.length) {
    type LinhaBanco = { id: string; comanda_id: string; descricao: string | null; qtd: number; preco_unit: number; pago: boolean; valor_pago: number | null; base_pago: number | null };
    const itc = await buscarTodasOuErro<LinhaBanco>((de, ate) => supabase
      .from("pdv_comanda_itens")
      .select("id, comanda_id, descricao, qtd, preco_unit, pago, valor_pago, base_pago")
      .in("comanda_id", comIds)
      .order("criado_em")
      .order("id")
      .range(de, ate));
    for (const i of itc) {
      const arr = itensPorCom.get(i.comanda_id as string) ?? [];
      arr.push({
        id: i.id as string,
        descricao: (i.descricao as string) || "Item",
        qtd: Number(i.qtd),
        preco: Number(i.preco_unit),
        pago: !!i.pago,
        valorPago: Number(i.valor_pago ?? 0),
        basePago: i.pago ? Number(i.qtd) * Number(i.preco_unit) : Number(i.base_pago ?? 0),
      });
      itensPorCom.set(i.comanda_id as string, arr);
    }
  }

  const dados: ComandaMesa[] = (comandas ?? []).map((c) => ({
    id: c.id as string,
    numero: c.numero as number,
    abertaEm: (c.aberta_em as string) ?? null,
    contaPedida: c.conta_pedida_em ? ((c.conta_pedida_por as string | null) ?? "") : null,
    obs: (c.obs_mesa as string | null) ?? null,
    atencao: (c.atencao_mesa as string | null) ?? null,
    buffet:
      Number(c.valor_buffet ?? 0) > 0
        ? { valor: Number(c.valor_buffet), pago: !!c.buffet_pago, valorPago: Number(c.buffet_valor_pago ?? 0), basePago: c.buffet_pago ? Number(c.valor_buffet) : Number(c.buffet_base_pago ?? 0) }
        : null,
    itens: itensPorCom.get(c.id as string) ?? [],
  }));

  // Só abre comanda em mesa que a casa tem (quem digitou "99" na busca do Início
  // não cria uma mesa que não existe).
  const existe = mesa === "Balcão" || numerosDasMesas(Number(cfg.qtd_mesas || 40), lerMesasPuladas(cfg.mesas_puladas)).some((n) => mesa === `Mesa ${n}`);

  return <MesaDetalhe mesa={mesa} existe={existe} comandas={dados} fator={fator} agora={relogio()} />;
}
