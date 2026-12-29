import { createClient } from "@/lib/supabase/server";
import { conferir } from "@/lib/supabase/todas";
import { acertoDoDia } from "@/lib/entregador-pagamento";
import { AcertoClient, type LinhaAcerto } from "./client";

export const metadata = { title: "Acerto dos entregadores · Delivery" };
export const dynamic = "force-dynamic";

const r2 = (n: number) => Math.round(n * 100) / 100;
const addDiasIso = (iso: string, n: number) => { const [a, m, d] = iso.split("-").map(Number); return new Date(Date.UTC(a, m - 1, d + n)).toISOString().slice(0, 10); };
// Dia de trabalho: até as 6h ainda é a noite de ontem (acerto feito 00:30).
const hojeSP = () => new Date(Date.now() - 6 * 3600 * 1000).toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
const horaSP = (iso: string) => Number(new Date(iso).toLocaleTimeString("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", hour12: false }).slice(0, 2));

// Acerto do dia: pra cada entregador, quantas teles fez, quanto ganha (fixo
// do turno + teles pela regra dele, src/lib/entregador-pagamento.ts) e quanto
// recebeu na porta (conferência do caixa dele). "Registrar" grava o acerto e
// ele aparece em "Meus ganhos" no app.
export default async function AcertoPage({ searchParams }: { searchParams: Promise<{ data?: string }> }) {
  const sp = await searchParams;
  const data = /^\d{4}-\d{2}-\d{2}$/.test(sp.data ?? "") ? sp.data! : hojeSP();
  const supabase = await createClient();
  const [{ data: boys }, { data: peds }, { data: acertos }, { data: areas }] = await Promise.all([
    supabase.from("entregadores").select("id, nome, valor_fixo_dia, valor_fixo_noite, valor_tele, gratis_incluidas_dia, valor_gratis_extra_dia, trabalha_dia, trabalha_noite").eq("ativo", true).order("nome").then(conferir),
    supabase.from("delivery_pedidos").select("id, entregador_id, status, taxa_entrega, area_id, taxa_motoboy, recebido_forma, recebido_valor, saiu_em, entregue_em, numero_turno, pdv_comandas(numero)")
      .eq("tipo", "entrega").not("entregador_id", "is", null)
      .gte("entregue_em", `${data}T06:00:00-03:00`).lt("entregue_em", `${addDiasIso(data, 1)}T06:00:00-03:00`).eq("status", "entregue").then(conferir),
    supabase.from("entregador_acertos").select("entregador_id, total, fixo, teles_qtd, teles_valor, recebido_dinheiro, recebido_cartao, recebido_pix, criado_em").eq("data", data).then(conferir),
    supabase.from("delivery_areas").select("id, taxa_motoboy, valor").then(conferir),
  ]);
  // Saídas do caixa lançadas pelo próprio acerto (descrição "Fulano motoboy (acerto)").
  const { data: saidas } = await supabase.from("pdv_caixa_mov").select("descricao").eq("tipo", "sangria").like("descricao", "% motoboy (acerto)")
    .gte("criado_em", `${data}T06:00:00-03:00`).lte("criado_em", `${addDiasIso(data, 1)}T06:00:00-03:00`);
  const saiuDoCaixa = new Set(((saidas as { descricao: string }[]) ?? []).map((s) => s.descricao.replace(/ motoboy \(acerto\)$/, "").toLowerCase()));
  const nomeCurto = (n: string) => n.replace(/\s+boy$/i, "").trim().toLowerCase();
  const areaBoy = new Map(((areas ?? []) as { id: string; taxa_motoboy: number | null; valor: number }[]).map((a) => [a.id, Number(a.taxa_motoboy ?? a.valor)]));
  type Ped = { id: string; entregador_id: string; status: string; taxa_entrega: number | null; area_id: string | null; taxa_motoboy: number | null; recebido_forma: string | null; recebido_valor: number | null; saiu_em: string | null; entregue_em: string | null; numero_turno: number | null; pdv_comandas: { numero: number } | { numero: number }[] | null };
  const pedidos = (peds as unknown as Ped[]) ?? [];
  const jaFeito = new Map(((acertos as { entregador_id: string; total: number; fixo: number; teles_qtd: number; teles_valor: number; recebido_dinheiro: number; recebido_cartao: number; recebido_pix: number; criado_em: string }[]) ?? []).map((a) => [a.entregador_id, a]));

  type Boy = { id: string; nome: string; valor_fixo_dia: number | null; valor_fixo_noite: number | null; valor_tele: number | null; gratis_incluidas_dia: number | null; valor_gratis_extra_dia: number | null; trabalha_dia: boolean; trabalha_noite: boolean };
  const linhas = ((boys as Boy[]) ?? []).map((b) => {
    const meus = pedidos.filter((p) => p.entregador_id === b.id);
    // Turno: entregou antes das 15h = almoço; depois = noite (pode ser os dois).
    const a = acertoDoDia(
      { fixoDia: b.valor_fixo_dia, fixoNoite: b.valor_fixo_noite, valorTele: b.valor_tele, gratisIncluidasDia: b.gratis_incluidas_dia, valorGratisExtraDia: b.valor_gratis_extra_dia, trabalhaDia: b.trabalha_dia, trabalhaNoite: b.trabalha_noite },
      meus.map((p) => {
        const quando = p.entregue_em ?? p.saiu_em ?? "";
        return { id: p.id, quando, hora: horaSP(quando), gratis: Number(p.taxa_entrega ?? 0) === 0, valorArea: p.taxa_motoboy != null ? Number(p.taxa_motoboy) : p.area_id ? areaBoy.get(p.area_id) ?? null : null };
      }),
    );
    const { teles, fixo, fezDia, fezNoite } = a;
    const rec = { Dinheiro: 0, Cartão: 0, Pix: 0 } as Record<string, number>;
    for (const p of meus) if (p.recebido_forma && p.recebido_forma in rec) rec[p.recebido_forma] += Number(p.recebido_valor ?? 0);
    const feito = jaFeito.get(b.id) ?? null;
    // Já acertou parte do dia (ex.: o almoço) e trabalhou depois (a noite,
    // 28/11/2026): o que falta são as entregas depois das que
    // entraram no acerto + o fixo que ainda não foi pago. Antes a tela só
    // mostrava "Acertado" e o "a pagar" somava o dia todo.
    const ordem = [...meus].sort((x, y) => (x.entregue_em ?? x.saiu_em ?? "").localeCompare(y.entregue_em ?? y.saiu_em ?? ""));
    // Falta = entregas concluídas depois do último acerto (criado_em é
    // atualizado a cada "Acertar o que falta").
    const desde = feito ? Date.parse(feito.criado_em) : NaN;
    const pend = feito ? ordem.filter((p) => Date.parse(p.entregue_em ?? p.saiu_em ?? "") > desde) : [];
    const recPend = { Dinheiro: 0, Cartão: 0, Pix: 0 } as Record<string, number>;
    for (const p of pend) if (p.recebido_forma && p.recebido_forma in recPend) recPend[p.recebido_forma] += Number(p.recebido_valor ?? 0);
    const falta = feito && pend.length > 0 ? {
      qtd: pend.length,
      teles: r2(pend.reduce((s, p) => s + (a.porEntrega.get(p.id) ?? 0), 0)),
      fixo: r2(Math.max(0, fixo - Number(feito.fixo))),
      rec: recPend,
    } : null;
    return { b, meus, teles, fixo, fezDia, fezNoite, total: a.total, rec, feito, a, falta };
  }).filter((l) => l.meus.length > 0 || l.feito);

  const recebido = (r: Record<string, number>) => ({ dinheiro: r2(r.Dinheiro), cartao: r2(r["Cartão"]), pix: r2(r.Pix) });
  const lista: LinhaAcerto[] = linhas.map(({ b, meus, teles, fixo, fezDia, fezNoite, rec, feito, a, falta }) => {
    const gratis = meus.filter((p) => Number(p.taxa_entrega ?? 0) === 0).length;
    return {
      id: b.id, nome: b.nome, almoco: fezDia, noite: fezNoite, gratis, cobradas: meus.length - gratis,
      gratisNoFixo: a.gratisIncluidas != null && a.gratisDia > 0 ? { almoco: a.gratisDia, cobertas: Math.min(a.gratisDia, a.gratisIncluidas) } : null,
      // O dia inteiro (sem acerto ainda) ou só o que veio depois do último acerto.
      pagar: !feito ? { qtd: meus.length, teles, fixo, recebido: recebido(rec) } : falta ? { qtd: falta.qtd, teles: falta.teles, fixo: falta.fixo, recebido: recebido(falta.rec) } : null,
      feito: feito ? {
        total: Number(feito.total), qtd: feito.teles_qtd, teles: Number(feito.teles_valor), fixo: Number(feito.fixo),
        acrescimo: r2(Number(feito.total) - Number(feito.fixo) - Number(feito.teles_valor)), doCaixa: saiuDoCaixa.has(nomeCurto(b.nome)),
        recebido: { dinheiro: Number(feito.recebido_dinheiro), cartao: Number(feito.recebido_cartao), pix: Number(feito.recebido_pix) },
      } : null,
      entregas: meus.map((p) => {
        const c = Array.isArray(p.pdv_comandas) ? p.pdv_comandas[0] : p.pdv_comandas;
        return { id: p.id, numero: p.numero_turno ?? c?.numero ?? null, gratis: Number(p.taxa_entrega ?? 0) === 0, ganha: a.porEntrega.get(p.id) ?? 0, forma: p.recebido_forma, valor: p.recebido_valor != null ? Number(p.recebido_valor) : null };
      }),
    };
  });
  return <AcertoClient key={data} linhas={lista} data={data} hoje={hojeSP()} />;
}
