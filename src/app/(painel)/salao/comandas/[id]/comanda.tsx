"use client";

// A comanda no painel (Etapa 5 da atualização, dez/2026): produtos à esquerda;
// à direita o que falta mandar, o que já foi e quanto falta receber. O pagamento
// é sempre no caixa.
import Link from "next/link";
import { useEffect, useOptimistic, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { avisar, confirmar, perguntar } from "@/components/dialogo";
import { novoUid } from "@/components/delivery-pedido-ui";
import { BotaoAcao } from "@/components/enviar";
import { Icone } from "@/components/icone";
import { Filtro, Filtros } from "@/components/pecas";
import { haQuanto } from "@/lib/caixa-novo";
import { contaDaComanda, contarItens, linhaQueSai, separarItens, trocarObs, type BuffetComanda, type ItemComanda, type LinhaJunta } from "@/lib/comanda-tela";
import { lancarNaComanda, maisUmNaComanda, marcarContaPedida, observarNaComanda, removerBuffetComanda, removerItemComanda, reimprimirPedidoComanda } from "../../actions";
import { useAvisoDeSaida } from "./aviso-saida";
import { FecharPaga, MaisOpcoes, TrocarMesa } from "./janelas";
import { Produtos, type Lancamento, type Menu } from "./produtos";

export type Comanda = {
  id: string; numero: number; mesa: string | null; fechada: boolean; peso: number; livre: boolean; abertaEm: string | null;
  contaPedida: boolean; contaPor: string | null; obs: string | null; atencao: string | null; servicoFechada: number | null;
};

const moeda = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const valor = (n: number) => n.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const hora = (iso: string) => new Date(iso).toLocaleTimeString("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" });
const agoraIso = () => new Date().toISOString();

// O toque aparece na hora; o servidor confirma depois. Se ele recusar, a tela
// volta sozinha ao que está gravado.
type Mudanca = { tipo: "mais"; item: ItemComanda } | { tipo: "tirar"; id: string } | { tipo: "obs"; ids: string[]; obs: string };
function mudarItens(itens: ItemComanda[], m: Mudanca): ItemComanda[] {
  if (m.tipo === "mais") return [...itens, m.item];
  if (m.tipo === "tirar") return itens.filter((i) => i.id !== m.id);
  return itens.map((i) => (m.ids.includes(i.id) ? { ...i, descricao: trocarObs(i.descricao, m.obs) } : i));
}
const gravada = (i: ItemComanda) => !i.id.startsWith("novo-");

/** "Pizza Grande — Calabresa / Coração" → título e o resto embaixo. */
function partesDoNome(l: LinhaJunta): [string, string] {
  const corte = l.itens[0].item_id ? l.nome.indexOf("\n") : l.nome.indexOf(" — ");
  return corte < 0 ? [l.nome, ""] : [l.nome.slice(0, corte), l.nome.slice(corte).replace(/^(\n| — )/, "").replace(/^» /gm, "")];
}

function Nome({ l }: { l: LinhaJunta }) {
  const [titulo, resto] = partesDoNome(l);
  return (
    <div className="min-w-0 flex-1 text-[13px] leading-snug text-texto-suave [overflow-wrap:anywhere]">
      <p className="text-[15px] font-semibold text-texto">{titulo}</p>
      {resto && <p className="whitespace-pre-line">{resto}</p>}
      {l.obs && <p className="font-semibold text-texto-marca-pilula">{l.obs}</p>}
    </div>
  );
}

const Quantidade = ({ n }: { n: number }) => (
  <span className="w-8 shrink-0 font-numero text-[15px] font-bold text-texto-marca">{Number.isInteger(n) ? `${n}×` : ""}</span>
);
const Pago = ({ como }: { como: LinhaJunta["pago"] }) => como && <span className="pilula pilula-ok">{como === "pago" ? "pago" : "pago em parte"}</span>;
const xis = "flex h-11 w-11 shrink-0 items-center justify-center rounded-controle text-texto-fraco hover:bg-urgente-fundo hover:text-urgente-texto";

