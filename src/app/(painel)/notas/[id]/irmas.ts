import type { SupabaseClient } from "@supabase/supabase-js";
import type { NotaIrma } from "@/lib/boleto-junto";
import type { NotaFiscal } from "@/lib/types";

const DIAS = 20; // pedido de segunda + complemento de terça: as notas saem perto

const somarDias = (iso: string, n: number) => {
  const d = new Date(`${iso.slice(0, 10)}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

/** As outras notas do fornecedor que podem estar no mesmo boleto: as que já
 *  estão juntas com esta e as emitidas perto dela. Parcelada fica de fora
 *  (são vários boletos). */
export async function notasParaOMesmoBoleto(supabase: SupabaseClient, nota: NotaFiscal): Promise<NotaIrma[]> {
  const campos = "id, numero, valor, valor_boleto, boleto_grupo, data_emissao, vencimento, situacao";
  type N = {
    id: string; numero: string | null; valor: number; valor_boleto: number | null; boleto_grupo: string | null;
    data_emissao: string | null; vencimento: string | null; situacao: string | null;
  };
  const base = () => supabase.from("notas_fiscais").select(campos).neq("id", nota.id).neq("situacao", "cancelada");
  const doFornecedor = nota.fornecedor_id
    ? base().eq("fornecedor_id", nota.fornecedor_id)
    : nota.emit_cnpj
      ? base().eq("emit_cnpj", nota.emit_cnpj)
      : null;
  const [junto, perto] = await Promise.all([
    nota.boleto_grupo ? base().eq("boleto_grupo", nota.boleto_grupo).limit(50) : null,
    doFornecedor && nota.data_emissao
      ? doFornecedor
          .gte("data_emissao", somarDias(nota.data_emissao, -DIAS))
          .lte("data_emissao", somarDias(nota.data_emissao, DIAS))
          .order("data_emissao", { ascending: false })
          .limit(30)
      : null,
  ]);
  const notas = new Map<string, N>();
  for (const n of [...((junto?.data as N[] | null) ?? []), ...((perto?.data as N[] | null) ?? [])]) notas.set(n.id, n);
  if (notas.size === 0) return [];

  const ids = [...notas.keys()];
  const [{ data: lancs }, { data: parcs }] = await Promise.all([
    supabase.from("lancamentos").select("nota_id, vencimento, pago").in("nota_id", ids).limit(1000),
    supabase.from("nota_parcelas").select("nota_id").in("nota_id", ids).limit(1000),
  ]);
  const contas = new Map<string, { vencimentos: Set<string>; pagas: number; total: number }>();
  for (const l of (lancs as { nota_id: string; vencimento: string | null; pago: boolean }[] | null) ?? []) {
    const c = contas.get(l.nota_id) ?? { vencimentos: new Set<string>(), pagas: 0, total: 0 };
    c.vencimentos.add(l.vencimento ?? "");
    c.total++;
    if (l.pago) c.pagas++;
    contas.set(l.nota_id, c);
  }
  const parcelas = new Map<string, number>();
  for (const p of (parcs as { nota_id: string }[] | null) ?? []) parcelas.set(p.nota_id, (parcelas.get(p.nota_id) ?? 0) + 1);

  const ehJunta = (n: N) => !!nota.boleto_grupo && n.boleto_grupo === nota.boleto_grupo;
  const ehParcelada = (n: N) => {
    const c = contas.get(n.id);
    return c ? c.vencimentos.size > 1 : (parcelas.get(n.id) ?? 0) > 1;
  };
  return [...notas.values()]
    .filter((n) => ehJunta(n) || !ehParcelada(n))
    .slice(0, 14)
    .map((n) => {
      const c = contas.get(n.id);
      return {
        junta: ehJunta(n),
        id: n.id, numero: n.numero, valor: Number(n.valor),
        valorBoleto: n.valor_boleto != null ? Number(n.valor_boleto) : null,
        emissao: n.data_emissao, vencimento: n.vencimento,
        situacao: n.situacao ?? "pendente",
        paga: !!c && c.total > 0 && c.pagas === c.total,
      };
    });
}
