import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Icone } from "@/components/icone";
import { Bloco, Cartao, Dado, Explicacao } from "@/components/painel-pecas";
import { Etiqueta } from "@/components/pecas";
import { createClient } from "@/lib/supabase/server";
import { buscarPorLotesOuErro, buscarTodasOuErro, conferir } from "@/lib/supabase/todas";
import { diasEmTexto, faixaDeHora, plural, porcento, publicoEmTexto, quando, situacaoDaCampanha, situacaoDoEnvio, voltou, type PublicoCampanha } from "@/lib/campanhas-tela";
import { moedaBR } from "@/lib/format";
import { listarModelosCompletos } from "@/lib/whatsapp";
import { GUARDADA_TETO, VARIAVEIS, explicarFalhaWpp, type FalhaWpp, type Variavel } from "@/lib/whatsapp-catalogo";
import { JANELA_H, SAIU_OK, retorno, vendasERecompra, type EnvioRetorno } from "@/lib/wpp-retorno";
import { Balao } from "../balao";
import { ListaEnvios } from "../envios";
import { AcoesCampanha } from "./acoes";
import { ConversaCampanha } from "./conversa";
import { Recompra } from "./recompra";
import { TetoCampanha } from "./teto";

export const metadata = { title: "Campanha · Delivery" };
export const dynamic = "force-dynamic";

const STATUS = ["fila", "enviada", "entregue", "lida", "falha", "pulada"] as const;
type Camp = {
  id: string; nome: string; status: string; publico: PublicoCampanha; dias: number[]; hora_ini: string; hora_fim: string;
  cupom: string | null; modelo: string; idioma: string; variaveis: string[]; imagem_url: string | null; total_clientes: number | null;
  criado_em: string; lancada_em: string | null; concluida_em: string | null; max_envios: number | null;
  resposta_texto?: string | null; lembrete_texto?: string | null; lembrete_horas?: number | null;
};

