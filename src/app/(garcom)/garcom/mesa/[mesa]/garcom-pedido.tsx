"use client";

// O pedido da mesa no app do garçom: escolher os produtos e lançar. O que está no
// pedido fica guardado no celular (../../rascunho) até lançar ou descartar.
import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { avisar, confirmar, perguntar } from "@/components/dialogo";
import { ComboModal, PizzaModal, type CartLine, type Grupo, type Opcao, type PizzaData } from "@/components/delivery-pedido-ui";
import { Icone } from "@/components/icone";
import { pareceVersaoVelha, recarregarUmaVez } from "@/components/vigia-versao";
import { bate, buscarPizzas } from "@/lib/busca-cardapio";
import { acertar, contarItens, mudouDepois, tirarUm, totalDe, type Rascunho } from "@/lib/garcom-rascunho";
import { fmtKg, lerPesoKg } from "@/lib/peso-kg";
import { lancarPedidoGarcomLinhas, pedidoJaGravado } from "../../actions";
import { mudarRascunho, novoUuid, useRascunho } from "../../rascunho";
import { Conta, ObservacaoDaMesa, QualComanda, TrocarMesa } from "./janelas";
import { VerPedido } from "./ver-pedido";

export type ItemMenu = { id: string; nome: string; categoria: string; preco: number; porKg?: boolean };
export type Comanda = {
  id: string;
  numero: number;
  buffet: number;
  /** Observação da mesa ("vegetariana"): aparece na TV da saída do rodízio. */
  obsMesa?: string | null;
  /** Reclamação do cliente ("pouca pizza"): fica em vermelho na TV até tirar. */
  atencaoMesa?: string | null;
  /** O caixa já foi avisado que a mesa pediu a conta: quando e por quem. */
  contaPedida?: { hora: string; por: string | null } | null;
  total: number;
  // lanc = o pedido (lançamento) que foi junto pra cozinha; hora = quando.
  itens: { descricao: string; qtd: number; preco: number; lanc: string | null; hora: string; pago: string | null }[];
};
/** Onde o pedido vai cair. `null` = a comanda escolhida já fechou, precisa escolher outra. */
export type Destino = { id: string | null; texto: string } | null;

export const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const hora = (ms: number) => new Date(ms).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });

// Primeira aba: todos os produtos em ordem do que mais sai (no lugar de "Todos").
const MAIS_PEDIDOS = "Mais pedidos";
// Aba das pizzas: lista os tamanhos ("a partir de"); tocar abre o montador em etapas.
const PIZZAS = "Pizzas";

/** Uma linha do cardápio. Fora do pedido, tocar em qualquer lugar põe um. */
function Linha({ nome, preco, qtd, monta, aoPor, aoTirar }: { nome: string; preco: string; qtd: number; monta?: boolean; aoPor: () => void; aoTirar?: () => void }) {
  const texto = (
    <>
      <span className="block text-[17px] font-semibold leading-tight [overflow-wrap:anywhere]">{nome}</span>
      <span className="mt-0.5 block font-numero text-[15px] font-bold text-texto-suave">{preco}</span>
    </>
  );
  return (
    <li className={`flex min-h-[72px] items-center gap-2.5 rounded-[16px] py-2 pl-4 pr-2 ${qtd > 0 ? "bg-destaque shadow-[inset_0_0_0_2px_var(--marca-primaria)]" : "bg-painel-cartao"}`}>
      {qtd > 0 && !monta ? <div className="min-w-0 flex-1">{texto}</div> : <button type="button" tabIndex={-1} aria-hidden onClick={aoPor} className="min-h-14 min-w-0 flex-1 text-left">{texto}</button>}
      {qtd > 0 && aoTirar ? (
        <div className="flex shrink-0 items-center rounded-controle bg-superficie-suave">
          <button type="button" aria-label={`Tirar um: ${nome}`} onClick={aoTirar} className="flex h-12 w-12 items-center justify-center text-[22px]">−</button>
          <span className="min-w-6 text-center font-numero text-[17px] font-bold">{qtd}</span>
          <button type="button" aria-label={`Mais um: ${nome}`} onClick={aoPor} className="flex h-12 w-12 items-center justify-center text-[22px]">+</button>
        </div>
      ) : (
        <button type="button" aria-label={`Pôr ${nome}`} onClick={aoPor} className="flex h-[52px] w-[52px] shrink-0 items-center justify-center rounded-controle bg-superficie-suave text-2xl font-bold text-texto-marca">+</button>
      )}
    </li>
  );
}

