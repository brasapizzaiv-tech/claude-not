import Link from "next/link";
import { notFound } from "next/navigation";
import { Icone } from "@/components/icone";
import { createClient } from "@/lib/supabase/server";
import { GUARDADA_TETO, PUBLICOS, STATUS_CAMPANHA, VARIAVEIS, explicarFalhaWpp, type FalhaWpp, type Variavel } from "@/lib/whatsapp-catalogo";
import { AcoesCampanha } from "./acoes";
import { TetoCampanha } from "./teto";
import { Recompra } from "./recompra";
import { ConversaCampanha } from "./conversa";
import { buscarTodas } from "@/lib/supabase/todas";
import { JANELA_H, SAIU_OK, retorno, textoRetorno, vendasERecompra, type EnvioRetorno } from "@/lib/wpp-retorno";

export const metadata = { title: "Campanha · Delivery" };
export const dynamic = "force-dynamic";

const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const dataHora = (iso: string | null) => (iso ? new Date(iso).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "—");
const NOME_DIA = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
const ROTULO_ENVIO: Record<string, string> = { fila: "Na fila", enviada: "Enviada", entregue: "Entregue", lida: "Lida", falha: "Falhou", pulada: "Não enviada" };
const rotuloEnvio = (status: string, erro: string | null) => (status === "pulada" && erro === GUARDADA_TETO ? "Guardada (teto)" : ROTULO_ENVIO[status] ?? status);