export function TelaComanda({ comanda, buffet, itens: gravados, mandadoEm, percServico, menu, mesas, agoraServidor }: {
  comanda: Comanda;
  buffet: BuffetComanda;
  itens: ItemComanda[];
  mandadoEm: Record<string, string>;
  percServico: number;
  /** null = comanda fechada: só leitura. */
  menu: Menu | null;
  mesas: string[];
  agoraServidor: number;
}) {
  const router = useRouter();
  const [, comecar] = useTransition();
  const [itens, mudar] = useOptimistic(gravados, mudarItens);
  const [agora, setAgora] = useState(agoraServidor);
  const [janela, setJanela] = useState<"mesa" | "opcoes" | null>(null);
  const [passo, setPasso] = useState<"produtos" | "pedido">("produtos");
  const [recado, setRecado] = useState("");
  const { fechada } = comanda;

  useEffect(() => {
    const r = setInterval(() => setAgora(Date.now()), 30000);
    // Voltou pra esta aba: o garçom ou o caixa podem ter mexido na comanda.
    const voltou = () => { if (!document.hidden) { setAgora(Date.now()); router.refresh(); } };
    document.addEventListener("visibilitychange", voltou);
    return () => { clearInterval(r); document.removeEventListener("visibilitychange", voltou); };
  }, [router]);

  const { falta, direto, pedidos } = separarItens(itens, mandadoEm);
  const nFalta = fechada ? 0 : contarItens(falta);
  const conta = contaDaComanda({ itens, buffet, percServico, servicoFechada: comanda.servicoFechada });
  const temBuffet = buffet.valor > 0 || comanda.peso > 0;
  const buffetIntocado = !buffet.pago && buffet.valorPago <= 0.005;
  const liberarSaida = useAvisoDeSaida(nFalta, comanda.numero);

  function fazer(m: Mudanca, acao: () => Promise<{ ok: boolean; mensagem?: string }>) {
    setRecado("");
    comecar(async () => {
      mudar(m);
      try {
        const r = await acao();
        if (!r.ok) { void avisar(r.mensagem ?? "Não deu certo. Tente de novo."); router.refresh(); }
      } catch {
        void avisar("Sem conexão.", "Confira na lista se a mudança entrou antes de tentar de novo.");
        router.refresh();
      }
    });
  }
  const novo = (item: Omit<ItemComanda, "id" | "lancamento_id" | "criado_em" | "pago" | "valorPago" | "basePago">): Mudanca =>
    ({ tipo: "mais", item: { ...item, id: `novo-${novoUid()}`, lancamento_id: null, criado_em: agoraIso(), pago: false, valorPago: 0, basePago: 0 } });
  const lancar = (l: Lancamento) => fazer(novo(l.item), () => lancarNaComanda(comanda.id, l.linha));
  function maisUm(g: LinhaJunta) {
    const l = g.itens.find(gravada);
    if (l) fazer(novo({ ...l, qtd: 1 }), () => maisUmNaComanda(comanda.id, l.id));
  }
  function tirar(l: ItemComanda) {
    const fd = new FormData();
    fd.set("id", l.id);
    fd.set("comanda_id", comanda.id);
    fazer({ tipo: "tirar", id: l.id }, () => removerItemComanda(fd));
  }
  async function perguntarTirar(g: LinhaJunta) {
    const l = linhaQueSai({ ...g, itens: g.itens.filter(gravada) });
    const [titulo] = partesDoNome(g);
    if (await confirmar(`Tirar ${Number.isInteger(l.qtd) ? `${l.qtd} ` : ""}${titulo} da comanda?`, { detalhe: "Fica registrado em Cancelados.", okTexto: "Tirar o item", perigo: true })) tirar(l);
  }
  async function observar(g: LinhaJunta) {
    const obs = await perguntar(`Observação — ${partesDoNome(g)[0]}`, g.obs, { detalhe: `${g.itens.length > 1 ? `Vale para os ${contarItens([g])} desta linha e sai` : "Sai"} no papel da cozinha. Deixe em branco para tirar.`, okTexto: "Salvar" });
    if (obs == null || obs.trim() === g.obs) return;
    const ids = g.itens.filter(gravada).map((i) => i.id);
    fazer({ tipo: "obs", ids, obs }, () => observarNaComanda(comanda.id, ids, obs));
  }
  async function mandar(lanc: string | null) {
    setRecado("");
    const r = await reimprimirPedidoComanda(comanda.id, lanc).catch(() => ({ ok: false as const, mensagem: "Sem conexão. Confira a internet e tente de novo." }));
    if (!r.ok) { void avisar(r.mensagem); return; }
    setRecado(`${lanc ? "Impresso de novo" : "Mandado para a cozinha"} (${r.vias} ${r.vias === 1 ? "papel" : "papéis"}).`);
    if (!lanc) setPasso("pedido");
  }
  async function marcarConta() {
    const r = await marcarContaPedida(comanda.id, !comanda.contaPedida).catch(() => ({ ok: false as const, mensagem: "Sem conexão. Confira a internet e tente de novo." }));
    if (!r.ok) void avisar(r.mensagem);
    router.refresh();
  }
  async function excluirBuffet() {
    const motivo = await perguntar(`Excluir o buffet de ${moeda(buffet.valor)} desta comanda?`, "", { detalhe: "Escreva o motivo. Ele fica registrado em Cancelados.", obrigatorio: true, perigo: true, okTexto: "Excluir o buffet" });
    if (motivo == null) return;
    if (motivo.trim().length < 3) { void avisar("Informe o motivo (pelo menos 3 letras)."); return; }
    const r = await removerBuffetComanda(comanda.id, motivo);
    if (!r.ok) { void avisar(r.mensagem); return; }
    // Cupom da balança que ficou vazio é apagado: volta pro caixa.
    if (r.apagada) router.replace("/salao/caixa");
    else router.refresh();
  }

  const linhaLancada = (l: LinhaJunta) => (
    <li key={l.chave} className="flex min-h-[46px] items-center gap-2.5 py-1">
      <Quantidade n={l.qtd} />
      <Nome l={l} />
      <Pago como={l.pago} />
      <span className="font-numero text-[15px] font-bold text-texto">{valor(l.valor)}</span>
      {!fechada && !l.pago && l.itens.some(gravada)
        ? <button type="button" onClick={() => void perguntarTirar(l)} aria-label={`Tirar ${partesDoNome(l)[0]}`} className={`${xis} -mr-2`}>✕</button>
        : !fechada && <span className="-mr-2 w-11 shrink-0" />}
    </li>
  );
  const bloco = "border-t border-borda pt-3 first:border-0 first:pt-0";
  const vazia = !temBuffet && itens.length === 0;

  return (
    <div className="pagina caixa-tela">
      <header className="mb-4 flex shrink-0 flex-wrap items-center gap-x-3 gap-y-2 baixa:mb-3">
        <Link href="/salao" aria-label="Voltar para as mesas" className="btn-icone"><Icone nome="voltar" tamanho={18} /></Link>
        <h1 className="titulo-pagina">Comanda {comanda.numero}</h1>
        <span className="pilula pilula-grafite">{comanda.mesa || "Sem mesa"}</span>
        {fechada ? <span className="pilula pilula-neutra">fechada</span> : comanda.abertaEm && <span className="pilula pilula-neutra">{haQuanto(comanda.abertaEm, agora)}</span>}
        {comanda.livre && <span className="pilula pilula-neutra">buffet livre</span>}
        {!fechada && comanda.contaPedida && <span className="pilula">pediu a conta{comanda.contaPor ? ` · ${comanda.contaPor}` : ""}</span>}
        {!fechada && comanda.atencao && <span className="pilula pilula-urgente-solido whitespace-normal"><Icone nome="alerta" tamanho={13} /> {comanda.atencao}</span>}
        {!fechada && comanda.obs && <span className="pilula pilula-neutra whitespace-normal">Obs.: {comanda.obs}</span>}
        {!fechada && (
          <div className="grid w-full grid-cols-3 gap-2 max-sm:[&>button]:!px-1.5 max-sm:[&>button]:!text-[13px] sm:ml-auto sm:flex sm:w-auto sm:flex-wrap">
            <button type="button" onClick={() => setJanela("mesa")} className="btn-secundario text-sm">Trocar de mesa</button>
            <BotaoAcao aoClicar={marcarConta} className="btn-secundario text-sm">{comanda.contaPedida ? "Desmarcar a conta" : "Pediu a conta"}</BotaoAcao>
            <button type="button" onClick={() => setJanela("opcoes")} className="btn-secundario text-sm">Mais opções</button>
          </div>
        )}
      </header>

      {menu && (
        <Filtros rotulo="Partes da comanda" className="mb-3 shrink-0 lg:hidden">
          <Filtro ativo={passo === "produtos"} aoClicar={() => setPasso("produtos")}>Produtos</Filtro>
          <Filtro ativo={passo === "pedido"} contador={nFalta || undefined} urgente={nFalta > 0} aoClicar={() => setPasso("pedido")}>Pedido</Filtro>
        </Filtros>
      )}

      <div className={`grid min-h-0 flex-1 gap-4 baixa:gap-3 ${menu ? "lg:grid-cols-[minmax(0,1fr)_420px]" : "lg:max-w-[520px]"}`}>
        {menu && (
          <section aria-label="Produtos" className={`${passo === "produtos" ? "flex" : "hidden"} min-h-0 min-w-0 flex-col gap-3 lg:flex`}>
            <Produtos menu={menu} soltos={itens.filter((i) => !i.lancamento_id)} aoLancar={lancar} />
          </section>
        )}

        <aside aria-label="Pedido" className={`${!menu || passo === "pedido" ? "flex" : "hidden"} min-h-0 min-w-0 flex-col gap-3.5 lg:flex baixa:gap-2.5`}>
          {nFalta > 0 && (
            <section aria-label="Falta mandar para a cozinha" className="flex flex-col gap-2 rounded-cartao bg-destaque px-[18px] py-4 lg:max-h-[52%] lg:shrink-0 baixa:py-3">
              <div className="flex shrink-0 items-center justify-between gap-3">
                <h2 className="font-numero text-lg font-bold tracking-apertada text-texto">Falta mandar</h2>
                <span className="text-[13px] font-semibold text-texto-marca-pilula">a cozinha ainda não viu</span>
              </div>
              <ul className="-mr-2 flex min-h-0 flex-col gap-2 pr-2 lg:overflow-y-auto">
                {falta.map((l) => {
                  const espera = !l.itens.some(gravada);
                  const nome = partesDoNome(l)[0];
                  return (
                    <li key={l.chave} className="flex items-center gap-2">
                      <Nome l={l} />
                      {l.pago ? <Pago como={l.pago} /> : (
                        <>
                          <button type="button" onClick={() => void observar(l)} disabled={espera} aria-label={`Observação de ${nome}`} title="Observação" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-controle text-texto-suave hover:bg-superficie-suave disabled:opacity-40"><Icone nome="editar" tamanho={17} /></button>
                          <div className="flex shrink-0 items-center gap-0.5 rounded-controle bg-superficie-suave text-texto">
                            <button type="button" onClick={() => tirar(linhaQueSai({ ...l, itens: l.itens.filter(gravada) }))} disabled={espera} aria-label={`Tirar um ${nome}`} className="h-11 w-11 text-xl disabled:opacity-40">−</button>
                            <span className="min-w-[22px] text-center font-numero text-base font-bold">{Number.isInteger(l.qtd) ? l.qtd : 1}</span>
                            <button type="button" onClick={() => maisUm(l)} disabled={espera || !Number.isInteger(l.qtd)} aria-label={`Mais um ${nome}`} className="h-11 w-11 text-xl disabled:opacity-40">+</button>
                          </div>
                        </>
                      )}
                    </li>
                  );
                })}
              </ul>
              <BotaoAcao aoClicar={() => mandar(null)} className="btn-principal mt-1 w-full shrink-0 text-[15px]">
                <Icone nome="imprimir" tamanho={16} /> Mandar para a cozinha ({nFalta})
              </BotaoAcao>
            </section>
          )}

          <section aria-label="Já lançado" className="cartao flex flex-col gap-3 px-[18px] py-4 lg:min-h-0 lg:flex-1 lg:overflow-y-auto baixa:py-3" tabIndex={-1}>
            {recado && <p role="status" className="rounded-controle bg-ok-fundo px-3 py-2 text-sm font-semibold text-ok-texto">{recado}</p>}
            {vazia && <p className="text-sm text-texto-suave">{fechada ? "Nenhum item nesta comanda." : "Nenhum item ainda. Toque nos produtos para lançar."}</p>}
            {!vazia && !temBuffet && direto.length === 0 && pedidos.length === 0 && !fechada && <p className="text-sm text-texto-suave">Nada foi para a cozinha ainda.</p>}
            {(temBuffet || direto.length > 0 || (fechada && falta.length > 0)) && (
              <div className={bloco}>
                <h2 className="font-numero text-[17px] font-bold tracking-apertada text-texto">{direto.length > 0 && !fechada ? "Não passa pela cozinha" : temBuffet && !direto.length ? "Buffet" : "Lançado na comanda"}</h2>
                <ul className="mt-1">
                  {temBuffet && (
                    <li className="flex min-h-[46px] items-center gap-2.5 py-1">
                      <Quantidade n={1} />
                      <span className="min-w-0 flex-1 text-[15px] font-semibold text-texto">Buffet{comanda.peso ? ` (${comanda.peso.toLocaleString("pt-BR", { minimumFractionDigits: 3 })} kg)` : ""}</span>
                      <Pago como={buffet.pago ? "pago" : buffet.valorPago > 0.005 ? "parte" : null} />
                      <span className="font-numero text-[15px] font-bold text-texto">{valor(buffet.valor)}</span>
                      {!fechada && buffetIntocado && buffet.valor > 0
                        ? <BotaoAcao aoClicar={excluirBuffet} aria-label="Excluir o buffet" className={`${xis} -mr-2`}>✕</BotaoAcao>
                        : !fechada && <span className="-mr-2 w-11 shrink-0" />}
                    </li>
                  )}
                  {direto.map(linhaLancada)}
                  {fechada && falta.map(linhaLancada)}
                </ul>
              </div>
            )}
            {pedidos.map((p) => (
              <div key={p.lanc} className={bloco}>
                <div className="flex min-h-11 items-center justify-between gap-2">
                  <h2 className="font-numero text-[17px] font-bold tracking-apertada text-texto">{p.cozinha ? "Na cozinha desde" : "Pedido das"} {hora(p.quando)}</h2>
                  {!fechada && p.cozinha && <BotaoAcao aoClicar={() => mandar(p.lanc)} className="btn-mini !text-sm">Reimprimir</BotaoAcao>}
                </div>
                <ul>{p.linhas.map(linhaLancada)}</ul>
              </div>
            ))}
          </section>

          <section aria-label="Conta" className="cartao-foco flex shrink-0 flex-col gap-3 p-5 baixa:gap-2 baixa:p-4">
            <div className="flex items-end justify-between gap-3">
              <div>
                <p className="text-sm font-semibold text-painel-foco-rotulo">{fechada ? "Total da comanda" : "Falta receber"}</p>
                <p className="numero-grande text-[38px] leading-[1.1] baixa:text-[32px]">{moeda(fechada ? conta.total : conta.falta)}</p>
              </div>
              <dl className="grid grid-cols-[auto_auto] gap-x-2 whitespace-nowrap text-right text-[13px] leading-normal text-painel-foco-suave">
                {conta.servico > 0 && <><dt>Consumo</dt><dd className="font-numero">{moeda(conta.subtotal)}</dd></>}
                {conta.servico > 0 && <><dt>Serviço{!fechada && percServico > 0 ? ` (${percServico}%)` : ""}</dt><dd className="font-numero">{moeda(conta.servico)}</dd></>}
                {!fechada && conta.jaPago > 0.005 && <><dt>Total</dt><dd className="font-numero">{moeda(conta.total)}</dd></>}
                {!fechada && conta.jaPago > 0.005 && <><dt className="font-semibold text-painel-foco-texto">Já pago</dt><dd className="font-numero font-semibold text-painel-foco-texto">{moeda(conta.jaPago)}</dd></>}
              </dl>
            </div>
            {!fechada && (conta.soFaltaFechar
              ? <><p className="text-[13px] text-painel-foco-suave">Tudo já foi pago no caixa. Falta só fechar a comanda.</p><FecharPaga id={comanda.id} className="btn-principal !min-h-[52px] w-full text-[15px]" /></>
              : <Link href={`/salao/caixa?abrir=${comanda.id}`} className="btn-principal !min-h-[52px] w-full text-[15px] baixa:!min-h-[46px]">Receber no caixa</Link>)}
          </section>
        </aside>
      </div>

      {janela === "mesa" && <TrocarMesa comanda={comanda} mesas={mesas} aoFechar={() => setJanela(null)} />}
      {janela === "opcoes" && <MaisOpcoes comanda={comanda} temBuffet={temBuffet} soFaltaFechar={conta.soFaltaFechar} liberarSaida={liberarSaida} aoFechar={() => setJanela(null)} />}
    </div>
  );
}