export function GarcomPedido({ mesa, itens, categorias, maisPedidos, comandas, mesas, comandaInicial, comComplemento, pizza, complementos }: {
  mesa: string;
  itens: ItemMenu[];
  categorias: string[];
  /** Ids dos produtos do que mais saiu (30 dias) pro que menos saiu. */
  maisPedidos: string[];
  comandas: Comanda[];
  mesas: string[];
  comandaInicial?: string;
  comComplemento: string[];
  pizza: PizzaData;
  complementos: { grupos: Grupo[]; opcoes: Opcao[] };
}) {
  const router = useRouter();
  const [proc, start] = useTransition();
  const [aba, setAba] = useState<string>(MAIS_PEDIDOS);
  const [busca, setBusca] = useState("");
  const [montar, setMontar] = useState<{ tamanho?: string; sabor?: string } | null>(null);
  const [comboItem, setComboItem] = useState<ItemMenu | null>(null);
  const [janela, setJanela] = useState<"conta" | "trocar" | "obs" | "atencao" | null>(null);
  const [verPedido, setVerPedido] = useState(false);
  const [qualComanda, setQualComanda] = useState(false);
  const [pronto, setPronto] = useState<string | null>(null);
  const [abriuEm] = useState(() => Date.now());

  // ---------- o pedido (guardado no celular) ----------
  const rascunho = useRascunho(mesa);
  const cart = useMemo(() => rascunho?.cart ?? [], [rascunho]);
  const obs = rascunho?.obs ?? "";
  const qtd = contarItens(cart);

  // ---------- em qual comanda vai cair ----------
  const [escolhida, setEscolhida] = useState<string | null>(null);
  const marcada = rascunho?.destino || escolhida || comandaInicial || comandas[0]?.id || "nova";
  const destino: Destino = useMemo(() => {
    if (marcada === "nova") return { id: null, texto: comandas.length ? "Comanda nova" : "Abre uma comanda" };
    const c = comandas.find((x) => x.id === marcada);
    return c ? { id: c.id, texto: `Comanda ${c.numero}` } : null;
  }, [marcada, comandas]);
  function escolherDestino(id: string) {
    setEscolhida(id);
    setQualComanda(false);
    mudarRascunho(mesa, (r) => r && { ...r, destino: id });
  }

  // ---------- pôr e tirar ----------
  const mudarCart = (muda: (c: CartLine[]) => CartLine[]) =>
    mudarRascunho(mesa, (r) => ({ obs: "", destino: destino?.id ?? (marcada === "nova" && comandas.length ? "nova" : ""), em: Date.now(), envio: null, ...r, cart: muda(r?.cart ?? []) }));
  // Marca própria: a do montador (l1, l2…) recomeça quando o app é reaberto.
  const porLinha = (l: CartLine) => mudarCart((c) => [...c, { ...l, uid: novoUuid() }]);

  const temEtapas = useMemo(() => new Set(comComplemento.filter((id) => complementos.grupos.some((g) => g.item_id === id))), [comComplemento, complementos.grupos]);
  async function por(i: ItemMenu) {
    if (temEtapas.has(i.id)) { setComboItem(i); return; }
    // Vendido por kg (migration 0259): pede o peso; cada pesagem é uma linha.
    if (i.porKg) {
      const txt = await perguntar(`Peso — ${i.nome}`, "", { detalhe: "Em kg (ex.: 0,452) ou em gramas (452).", obrigatorio: true });
      if (txt == null) return;
      const kg = lerPesoKg(txt);
      if (!kg) { void avisar("Peso inválido. Ex.: 0,452 ou 452."); return; }
      porLinha({ uid: "", descricao: `${i.nome} (${fmtKg(kg)})`, preco: i.preco, qtd: kg, porKg: true, payload: { kind: "item", itemId: i.id, qtd: kg } });
      return;
    }
    mudarCart((c) => {
      const simples = c.find((l) => l.payload.kind === "item" && l.payload.itemId === i.id);
      if (simples) return c.map((l) => (l === simples ? { ...l, qtd: l.qtd + 1 } : l));
      return [...c, { uid: novoUuid(), descricao: i.nome, preco: i.preco, qtd: 1, payload: { kind: "item", itemId: i.id, qtd: 1 } }];
    });
  }
  const doItem = (id: string) => (l: CartLine) => "itemId" in l.payload && l.payload.itemId === id;
  const doTamanho = (id: string) => (l: CartLine) => l.payload.kind === "pizza" && l.payload.tamanhoId === id;
  const quantos = (serve: (l: CartLine) => boolean) => contarItens(cart.filter(serve));

  // O pedido pode ter ficado guardado: o item esgotou ou saiu do cardápio no meio.
  const foraDoCardapio = (l: CartLine) => "itemId" in l.payload && !itens.some(({ id }) => "itemId" in l.payload && id === l.payload.itemId);

  async function descartar() {
    if (!(await confirmar("Descartar este pedido?", { detalhe: `${qtd} ${qtd === 1 ? "item" : "itens"} da ${mesa}. Nada disso foi lançado.`, perigo: true, okTexto: "Descartar" }))) return;
    mudarRascunho(mesa, () => null);
    setVerPedido(false);
  }

  // ---------- cardápio ----------
  // Só o tamanho que tem algum sabor com preço.
  const tamanhos = useMemo(() => {
    const menor = new Map<string, number>();
    for (const p of pizza.saborPrecos) if (p.preco > 0) menor.set(p.tamanho_id, Math.min(menor.get(p.tamanho_id) ?? Infinity, p.preco));
    return pizza.tamanhos.filter((t) => menor.has(t.id)).map((t) => ({ ...t, aPartir: menor.get(t.id)! }));
  }, [pizza]);
  const abas = [MAIS_PEDIDOS, ...(tamanhos.length && !categorias.includes(PIZZAS) ? [PIZZAS] : []), ...categorias];
  const lista = useMemo(() => {
    const nada = { sabores: [] as PizzaData["sabores"], tamanhoId: null as string | null };
    if (busca.trim()) return { produtos: itens.filter((i) => bate(i.nome, busca)), ...buscarPizzas(busca, tamanhos, pizza.sabores) };
    if (aba === MAIS_PEDIDOS) {
      const porId = new Map(itens.map((i) => [i.id, i]));
      return { produtos: maisPedidos.flatMap((id) => porId.get(id) ?? []), tamanhos: [], ...nada };
    }
    return { produtos: itens.filter((i) => i.categoria === aba), tamanhos: aba === PIZZAS ? tamanhos : [], ...nada };
  }, [aba, busca, itens, maisPedidos, pizza.sabores, tamanhos]);
  const menorDoSabor = (id: string) => Math.min(...pizza.saborPrecos.filter((p) => p.sabor_id === id && p.preco > 0 && (!lista.tamanhoId || p.tamanho_id === lista.tamanhoId)).map((p) => p.preco));
  const sabores = lista.sabores.filter((s) => Number.isFinite(menorDoSabor(s.id)));

  // ---------- lançar ----------
  function terminar(texto: string) {
    mudarRascunho(mesa, () => null);
    setPronto(texto);
    setTimeout(() => router.push("/garcom"), 900);
  }

  async function lancar() {
    if (!rascunho || proc) return;
    if (!destino) { setQualComanda(true); return; }
    const fora = cart.filter(foraDoCardapio);
    if (fora.length && !(await confirmar("Lançar mesmo assim?", { detalhe: `Esgotado ou fora do cardápio: ${fora.map((l) => l.descricao.split("\n")[0]).join(", ")}.`, okTexto: "Lançar" }))) return;
    let r: Rascunho = rascunho;
    let comandaId = destino.id ?? undefined;
    start(async () => {
      try {
        // A última tentativa ficou sem resposta e o pedido mudou desde então: antes
        // de mandar, pergunta se ela tinha chegado. Se chegou, vai só o que falta.
        if (r.envio && mudouDepois(r.cart, r.obs, r.envio)) {
          const ja = await pedidoJaGravado(r.envio.lancId);
          if (!ja.ok) { void avisar(ja.mensagem, "O pedido continua guardado neste celular."); return; }
          if (ja.gravado) {
            const a = acertar(r.cart, r.obs, r.envio);
            comandaId ??= ja.comandaId;
            r = { ...r, cart: a.novas, obs: a.obs, destino: comandaId, envio: null };
            mudarRascunho(mesa, () => (r.cart.length ? r : null));
            if (a.tiradas.length || a.obsPerdida) {
              setVerPedido(false);
              await avisar("Uma parte do pedido já tinha ido para a cozinha", [
                a.tiradas.length ? `Foi antes de você tirar: ${a.tiradas.join(", ")}. Peça ao caixa para cancelar.` : "",
                a.obsPerdida ? `A observação “${a.obs}” não foi: avise a cozinha.` : "",
              ].filter(Boolean).join(" "));
            }
            if (!r.cart.length) { terminar("Esse pedido já tinha sido lançado"); return; }
          }
        }
        // Guarda o que vai ANTES de mandar: se a internet cair no meio, tentar de
        // novo vai com a mesma chave e o servidor não lança duas vezes.
        const envio = { lancId: r.envio?.lancId ?? novoUuid(), cart: r.cart, obs: r.obs };
        mudarRascunho(mesa, () => ({ ...r, envio }));
        const res = await lancarPedidoGarcomLinhas(mesa, envio.cart.map((l) => ({ ...l.payload, qtd: l.qtd })), envio.obs, comandaId, envio.lancId);
        if (res.ok && "semPapel" in res && res.semPapel) {
          terminar("Pedido lançado, sem papel na cozinha");
          void avisar("O papel não saiu na cozinha", "O pedido está gravado: não lance de novo. Avise a cozinha, ou abra a mesa, toque na comanda e em Reimprimir.");
        } else if (res.ok) terminar("jaLancado" in res && res.jaLancado ? "Esse pedido já tinha sido lançado" : "Pedido lançado");
        else void avisar(res.mensagem || "Não foi possível lançar.", "O pedido continua guardado neste celular.");
      } catch (e) {
        // O sistema foi publicado com o app aberto (01/10/2026, almoço): o servidor
        // não reconhece mais o "Lançar" desta versão. Recarrega; o pedido continua
        // guardado, com a mesma chave.
        if (pareceVersaoVelha(e)) recarregarUmaVez();
        void avisar("Sem conexão", "O pedido continua guardado neste celular. Toque em Lançar de novo: não vai duplicar.");
      }
    });
  }

  const obsDaMesa = comandas.flatMap((c) => c.obsMesa ?? []);
  const atencaoDaMesa = comandas.flatMap((c) => c.atencaoMesa ?? []);
  // Só diz "avisada" quando todas as comandas da mesa foram; no meio, quantas.
  const avisadas = comandas.flatMap((c) => c.contaPedida ?? []);
  const naoLancado = rascunho && rascunho.em < abriuEm;

  return (
    <div className="area-segura fixed inset-0 z-40 flex flex-col bg-painel-fundo text-texto">
      <div className="mx-auto flex min-h-0 w-full max-w-3xl flex-1 flex-col gap-3 p-4">
        <div className="flex items-center gap-2.5">
          <Link href="/garcom" aria-label="Voltar para as mesas" className="flex h-12 w-12 shrink-0 items-center justify-center rounded-controle bg-superficie-suave text-2xl">‹</Link>
          <button type="button" onClick={() => setQualComanda(true)} aria-label={`${mesa}, ${destino?.texto ?? "escolha a comanda"}. Trocar a comanda`} className="min-h-12 min-w-0 flex-1 text-left">
            <span className="block truncate font-numero text-[22px] font-bold leading-tight">{mesa}</span>
            <span className={`flex items-center gap-1 text-sm ${destino ? (comandas.length > 1 || marcada === "nova" ? "font-semibold text-texto-marca" : "text-texto-suave") : "font-semibold text-urgente-texto"}`}>
              <span className="truncate">{destino?.texto ?? "Escolha a comanda"}</span>
              {comandas.length > 0 && <Icone nome="seguir" tamanho={15} className="shrink-0 rotate-90" />}
            </span>
          </button>
          {comandas.length > 0 && (
            <button type="button" onClick={() => setJanela("conta")} className="flex min-h-12 shrink-0 flex-col items-center justify-center rounded-controle bg-painel-foco-fundo px-[18px] text-[15px] font-bold leading-tight text-painel-foco-texto">
              Conta
              {avisadas.length > 0 && <span className="flex items-center gap-1 text-xs font-semibold"><Icone nome="certo" tamanho={12} /> {avisadas.length < comandas.length ? `avisada ${avisadas.length} de ${comandas.length}` : `avisada ${avisadas[0].hora}`}</span>}
            </button>
          )}
        </div>

        {comandas.length > 0 && (
          <div className="grid grid-cols-3 gap-2">
            <button type="button" onClick={() => setJanela("obs")} className={`min-h-[46px] rounded-controle px-1 text-sm font-semibold ${obsDaMesa.length ? "bg-destaque" : "bg-superficie-suave"}`}>Observação</button>
            <button type="button" onClick={() => setJanela("atencao")} className={`min-h-[46px] rounded-controle px-1 text-sm font-semibold ${atencaoDaMesa.length ? "bg-urgente-solido text-marca-sobre-primaria" : "bg-urgente-fundo text-urgente-texto"}`}>Atenção</button>
            <button type="button" onClick={() => setJanela("trocar")} className="min-h-[46px] rounded-controle bg-superficie-suave px-1 text-sm font-semibold">Trocar mesa</button>
          </div>
        )}
        {(obsDaMesa.length > 0 || atencaoDaMesa.length > 0) && (
          <div className="-mt-1 px-1 text-sm leading-snug">
            {atencaoDaMesa.length > 0 && <p className="font-semibold text-urgente-texto">Atenção: {atencaoDaMesa.join(" · ")}</p>}
            {obsDaMesa.length > 0 && <p className="text-texto-suave">Obs.: {obsDaMesa.join(" · ")}</p>}
          </div>
        )}

        <div className="relative">
          <input
            aria-label="Buscar produto ou sabor"
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            placeholder="Buscar produto ou sabor"
            autoComplete="off"
            className="campo !h-[50px] w-full pr-12 !text-base"
          />
          {busca && <button type="button" onClick={() => setBusca("")} aria-label="Limpar busca" className="absolute right-0.5 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center text-texto-suave">✕</button>}
        </div>

        <div role="group" aria-label="Categorias" className="-mx-4 flex shrink-0 gap-2 overflow-x-auto px-4 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {abas.map((a) => (
            <button key={a} type="button" aria-pressed={!busca.trim() && aba === a} onClick={(e) => { setBusca(""); setAba(a); e.currentTarget.scrollIntoView({ inline: "center", block: "nearest", behavior: "smooth" }); }} className="filtro !min-h-[46px] shrink-0 !text-sm !font-semibold">{a}</button>
          ))}
        </div>

        <div className="-mx-1 min-h-0 flex-1 overflow-y-auto px-1" key={busca.trim() ? "busca" : aba}>
          {naoLancado && (
            <div role="status" className="mb-2 flex items-center gap-3 rounded-controle bg-destaque py-1.5 pl-4 pr-1.5 text-sm">
              <span className="min-w-0 flex-1">Pedido das {hora(rascunho.em)}, <strong>ainda não lançado</strong>.</span>
              <button type="button" onClick={() => void descartar()} className="btn-mini btn-perigo shrink-0">Descartar</button>
            </div>
          )}
          {lista.produtos.length + lista.tamanhos.length + sabores.length === 0 && (
            <p className="py-10 text-center text-[15px] text-texto-suave">{busca.trim() ? `Nada com “${busca.trim()}”. Confira a escrita ou escolha uma categoria.` : "Nada para lançar aqui."}</p>
          )}
          <ul className="space-y-2">
            {lista.produtos.map((i) => (
              <Linha key={i.id} nome={i.nome} monta={temEtapas.has(i.id)} qtd={quantos(doItem(i.id))} preco={i.preco > 0 ? `${brl(i.preco)}${i.porKg ? " o kg" : ""}` : "Preço conforme a escolha"} aoPor={() => void por(i)} aoTirar={() => mudarCart((c) => tirarUm(c, doItem(i.id)))} />
            ))}
            {lista.tamanhos.map((t) => (
              <Linha key={t.id} nome={t.nome} monta qtd={quantos(doTamanho(t.id))} preco={`a partir de ${brl(t.aPartir)} · ${t.max_sabores} ${t.max_sabores > 1 ? "sabores" : "sabor"}`} aoPor={() => setMontar({ tamanho: t.id })} aoTirar={() => mudarCart((c) => tirarUm(c, doTamanho(t.id)))} />
            ))}
            {sabores.map((s) => (
              <Linha key={s.id} nome={`Pizza de ${s.nome}`} monta qtd={0} preco={`a partir de ${brl(menorDoSabor(s.id))}`} aoPor={() => setMontar({ sabor: s.id, tamanho: lista.tamanhoId ?? undefined })} />
            ))}
          </ul>
        </div>

        <button
          type="button"
          onClick={() => setVerPedido(true)}
          disabled={qtd === 0}
          className="flex min-h-[62px] shrink-0 items-center justify-between gap-3 rounded-[16px] bg-primaria px-5 text-[17px] font-bold text-marca-sobre-primaria shadow-brilho disabled:bg-superficie-suave disabled:font-semibold disabled:text-texto-fraco disabled:shadow-none"
        >
          {qtd === 0 ? <span>Pedido vazio</span> : <><span>Ver pedido · {qtd} {qtd === 1 ? "item" : "itens"}</span><span className="font-numero">{brl(totalDe(cart))}</span></>}
        </button>
      </div>

      {verPedido && qtd > 0 && (
        <VerPedido
          mesa={mesa}
          cart={cart}
          obs={obs}
          destino={destino}
          temOutra={comandas.length > 0}
          foraDoCardapio={foraDoCardapio}
          lancando={proc}
          fechar={() => setVerPedido(false)}
          trocarDestino={() => setQualComanda(true)}
          mudarQtd={(uid, q) => mudarCart((c) => c.map((l) => (l.uid === uid ? { ...l, qtd: q } : l)).filter((l) => l.qtd > 0))}
          mudarObs={(t) => mudarRascunho(mesa, (r) => r && { ...r, obs: t })}
          descartar={descartar}
          lancar={() => void lancar()}
        />
      )}
      {janela === "conta" && <Conta mesa={mesa} comandas={comandas} fechar={() => setJanela(null)} />}
      {janela === "trocar" && <TrocarMesa comandas={comandas} mesas={mesas} inicial={destino?.id ?? comandas[0]?.id ?? ""} fechar={() => setJanela(null)} aoMover={(id, nova) => {
        // O pedido que estava indo para esta comanda vai junto com ela.
        if (rascunho && destino?.id === id) { mudarRascunho(mesa, () => null); mudarRascunho(nova, (r) => r ?? { ...rascunho, destino: id }); }
        setJanela(null);
        setPronto(`Comanda movida para ${nova}`);
        setTimeout(() => router.push(`/garcom/mesa/${encodeURIComponent(nova)}?comanda=${id}`), 900);
      }} />}
      {(janela === "obs" || janela === "atencao") && <ObservacaoDaMesa tipo={janela} mesa={mesa} comandas={comandas} preferida={destino?.id ?? null} fechar={() => setJanela(null)} />}
      {qualComanda && <QualComanda comandas={comandas} marcada={destino ? marcada : ""} aoEscolher={escolherDestino} fechar={() => setQualComanda(false)} />}

      {montar && (
        <PizzaModal
          pizza={{ ...pizza, tamanhos: montar.sabor ? tamanhos.filter((t) => pizza.saborPrecos.some((p) => p.sabor_id === montar.sabor && p.tamanho_id === t.id)) : tamanhos }}
          tamanhoInicial={montar.tamanho}
          saborInicial={montar.sabor}
          comObs
          onClose={() => setMontar(null)}
          onAdd={(l) => { porLinha(l); setMontar(null); setBusca(""); }}
        />
      )}
      {comboItem && (
        <ComboModal
          item={comboItem}
          grupos={complementos.grupos.filter((g) => g.item_id === comboItem.id)}
          opcoesDe={(g) => complementos.opcoes.filter((o) => o.grupo_id === g)}
          comObs
          onClose={() => setComboItem(null)}
          onAdd={(l) => { porLinha(l); setComboItem(null); }}
        />
      )}

      {pronto && (
        <div role="status" className="area-segura fixed inset-0 z-[80] flex items-center justify-center bg-black/60">
          <div className="rounded-cartao bg-superficie-suave px-8 py-6 text-center">
            <Icone nome="certo" tamanho={42} className="mx-auto mb-2 text-ok-texto" />
            <p className="font-semibold">{pronto}</p>
          </div>
        </div>
      )}
    </div>
  );
}
