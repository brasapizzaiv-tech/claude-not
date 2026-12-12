import { createAdminClient } from "@/lib/supabase/admin";
import { empresaAtualId } from "@/lib/empresa";
import type { PedidoRodizio } from "@/lib/rodizio";
import { PEDIDO_ABERTO_MAX_H } from "@/lib/rodizio-server";
import { ehGrelhado, numeroDaMesa, PRONTO_SAIDA_SEG, type DadosSaida, type GrelhadoSemMesa, type MesaSaida } from "@/lib/saida-rodizio";

// Tudo que a TV da saída mostra, numa consulta (cliente administrativo: a TV
// não tem login; quem protege é a chave da rota).
export async function dadosSaida(): Promise<DadosSaida> {
  const admin = createAdminClient();
  const empresaId = await empresaAtualId().catch(() => null);
  const agora = Date.now();
  const prontoDesde = new Date(agora - (PRONTO_SAIDA_SEG + 15) * 1000).toISOString();
  const abertoDesde = new Date(agora - PEDIDO_ABERTO_MAX_H * 3600 * 1000).toISOString();

  let qCom = admin.from("pdv_comandas").select("id, numero, mesa, obs_mesa, atencao_mesa, atencao_mesa_em").eq("status", "aberta").limit(1000);
  let qRod = admin.from("pdv_itens").select("id, nome").ilike("categoria", "rod%zio");
  if (empresaId) { qCom = qCom.eq("empresa_id", empresaId); qRod = qRod.eq("empresa_id", empresaId); }

  const [{ data: ped, error }, { data: com }, { data: rod }] = await Promise.all([
    admin.from("pedidos_rodizio")
      .select("id, mesa, sabor, tipo, molho, fracao, quantidade, observacao, status, criado_em, forno_em, pronto_em, garcom")
      .or(`and(status.in.(pendente,forno),criado_em.gte.${abertoDesde}),and(status.eq.pronto,pronto_em.gte.${prontoDesde})`)
      .order("criado_em", { ascending: true })
      .limit(200),
    qCom,
    qRod,
  ]);
  if (error) throw new Error(error.message);

  const comandas = (com as { id: string; numero: number; mesa: string | null; obs_mesa: string | null; atencao_mesa: string | null; atencao_mesa_em: string | null }[]) ?? [];
  const porId = new Map(comandas.map((c) => [c.id, c]));
  const itensRod = (rod as { id: string; nome: string }[]) ?? [];
  const grelhadoIds = new Set(itensRod.filter((i) => ehGrelhado(i.nome)).map((i) => i.id));

  // Rodízios lançados nas comandas abertas (pelos itens do rodízio das últimas
  // 14 h — mais curto e seguro do que mandar 200 ids de comanda na consulta).
  const pessoas = new Map<string, { grelhados: number; tradicional: number }>();
  if (itensRod.length > 0) {
    const { data: its } = await admin.from("pdv_comanda_itens")
      .select("comanda_id, item_id, qtd")
      .in("item_id", itensRod.map((i) => i.id))
      .gte("criado_em", new Date(agora - 14 * 3600 * 1000).toISOString())
      .limit(1000);
    for (const it of (its as { comanda_id: string; item_id: string; qtd: number }[]) ?? []) {
      if (!porId.has(it.comanda_id)) continue;
      const p = pessoas.get(it.comanda_id) ?? { grelhados: 0, tradicional: 0 };
      if (grelhadoIds.has(it.item_id)) p.grelhados += Number(it.qtd) || 0; else p.tradicional += Number(it.qtd) || 0;
      pessoas.set(it.comanda_id, p);
    }
  }

  const mesas = new Map<number, MesaSaida>();
  const semMesa: GrelhadoSemMesa[] = [];
  for (const c of comandas) {
    const n = numeroDaMesa(c.mesa);
    const p = pessoas.get(c.id) ?? { grelhados: 0, tradicional: 0 };
    if (n == null) {
      if (p.grelhados > 0) semMesa.push({ numero: c.numero, local: c.mesa || "Balcão", grelhados: p.grelhados });
      continue;
    }
    const m = mesas.get(n) ?? { mesa: n, comandas: [], grelhados: 0, tradicional: 0, obs: [], atencao: [] };
    m.comandas.push(c.numero);
    m.grelhados += p.grelhados;
    m.tradicional += p.tradicional;
    const obs = (c.obs_mesa ?? "").trim();
    if (obs && !m.obs.includes(obs)) m.obs.push(obs);
    const at = (c.atencao_mesa ?? "").trim();
    if (at && !m.atencao.some((a) => a.texto === at)) m.atencao.push({ texto: at, desde: c.atencao_mesa_em });
    mesas.set(n, m);
  }

  return {
    agora: new Date(agora).toISOString(),
    pedidos: (ped as PedidoRodizio[]) ?? [],
    mesas: [...mesas.values()].sort((a, b) => a.mesa - b.mesa),
    semMesa: semMesa.sort((a, b) => a.numero - b.numero),
    canal: `tv-rodizio:${empresaId ?? "sem-empresa"}`,
  };
}