export default async function CampanhaPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const { data: c } = await supabase.from("wpp_campanhas").select("*").eq("id", id).maybeSingle().then(conferir);
  if (!c) notFound();
  const camp = c as Camp;
  const doEnvio = () => supabase.from("wpp_envios").select("id", { count: "exact", head: true }).eq("campanha_id", id);
  const conta = (q: PromiseLike<{ count: number | null; error: unknown }>) => Promise.resolve(q).then((r) => conferir(r).count ?? 0);

  // Uma contagem por situação: a campanha pode ter milhares de linhas.
  const [contagens, guardadas, respostas, lembretes, tocaram, pedRows, { data: recentes }, falhas, { data: cfg }, enviosOk] = await Promise.all([
    Promise.all(STATUS.map((s) => conta(doEnvio().eq("status", s)))),
    conta(doEnvio().eq("status", "pulada").eq("erro", GUARDADA_TETO)),
    conta(doEnvio().not("resposta_em", "is", null)),
    conta(doEnvio().eq("lembrete_ok", true)),
    buscarTodasOuErro<{ id: string }>((de, ate) => supabase.from("wpp_envios").select("id").eq("campanha_id", id).not("tocou_em", "is", null).order("id").range(de, ate)),
    buscarTodasOuErro<{ id: string; comanda_id: string | null; tipo: string; taxa_entrega: number; desconto: number }>((de, ate) =>
      supabase.from("delivery_pedidos").select("id, comanda_id, tipo, taxa_entrega, desconto").eq("campanha_id", id).eq("status", "entregue").order("id").range(de, ate)),
    supabase.from("wpp_envios").select("id, nome, telefone, status, enviado_em, erro").eq("campanha_id", id).neq("status", "fila").order("enviado_em", { ascending: false, nullsFirst: false }).limit(30).then(conferir),
    buscarTodasOuErro<{ erro: string | null }>((de, ate) => supabase.from("wpp_envios").select("id, erro").eq("campanha_id", id).eq("status", "falha").order("id").range(de, ate)),
    supabase.from("wpp_config").select("preco_marketing").maybeSingle().then(conferir),
    buscarTodasOuErro<EnvioRetorno>((de, ate) =>
      supabase.from("wpp_envios").select("id, cliente_id, enviado_em, criado_em, status").eq("campanha_id", id).in("status", [...SAIU_OK]).order("id").range(de, ate)),
  ]);
  const n = Object.fromEntries(STATUS.map((s, i) => [s, contagens[i]])) as Record<(typeof STATUS)[number], number>;
  const saiu = n.enviada + n.entregue + n.lida, entregues = n.entregue + n.lida;

  const [itens, { vendas, recompra }] = await Promise.all([
    buscarPorLotesOuErro<{ qtd: number; preco_unit: number | null }>(pedRows.map((p) => p.comanda_id).filter((x): x is string => !!x), (l) =>
      supabase.from("pdv_comanda_itens").select("qtd, preco_unit").in("comanda_id", l).limit(1000), 50),
    vendasERecompra(supabase, enviosOk),
  ]);
  const peloLink = pedRows.reduce((s, p) => s + (p.tipo === "retirada" ? 0 : Number(p.taxa_entrega || 0)) - Number(p.desconto || 0), itens.reduce((s, i) => s + Number(i.qtd) * Number(i.preco_unit || 0), 0));
  const compraram = vendas.size, vendido = [...vendas.values()].reduce((t, v) => t + v.valor, 0);
  const precoCfg = (cfg as { preco_marketing: number | null } | null)?.preco_marketing, preco = precoCfg != null ? Number(precoCfg) : null;
  const ret = retorno(saiu, vendido, preco), voltaram = saiu ? voltou(ret?.porReal) : null;

  // Motivos de falha em português, o mais comum primeiro.
  const motivos = new Map<string, { f: FalhaWpp; n: number }>();
  for (const { erro } of falhas) {
    const f = explicarFalhaWpp(erro), k = f.titulo === "Outro motivo" ? `${f.titulo}|${erro ?? ""}` : f.titulo, atual = motivos.get(k);
    if (atual) atual.n++; else motivos.set(k, { f, n: 1 });
  }
  const outras = n.pulada - guardadas, faltouAlguem = motivos.size > 0 || n.pulada > 0;

  const st = situacaoDaCampanha(camp.status), podeMudar = camp.status !== "cancelada";
  const naLista = camp.total_clientes ?? 0, maior = Math.max(naLista, saiu, 1);
  const barras: [string, number, boolean?][] = [["Na lista", naLista], ["Enviadas", saiu], ["Entregues", entregues], ["Leram", n.lida], ["Pelo link", pedRows.length], ["Compraram", compraram, true]];
  const limite = (botao: string) => podeMudar && <TetoCampanha id={camp.id} teto={camp.max_envios} saiu={saiu + n.falha} guardadas={guardadas} botao={botao} />;

  return (
    <div className="pagina">
      <Link href="/delivery/campanhas" className="btn-mini mb-3"><Icone nome="voltar" tamanho={16} /> Campanhas</Link>
      <div className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-3">
        <div className="mr-auto min-w-0">
          <h1 className="titulo-pagina [overflow-wrap:anywhere]">{camp.nome}</h1>
          <p className="mt-1 flex flex-wrap items-center gap-2 text-[15px] text-texto-suave"><Etiqueta tom={st.tom}>{st.nome}</Etiqueta>{camp.concluida_em ? `Terminou em ${quando(camp.concluida_em)}` : camp.lancada_em ? `Lançada em ${quando(camp.lancada_em)}` : "Ainda não foi lançada"}</p>
        </div>
        <AcoesCampanha id={camp.id} status={camp.status} />
      </div>

      <div className="grid items-start gap-4 min-[1100px]:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <div className="grid min-w-0 gap-4">
          <Cartao titulo="Do envio até a compra" direita={
            <Explicacao botao="O que cada número conta" titulo="Do envio até a compra" className="btn-mini">
              <p><b>Na lista</b> é montada na primeira vez que a campanha roda dentro do horário.</p>
              <p><b>Leram</b> só conta quem deixa a confirmação de leitura ligada no WhatsApp.</p>
              <p><b>Pelo link</b> são os pedidos entregues que entraram pelo link da mensagem.</p>
              <p><b>Compraram</b> é quem recebeu e comprou em até {JANELA_H / 24} dias, com ou sem o link: no delivery, no app ou no balcão com o nome na comanda.</p>
            </Explicacao>}>
            <Bloco>
              <dl className="grid gap-2.5">
                {barras.map(([nome, v, forte]) => (
                  <div key={nome} className="grid grid-cols-[88px_minmax(0,1fr)_52px] items-center gap-3 text-[15px]">
                    <dt className="text-texto">{nome}</dt>
                    <dd aria-hidden className="h-[22px] overflow-hidden rounded-md bg-superficie-suave"><span className={`block h-full rounded-md ${forte ? "bg-primaria" : "bg-borda-forte"}`} style={{ width: `${Math.min(100, (v / maior) * 100)}%` }} /></dd>
                    <dd className="text-right font-numero font-semibold text-texto">{nome === "Na lista" && camp.total_clientes == null ? "" : v.toLocaleString("pt-BR")}</dd>
                  </div>
                ))}
              </dl>
              <p className="mt-3 text-[14.5px] text-texto-suave">
                {camp.total_clientes == null ? "A lista é montada quando a campanha começar. " : `${plural(n.fila, "mensagem", "mensagens")} na fila e ${n.falha.toLocaleString("pt-BR")} que ${n.falha === 1 ? "não chegou" : "não chegaram"}. `}
                {pedRows.length > 0 && `Os pedidos pelo link somam ${moedaBR(peloLink)}.`}
              </p>
            </Bloco>
          </Cartao>

          {(camp.resposta_texto || camp.lembrete_texto || tocaram.length > 0) && (
            <ConversaCampanha id={camp.id} resposta={camp.resposta_texto ?? null} lembrete={camp.lembrete_texto ?? null} horas={camp.lembrete_horas ?? 20} podeTestar={podeMudar}
              n={{ tocaram: tocaram.length, respostas, lembretes, compraram: tocaram.filter((t) => vendas.has(t.id)).length, entregues }} />
          )}

          {faltouAlguem && (
            <Cartao titulo="Quem não recebeu">
              {motivos.size > 0 && <Bloco>
                <p className="mb-2 text-[14.5px] text-texto-suave">{[...motivos.values()].every((m) => !m.f.nossa) ? "Nenhuma foi erro do sistema: foi o número do cliente ou uma regra da Meta." : "O que está marcado com “Vale conferir” depende de nós. O resto é do número do cliente ou regra da Meta."}</p>
                <ul className="grid gap-3">
                  {[...motivos.entries()].sort((a, b) => b[1].n - a[1].n).slice(0, 8).map(([k, m]) => (
                    <li key={k}><Dado nome={<b className="font-semibold text-texto">{m.f.titulo}{m.f.nossa && <span className="pilula pilula-urgente ml-2">Vale conferir</span>}</b>}>{m.n}</Dado><p className="text-[14px] text-texto-suave">{m.f.explicacao} {m.f.acao}</p></li>
                  ))}
                </ul>
              </Bloco>}
              {n.pulada > 0 && <Bloco>
                {guardadas > 0 && <Dado nome="Ficaram fora pelo limite">{guardadas.toLocaleString("pt-BR")}</Dado>}
                {outras > 0 && <Dado nome="Não enviadas">{outras.toLocaleString("pt-BR")}</Dado>}
                {outras > 0 && <p className="text-[14px] text-texto-suave">A campanha foi cancelada antes, ou o cliente está marcado como sem benefícios.</p>}
                {guardadas > 0 && <div className="mt-2">{limite("Aumentar o limite")}</div>}
              </Bloco>}
            </Cartao>
          )}

          <Cartao titulo="Últimos envios">
            <ListaEnvios vazio="Nada enviado ainda. A campanha começa no próximo horário marcado." itens={((recentes ?? []) as { id: string; nome: string | null; telefone: string; status: string; enviado_em: string | null; erro: string | null }[]).map((e) => ({
              id: e.id, quem: e.nome ?? e.telefone, sobre: [e.nome && e.telefone, quando(e.enviado_em)].filter(Boolean).join(", "),
              situacao: situacaoDoEnvio(e, vendas.get(e.id)?.valor ?? null), detalhe: e.status === "falha" ? explicarFalhaWpp(e.erro).titulo : undefined,
            }))} />
          </Cartao>
        </div>

        <div className="grid min-w-0 gap-4 max-[1099px]:order-first">
          <section aria-label="Valeu a pena?" className="cartao-foco p-5">
            <h2 className="text-[13.5px] font-semibold text-painel-foco-rotulo">Valeu a pena?</h2>
            <p className="numero-grande mt-1 text-[34px]">{moedaBR(vendido)}</p>
            {saiu === 0 ? <p className="mt-1 text-[15px]">Ainda não saiu nenhuma mensagem.</p> : <>
              <p className="mt-1 text-[15px] leading-normal">Em vendas de {plural(compraram, "cliente", "clientes")}, {porcento(compraram, saiu)} de quem recebeu.{ret && <> Custou {moedaBR(ret.custo)} na Meta{voltaram && <>: voltaram {voltaram} para cada R$ 1,00</>}.{compraram > 0 && <> Cada venda custou {moedaBR(ret.custo / compraram)}.</>}</>}</p>
              <p className="mt-2 text-[13.5px] opacity-80">Parte dessas pessoas compraria mesmo sem a mensagem.</p>
            </>}
            {preco == null && <Link href="/delivery/whatsapp" className="btn-foco mt-3">Informar o preço por mensagem</Link>}
          </section>
          <Recompra recompra={recompra} vendido={vendido} custo={ret?.custo ?? null} />
          <Cartao titulo="Como foi feita">
            <Bloco>
              <Dado nome="Para quem"><span className="font-sans">{publicoEmTexto(camp.publico)}</span></Dado>
              <Dado nome="Quando"><span className="font-sans">{diasEmTexto(camp.dias)}, {faixaDeHora(camp.hora_ini, camp.hora_fim)}</span></Dado>
              <Dado nome="Cupom"><span className="font-sans">{camp.cupom ?? "Sem cupom"}</span></Dado>
              <Dado nome="Limite"><span className="font-sans">{camp.max_envios != null ? plural(camp.max_envios, "mensagem", "mensagens") : "Sem limite"}</span></Dado>
              {camp.lancada_em && camp.concluida_em && <Dado nome="Lançada"><span className="font-sans">{quando(camp.lancada_em)}</span></Dado>}
              {guardadas === 0 && podeMudar && <div className="mt-2">{limite("Mudar o limite")}</div>}
            </Bloco>
            <Bloco titulo="Mensagem"><Suspense fallback={<Mensagem camp={camp} corpo={null} />}><MensagemDaMeta camp={camp} /></Suspense></Bloco>
          </Cartao>
        </div>
      </div>
    </div>
  );
}

