import Link from "next/link";
import { Icone } from "@/components/icone";
import { Cartao, Explicacao, Numeros } from "@/components/painel-pecas";
import { Etiqueta, Filtro, Filtros } from "@/components/pecas";
import { createClient } from "@/lib/supabase/server";
import { buscarPorLotesOuErro, buscarTodasOuErro, conferir } from "@/lib/supabase/todas";
import { plural, publicoEmTexto, situacaoDaCampanha, voltou, type PublicoCampanha } from "@/lib/campanhas-tela";
import { dataBR, moedaBR } from "@/lib/format";
import { JANELA_H, SAIU_OK, retorno, vendasDepois, type EnvioRetorno } from "@/lib/wpp-retorno";

export const metadata = { title: "Campanhas · Delivery" };

const GRADE = "grid items-center gap-x-3.5 gap-y-1 grid-cols-[minmax(0,1fr)_auto] @[860px]:grid-cols-[minmax(0,1.5fr)_104px_104px_104px_92px_minmax(0,1.1fr)_20px]";
const diaSP = (iso: string) => dataBR(new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date(iso)));

function inicioPeriodo(p: string) {
  const hoje = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
  if (p === "30") return new Date(Date.now() - 30 * 86400000).toISOString();
  if (p === "tudo") return "2000-01-01T00:00:00Z";
  return new Date(`${hoje.slice(0, 7)}-01T00:00:00-03:00`).toISOString(); // mês atual
}

type Camp = { id: string; nome: string; status: string; publico: PublicoCampanha; criado_em: string; total_clientes: number | null };
type Soma = { enviadas: number; compraram: number; valor: number };

