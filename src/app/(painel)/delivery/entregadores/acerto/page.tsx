import Link from "next/link";
import { Enviar } from "@/components/enviar";
import { Icone } from "@/components/icone";
import { createClient } from "@/lib/supabase/server";
import { registrarAcertoEntregador } from "../../actions";
import { acertoDoDia } from "@/lib/entregador-pagamento";

export const metadata = { title: "Acerto dos entregadores · Delivery" };
export const dynamic = "force-dynamic";

const r2 = (n: number) => Math.round(n * 100) / 100;
const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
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
    supabase.from("entregadores").select("id, nome, valor_fixo_dia, valor_fixo_noite, valor_tele, gratis_incluidas_dia, valor_gratis_extra_dia, trabalha_dia, trabalha_noite").eq("ativo", true).order("nome"),
    supabase.from("delivery_pedidos").select("id, entregador_id, status, taxa_entrega, area_id, taxa_motoboy, recebido_forma, recebido_valor, saiu_em, entregue_em, numero_turno, pdv_comandas(numero)")
      .eq("tipo", "entrega").not("entregador_id", "is", null)
      .gte("entregue_em", `${data}T06:00:00-03:00`).lt("entregue_em", `${addDiasIso(data, 1)}T06:00:00-03:00`).eq("status", "entregue"),
    supabase.from("entregador_acertos").select("entregador_id, total, fixo, teles_qtd, teles_valor, recebido_dinheiro, recebido_cartao, recebido_pix, criado_em").eq("data", data),
    supabase.from("delivery_areas").select("id, taxa_motoboy, valor"),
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
  const addDias = (iso: string, n: number) => { const [a, m, d] = iso.split("-").map(Number); return new Date(Date.UTC(a, m - 1, d + n)).toISOString().slice(0, 10); };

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
    // 28/11/2026 — o Tiago): o que falta são as entregas depois das que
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

  return (
    <div className="pagina">
      <Link href="/delivery/entregadores" className="text-sm font-semibold text-texto-marca hover:underline">← Entregadores</Link>
      <div className="mb-4 mt-2 flex flex-wrap items-center gap-3">
        <h1 className="flex items-center gap-2 titulo-pagina"><Icone nome="dinheiro" tamanho={19} /> Acerto dos entregadores</h1>
        <form className="ml-auto flex items-center gap-2">
          <Link href={`?data=${addDias(data, -1)}`} className="rounded-controle border border-borda-forte px-2 py-1 text-sm">‹</Link>
          <input type="date" name="data" defaultValue={data} className="rounded-controle border border-borda-forte bg-transparent px-2 py-1 text-sm" />
          <button className="rounded-controle bg-zinc-800 px-3 py-1 text-sm text-white">Ver</button>
          <Link href={`?data=${addDias(data, 1)}`} className="rounded-controle border border-borda-forte px-2 py-1 text-sm">›</Link>
        </form>
      </div>
      <p className="mb-4 text-xs text-texto-suave">Fixo = valor do turno marcado no entregador (almoço se entregou antes das 15h, noite se depois); tele fora do turno dele paga só a área. Teles = valor da área de cada entrega; no almoço, quem tem a regra dos fixos tem as primeiras teles grátis (10) cobertas pelo fixo e ganha o valor combinado pelas grátis seguintes; tele cobrada paga a área e não conta. “Recebido” é o que ele trouxe da rua: confira com o caixa antes de acertar. Com “Pago com dinheiro do caixa” marcado, o acerto já lança a saída (sangria) no caixa aberto e a despesa em Entregadores Delivery; não precisa fazer a sangria na mão.</p>

      {linhas.length === 0 && <p className="py-10 text-center text-texto-suave">Nenhuma entrega concluída nesse dia.</p>}
      <div className="space-y-3">
        {linhas.map(({ b, meus, teles, fixo, fezDia, fezNoite, total, rec, feito, a, falta }) => (
          <div key={b.id} className="cartao p-4">
            <div className="flex flex-wrap items-center gap-3">
              <div className="text-lg font-bold">{b.nome}</div>
              <span className="text-xs text-texto-suave">{fezDia && <span className="mr-1.5 inline-flex items-center gap-1"><Icone nome="dia" tamanho={12} /> almoço</span>}
                {fezNoite && <span className="inline-flex items-center gap-1"><Icone nome="noite" tamanho={12} /> noite</span>}</span>
              <div className="ml-auto text-right">
                <div className="text-xs text-texto-suave">{feito ? (falta ? "falta pagar" : "dia acertado") : "a pagar"}</div>
                <div className="text-xl font-bold text-ok-texto">{brl(feito ? (falta ? r2(falta.fixo + falta.teles) : Number(feito.total)) : total)}</div>
                {feito && falta && <div className="text-mini text-texto-suave">dia todo {brl(total)}</div>}
              </div>
            </div>
            <div className="mt-2 grid grid-cols-2 gap-2 text-sm md:grid-cols-5">
              <div className="rounded-controle bg-superficie-suave p-2"><div className="text-mini text-texto-suave">Entregas</div><div className="font-semibold">{meus.length}</div></div>
              <div className="rounded-controle bg-superficie-suave p-2"><div className="text-mini text-texto-suave">Teles</div><div className="font-semibold">{brl(teles)}</div>
                {a.gratisIncluidas != null && a.gratisDia > 0 && <div className="text-mini text-texto-suave">{a.gratisDia} grátis no almoço ({Math.min(a.gratisDia, a.gratisIncluidas)} no fixo)</div>}</div>
              <div className="rounded-controle bg-superficie-suave p-2"><div className="text-mini text-texto-suave">Fixo</div><div className="font-semibold">{brl(fixo)}</div></div>
              <div className="rounded-controle bg-amber-50 p-2 dark:bg-amber-950/30"><div className="text-mini text-texto-suave">Trouxe em dinheiro</div><div className="font-semibold">{brl(rec.Dinheiro)}</div></div>
              <div className="rounded-controle bg-superficie-suave p-2"><div className="text-mini text-texto-suave">Cartão / Pix</div><div className="font-semibold">{brl(rec.Cartão)} / {brl(rec.Pix)}</div></div>
            </div>
            <details className="mt-2 text-xs text-texto-suave">
              <summary className="cursor-pointer">ver as {meus.length} entregas</summary>
              <ul className="mt-1 space-y-0.5">
                {meus.map((p) => { const c = Array.isArray(p.pdv_comandas) ? p.pdv_comandas[0] : p.pdv_comandas; return (
                  <li key={p.id}>#{p.numero_turno ?? c?.numero ?? "—"} · {Number(p.taxa_entrega ?? 0) === 0 ? "grátis" : "cobrada"} · boy {brl(a.porEntrega.get(p.id) ?? 0)} · {p.recebido_forma ?? "—"} {p.recebido_valor ? brl(Number(p.recebido_valor)) : ""}</li>
                ); })}
              </ul>
            </details>
            <div className="mt-3">
              {feito ? (
                <div className="space-y-2">
                  <span className="pilula pilula-ok">✓ Acertado: {brl(Number(feito.total))} ({feito.teles_qtd} teles + fixo {brl(Number(feito.fixo))}{r2(Number(feito.total) - Number(feito.fixo) - Number(feito.teles_valor)) > 0 ? ` + acréscimo ${brl(r2(Number(feito.total) - Number(feito.fixo) - Number(feito.teles_valor)))}` : ""}){saiuDoCaixa.has(nomeCurto(b.nome)) ? " · saiu do caixa" : ""}</span>
                  {falta && (
                    <form action={registrarAcertoEntregador} className="flex flex-wrap items-center gap-2">
                      <input type="hidden" name="entregador_id" value={b.id} />
                      <input type="hidden" name="data" value={data} />
                      <input type="hidden" name="somar" value="1" />
                      <input type="hidden" name="ja_total" value={Number(feito.total)} />
                      <input type="hidden" name="teles_qtd" value={falta.qtd} />
                      <input type="hidden" name="teles_valor" value={falta.teles} />
                      <input type="hidden" name="recebido_dinheiro" value={falta.rec.Dinheiro} />
                      <input type="hidden" name="recebido_cartao" value={falta.rec.Cartão} />
                      <input type="hidden" name="recebido_pix" value={falta.rec.Pix} />
                      <span className="text-sm font-semibold">Depois do acerto: {falta.qtd} entrega(s) · teles {brl(falta.teles)}</span>
                      <label className="text-xs text-texto-suave">Fixo (R$)</label>
                      <input name="fixo" defaultValue={falta.fixo} inputMode="decimal" className="w-24 rounded-controle border border-borda-forte bg-transparent px-2 py-1 text-sm" />
                      <label className="text-xs text-texto-suave">Acréscimo (R$)</label>
                      <input name="acrescimo" placeholder="0" inputMode="decimal" className="w-20 rounded-controle border border-borda-forte bg-transparent px-2 py-1 text-sm" />
                      <input aria-label="motivo / obs (opcional)" name="obs" placeholder="motivo / obs (opcional)" className="flex-1 rounded-controle border border-borda-forte bg-transparent px-2 py-1 text-sm" />
                      <label className="flex min-h-11 items-center gap-2 text-sm">
                        <input type="checkbox" name="pago_caixa" value="1" defaultChecked className="h-4 w-4" />
                        Pago com dinheiro do caixa
                      </label>
                      <Enviar className="btn-principal text-sm">Acertar o que falta</Enviar>
                    </form>
                  )}
                </div>
              ) : (
                <form action={registrarAcertoEntregador} className="flex flex-wrap items-center gap-2">
                  <input type="hidden" name="entregador_id" value={b.id} />
                  <input type="hidden" name="data" value={data} />
                  <input type="hidden" name="teles_qtd" value={meus.length} />
                  <input type="hidden" name="teles_valor" value={teles} />
                  <input type="hidden" name="recebido_dinheiro" value={rec.Dinheiro} />
                  <input type="hidden" name="recebido_cartao" value={rec.Cartão} />
                  <input type="hidden" name="recebido_pix" value={rec.Pix} />
                  <label className="text-xs text-texto-suave">Fixo (R$)</label>
                  <input name="fixo" defaultValue={fixo} inputMode="decimal" className="w-24 rounded-controle border border-borda-forte bg-transparent px-2 py-1 text-sm" />
                  <label className="text-xs text-texto-suave">Acréscimo (R$)</label>
                  <input name="acrescimo" placeholder="0" inputMode="decimal" className="w-20 rounded-controle border border-borda-forte bg-transparent px-2 py-1 text-sm" />
                  <input aria-label="motivo / obs (opcional)" name="obs" placeholder="motivo / obs (opcional)" className="flex-1 rounded-controle border border-borda-forte bg-transparent px-2 py-1 text-sm" />
                  <label className="flex min-h-11 items-center gap-2 text-sm">
                    <input type="checkbox" name="pago_caixa" value="1" defaultChecked className="h-4 w-4" />
                    Pago com dinheiro do caixa
                  </label>
                  <Enviar className="btn-principal text-sm">Registrar acerto</Enviar>
                </form>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
