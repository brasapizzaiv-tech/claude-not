import Link from "next/link";
import { ChaveLink, Periodo, Topo } from "@/components/financeiro-pecas";
import { Cartao, Dado, Numeros } from "@/components/painel-pecas";
import { Filtro, Filtros } from "@/components/pecas";
import { createClient } from "@/lib/supabase/server";
import { buscarPorLotesOuErro, buscarTodasOuErro, conferir } from "@/lib/supabase/todas";
import { hojeSP, somarDias } from "@/lib/etiqueta-vencimentos";
import { moedaBR } from "@/lib/format";
import { ListaCurta, VendidosClient, type Linha } from "./vendidos-client";
import { AGRUPAR, ROTULO, type Agrupar } from "./rotulos";

export const metadata = { title: "Produtos vendidos" };

// Hora de virada do turno (antes = dia, depois = noite), em São Paulo.
const VIRADA_NOITE = 17;

type ItemRow = {
  id: string; comanda_id: string; item_id: string | null; descricao: string; qtd: number; preco_unit: number | null;
  criado_em: string; pago: boolean; criado_por: string | null; criado_colab_id: string | null;
};
type ComandaRow = { id: string; numero: number; mesa: string | null; status: string; forma_pagamento: string | null; valor_buffet: number | null; peso: number | null; aberta_em: string; livre: boolean | null };

function horaSP(iso: string) {
  return Number(new Date(iso).toLocaleString("en-US", { timeZone: "America/Sao_Paulo", hour: "2-digit", hour12: false }));
}
const diaSP = (iso: string) => new Date(iso).toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });

