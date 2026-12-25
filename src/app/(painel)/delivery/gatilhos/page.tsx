import Link from "next/link";
import { Icone } from "@/components/icone";
import { createClient } from "@/lib/supabase/server";
import { listarModelosCompletos } from "@/lib/whatsapp";
import { GATILHOS, explicarFalhaWpp } from "@/lib/whatsapp-catalogo";
import { CartoesGatilhos, type GatilhoSalvo } from "./gatilhos-client";
import { buscarTodas } from "@/lib/supabase/todas";
import { JANELA_H, retorno, textoRetorno, vendasDepois, type EnvioRetorno } from "@/lib/wpp-retorno";
import { GATILHO_TESTE } from "@/lib/wpp-botao";
import { hojeSP } from "@/lib/etiqueta-vencimentos";

type EnvioBase = EnvioRetorno & { gatilho: string };
const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

export const metadata = { title: "Gatilhos automáticos · Delivery" };
export const dynamic = "force-dynamic";

const dataHora = (iso: string | null) => (iso ? new Date(iso).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "—");
const ROTULO_ENVIO: Record<string, string> = { fila: "Na fila", enviada: "Enviada", entregue: "Entregue", lida: "Lida", falha: "Falhou", pulada: "Não enviada" };

function trintaDiasAtras() {
  return new Date(Date.now() - 30 * 86400000).toISOString();
}

