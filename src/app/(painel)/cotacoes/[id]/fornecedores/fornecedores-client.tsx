"use client";

// Passo 2 da cotação: quem é convidado, quem já recebeu o link e quem respondeu,
// tudo na mesma lista. Ao lado, quem falta, o prazo e a mensagem.
import { useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { avisar, confirmar } from "@/components/dialogo";
import { BotaoAcao } from "@/components/enviar";
import { gravar } from "@/components/gravar";
import { Icone } from "@/components/icone";
import { Mais, type ItemMais } from "@/components/mais";
import { useNomeEmpresa } from "@/components/nome-empresa";
import { Etiqueta, Filtro, Filtros, type TomEtiqueta } from "@/components/pecas";
import { linkWhatsWeb } from "@/lib/conferencia-cobranca";
import { prazoPadraoDesde, textoPrazo } from "@/lib/cotacao-prazo";
import { filtrarConvites, fraseDoPrazo, MSG_PADRAO, MSG_PADRAO_ANTIGA, prazoCurto, resumoDosConvites, situacaoDoConvite, textoDoConvite, textoDoLembrete, textoHoras, type Etapas, type FiltroConvite, type SituacaoFornecedor } from "@/lib/cotacoes-tela";
import { temWhatsApp } from "@/lib/fornecedores-tela";
import { siteUrl } from "@/lib/site-url";
import { convidarFornecedor, convidarVarios, definirPrazoCotacao, limparEnviadosCotacao, marcarEnviadoCotacao, removerFornecedor, salvarMsgCotacao } from "../../actions";
import { JanelaPrazo, maisHoras } from "../../janela-prazo";
import { Cabecalho, type CotacaoTopo } from "../cabecalho";
import { JanelaLinkUnico, JanelaMensagem, JanelaResposta } from "./janelas";

export type FornecedorLinha = {
  id: string;
  nome: string;
  whatsapp: string | null;
  contato: string | null;
  cobertura: number;
  convidado: boolean;
  token: string | null;
  respondido: boolean;
  enviadoEm: string | null; // link já mandado pelo WhatsApp (salvo no sistema)
  respondidoEm: string | null;
  sempre: boolean; // marcado "Sempre convidar" no cadastro
};
type Linha = FornecedorLinha & { enviado: boolean };

const GRADE = "grid items-center gap-x-3 gap-y-1.5 grid-cols-[44px_minmax(0,1fr)_auto] @[760px]:grid-cols-[44px_minmax(0,1.4fr)_90px_132px_232px]";
const FILTROS: [FiltroConvite, string][] = [["todos", "Todos"], ["mandar", "Falta mandar"], ["semresposta", "Sem resposta"], ["responderam", "Responderam"]];
const SELO: Record<Exclude<SituacaoFornecedor, "fora">, { texto: string; tom: TomEtiqueta }> = {
  respondeu: { texto: "Respondeu", tom: "ok" }, semresposta: { texto: "Sem resposta", tom: "marca" }, mandar: { texto: "Falta mandar", tom: "urgente" },
};
const VAZIO: Record<FiltroConvite, string> = {
  todos: "Nenhum fornecedor ativo vende estes itens. Em Produtos, diga quem vende cada um.",
  mandar: "Todos os convidados já receberam o link.", semresposta: "Ninguém devendo resposta.", responderam: "Ninguém respondeu ainda.",
};

export function FornecedoresClient({ cotacao, etapas, linhas: doSistema, msgSalva, autoConvidados, padraoHoras, verInicial }: {
  cotacao: CotacaoTopo;
  etapas: Etapas;
  linhas: FornecedorLinha[];
  /** Texto da mensagem salvo no sistema (null = nunca personalizado). */
  msgSalva: string | null;
  /** Quem entrou sozinho agora pela marca "Sempre convidar". */
  autoConvidados: string[];
  /** Prazo de sempre: começa a contar no primeiro link mandado. */
  padraoHoras: number | null;
  verInicial: FiltroConvite;
}) {
  const router = useRouter(), { nome: empresa } = useNomeEmpresa(), cotacaoId = cotacao.id, chave = `cot_env_${cotacaoId}`;
  const [filtro, setFiltro] = useState<FiltroConvite>(verInicial);
  const [busca, setBusca] = useState("");
  const [janela, setJanela] = useState<"prazo" | "mensagem" | "unico" | { resposta: FornecedorLinha } | null>(null);
  // Mandados agora, antes de a tela voltar atualizada (a extensão manda vários seguidos).
  const [mandados, setMandados] = useState<Set<string>>(() => new Set());
  const [modelo, setModelo] = useState(msgSalva ?? MSG_PADRAO);
  const linhas: Linha[] = doSistema.map((l) => ({ ...l, enviado: !!l.enviadoEm || mandados.has(l.id) }));
  const convidados = linhas.filter((l) => l.convidado), fora = linhas.filter((l) => !l.convidado);
  const lista = filtrarConvites(linhas, filtro, busca), resumo = resumoDosConvites(linhas);

  // O que ficou guardado só neste navegador (antes de ir para o sistema) sobe uma vez.
  useEffect(() => {
    try {
      const soAqui = (JSON.parse(localStorage.getItem(chave) || "[]") as string[]).filter((id) => doSistema.some((l) => l.id === id && l.convidado && !l.enviadoEm));
      if (soAqui.length) void marcarEnviadoCotacao(cotacaoId, soAqui).then(() => { localStorage.removeItem(chave); router.refresh(); });
      const texto = localStorage.getItem("cot_msg_template");
      if (!msgSalva && texto && texto !== MSG_PADRAO_ANTIGA && texto !== MSG_PADRAO) { setModelo(texto); void salvarMsgCotacao(texto); } // eslint-disable-line react-hooks/set-state-in-effect
    } catch {}
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function marcarMandado(ids: string[]) {
    setMandados((s) => new Set([...s, ...ids]));
    const r = await marcarEnviadoCotacao(cotacaoId, ids).catch(() => null);
    if (!r?.ok) { setMandados((s) => new Set([...s].filter((x) => !ids.includes(x)))); return avisar("Não deu para marcar como mandado.", "Confira a internet. Se a mensagem saiu, toque em Já mandei nos três pontos."); }
    router.refresh();
  }
  // Extensão "Brasa WhatsApp Sender": depois de mandar pelo WhatsApp Web ela avisa a página.
  const marcar = useRef(marcarMandado);
  useEffect(() => { marcar.current = marcarMandado; });
  useEffect(() => {
    const ouvir = (ev: MessageEvent) => { if (ev.source === window && ev.data?.type === "BRASA_WHATS_ENVIADO" && ev.data?.id) void marcar.current([String(ev.data.id)]); };
    window.addEventListener("message", ouvir);
    return () => window.removeEventListener("message", ouvir);
  }, []);

  const linkDe = (l: FornecedorLinha) => (l.token ? `${siteUrl()}/cotar/${l.token}` : "");
  // Prazo na mensagem: o da cotação ou, sem um, o de sempre, que começa a contar neste envio.
  const ate = cotacao.fechada ? null : cotacao.ate ?? (padraoHoras ? prazoPadraoDesde(padraoHoras) : null);
  const dados = (l: FornecedorLinha) => ({ itens: l.cobertura, nome: l.nome, empresa, link: linkDe(l), prazo: ate ? textoPrazo(ate) : "" });
  const zapDe = (l: Linha) => linkWhatsWeb(l.whatsapp, (situacaoDoConvite(l) === "semresposta" ? textoDoLembrete : (d: ReturnType<typeof dados>) => textoDoConvite(modelo, d))(dados(l)));
  const zapConvite = (l: Linha) => linkWhatsWeb(l.whatsapp, textoDoConvite(modelo, dados(l)));
  const aposZap = (l: Linha) => { if (!l.enviado) void marcarMandado([l.id]); };
  const proximo = convidados.find((l) => situacaoDoConvite(l) === "mandar" && temWhatsApp(l)) ?? null;
  const devendo = convidados.filter((l) => situacaoDoConvite(l) === "semresposta" && temWhatsApp(l));

  const feito = async (chamar: () => Promise<unknown>) => { if (await gravar(async () => { await chamar(); return { ok: true as const }; })) router.refresh(); };
  const copiar = (texto: string, nome: string) => navigator.clipboard.writeText(texto).then(() => avisar("Link copiado.", `Agora é só colar na conversa com ${nome}.`), () => avisar("Não deu para copiar.", texto));
  async function tirar(l: Linha) {
    if (l.respondido && !(await confirmar(`Tirar ${l.nome} da cotação?`, { detalhe: "Os preços que já mandou somem de vez.", okTexto: "Tirar", perigo: true }))) return;
    await feito(() => removerFornecedor(cotacaoId, l.id));
  }
  async function zerar() {
    if (!(await confirmar("Marcar todos os links como não mandados?", { detalhe: "Serve para mandar de novo para todo mundo. Quem já respondeu continua com a resposta.", okTexto: "Marcar" }))) return;
    try { localStorage.removeItem(chave); } catch {}
    setMandados(new Set());
    await feito(() => limparEnviadosCotacao(cotacaoId));
  }
  async function maisTempo(h: number) {
    if (await gravar(() => definirPrazoCotacao(cotacaoId, maisHoras(cotacao.ate, h)))) router.refresh();
  }

  const mais: ItemMais[] = [
    ...(fora.length ? [{ nome: `Convidar todos (${fora.length})`, icone: "equipe" as const, dica: "Todos que vendem algum destes itens.", fazer: () => void feito(() => convidarVarios(cotacaoId, fora.map((l) => l.id))) }] : []),
    { nome: "Mandar todos de uma vez", icone: "mandar", dica: "Com a extensão do WhatsApp neste Chrome.", fazer: () => void avisar("Mandar todos de uma vez", "No Chrome com a extensão Brasa WhatsApp Sender e o WhatsApp Web aberto, clique no ícone dela e em Enviar para os pendentes. Ela manda um a um e marca aqui sozinha.") },
    { nome: "Um link para várias empresas", icone: "copiar", dica: "Quando o mesmo vendedor atende mais de uma.", fazer: () => setJanela("unico") },
    { nome: "Mudar o texto da mensagem", icone: "editar", fazer: () => setJanela("mensagem") },
    ...(convidados.some((l) => l.enviado) ? [{ nome: "Marcar todos como não mandados", icone: "desfazer" as const, dica: "Para mandar os links de novo.", fazer: () => void zerar() }] : []),
  ];

  return (
    <div className="pagina">
      <Cabecalho cotacao={cotacao} passo={1} etapas={{ ...etapas, convidados: convidados.length, responderam: convidados.filter((l) => l.respondido).length }}>
        <Mais itens={mais} className="max-sm:order-last" />
        <button type="button" onClick={() => setJanela("prazo")} className="btn-secundario max-sm:flex-1">{cotacao.fechada ? "Reabrir" : cotacao.ate ? "Mudar o prazo" : "Pôr um prazo"}</button>
        <Link href={`/cotacoes/${cotacaoId}/comparar`} className="btn-principal max-sm:order-first max-sm:w-full">Comparar preços</Link>
      </Cabecalho>
      {autoConvidados.length > 0 && <p role="status" className="mb-3.5 rounded-controle bg-destaque px-4 py-3 text-[15px] text-texto">Já convidei os de sempre: <b>{autoConvidados.join(", ")}</b>. Quem entra sozinho se escolhe em Fornecedores, na chave Sempre convidar.</p>}
      {cotacao.fechada && <p className="mb-3.5 rounded-controle bg-superficie-suave px-4 py-3 text-[15px] text-texto">Os links não aceitam mais preço. Para alguém responder agora, toque em Reabrir.</p>}

      <div className="mb-3.5 flex flex-wrap items-center gap-2">
        <Filtros rotulo="Quais fornecedores" rola className="max-w-full">
          {FILTROS.map(([v, nome]) => <Filtro key={v} ativo={filtro === v} contador={filtrarConvites(linhas, v, "").length} aoClicar={() => setFiltro(v)}>{nome}</Filtro>)}
        </Filtros>
        <input type="search" aria-label="Buscar fornecedor" placeholder="Fornecedor" value={busca} onChange={(e) => setBusca(e.target.value)} className="campo min-w-0 max-sm:w-full sm:w-64" />
      </div>

      <div className="grid items-start gap-4 min-[1200px]:grid-cols-[minmax(0,1fr)_392px]">
        <div className="@container cartao min-w-0 p-2 max-[1199px]:order-2">
          {lista.length === 0 ? <p className="p-8 text-center text-texto-suave">{busca.trim() ? `Nenhum fornecedor com “${busca.trim()}”${filtro === "todos" ? " vende estes itens" : " neste filtro"}.` : VAZIO[filtro]}</p> : (
            <>
              <div aria-hidden className={`${GRADE} rotulo hidden px-2 pb-2 pt-2 @[760px]:grid`}><span /><span>Fornecedor</span><span className="text-right">Vende</span><span>Situação</span><span /></div>
              <ul>
                {lista.map((l) => {
                  const s = situacaoDoConvite(l), temZap = temWhatsApp(l), selo = s === "fora" ? null : SELO[s];
                  const detalhe = s === "fora" ? "Não convidado" : [
                    s === "respondeu" ? (l.respondidoEm ? `Respondeu ${prazoCurto(l.respondidoEm)}` : null) : l.enviadoEm ? `Link mandado ${prazoCurto(l.enviadoEm)}` : l.enviado ? "Link mandado agora" : l.sempre ? "Sempre convidado" : null,
                    l.contato, l.whatsapp].filter(Boolean).join(", ");
                  const itens: ItemMais[] = [
                    ...(l.token ? [{ nome: "Copiar o link", icone: "copiar" as const, fazer: () => void copiar(linkDe(l), l.nome) }] : []),
                    ...(s !== "fora" && temZap && l.enviado && !cotacao.fechada ? [{ nome: "Mandar o link de novo", icone: "zap" as const, dica: "Abre o WhatsApp com a primeira mensagem.", fazer: () => { window.open(zapConvite(l), "_blank", "noopener"); } }] : []),
                    ...(s === "mandar" ? [{ nome: "Já mandei", icone: "ok" as const, dica: "Mandou por fora do sistema.", fazer: () => void marcarMandado([l.id]) }] : []),
                    ...(s === "fora" ? [] : [{ nome: "Tirar da cotação", icone: "fechar" as const, fazer: () => void tirar(l) }]),
                  ];
                  return (
                    <li key={l.id} className={`${GRADE} min-h-[60px] border-t border-borda px-2 py-2 first:border-t-0`}>
                      <Convite l={l} aoMudar={() => (l.convidado ? tirar(l) : feito(() => convidarFornecedor(cotacaoId, l.id)))} />
                      <span className="min-w-0">
                        <span className="block text-[15.5px] font-semibold text-texto [overflow-wrap:anywhere]">{l.nome}</span>
                        <span className="block text-[13.5px] text-texto-suave [overflow-wrap:anywhere]">{!temZap && <b className="mr-1.5 font-semibold text-urgente-texto">Sem WhatsApp no cadastro</b>}{detalhe}</span>
                      </span>
                      <span className="text-right text-[15px] text-texto @max-[760px]:text-[13.5px]"><span className="sr-only">Vende </span>{l.cobertura} de {etapas.itens}</span>
                      <span className="@max-[760px]:col-start-2 @max-[760px]:row-start-2">{selo && <Etiqueta tom={selo.tom}>{selo.texto}</Etiqueta>}</span>
                      <span className="flex justify-end gap-2 @max-[760px]:col-span-2 @max-[760px]:col-start-2">
                        {s === "fora" ? <BotaoAcao aoClicar={() => feito(() => convidarFornecedor(cotacaoId, l.id))} aria-label={`Convidar ${l.nome}`} className="btn-mini flex-1">Convidar</BotaoAcao>
                          : s === "respondeu" ? <button type="button" onClick={() => setJanela({ resposta: l })} aria-label={`Ver a resposta de ${l.nome}`} className="btn-mini flex-1">Ver a resposta</button>
                          : !temZap || cotacao.fechada ? <button type="button" onClick={() => void copiar(linkDe(l), l.nome)} aria-label={`Copiar o link de ${l.nome}`} className="btn-mini flex-1">Copiar o link</button>
                          : <a href={zapDe(l)} target="_blank" rel="noopener noreferrer" onClick={() => aposZap(l)} aria-label={`${s === "mandar" ? "Mandar o link para" : "Lembrar"} ${l.nome}`} className={`${s === "mandar" ? "btn-grafite" : "btn-mini"} flex-1`}><Icone nome="zap" tamanho={16} /> {s === "mandar" ? "Mandar o link" : "Lembrar"}</a>}
                        {itens.length ? <Mais sobre={l.nome} itens={itens} /> : <span className="size-11 shrink-0" />}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </>
          )}
        </div>

        <div className="grid min-w-0 gap-4 max-[1199px]:contents">
          <section aria-label="Quem respondeu" className="cartao-foco p-5 max-[1199px]:order-1">
            <p className="text-[15px] font-semibold text-painel-foco-rotulo">Responderam</p>
            <p className="numero-grande mt-1 text-[32px]">{resumo.valor}</p>
            <p className="text-[15px] opacity-80">{resumo.frase}</p>
            {!convidados.length && fora.length > 0 ? <BotaoAcao aoClicar={() => feito(() => convidarVarios(cotacaoId, fora.map((l) => l.id)))} className="btn-foco mt-4 w-full">Convidar todos</BotaoAcao>
              : cotacao.fechada ? null
              : proximo ? <a href={zapDe(proximo)} target="_blank" rel="noopener noreferrer" onClick={() => aposZap(proximo)} className="btn-foco mt-4 w-full gap-2"><Icone nome="zap" tamanho={17} /> Mandar o próximo</a>
              : devendo.length > 0 && filtro !== "semresposta" ? <button type="button" onClick={() => { setFiltro("semresposta"); setBusca(""); }} className="btn-foco mt-4 w-full">Ver quem falta responder</button> : null}
            {proximo && !cotacao.fechada && <p className="mt-2 text-sm opacity-80">Agora: {proximo.nome}. O WhatsApp abre com a mensagem pronta: aperte enviar e volte aqui.</p>}
          </section>
          <section aria-labelledby="titulo-prazo" className="cartao px-5 pb-5 pt-4 max-[1199px]:order-3">
            <h2 id="titulo-prazo" className="font-numero text-lg font-bold text-texto">Prazo</h2>
            <p className="mt-1.5 text-[15px] text-texto">{fraseDoPrazo(cotacao)}.{!cotacao.fechada && (cotacao.ate ? " Depois disso o link fecha sozinho." : padraoHoras ? ` O prazo de sempre (${textoHoras(padraoHoras)}) começa quando o primeiro link for mandado.` : "")}</p>
            <div className="mt-3 flex flex-wrap gap-2">
              {!cotacao.fechada && cotacao.ate && <><BotaoAcao aoClicar={() => maisTempo(2)} className="btn-mini">Mais 2 horas</BotaoAcao><BotaoAcao aoClicar={() => maisTempo(24)} className="btn-mini">Mais 1 dia</BotaoAcao></>}
              <button type="button" onClick={() => setJanela("prazo")} className="btn-mini">{cotacao.fechada ? "Reabrir" : cotacao.ate ? "Outro dia" : "Escolher o prazo"}</button>
            </div>
          </section>
          <section aria-labelledby="titulo-msg" className="cartao px-5 pb-5 pt-4 max-[1199px]:order-3">
            <h2 id="titulo-msg" className="font-numero text-lg font-bold text-texto">Mensagem</h2>
            <p className="mt-2.5 whitespace-pre-line rounded-controle bg-superficie-suave px-3.5 py-3 text-[14.5px] text-texto [overflow-wrap:anywhere]">{textoDoConvite(modelo, { ...dados(proximo ?? convidados[0] ?? linhas[0] ?? VAZIA), link: "(link)" })}</p>
            <div className="mt-3 flex flex-wrap gap-2">
              <button type="button" onClick={() => setJanela("mensagem")} className="btn-mini">Mudar o texto</button>
              <button type="button" onClick={() => setJanela("unico")} className="btn-mini">Um link para várias empresas</button>
            </div>
          </section>
        </div>
      </div>

      {/* A extensão do WhatsApp lê estes links: todos os convidados com número, seja qual for o filtro da tela. */}
      <div hidden>
        {convidados.filter((l) => l.token).map((l) => (
          <a key={l.id} href={zapConvite(l)} data-whatsapp="1" data-telefone={`55${(l.whatsapp ?? "").replace(/\D/g, "")}`} data-fornecedor-id={l.id} data-fornecedor-nome={l.nome} data-enviado={l.enviado || l.respondido ? "1" : "0"}>{l.nome}</a>
        ))}
      </div>
      {janela === "prazo" && <JanelaPrazo cotacao={cotacao} padraoHoras={padraoHoras} onFechar={() => setJanela(null)} />}
      {janela === "mensagem" && <JanelaMensagem modelo={modelo} exemplo={{ ...dados(convidados[0] ?? linhas[0] ?? VAZIA), link: "(link)" }} aoSalvar={(t) => { setModelo(t); setJanela(null); }} onFechar={() => setJanela(null)} />}
      {janela === "unico" && <JanelaLinkUnico convidados={convidados} onFechar={() => setJanela(null)} />}
      {janela && typeof janela === "object" && <JanelaResposta cotacaoId={cotacaoId} fornecedor={janela.resposta} onFechar={() => setJanela(null)} />}
    </div>
  );
}

const VAZIA: FornecedorLinha = { id: "", nome: "Fornecedor", whatsapp: null, contato: null, cobertura: 0, convidado: false, token: null, respondido: false, enviadoEm: null, respondidoEm: null, sempre: false };

/** A caixinha da linha: convida ou tira. */
function Convite({ l, aoMudar }: { l: Linha; aoMudar: () => Promise<void> }) {
  const [espera, comecar] = useTransition();
  return (
    <button type="button" role="checkbox" aria-checked={l.convidado} aria-label={`${l.nome} convidado`} disabled={espera} onClick={() => comecar(aoMudar)} className="grid size-11 place-items-center rounded-controle hover:bg-superficie-suave disabled:cursor-wait disabled:opacity-60">
      <span className={`grid size-[22px] place-items-center rounded-[7px] ${l.convidado ? "bg-primaria text-marca-sobre-primaria" : "border-[1.5px] border-borda-forte"}`}>{espera ? <Icone nome="esperando" tamanho={14} className="animate-spin" /> : l.convidado && <Icone nome="ok" tamanho={16} />}</span>
    </button>
  );
}