export default async function CampanhasPage({ searchParams }: { searchParams: Promise<{ periodo?: string }> }) {
  const { periodo: pedido } = await searchParams;
  const periodo = pedido === "30" || pedido === "tudo" ? pedido : "mes";
  const desde = inicioPeriodo(periodo);
  const supabase = await createClient();

  const [{ data: campRows }, { count: enviadas }, pedidos, { data: cfg }] = await Promise.all([
    supabase.from("wpp_campanhas").select("id, nome, status, publico, criado_em, total_clientes").order("criado_em", { ascending: false }).limit(100).then(conferir),
    supabase.from("wpp_envios").select("id", { count: "exact", head: true }).not("campanha_id", "is", null).in("status", [...SAIU_OK]).gte("enviado_em", desde).then(conferir),
    buscarTodasOuErro<{ id: string; comanda_id: string | null; tipo: string; taxa_entrega: number; desconto: number }>((de, ate) =>
      supabase.from("delivery_pedidos").select("id, comanda_id, tipo, taxa_entrega, desconto").not("campanha_id", "is", null).eq("status", "entregue").gte("entregue_em", desde).order("id").range(de, ate)),
    supabase.from("wpp_config").select("preco_marketing").maybeSingle().then(conferir),
  ]);
  const precoCfg = (cfg as { preco_marketing: number | null } | null)?.preco_marketing, preco = precoCfg != null ? Number(precoCfg) : null;
  const campanhas = (campRows as Camp[] | null) ?? [], ids = campanhas.map((c) => c.id);

  // Vendido pelo link = itens + entrega − desconto dos pedidos que vieram das campanhas.
  const [itens, envios] = await Promise.all([
    buscarPorLotesOuErro<{ comanda_id: string; qtd: number; preco_unit: number | null }>(pedidos.map((p) => p.comanda_id).filter((x): x is string => !!x), (l) =>
      supabase.from("pdv_comanda_itens").select("comanda_id, qtd, preco_unit").in("comanda_id", l).limit(1000), 50),
    ids.length ? buscarTodasOuErro<EnvioRetorno & { campanha_id: string }>((de, ate) =>
      supabase.from("wpp_envios").select("id, campanha_id, cliente_id, enviado_em, criado_em, status").in("campanha_id", ids).in("status", [...SAIU_OK]).order("id").range(de, ate)) : Promise.resolve([]),
  ]);
  const pelosItens = itens.reduce((s, i) => s + Number(i.qtd) * Number(i.preco_unit || 0), 0);
  const peloLink = pedidos.reduce((s, p) => s + (p.tipo === "retirada" ? 0 : Number(p.taxa_entrega || 0)) - Number(p.desconto || 0), pelosItens);

  // Por campanha e no período: quantas saíram e quem comprou depois.
  const vendas = await vendasDepois(supabase, envios);
  const porCamp = new Map<string, Soma>(), noPeriodo: Soma = { enviadas: 0, compraram: 0, valor: 0 };
  for (const e of envios) {
    const r = porCamp.get(e.campanha_id) ?? { enviadas: 0, compraram: 0, valor: 0 }, v = vendas.get(e.id);
    porCamp.set(e.campanha_id, r);
    for (const s of (e.enviado_em ?? e.criado_em) >= desde ? [r, noPeriodo] : [r]) {
      s.enviadas++;
      if (v) { s.compraram++; s.valor += v.valor; }
    }
  }
  const ret = retorno(noPeriodo.enviadas, noPeriodo.valor, preco);

  return (
    <div className="pagina">
      <div className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-3">
        <div className="mr-auto min-w-0"><h1 className="titulo-pagina">Campanhas</h1><p className="mt-0.5 text-[15px] text-texto-suave">Mensagens no WhatsApp para um grupo de clientes, no horário que você marcar.</p></div>
        <Explicacao botao="Como contamos" titulo="Como contamos as campanhas" className="btn-secundario max-sm:flex-1">
          <p><b>Compraram</b> conta quem recebeu a mensagem e comprou em até {JANELA_H / 24} dias, com ou sem o link: no delivery, no app ou no balcão com o nome na comanda.</p>
          <p><b>Pedidos pelo link</b> são os que entraram pelo link da mensagem e já foram entregues.</p>
          <p><b>Retorno</b> é quanto essas pessoas compraram para cada R$ 1,00 gasto na Meta. Parte delas compraria mesmo sem a mensagem.</p>
        </Explicacao>
        <Link href="/delivery/campanhas/nova" className="btn-principal max-sm:flex-1">Nova campanha</Link>
      </div>
      <Filtros rotulo="Período dos números" rola className="mb-3.5">
        {[["mes", "Mês atual"], ["30", "30 dias"], ["tudo", "Tudo"]].map(([v, r]) => <Filtro key={v} ativo={periodo === v} href={`/delivery/campanhas?periodo=${v}`}>{r}</Filtro>)}
      </Filtros>
      <Numeros itens={[
        { nome: "Mensagens", valor: (enviadas ?? 0).toLocaleString("pt-BR"), sobre: `${plural(campanhas.filter((c) => c.criado_em >= desde).length, "campanha criada", "campanhas criadas")}` },
        { nome: "Pedidos pelo link", valor: String(pedidos.length), sobre: moedaBR(peloLink) },
        { nome: "Compraram", valor: String(noPeriodo.compraram), sobre: "com ou sem o link" },
        { nome: "Vendas", valor: moedaBR(noPeriodo.valor), sobre: "de quem recebeu", destaque: true },
        { nome: "Custo na Meta", valor: ret ? moedaBR(ret.custo) : "Falta o preço" },
        { nome: "Retorno", valor: voltou(ret?.porReal) ?? "Sem conta", sobre: "para cada R$ 1,00" },
      ]} />
      {preco == null && <p className="mb-4 rounded-controle bg-aviso-fundo px-3.5 py-3 text-[14.5px] text-aviso-texto">Para ver o custo e o retorno, informe o preço por mensagem em <Link href="/delivery/whatsapp" className="link">Modelos e limites</Link>.</p>}

      <Cartao titulo="Todas as campanhas">
        {campanhas.length === 0 ? <p className="border-t border-borda px-5 py-10 text-center text-texto-suave">Nenhuma campanha ainda. Toque em Nova campanha para criar a primeira.</p> : (
          <div className="px-2 pb-2">
            <div aria-hidden className={`${GRADE} rotulo hidden px-3 pb-2 @[860px]:grid`}><span>Campanha</span><span>Situação</span><span className="text-right">Enviadas</span><span className="text-right">Custo</span><span className="text-right">Compraram</span><span className="text-right">Vendas</span><span /></div>
            <ul>
              {campanhas.map((c) => {
                const st = situacaoDaCampanha(c.status), r = porCamp.get(c.id) ?? { enviadas: 0, compraram: 0, valor: 0 }, x = retorno(r.enviadas, r.valor, preco), saiu = r.enviadas > 0;
                const lista = c.total_clientes != null ? `de ${c.total_clientes.toLocaleString("pt-BR")} na lista` : "lista ainda não montada", voltaram = saiu ? voltou(x?.porReal) : null;
                return (
                  <li key={c.id} className={`${GRADE} relative min-h-[66px] border-t border-borda px-3 py-2.5 hover:bg-superficie-suave`}>
                    <span className="min-w-0">
                      <Link href={`/delivery/campanhas/${c.id}`} className="block text-[15.5px] font-semibold text-texto [overflow-wrap:anywhere] after:absolute after:inset-0 after:rounded-controle after:content-['']">{c.nome}</Link>
                      <span className="block text-[13.5px] text-texto-suave">{publicoEmTexto(c.publico)}. Criada em {diaSP(c.criado_em)}</span>
                      <span className="block text-[13.5px] text-texto-suave @[860px]:hidden">{saiu ? `${plural(r.enviadas, "enviada", "enviadas")}, ${plural(r.compraram, "comprou", "compraram")}` : lista}</span>
                    </span>
                    <span className="text-right @[860px]:text-left"><Etiqueta tom={st.tom}>{st.nome}</Etiqueta>{saiu && <b className="mt-1 block font-numero text-[15.5px] font-semibold text-texto @[860px]:hidden">{moedaBR(r.valor)}</b>}</span>
                    <span className="text-right @max-[860px]:hidden"><b className="block font-numero text-[15.5px] font-semibold text-texto">{r.enviadas.toLocaleString("pt-BR")}</b><span className="block text-[13px] text-texto-suave">{lista}</span></span>
                    <span className="text-right font-numero text-[15px] text-texto @max-[860px]:hidden">{saiu && x ? moedaBR(x.custo) : ""}</span>
                    <span className="text-right font-numero text-[15.5px] font-semibold text-texto @max-[860px]:hidden">{saiu ? r.compraram : ""}</span>
                    <span className="text-right @max-[860px]:hidden">{saiu && <><b className="block font-numero text-[15.5px] font-semibold text-texto">{moedaBR(r.valor)}</b>{voltaram && <span className="block text-[13px] text-texto-suave">{voltaram} para cada R$ 1,00</span>}</>}</span>
                    <span aria-hidden className="text-texto-fraco @max-[860px]:hidden"><Icone nome="seguir" tamanho={18} /></span>
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </Cartao>
    </div>
  );
}