/** O texto do modelo mora na Meta: se ela demorar ou não responder, fica só o nome. */
async function MensagemDaMeta({ camp }: { camp: Camp }) {
  const r = await listarModelosCompletos();
  const m = r.ok ? r.modelos.find((x) => x.nome === camp.modelo && x.idioma === camp.idioma) ?? r.modelos.find((x) => x.nome === camp.modelo) : null;
  return <Mensagem camp={camp} corpo={m ? { texto: m.corpo, rodape: m.rodape, botoes: m.botoes, imagem: m.cabecalho === "IMAGE" } : null} />;
}

function Mensagem({ camp, corpo }: { camp: Camp; corpo: { texto: string; rodape: string | null; botoes: string[]; imagem: boolean } | null }) {
  const nome = (v: string | undefined) => (v ? VARIAVEIS[v as Variavel] ?? v : "vazio");
  return (
    <>
      <p className="mb-2 text-[14.5px] text-texto-suave">Modelo {camp.modelo}{!corpo && camp.variaveis?.length > 0 && `. Entra no texto: ${camp.variaveis.map(nome).join(", ")}`}</p>
      {corpo && <Balao texto={corpo.texto.replace(/\{\{(\d+)\}\}/g, (_, i) => (camp.variaveis?.[Number(i) - 1] === "cupom" && camp.cupom ? camp.cupom : `[${nome(camp.variaveis?.[Number(i) - 1])}]`))} rodape={corpo.rodape} botoes={corpo.botoes} imagem={corpo.imagem ? camp.imagem_url : null} />}
    </>
  );
}