export default async function CampanhaPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const { data: c } = await supabase.from("wpp_campanhas").select("*").eq("id", id).maybeSingle();
  if (!c) notFound();
  const camp = c as {
    id: string; nome: string; status: string; publico: { tipo?: string; dias?: number | null; min?: number | null };
    dias: number[]; hora_ini: string; hora_fim: string; cupom: string | null; modelo: string; variaveis: string[];
    imagem_url: string | null; total_clientes: number | null; criado_em: string; lancada_em: string | null; concluida_em: string | null;
    max_envios: number | null;
    resposta_texto?: string | null; lembrete_texto?: string | null; lembrete_horas?: number | null;
  };

  // Contagem por situação: uma consulta "head" por status (a campanha pode ter milhares de linhas).
  const STATUS = ["fila", "enviada", "entregue", "lida", "falha", "pulada"] as const;
  const contagens = await Promise.all(STATUS.map((s) =>
    supabase.from("wpp_envios").select("id", { count: "exact", head: true }).eq("campanha_id", id).eq("status", s).then((r) => r.count ?? 0)));
  const n = Object.fromEntries(STATUS.map((s, i) => [s, contagens[i]])) as Record<(typeof STATUS)[number], number>;
  const saiu = n.enviada + n.entregue + n.lida;
  // Guardadas pelo teto ("parar depois de N"): parte das "pulada".
  const { count: guardadas } = await supabase.from("wpp_envios").select("id", { count: "exact", head: true })
    .eq("campanha_id", id).eq("status", "pulada").eq("erro", GUARDADA_TETO);

  const [{ data: pedRows }, { data: recentes }, { data: falhas }, { data: cfg }, enviosOk] = await Promise.all([
    supabase.from("delivery_pedidos").select("id, comanda_id, tipo, taxa_entrega, desconto, status").eq("campanha_id", id),
    supabase.from("wpp_envios").select("id, nome, telefone, status, enviado_em, erro").eq("campanha_id", id).neq("status", "fila").order("enviado_em", { ascending: false, nullsFirst: false }).limit(30),
    supabase.from("wpp_envios").select("erro").eq("campanha_id", id).eq("status", "falha").limit(500),
    supabase.from("wpp_config").select("preco_marketing").maybeSingle(),
    // Quem recebeu (pode passar de 1000: em páginas).
    buscarTodas<EnvioRetorno>((de, ate) =>
      supabase.from("wpp_envios").select("id, cliente_id, enviado_em, criado_em, status").eq("campanha_id", id).in("status", [...SAIU_OK]).order("id").range(de, ate)),
  ]);
  // Valeu a pena? Custo na Meta × o que compraram depois quem recebeu.
  // E a recompra: de quem comprou depois da mensagem, quem pediu de novo.
  const { vendas: vendasDepoisDe, recompra } = await vendasERecompra(supabase, enviosOk);
  const compraram = vendasDepoisDe.size;
  const vendidoDepois = [...vendasDepoisDe.values()].reduce((t, v) => t + v.valor, 0);
  // Botão da campanha (0357): quem tocou, o que saiu de resposta e de lembrete.
  const [tocaramRows, { count: respostas }, { count: lembretes }] = await Promise.all([
    buscarTodas<{ id: string }>((de, ate) => supabase.from("wpp_envios").select("id").eq("campanha_id", id).not("tocou_em", "is", null).order("id").range(de, ate)).catch(() => []),
    supabase.from("wpp_envios").select("id", { count: "exact", head: true }).eq("campanha_id", id).not("resposta_em", "is", null),
    supabase.from("wpp_envios").select("id", { count: "exact", head: true }).eq("campanha_id", id).eq("lembrete_ok", true),
  ]);
  const temBotao = !!(camp.resposta_texto || camp.lembrete_texto || tocaramRows.length);
  const preco = (cfg as { preco_marketing: number | null } | null)?.preco_marketing;
  const ret = retorno(saiu, vendidoDepois, preco != null ? Number(preco) : null);
  const pedidos = ((pedRows ?? []) as { id: string; comanda_id: string | null; tipo: string; taxa_entrega: number; desconto: number; status: string }[]).filter((p) => p.status === "entregue");
  const comandas = pedidos.map((p) => p.comanda_id).filter(Boolean) as string[];
  const soma = new Map<string, number>();
  if (comandas.length) {
    const { data: itens } = await supabase.from("pdv_comanda_itens").select("comanda_id, qtd, preco_unit").in("comanda_id", comandas);
    for (const i of (itens ?? []) as { comanda_id: string; qtd: number; preco_unit: number | null }[]) soma.set(i.comanda_id, (soma.get(i.comanda_id) ?? 0) + Number(i.qtd) * Number(i.preco_unit || 0));
  }
  const vendido = pedidos.reduce((s, p) => s + (soma.get(p.comanda_id ?? "") ?? 0) + (p.tipo === "retirada" ? 0 : Number(p.taxa_entrega || 0)) - Number(p.desconto || 0), 0);

  // Motivos de falha em português, agrupados (o mais comum primeiro).
  const motivos = new Map<string, { f: FalhaWpp; n: number }>();
  for (const f of (falhas ?? []) as { erro: string | null }[]) {
    const ex = explicarFalhaWpp(f.erro);
    const k = ex.titulo === "Outro motivo" ? `${ex.titulo}|${f.erro ?? ""}` : ex.titulo;
    const atual = motivos.get(k);
    if (atual) atual.n++; else motivos.set(k, { f: ex, n: 1 });
  }
  const totalFalhas = [...motivos.values()].reduce((s, m) => s + m.n, 0);
  const falhasDaMeta = [...motivos.values()].filter((m) => !m.f.nossa).reduce((s, m) => s + m.n, 0);

  const st = STATUS_CAMPANHA[camp.status] ?? { rotulo: camp.status, cor: "" };
  const publico = (PUBLICOS[(camp.publico?.tipo ?? "todos") as keyof typeof PUBLICOS] ?? "—")
    .replace("X dias", `${camp.publico?.dias ?? "X"} dias`).replace("X vezes", `${camp.publico?.min ?? "X"} vezes`);
  const cartao = "rounded-cartao bg-painel-cartao p-3 text-center";
  const num = (rot: string, v: string | number, dica?: string) => (
    <div className={cartao} title={dica}><div className="text-xs text-texto-suave">{rot}</div><div className="font-numero text-xl font-semibold">{v}</div></div>
  );

  return (
    <div className="pagina">
      <Link href="/delivery/campanhas" className="btn-mini">← Voltar pras campanhas</Link>
      <div className="mb-4 mt-2 flex flex-wrap items-start gap-3">
        <div className="min-w-0">
          <h1 className="flex items-center gap-2 titulo-pagina"><Icone nome="megafone" tamanho={19} /> {camp.nome}</h1>
          <p className={`text-sm font-medium ${st.cor}`}>{st.rotulo}</p>
        </div>
        <div className="ml-auto"><AcoesCampanha id={camp.id} status={camp.status} /></div>
      </div>

      <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {num("Clientes", camp.total_clientes ?? "—", "Montado na primeira rodada dentro do horário")}
        {num("Na fila", n.fila)}
        {num("Enviadas", saiu)}
        {num("Entregues", n.entregue + n.lida)}
        {num("Lidas", n.lida, "Só conta quem deixa a confirmação de leitura ligada")}
        {num("Falharam", n.falha)}
        {num("Pedidos", pedidos.length, "Pedidos entregues que vieram pelo link desta campanha")}
        {num("Total vendido", brl(vendido))}
      </div>

      <div className="mb-4 rounded-cartao bg-painel-cartao p-4 text-sm">
        <p className="font-semibold">Valeu a pena?</p>
        <p className="mb-3 text-texto-suave">Quanto a campanha custou na Meta × quanto compraram, em até {JANELA_H / 24} dias depois de receber, as pessoas que receberam (delivery, app ou balcão com o nome na comanda; pelo link ou não).</p>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-cartao bg-painel-fundo p-3"><div className="rotulo">Custo na Meta</div><div className="font-numero text-xl font-semibold">{ret ? brl(ret.custo) : "—"}</div>{ret && <div className="text-xs text-texto-suave">{saiu} × {brl(Number(preco))}</div>}</div>
          <div className="rounded-cartao bg-painel-fundo p-3"><div className="rotulo">Compraram depois</div><div className="font-numero text-xl font-semibold">{compraram}{saiu ? <span className="ml-1 text-sm text-texto-suave">{Math.round((compraram / saiu) * 100)}%</span> : null}</div></div>
          <div className="rounded-cartao bg-painel-fundo p-3"><div className="rotulo">Vendas dessas pessoas</div><div className="font-numero text-xl font-semibold">{brl(vendidoDepois)}</div>{ret && compraram > 0 && <div className="text-xs text-texto-suave">custo por venda {brl(ret.custo / compraram)}</div>}</div>
          <div className="rounded-cartao bg-destaque p-3"><div className="rotulo">Retorno</div><div className="font-numero text-xl font-semibold">{ret ? textoRetorno(ret.porReal) : "—"}</div><div className="text-xs text-texto-suave">vendas pra cada real gasto</div></div>
        </div>
        {ret == null && <p className="mt-2 text-texto-suave">Pra ver o custo e o retorno, informe o preço por mensagem de marketing em <Link href="/delivery/whatsapp" className="link">Modelos e limites</Link>.</p>}
        <p className="mt-2 text-xs text-texto-suave">Parte dessas pessoas compraria mesmo sem a mensagem; os pedidos que vieram pelo link da campanha estão nos números de cima.</p>
      </div>

      <Recompra recompra={recompra} vendido={vendidoDepois} custo={ret?.custo ?? null} />

      {temBotao && (
        <ConversaCampanha
          id={camp.id} resposta={camp.resposta_texto ?? null} lembrete={camp.lembrete_texto ?? null} horas={camp.lembrete_horas ?? 20}
          podeTestar={camp.status !== "cancelada"}
          n={{ tocaram: tocaramRows.length, respostas: respostas ?? 0, lembretes: lembretes ?? 0, compraram: tocaramRows.filter((t) => vendasDepoisDe.has(t.id)).length, entregues: n.entregue + n.lida }}
        />
      )}

      <div className="mb-4 grid gap-3 rounded-cartao bg-painel-cartao p-4 text-sm sm:grid-cols-2">
        <div><span className="text-texto-suave">Público: </span>{publico}</div>
        <div><span className="text-texto-suave">Envio: </span>{[...(camp.dias ?? [])].sort().map((d) => NOME_DIA[d]).join(", ")} das {camp.hora_ini?.slice(0, 5)} às {camp.hora_fim?.slice(0, 5)}</div>
        <div><span className="text-texto-suave">Modelo: </span>{camp.modelo}</div>
        <div><span className="text-texto-suave">Cupom: </span>{camp.cupom ?? "sem cupom"}</div>
        <div className="sm:col-span-2"><span className="text-texto-suave">Variáveis: </span>{(camp.variaveis ?? []).map((v, i) => `{{${i + 1}}} ${VARIAVEIS[v as Variavel] ?? v}`).join(" · ") || "nenhuma"}</div>
        <TetoCampanha id={camp.id} teto={camp.max_envios} saiu={saiu + n.falha} guardadas={guardadas ?? 0} podeMudar={camp.status !== "cancelada"} />
        <div><span className="text-texto-suave">Lançada: </span>{dataHora(camp.lancada_em)}</div>
        <div><span className="text-texto-suave">Concluída: </span>{dataHora(camp.concluida_em)}</div>
      </div>

      {motivos.size > 0 && (
        <div className="mb-4 rounded-cartao bg-painel-cartao p-4 text-sm">
          <p className="font-semibold">Por que {totalFalhas === 1 ? "1 mensagem não chegou" : `${totalFalhas} mensagens não chegaram`}</p>
          {falhasDaMeta === totalFalhas ? (
            <p className="mb-3 text-texto-suave">Nenhuma foi erro do sistema: foi o número do cliente ou uma regra da própria Meta.</p>
          ) : (
            <p className="mb-3 text-texto-suave">Os itens com etiqueta vermelha dependem de nós; os outros são do número do cliente ou regra da Meta.</p>
          )}
          <ul className="space-y-3">
            {[...motivos.entries()].sort((a, b) => b[1].n - a[1].n).slice(0, 8).map(([k, { f, n }]) => (
              <li key={k}>
                <p>
                  <b className="font-numero">{n}×</b> <b>{f.titulo}</b>{" "}
                  <span className={`pilula ${f.nossa ? "pilula-urgente" : "pilula-neutra"}`}>{f.nossa ? "vale conferir" : "não é erro nosso"}</span>
                </p>
                <p className="text-texto-suave">{f.explicacao} {f.acao}</p>
              </li>
            ))}
          </ul>
        </div>
      )}

      <h2 className="mb-2 font-semibold">Últimos envios</h2>
      <div className="overflow-x-auto rounded-cartao bg-painel-cartao" tabIndex={0} role="region" aria-label="Tabela (role para os lados se precisar)">
        <table className="w-full min-w-[520px] text-sm">
          <thead className="rotulo text-left"><tr><th className="px-3 py-2">Cliente</th><th className="px-3 py-2">WhatsApp</th><th className="px-3 py-2">Situação</th><th className="px-3 py-2">Quando</th></tr></thead>
          <tbody className="divide-y divide-borda">
            {((recentes ?? []) as { id: string; nome: string | null; telefone: string; status: string; enviado_em: string | null; erro: string | null }[]).map((e) => (
              <tr key={e.id}>
                <td className="px-3 py-2">{e.nome ?? "—"}</td>
                <td className="px-3 py-2 text-texto-suave">{e.telefone}</td>
                <td className={`px-3 py-2 ${e.status === "falha" ? "text-urgente-texto" : ""}`} title={e.status === "falha" ? `${explicarFalhaWpp(e.erro).titulo}: ${explicarFalhaWpp(e.erro).explicacao}` : undefined}>{rotuloEnvio(e.status, e.erro)}{e.status === "falha" && <span className="block text-xs text-texto-suave">{explicarFalhaWpp(e.erro).titulo}</span>}</td>
                <td className="px-3 py-2 text-texto-suave">{dataHora(e.enviado_em)}</td>
              </tr>
            ))}
            {(recentes ?? []).length === 0 && <tr><td colSpan={4} className="px-3 py-8 text-center text-texto-fraco">Nada enviado ainda. A campanha começa no próximo horário marcado.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