export default async function VendidosPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const hoje = hojeSP();
  const de = /^\d{4}-\d{2}-\d{2}$/.test(sp.de ?? "") ? (sp.de as string) : hoje;
  const ate = /^\d{4}-\d{2}-\d{2}$/.test(sp.ate ?? "") ? (sp.ate as string) : de;
  const turno = sp.turno === "dia" || sp.turno === "noite" ? sp.turno : "todos";
  const agrupar: Agrupar = AGRUPAR.includes(sp.agrupar as Agrupar) ? (sp.agrupar as Agrupar) : "produto";
  const soPagos = sp.pagos === "1";

  // Janela em UTC a partir do dia em São Paulo (UTC-3).
  const iniIso = `${de}T03:00:00.000Z`;
  const fimIso = `${somarDias(ate, 1)}T02:59:59.999Z`;

  const supabase = await createClient();

  // O banco devolve no máximo 1000 linhas por consulta: tudo que pode passar
  // disso num período longo vem em páginas (ou em lotes, quando é por id).
  // Antes as comandas de buffet cortavam em 1000 — um mês tem 2,4 mil.
  const itens = await buscarTodasOuErro<ItemRow>((i, f) =>
    supabase
      .from("pdv_comanda_itens")
      .select("id, comanda_id, item_id, descricao, qtd, preco_unit, criado_em, pago, criado_por, criado_colab_id")
      .gte("criado_em", iniIso)
      .lte("criado_em", fimIso)
      .order("criado_em")
      .order("id")
      .range(i, f),
  );

  const comIds = [...new Set(itens.map((i) => i.comanda_id))];
  const [comsItens, comsBuffet, { data: cancel }, { data: pdvItens }, { data: delivs }, { data: excl }] = await Promise.all([
    buscarPorLotesOuErro<ComandaRow>(comIds, (lote) =>
      supabase.from("pdv_comandas").select("id, numero, mesa, status, forma_pagamento, valor_buffet, peso, aberta_em, livre").in("id", lote),
    ),
    buscarTodasOuErro<ComandaRow & { buffet_pago: boolean | null }>((i, f) =>
      supabase.from("pdv_comandas").select("id, numero, mesa, status, forma_pagamento, valor_buffet, peso, aberta_em, livre, buffet_pago").gt("valor_buffet", 0).gte("aberta_em", iniIso).lte("aberta_em", fimIso).order("aberta_em").order("id").range(i, f),
    ),
    supabase.from("pdv_itens_cancelados").select("descricao, qtd, valor, motivo, cancelado_em").gte("cancelado_em", iniIso).lte("cancelado_em", fimIso).then(conferir),
    supabase.from("pdv_itens").select("id, nome, categoria, por_kg").then(conferir),
    supabase.from("delivery_pedidos").select("comanda_id").gte("criado_em", iniIso).lte("criado_em", fimIso).then(conferir),
    supabase.from("pdv_comandas_excluidas").select("comanda_numero, mesa, valor, motivo, excluido_em").gte("excluido_em", iniIso).lte("excluido_em", fimIso).order("excluido_em", { ascending: false }).then(conferir),
  ]);
  const comMap = new Map(((comsItens as ComandaRow[]) ?? []).map((c) => [c.id, c]));
  const catDe = new Map(((pdvItens as { id: string; nome: string; categoria: string | null }[]) ?? []).map((p) => [p.id, p.categoria || "Outros"]));
  const nomeItemDe = new Map(((pdvItens as { id: string; nome: string }[]) ?? []).map((p) => [p.id, p.nome]));
  const porKgIds = new Set(((pdvItens as { id: string; por_kg?: boolean }[]) ?? []).filter((p) => p.por_kg).map((p) => p.id));
  const deliveryComandas = new Set(((delivs as { comanda_id: string | null }[]) ?? []).map((d) => d.comanda_id).filter(Boolean) as string[]);

  // Nomes de quem lançou (usuários e colaboradores).
  const uids = [...new Set(itens.map((i) => i.criado_por).filter(Boolean))] as string[];
  const cids = [...new Set(itens.map((i) => i.criado_colab_id).filter(Boolean))] as string[];
  const [{ data: profs }, { data: colabs }] = await Promise.all([
    uids.length ? supabase.from("profiles").select("id, nome").in("id", uids) : Promise.resolve({ data: [] as { id: string; nome: string }[] }),
    cids.length ? supabase.from("colaboradores").select("id, nome").in("id", cids) : Promise.resolve({ data: [] as { id: string; nome: string }[] }),
  ]);
  const nomeDe = new Map([...((profs as { id: string; nome: string }[]) ?? []), ...((colabs as { id: string; nome: string }[]) ?? [])].map((p) => [p.id, p.nome]));

  const origemDe = (c: ComandaRow | undefined) => {
    if (!c) return "Salão";
    if (deliveryComandas.has(c.id)) return "Delivery";
    const m = (c.mesa || "").toLowerCase();
    if (m.startsWith("balcão") || m.startsWith("balcao")) return "Balcão";
    if (m.startsWith("balança") || m.startsWith("balanca")) return "Balança";
    return "Salão";
  };

  // Linhas "cruas": cada item (e cada buffet) com todas as dimensões.
  // Buffet separado (Rafael, 26/10): a kg, livre que pesou o prato e livre direto (sem pesar).
  let kgPratos = 0, kgPeso = 0;
  type Cru = { produto: string; categoria: string; turno: string; forma: string; garcom: string; origem: string; qtd: number; valor: number; pago: boolean };
  const crus: Cru[] = [];
  for (const it of itens) {
    const c = comMap.get(it.comanda_id);
    if (c?.status === "excluida") continue;
    const h = horaSP(it.criado_em);
    const t = h >= VIRADA_NOITE ? "noite" : "dia";
    if (turno !== "todos" && t !== turno) continue;
    if (soPagos && !it.pago) continue;
    const valor = Math.round(Number(it.qtd) * Number(it.preco_unit ?? 0) * 100) / 100;
    if (it.item_id && porKgIds.has(it.item_id)) { kgPratos++; kgPeso += Number(it.qtd) || 0; }
    const nome = (it.item_id && nomeItemDe.get(it.item_id)) || (it.descricao || "Item").split("\n")[0].trim();
    crus.push({
      produto: it.item_id ? nome : nome.slice(0, 80),
      categoria: it.item_id ? catDe.get(it.item_id) ?? "Outros" : "Pizzas",
      turno: t === "dia" ? "Dia" : "Noite",
      forma: c?.forma_pagamento || (it.pago ? "(não informada)" : "(em aberto)"),
      garcom: (it.criado_por && nomeDe.get(it.criado_por)) || (it.criado_colab_id && nomeDe.get(it.criado_colab_id)) || "—",
      origem: origemDe(c),
      qtd: Number(it.qtd),
      valor,
      pago: !!it.pago,
    });
  }
  // Buffet (balança): uma "venda" por comanda com buffet.
  let buffetPratos = 0, buffetValor = 0;
  let livrePesou = 0, livrePeso = 0, livreDireto = 0;
  const livrePorDia = new Map<string, { n: number; kg: number; diretos: number }>();
  for (const c of ((comsBuffet as (ComandaRow & { buffet_pago: boolean | null })[]) ?? [])) {
    if (c.status === "excluida") continue;
    const h = horaSP(c.aberta_em);
    const t = h >= VIRADA_NOITE ? "noite" : "dia";
    if (turno !== "todos" && t !== turno) continue;
    if (soPagos && !c.buffet_pago) continue;
    const v = Number(c.valor_buffet) || 0;
    buffetPratos++; buffetValor += v;
    const peso = Number(c.peso) || 0;
    if (!c.livre) { kgPratos++; kgPeso += peso; }
    else if (peso > 0) {
      livrePesou++; livrePeso += peso;
      const d = diaSP(c.aberta_em);
      const x = livrePorDia.get(d) ?? { n: 0, kg: 0, diretos: 0 };
      x.n++; x.kg += peso; livrePorDia.set(d, x);
    } else {
      livreDireto++;
      const d = diaSP(c.aberta_em);
      const x = livrePorDia.get(d) ?? { n: 0, kg: 0, diretos: 0 };
      x.diretos++; livrePorDia.set(d, x);
    }
    crus.push({
      produto: c.livre ? "Buffet livre" : "Buffet a kg",
      categoria: "Buffet",
      turno: t === "dia" ? "Dia" : "Noite",
      forma: c.forma_pagamento || (c.buffet_pago ? "(não informada)" : "(em aberto)"),
      garcom: "Balança",
      origem: origemDe(c),
      qtd: 1,
      valor: v,
      pago: !!c.buffet_pago,
    });
  }

  // Livre direto não tem peso: estima pela média do livre que pesou no mesmo dia
  // (dia sem ninguém pesando o livre usa a média do período).
  const mediaLivre = livrePesou > 0 ? livrePeso / livrePesou : 0;
  let livreEstimado = 0;
  for (const x of livrePorDia.values()) livreEstimado += x.diretos * (x.n > 0 ? x.kg / x.n : mediaLivre);
  const totalKgEstimado = kgPeso + livrePeso + livreEstimado;
  const kgTxt = (n: number) => n.toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const gTxt = (kg: number) => `${Math.round(kg * 1000)} g`;

  // Agrupa pela dimensão escolhida.
  const grupos = new Map<string, Linha>();
  for (const r of crus) {
    const chave = r[agrupar];
    const g = grupos.get(chave) ?? { nome: chave, categoria: agrupar === "produto" ? r.categoria : "", qtd: 0, valor: 0, pagos: 0 };
    g.qtd = Math.round((g.qtd + r.qtd) * 1000) / 1000;
    g.valor = Math.round((g.valor + r.valor) * 100) / 100;
    if (r.pago) g.pagos = Math.round((g.pagos + r.valor) * 100) / 100;
    grupos.set(chave, g);
  }
  const linhas = [...grupos.values()].sort((a, b) => b.valor - a.valor);
  const totalValor = Math.round(crus.reduce((s, r) => s + r.valor, 0) * 100) / 100;
  const totalQtd = Math.round(crus.reduce((s, r) => s + r.qtd, 0) * 1000) / 1000;
  // Cancelados = itens cancelados (com motivo) + comandas excluídas inteiras.
  const cancelados = ((cancel as { descricao: string | null; qtd: number; valor: number; motivo: string | null; cancelado_em: string }[]) ?? []);
  const excluidas = ((excl as { comanda_numero: number | null; mesa: string | null; valor: number; motivo: string | null; excluido_em: string }[]) ?? []);
  const cancelValor = Math.round((cancelados.reduce((s, c) => s + Number(c.valor), 0) + excluidas.reduce((s, c) => s + Number(c.valor), 0)) * 100) / 100;
  const cancelQtd = cancelados.reduce((s, c) => s + Number(c.qtd), 0);
  const quando = (iso: string) => new Date(iso).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }).replace(":", "h");

  const link = (patch: Record<string, string | undefined>) => {
    const q = new URLSearchParams();
    const all = { de, ate, turno, agrupar, pagos: soPagos ? "1" : undefined, ...patch };
    for (const [k, v] of Object.entries(all)) if (v) q.set(k, v);
    return `/financeiro/vendidos?${q.toString()}`;
  };
  const atalhos = [
    { r: "Hoje", de: hoje, ate: hoje },
    { r: "Ontem", de: somarDias(hoje, -1), ate: somarDias(hoje, -1) },
    { r: "7 dias", de: somarDias(hoje, -6), ate: hoje },
    { r: "Este mês", de: `${hoje.slice(0, 7)}-01`, ate: hoje },
  ];
  const n = (q: number, um: string, varios: string) => `${q.toLocaleString("pt-BR")} ${q === 1 ? um : varios}`;
  const pratos = kgPratos + livrePesou + livreDireto;
  const saiuDaConta = [
    ...excluidas.map((e) => ({ nome: `Comanda ${e.comanda_numero ?? "sem número"}`, sobre: [e.mesa, e.motivo, quando(e.excluido_em)], valor: Number(e.valor), em: e.excluido_em })),
    ...cancelados.map((c) => ({ nome: `${Number(c.qtd) === 1 ? "" : `${Number(c.qtd).toLocaleString("pt-BR")} `}${(c.descricao ?? "Item").split("\n")[0]}`, sobre: [c.motivo, quando(c.cancelado_em)], valor: Number(c.valor), em: c.cancelado_em })),
  ].sort((x, y) => y.em.localeCompare(x.em));

  return (
    <div className="pagina">
      <Topo titulo="Produtos vendidos" sobre={`Salão, balcão, balança e delivery, pelo que foi lançado nas comandas. A noite começa às ${VIRADA_NOITE}h.`}>
        <Periodo key={de + ate} de={de} ate={ate} para={link({ de: undefined, ate: undefined }) + "&de={de}&ate={ate}"} />
      </Topo>
      <div className="mb-3 flex flex-wrap items-center gap-x-5 gap-y-2.5">
        <Filtros rotulo="Período">{atalhos.map((a) => <Filtro key={a.r} ativo={de === a.de && ate === a.ate} href={link({ de: a.de, ate: a.ate })}>{a.r}</Filtro>)}</Filtros>
        <Filtros rotulo="Turno">{[["todos", "Dia e noite"], ["dia", "Dia"], ["noite", "Noite"]].map(([v, r]) => <Filtro key={v} ativo={turno === v} href={link({ turno: v })}>{r}</Filtro>)}</Filtros>
        <ChaveLink ligado={soPagos} rotulo="Só o que foi pago" href={link({ pagos: soPagos ? undefined : "1" })} />
      </div>
      <nav aria-label="Ver por" className="mb-4 flex flex-wrap items-center gap-2">
        <span className="mr-1 text-[14.5px] text-texto-suave">Ver por</span>
        {(Object.entries(ROTULO) as [Agrupar, string][]).map(([v, r]) => <Link key={v} href={link({ agrupar: v })} aria-current={agrupar === v ? "page" : undefined} className={agrupar === v ? "btn-grafite border border-transparent !px-3" : "btn-mini"}>{r}</Link>)}
      </nav>
      <Numeros itens={[
        { nome: "Vendido", valor: moedaBR(totalValor), destaque: true },
        { nome: "Itens", valor: totalQtd.toLocaleString("pt-BR") },
        { nome: "Buffet", valor: moedaBR(buffetValor), sobre: `${n(buffetPratos, "prato", "pratos")}${totalKgEstimado ? `, perto de ${kgTxt(totalKgEstimado)} kg` : ""}` },
        { nome: "Cancelado", valor: moedaBR(cancelValor), sobre: `${n(cancelQtd, "item", "itens")} e ${n(excluidas.length, "comanda", "comandas")}` },
      ]} />

      <div className="grid items-start gap-4 min-[1200px]:grid-cols-[minmax(0,1fr)_350px]">
        <VendidosClient linhas={linhas} total={totalValor} agrupar={agrupar} periodo={`${de} a ${ate}`} />
        <div className="flex flex-col gap-4">
          {pratos > 0 && (
            <Cartao titulo="Comida do buffet">
              <div className="border-t border-borda px-5 py-3.5">
                <Dado nome={`A quilo, ${n(kgPratos, "prato", "pratos")}${kgPratos ? `, ${gTxt(kgPeso / kgPratos)} cada` : ""}`}>{kgTxt(kgPeso)} kg</Dado>
                <Dado nome={`Livre pesado, ${n(livrePesou, "prato", "pratos")}${livrePesou ? `, ${gTxt(mediaLivre)} cada` : ""}`}>{kgTxt(livrePeso)} kg</Dado>
                <Dado nome={`Livre sem pesar, ${n(livreDireto, "prato", "pratos")}`}>{livreDireto ? "perto de " : ""}{kgTxt(livreEstimado)} kg</Dado>
                <div className="mt-2 border-t border-borda pt-2"><Dado nome="Total" grande>{kgTxt(totalKgEstimado)} kg</Dado></div>
                {livreDireto > 0 && <p className="mb-3 text-[13.5px] text-texto-suave">Quem não pesa entra pela média do livre pesado no mesmo dia.</p>}
                <Link href="/financeiro/buffet" className="btn-mini mt-1">Livre ou quilo, semana a semana</Link>
              </div>
            </Cartao>
          )}
          {saiuDaConta.length > 0 && (
            <Cartao titulo="Cancelados" direita={<b className="font-numero text-[17px] font-bold text-texto">{moedaBR(cancelValor)}</b>}>
              <ListaCurta itens={saiuDaConta.map((c) => ({ nome: c.nome, sobre: c.sobre.filter(Boolean).join(", "), valor: moedaBR(c.valor) }))} />
            </Cartao>
          )}
        </div>
      </div>
    </div>
  );
}
