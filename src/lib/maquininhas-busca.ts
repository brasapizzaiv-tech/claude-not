// Busca no banco o que a conferência das maquininhas precisa (src/lib/maquininhas.ts)
// e devolve o mês conferido. Usada pela tela /financeiro/maquininhas e pelo DRE
// (taxa do mês calculada quando ninguém lançou a real).
import type { SupabaseClient } from "@supabase/supabase-js";
import { buscarTodas } from "@/lib/supabase/todas";
import {
  conferir,
  diaSP,
  fimDoMes,
  grupoDaVendaAvulsa,
  grupoDaVendaTef,
  grupoDoDeposito,
  lerFixos,
  lerTaxas,
  somarDiasISO,
  type Deposito,
  type Fixo,
  type ResumoGrupo,
  type Taxas,
  type Venda,
} from "@/lib/maquininhas";

type Db = SupabaseClient<any, any, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

export const BANCOS_EXTRATO = ["Sicredi", "Banrisul", "Sicoob"];

export type Conferencia = {
  grupos: ResumoGrupo[];
  taxas: Taxas;
  fixos: Fixo[];
  extratoAte: Record<string, string | undefined>;
};

export async function buscarConferencia(db: Db, mes: string): Promise<Conferencia> {
  const ini = `${mes}-01`;
  const fim = fimDoMes(mes);
  // Vendas desde 12 dias antes (as do fim do mês passado que caem neste mês);
  // depósitos até 12 dias depois (as do fim deste mês que caem no outro).
  const vendaDe = `${somarDiasISO(ini, -12)}T03:00:00.000Z`;
  const vendaAte = `${somarDiasISO(fim, 1)}T03:00:00.000Z`;

  const [tef, avulsas, creditos, ultimos, { data: cfgRows }] = await Promise.all([
    buscarTodas<{ criado_em: string; rede: string | null; produto: string | null; bandeira: string | null; valor: number }>((de, ate) =>
      db
        .from("tef_transacoes")
        .select("criado_em, rede, produto, bandeira, valor")
        .in("status", ["confirmada", "aprovada"])
        .gte("criado_em", vendaDe)
        .lt("criado_em", vendaAte)
        .order("criado_em")
        .order("id")
        .range(de, ate),
    ),
    buscarTodas<{ criado_em: string; forma_pagamento: string | null; bandeira: string | null; valor: number }>((de, ate) =>
      db
        .from("pdv_caixa_mov")
        .select("criado_em, forma_pagamento, bandeira, valor")
        .eq("tipo", "venda")
        .is("tef_nsu", null)
        .ilike("forma_pagamento", "%cart%")
        .gte("criado_em", vendaDe)
        .lt("criado_em", vendaAte)
        .order("criado_em")
        .order("id")
        .range(de, ate),
    ),
    buscarTodas<{ data: string; valor: number; descricao: string | null; banco: string | null }>((de, ate) =>
      db
        .from("transacoes_banco")
        .select("data, valor, descricao, banco")
        .gt("valor", 0)
        .gte("data", ini)
        .lte("data", somarDiasISO(fim, 12))
        .order("data")
        .order("id")
        .range(de, ate),
    ),
    Promise.all(
      BANCOS_EXTRATO.map((b) =>
        db.from("transacoes_banco").select("data").eq("banco", b).order("data", { ascending: false }).limit(1).maybeSingle(),
      ),
    ),
    db.from("pdv_config").select("chave, valor").in("chave", ["maquininha_taxas", "maquininha_fixos"]),
  ]);

  const cfg: Record<string, string> = {};
  for (const r of (cfgRows as { chave: string; valor: string }[] | null) ?? []) cfg[r.chave] = r.valor;
  const taxas = lerTaxas(cfg);
  const fixos = lerFixos(cfg);
  const extratoAte: Record<string, string | undefined> = {};
  BANCOS_EXTRATO.forEach((b, i) => (extratoAte[b] = (ultimos[i].data as { data: string } | null)?.data ?? undefined));

  const vendas: Venda[] = [];
  for (const t of tef) {
    const k = grupoDaVendaTef(t.rede, t.produto, t.bandeira);
    if (k) vendas.push({ dia: diaSP(t.criado_em), ...k, valor: Number(t.valor), avulsa: false });
  }
  for (const t of avulsas) {
    const k = grupoDaVendaAvulsa(t.forma_pagamento, t.bandeira);
    if (k) vendas.push({ dia: diaSP(t.criado_em), ...k, valor: Number(t.valor), avulsa: true });
  }
  const depositos: Deposito[] = [];
  for (const d of creditos) {
    const k = grupoDoDeposito(d.descricao, d.banco);
    if (k) depositos.push({ dia: d.data, ...k, valor: Number(d.valor), banco: d.banco ?? "", descricao: d.descricao ?? "" });
  }

  return { grupos: conferir(mes, vendas, depositos, taxas, extratoAte), taxas, fixos, extratoAte };
}
