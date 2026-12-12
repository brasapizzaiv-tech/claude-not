import Link from "next/link";
import { Icone } from "@/components/icone";
import { createClient } from "@/lib/supabase/server";
import { PUBLICOS, STATUS_CAMPANHA } from "@/lib/whatsapp-catalogo";
import { buscarTodas } from "@/lib/supabase/todas";
import { JANELA_H, SAIU_OK, retorno, textoRetorno, vendasDepois, type EnvioRetorno } from "@/lib/wpp-retorno";

export const metadata = { title: "Campanhas · Delivery" };

const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const dataBR = (iso: string) => new Date(iso).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });


function inicioPeriodo(p: string) {
  const hoje = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
  if (p === "30") return new Date(Date.now() - 30 * 86400000).toISOString();
  if (p === "tudo") return "2000-01-01T00:00:00Z";
  return new Date(`${hoje.slice(0, 7)}-01T00:00:00-03:00`).toISOString(); // mês atual
}

export default async function CampanhasPage({ searchParams }: { searchParams: Promise<{ periodo?: string }> }) {
  const { periodo = "mes" } = await searchParams;
  const desde = inicioPeriodo(periodo);
  const supabase = await createClient();

  const [{ data: campRows }, { count: enviadas }, { data: pedRows }, { data: cfg }] = await Promise.all([
    supabase.from("wpp_campanhas").select("id, nome, status, publico, criado_em, total_clientes").order("criado_em", { ascending: false }).limit(100),
    supabase.from("wpp_envios").select("id", { count: "exact", head: true }).not("campanha_id", "is", null).in("status", ["enviada", "entregue", "lida"]).gte("enviado_em", desde),
    supabase.from("delivery_pedidos").select("id, campanha_id, comanda_id, tipo, taxa_entrega, desconto").not("campanha_id", "is", null).eq("status", "entregue").gte("entregue_em", desde),
    supabase.from("wpp_config").select("preco_marketing").maybeSingle(),
  ]);
  const precoCfg = (cfg as { preco_marketing: number | null } | null)?.preco_marketing;
  const preco = precoCfg != null ? Number(precoCfg) : null;
  type Camp = { id: string; nome: string; status: string; publico: { tipo?: string }; criado_em: string; total_clientes: number | null };
  const campanhas = (campRows as Camp[]) ?? [];
  const pedidos = (pedRows as { id: string; campanha_id: string; comanda_id: string | null; tipo: string; taxa_entrega: number; desconto: number }[]) ?? [];

  // Total vendido = itens + entrega − desconto, dos pedidos que vieram das campanhas.
  const comandas = pedidos.map((p) => p.comanda_id).filter(Boolean) as string[];
  const somaComanda = new Map<string, number>();
  if (comandas.length) {
    const { data: itens } = await supabase.from("pdv_comanda_itens").select("comanda_id, qtd, preco_unit").in("comanda_id", comandas);
    for (const i of (itens ?? []) as { comanda_id: string; qtd: number; preco_unit: number | null }[]) {
      somaComanda.set(i.comanda_id, (somaComanda.get(i.comanda_id) ?? 0) + Number(i.qtd) * Number(i.preco_unit || 0));
    }
  }
  const totalVendido = pedidos.reduce((s, p) => s + (somaComanda.get(p.comanda_id ?? "") ?? 0) + (p.tipo === "retirada" ? 0 : Number(p.taxa_entrega || 0)) - Number(p.desconto || 0), 0);
  const nCampanhas = campanhas.filter((c) => c.criado_em >= desde).length;

  // Por campanha: enviadas e quem comprou depois (em páginas: uma campanha
  // sozinha já passa de 1000 envios e a contagem travava em 1000).
  const ids = campanhas.map((c) => c.id);
  const envios = ids.length
    ? await buscarTodas<EnvioRetorno & { campanha_id: string }>((de, ate) =>
      supabase.from("wpp_envios").select("id, campanha_id, cliente_id, enviado_em, criado_em, status").in("campanha_id", ids).in("status", [...SAIU_OK]).order("id").range(de, ate))
    : [];
  const vendas = await vendasDepois(supabase, envios);
  const porCamp = new Map<string, { enviadas: number; compraram: number; valor: number }>();
  const noPeriodo = { enviadas: 0, compraram: 0, valor: 0 };
  for (const e of envios) {
    const r = porCamp.get(e.campanha_id) ?? { enviadas: 0, compraram: 0, valor: 0 };
    const v = vendas.get(e.id);
    r.enviadas++;
    if (v) { r.compraram++; r.valor += v.valor; }
    porCamp.set(e.campanha_id, r);
    if ((e.enviado_em ?? e.criado_em) >= desde) {
      noPeriodo.enviadas++;
      if (v) { noPeriodo.compraram++; noPeriodo.valor += v.valor; }
    }
  }
  const retPeriodo = retorno(noPeriodo.enviadas, noPeriodo.valor, preco);

  const cartao = "rounded-cartao bg-painel-cartao p-3 text-center";
  return (
    <div className="pagina">
      <Link href="/delivery" className="btn-mini">← Voltar pro painel</Link>
      <div className="mb-4 mt-2 flex flex-wrap items-end gap-3">
        <div>
          <h1 className="flex items-center gap-2 titulo-pagina"><Icone nome="megafone" tamanho={19} /> Campanhas</h1>
          <p className="text-sm text-texto-suave">Mensagens pelo WhatsApp oficial pra grupos de clientes. Saem em lotes, no horário que você marcar.</p>
        </div>
        <div className="ml-auto flex flex-wrap gap-2 text-sm">
          <Link href="/delivery/campanhas/nova" className="btn-principal min-h-11 px-4 text-sm">+ Campanha</Link>
        </div>
      </div>

      <div className="mb-3 flex gap-2 text-sm">
        {[["mes", "Mês atual"], ["30", "Últimos 30 dias"], ["tudo", "Tudo"]].map(([v, r]) => (
          <Link key={v} href={`/delivery/campanhas?periodo=${v}`} className={`filtro ${periodo === v ? "filtro-ativo" : ""}`} aria-current={periodo === v ? "page" : undefined}>{r}</Link>
        ))}
      </div>
      <div className="mb-2 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className={cartao}><div className="text-xs text-texto-suave">Campanhas</div><div className="font-numero text-xl font-semibold">{nCampanhas}</div></div>
        <div className={cartao}><div className="text-xs text-texto-suave">Mensagens enviadas</div><div className="font-numero text-xl font-semibold">{enviadas ?? 0}</div></div>
        <div className={cartao}><div className="text-xs text-texto-suave">Pedidos pelo link</div><div className="font-numero text-xl font-semibold">{pedidos.length}</div></div>
        <div className={cartao}><div className="text-xs text-texto-suave">Vendido pelo link</div><div className="font-numero text-xl font-semibold">{brl(totalVendido)}</div></div>
        <div className={cartao}><div className="text-xs text-texto-suave">Compraram depois</div><div className="font-numero text-xl font-semibold">{noPeriodo.compraram}</div></div>
        <div className={cartao}><div className="text-xs text-texto-suave">Vendas de quem recebeu</div><div className="font-numero text-xl font-semibold">{brl(noPeriodo.valor)}</div></div>
        <div className={cartao}><div className="text-xs text-texto-suave">Custo na Meta</div><div className="font-numero text-xl font-semibold">{retPeriodo ? brl(retPeriodo.custo) : "—"}</div></div>
        <div className="rounded-cartao bg-destaque p-3 text-center"><div className="text-xs text-texto-suave">Retorno</div><div className="font-numero text-xl font-semibold">{retPeriodo ? textoRetorno(retPeriodo.porReal) : "—"}</div></div>
      </div>
      <p className="mb-6 text-xs text-texto-suave">
        &quot;Compraram depois&quot; conta quem recebeu e comprou em até {JANELA_H / 24} dias (delivery, app ou balcão com o nome na comanda), pelo link ou não. Retorno = vendas dessas pessoas pra cada real gasto na Meta.
        {preco == null && <> Pra ver o custo, informe o preço por mensagem em <Link href="/delivery/whatsapp" className="link">Modelos e limites</Link>.</>}
      </p>

      <div className="overflow-x-auto rounded-cartao bg-painel-cartao" tabIndex={0} role="region" aria-label="Tabela (role para os lados se precisar)">
        <table className="w-full min-w-[900px] text-sm">
          <thead className="rotulo text-left">
            <tr><th className="px-3 py-2">Situação</th><th className="px-3 py-2">Nome</th><th className="px-3 py-2">Público</th><th className="px-3 py-2">Criação</th><th className="px-3 py-2 text-right">Clientes</th><th className="px-3 py-2 text-right">Enviadas</th><th className="px-3 py-2 text-right">Compraram</th><th className="px-3 py-2 text-right">Vendas</th><th className="px-3 py-2 text-right">Custo</th><th className="px-3 py-2 text-right">Retorno</th></tr>
          </thead>
          <tbody className="divide-y divide-borda">
            {campanhas.length === 0 && (
              <tr><td colSpan={10} className="px-3 py-10 text-center text-texto-fraco">Nenhuma campanha ainda. Comece criando um modelo de mensagem em Modelos e limites.</td></tr>
            )}
            {campanhas.map((c) => {
              const st = STATUS_CAMPANHA[c.status] ?? { rotulo: c.status, cor: "" };
              const r = porCamp.get(c.id) ?? { enviadas: 0, compraram: 0, valor: 0 };
              const x = retorno(r.enviadas, r.valor, preco);
              return (
                <tr key={c.id}>
                  <td className={`px-3 py-2 font-medium ${st.cor}`}>{st.rotulo}</td>
                  <td className="px-3 py-2"><Link href={`/delivery/campanhas/${c.id}`} className="font-medium hover:underline">{c.nome}</Link></td>
                  <td className="px-3 py-2 text-texto-suave">{PUBLICOS[(c.publico?.tipo ?? "todos") as keyof typeof PUBLICOS] ?? "—"}</td>
                  <td className="px-3 py-2 text-texto-suave">{dataBR(c.criado_em)}</td>
                  <td className="px-3 py-2 text-right">{c.total_clientes ?? "—"}</td>
                  <td className="px-3 py-2 text-right font-numero">{r.enviadas}</td>
                  <td className="px-3 py-2 text-right font-numero">{r.compraram}</td>
                  <td className="px-3 py-2 text-right font-numero">{brl(r.valor)}</td>
                  <td className="px-3 py-2 text-right font-numero">{x ? brl(x.custo) : "—"}</td>
                  <td className="px-3 py-2 text-right font-numero">{x && r.enviadas ? textoRetorno(x.porReal) : "—"}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