export default async function GatilhosPage() {
  const supabase = await createClient();
  const desde = trintaDiasAtras();
  const [mods, { data: gRows }, { data: cupRows }, { data: cfg }, contagens, { data: ultimos }] = await Promise.all([
    listarModelosCompletos(),
    supabase.from("wpp_gatilhos").select("chave, ativo, modelo, idioma, variaveis, dias, cupom, imagem_url"),
    supabase.from("cupons").select("codigo, validade, max_usos, usos").eq("ativo", true).order("codigo"),
    supabase.from("wpp_config").select("intervalo_auto_dias, auto_hora_ini, auto_hora_fim, preco_marketing").maybeSingle(),
    // Enviadas em 30 dias: só a contagem de cada gatilho. Antes baixava as
    // linhas (.limit(5000)), mas o banco corta em 1000 — o número travaria ali.
    Promise.all(
      GATILHOS.map((g) =>
        supabase
          .from("wpp_envios")
          .select("id", { count: "exact", head: true })
          .eq("gatilho", g.chave)
          .in("status", ["enviada", "entregue", "lida"])
          .gte("enviado_em", desde)
          .then(({ count }) => [g.chave, count ?? 0] as const),
      ),
    ),
    supabase.from("wpp_envios").select("id, gatilho, cliente_id, nome, telefone, status, enviado_em, criado_em, erro").not("gatilho", "is", null).neq("gatilho", GATILHO_TESTE).order("criado_em", { ascending: false }).limit(40),
  ]);
  // Resultado: quem comprou depois da mensagem (30 dias + o histórico de baixo).
  const envios30 = await buscarTodas<EnvioBase>((de, ate) =>
    supabase.from("wpp_envios").select("id, gatilho, cliente_id, enviado_em, criado_em, status")
      .not("gatilho", "is", null).neq("gatilho", GATILHO_TESTE).in("status", ["enviada", "entregue", "lida"]).gte("enviado_em", desde)
      .order("enviado_em").order("id").range(de, ate),
  );
  const todosEnvios = [...new Map([...envios30, ...((ultimos ?? []) as EnvioBase[])].map((e) => [e.id, e])).values()];
  const vendas = await vendasDepois(supabase, todosEnvios);
  const resumo = new Map<string, { enviadas: number; compraram: number; valor: number }>();
  for (const e of envios30) {
    const r = resumo.get(e.gatilho) ?? { enviadas: 0, compraram: 0, valor: 0 };
    r.enviadas++;
    const v = vendas.get(e.id);
    if (v) { r.compraram++; r.valor += v.valor; }
    resumo.set(e.gatilho, r);
  }
  const agora = Date.parse(new Date().toISOString());
  const linhasResumo = [...resumo.entries()].sort((a, b) => b[1].enviadas - a[1].enviadas);
  const tot = linhasResumo.reduce((t, [, r]) => ({ enviadas: t.enviadas + r.enviadas, compraram: t.compraram + r.compraram, valor: t.valor + r.valor }), { enviadas: 0, compraram: 0, valor: 0 });
  const salvos: Record<string, GatilhoSalvo> = {};
  for (const g of (gRows ?? []) as (GatilhoSalvo & { chave: string })[]) salvos[g.chave] = g;
  const enviados30: Record<string, number> = Object.fromEntries(contagens.filter(([, n]) => n > 0));
  const c = cfg as { intervalo_auto_dias: number; auto_hora_ini: string; auto_hora_fim: string; preco_marketing: number | null } | null;
  const preco = c?.preco_marketing != null ? Number(c.preco_marketing) : null;
  const rTot = retorno(tot.enviadas, tot.valor, preco);
  const titulo = Object.fromEntries(GATILHOS.map((g) => [g.chave, g.titulo]));
  // Gatilho ligado mandando um cupom vencido ou esgotado: o cliente recebe um
  // código que o app recusa (aconteceu numa campanha em 12/12/2026).
  const hoje = hojeSP();
  const cuponsSemUso = new Set(((cupRows as { codigo: string; validade: string | null; max_usos: number | null; usos: number }[] | null) ?? [])
    .filter((x) => (x.validade != null && x.validade < hoje) || (x.max_usos != null && x.usos >= x.max_usos)).map((x) => x.codigo));
  const gatilhosComCupomRuim = Object.entries(salvos).filter(([, g]) => g.ativo && g.cupom && cuponsSemUso.has(g.cupom));

  return (
    <div className="pagina">
      <h1 className="flex items-center gap-2 titulo-pagina"><Icone nome="rapido" tamanho={19} /> Gatilhos automáticos</h1>
      <p className="mb-1 text-sm text-texto-suave">Mensagens que saem sozinhas quando algo acontece com o cliente. Cada uma usa um modelo aprovado pela Meta.</p>
      <p className="mb-4 text-sm text-texto-suave">
        Saem das {c?.auto_hora_ini?.slice(0, 5) ?? "10:00"} às {c?.auto_hora_fim?.slice(0, 5) ?? "20:00"}
        {c?.intervalo_auto_dias ? `, e o mesmo cliente recebe no máximo uma a cada ${c.intervalo_auto_dias} dias` : ""}.{" "}
        <Link href="/delivery/whatsapp" className="link">Mudar em Modelos e limites</Link>
      </p>
      {!mods.ok && <p className="mb-3 rounded-controle bg-urgente-fundo px-3 py-2 text-sm text-urgente-texto">Não consegui ler os modelos na Meta: {mods.erro}</p>}

      {gatilhosComCupomRuim.length > 0 && (
        <p className="mb-3 rounded-controle bg-urgente-fundo px-3 py-2 text-sm text-urgente-texto">
          {gatilhosComCupomRuim.map(([chave, g]) => `“${titulo[chave] ?? chave}” está mandando o cupom ${g.cupom}, que está vencido ou esgotado`).join("; ")}: quem recebe não consegue usar. Mude a data em <Link href="/delivery/cupons" className="link">Cupons</Link> ou escolha outro cupom no gatilho.
        </p>
      )}
      <CartoesGatilhos
        modelos={mods.ok ? mods.modelos : []}
        salvos={salvos}
        cupons={((cupRows as { codigo: string }[]) ?? []).map((x) => x.codigo)}
        enviados30={enviados30}
      />

      <h2 className="mb-1 mt-8 font-semibold">Resultado (últimos 30 dias)</h2>
      <p className="mb-2 text-sm text-texto-suave">Conta como venda quando o cliente comprou em até {JANELA_H / 24} dias depois de receber a mensagem (delivery, app ou balcão com o nome na comanda). Pedido do convênio não conta.</p>
      <div className="mb-2 grid grid-cols-2 gap-3 sm:grid-cols-5">
        <div className="rounded-cartao bg-painel-fundo p-4"><div className="rotulo">Mensagens enviadas</div><div className="numero-grande text-3xl">{tot.enviadas}</div></div>
        <div className="rounded-cartao bg-painel-fundo p-4"><div className="rotulo">Compraram depois</div><div className="numero-grande text-3xl">{tot.compraram}{tot.enviadas ? <span className="ml-2 text-base text-texto-suave">{Math.round((tot.compraram / tot.enviadas) * 100)}%</span> : null}</div></div>
        <div className="rounded-cartao bg-painel-fundo p-4"><div className="rotulo">Vendas</div><div className="numero-grande text-3xl">{brl(tot.valor)}</div></div>
        <div className="rounded-cartao bg-painel-fundo p-4"><div className="rotulo">Custo na Meta</div><div className="numero-grande text-3xl">{rTot ? brl(rTot.custo) : "—"}</div></div>
        <div className="rounded-cartao bg-destaque p-4"><div className="rotulo">Retorno</div><div className="numero-grande text-3xl">{rTot ? textoRetorno(rTot.porReal) : "—"}</div></div>
      </div>
      {preco == null && <p className="mb-2 text-sm text-texto-suave">Pra ver o custo e o retorno, informe o preço por mensagem em <Link href="/delivery/whatsapp" className="link">Modelos e limites</Link>.</p>}
      {linhasResumo.length > 0 && (
        <div className="overflow-x-auto rounded-cartao bg-painel-cartao" tabIndex={0} role="region" aria-label="Resultado por gatilho">
          <table className="w-full min-w-[640px] text-sm">
            <thead className="rotulo text-left"><tr><th className="px-3 py-2">Gatilho</th><th className="px-3 py-2 text-right">Enviadas</th><th className="px-3 py-2 text-right">Compraram</th><th className="px-3 py-2 text-right">Vendas</th><th className="px-3 py-2 text-right">Custo</th><th className="px-3 py-2 text-right">Retorno</th></tr></thead>
            <tbody className="divide-y divide-borda">
              {linhasResumo.map(([g, r]) => (
                <tr key={g}>
                  <td className="px-3 py-2">{titulo[g] ?? g}</td>
                  <td className="px-3 py-2 text-right font-numero">{r.enviadas}</td>
                  <td className="px-3 py-2 text-right font-numero">{r.compraram}{r.enviadas ? <span className="text-texto-suave"> · {Math.round((r.compraram / r.enviadas) * 100)}%</span> : null}</td>
                  <td className="px-3 py-2 text-right font-numero">{brl(r.valor)}</td>
                  {(() => { const x = retorno(r.enviadas, r.valor, preco); return <>
                    <td className="px-3 py-2 text-right font-numero">{x ? brl(x.custo) : "—"}</td>
                    <td className="px-3 py-2 text-right font-numero">{x ? textoRetorno(x.porReal) : "—"}</td>
                  </>; })()}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <h2 className="mb-2 mt-8 font-semibold">Histórico de disparos</h2>
      <div className="overflow-x-auto rounded-cartao bg-painel-cartao" tabIndex={0} role="region" aria-label="Tabela (role para os lados se precisar)">
        <table className="w-full min-w-[680px] text-sm">
          <thead className="rotulo text-left"><tr><th className="px-3 py-2">Gatilho</th><th className="px-3 py-2">Cliente</th><th className="px-3 py-2">Situação</th><th className="px-3 py-2">Quando</th><th className="px-3 py-2">Comprou depois?</th></tr></thead>
          <tbody className="divide-y divide-borda">
            {((ultimos ?? []) as { id: string; gatilho: string; cliente_id: string | null; nome: string | null; telefone: string; status: string; enviado_em: string | null; criado_em: string; erro: string | null }[]).map((e) => (
              <tr key={e.id}>
                <td className="px-3 py-2">{titulo[e.gatilho] ?? e.gatilho}</td>
                <td className="px-3 py-2">{e.nome ?? e.telefone}</td>
                <td className={`px-3 py-2 ${e.status === "falha" ? "text-urgente-texto" : ""}`} title={e.status === "falha" ? `${explicarFalhaWpp(e.erro).titulo}: ${explicarFalhaWpp(e.erro).explicacao}` : undefined}>{ROTULO_ENVIO[e.status] ?? e.status}{e.status === "falha" && <span className="block text-xs text-texto-suave">{explicarFalhaWpp(e.erro).titulo}</span>}</td>
                <td className="px-3 py-2 text-texto-suave">{dataHora(e.enviado_em ?? e.criado_em)}</td>
                <td className="px-3 py-2">
                  {(() => {
                    const v = vendas.get(e.id);
                    if (v) return (
                      <>
                        <span className="pilula pilula-ok">Comprou</span>
                        <span className="mt-0.5 block text-xs text-texto-suave">{v.rotulo} · {dataHora(v.em)} · <span className="font-numero">{brl(v.valor)}</span></span>
                      </>
                    );
                    if (!["enviada", "entregue", "lida"].includes(e.status)) return <span className="text-texto-fraco">—</span>;
                    return <span className="text-texto-fraco">{agora - Date.parse(e.enviado_em ?? e.criado_em) > JANELA_H * 3600000 ? "Não" : "Ainda não"}</span>;
                  })()}
                </td>
              </tr>
            ))}
            {(ultimos ?? []).length === 0 && <tr><td colSpan={5} className="px-3 py-8 text-center text-texto-fraco">Nenhum disparo ainda.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
