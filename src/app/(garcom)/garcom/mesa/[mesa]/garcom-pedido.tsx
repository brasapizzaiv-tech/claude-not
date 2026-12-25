"use client";

import { TelaCheia } from "@/components/janela";
import { Icone } from "@/components/icone";
import { avisar, perguntar } from "@/components/dialogo";
import { fmtKg, lerPesoKg } from "@/lib/peso-kg";
import { marcarContaPedida } from "@/app/(painel)/salao/actions";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { pareceVersaoVelha, recarregarUmaVez } from "@/components/vigia-versao";
import { lancarPedidoGarcomLinhas, reimprimirPedidoGarcom, salvarObsMesa, transferirComanda } from "../../actions";
import { BotaoAcao } from "@/components/enviar";
import {
  PizzaModal, ComboModal, novoUid,
  type Grupo, type Opcao, type PizzaData, type CartLine,
} from "@/components/delivery-pedido-ui";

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

// Junta os itens da comanda por pedido, na ordem em que foram lançados.
function porPedido(itens: Comanda["itens"]) {
  const grupos: { lanc: string | null; hora: string; itens: Comanda["itens"] }[] = [];
  for (const it of itens) {
    const g = grupos.find((x) => x.lanc === it.lanc);
    if (g) g.itens.push(it);
    else grupos.push({ lanc: it.lanc, hora: it.hora, itens: [it] });
  }
  return grupos;
}

const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

// Cores da barrinha lateral das categorias (estilo Suitable).

// Primeira aba: todos os produtos em ordem do que mais sai (no lugar de "Todos").
const MAIS_PEDIDOS = "Mais pedidos";
// Aba das pizzas: lista os tamanhos ("a partir de"); tocar abre o montador em etapas.
const PIZZAS = "__pizzas__";

export function GarcomPedido({
  mesa,
  itens,
  categorias,
  maisPedidos,
  comandas,
  mesas,
  comandaInicial,
  comComplemento,
  pizza,
  complementos,
}: {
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
  // Id do lançamento atual: o mesmo carrinho reenviado (depois de falha de rede)
  // chega ao servidor com a mesma chave e não duplica o pedido.
  const lancIdRef = useRef("");
  const [aba, setAba] = useState<string>(MAIS_PEDIDOS);
  const [busca, setBusca] = useState("");
  const [buscaOn, setBuscaOn] = useState(false);
  const [cart, setCart] = useState<CartLine[]>([]);
  const [cartOpen, setCartOpen] = useState(false);
  const [pzTam, setPzTam] = useState<string | null>(null);
  const [comboItem, setComboItem] = useState<ItemMenu | null>(null);
  const [obs, setObs] = useState("");
  const [toast, setToast] = useState<string | null>(null);
  // Comanda escolhida: "nova" = cria uma nova; senão o id de uma existente.
  const [comandaSel, setComandaSel] = useState<string>(comandaInicial ?? comandas[0]?.id ?? "nova");
  const [contaOpen, setContaOpen] = useState(false);
  const [avisando, setAvisando] = useState<string | null>(null);

  // O SISTEMA FOI PUBLICADO COM O APP ABERTO (01/10/2026, almoço): o celular
  // ainda roda a versão antiga, o servidor já não reconhece o "Lançar" dela, e
  // o erro caía no "Sem conexão. Toque em Lançar de novo" — que nunca ia
  // funcionar, porque não era rede. O garçom tentava e tentava e a bebida não
  // chegava na comanda. Agora: se o erro for de versão, o carrinho é guardado,
  // a página recarrega (vem a versão nova) e o carrinho volta como estava, com
  // o mesmo id de lançamento (então não duplica se o servidor tiver gravado).
  const chaveGuarda = `garcom_carrinho_${mesa}`;
  useEffect(() => {
    let g: { cart?: CartLine[]; obs?: string; comandaSel?: string; lancId?: string } | null = null;
    try {
      const raw = sessionStorage.getItem(chaveGuarda);
      if (raw) { sessionStorage.removeItem(chaveGuarda); g = JSON.parse(raw); }
    } catch { /* sem storage */ }
    if (!g || !Array.isArray(g.cart) || g.cart.length === 0) return;
    const guardado = g;
    // Depois da hidratação (por isso o timeout), devolve o carrinho como estava.
    const t = setTimeout(() => {
      setCart(guardado.cart!);
      setObs(guardado.obs ?? "");
      if (guardado.comandaSel) setComandaSel(guardado.comandaSel);
      lancIdRef.current = guardado.lancId ?? "";
      setCartOpen(true);
      setToast("O app foi atualizado. Seus itens foram mantidos: toque em Lançar de novo.");
      setTimeout(() => setToast(null), 6000);
    }, 0);
    return () => clearTimeout(t);
    // só na montagem: é o resgate do carrinho guardado antes de recarregar
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  function guardarERecarregar() {
    try {
      sessionStorage.setItem(chaveGuarda, JSON.stringify({ cart, obs, comandaSel, lancId: lancIdRef.current }));
    } catch { /* sem storage: recarrega mesmo assim, o garçom refaz */ }
    recarregarUmaVez();
  }

  async function avisarConta(comandaId: string, pedida: boolean) {
    setAvisando(comandaId);
    try {
      const r = await marcarContaPedida(comandaId, pedida);
      if (!r.ok) { void avisar(r.mensagem); return; }
      router.refresh();
    } catch {
      void avisar("Não deu para avisar o caixa. Confira a internet e tente de novo.");
    } finally {
      setAvisando(null);
    }
  }
  const [trocaOpen, setTrocaOpen] = useState(false);
  const [trocaComanda, setTrocaComanda] = useState<string>(comandas[0]?.id ?? "");
  const [trocaMesa, setTrocaMesa] = useState<string>("");
  // Observação e ATENÇÃO da mesa (vão pro mapa da TV da saída do rodízio).
  const [obsOpen, setObsOpen] = useState(false);
  const [obsTipo, setObsTipo] = useState<"obs" | "atencao">("obs");
  const [obsComanda, setObsComanda] = useState<string>(comandas[0]?.id ?? "");
  const [obsTexto, setObsTexto] = useState("");
  const obsDaMesa = comandas.filter((c) => c.obsMesa).map((c) => c.obsMesa as string);
  const atencaoDaMesa = comandas.filter((c) => c.atencaoMesa).map((c) => c.atencaoMesa as string);
  const textoDe = (c: Comanda | undefined, tipo: "obs" | "atencao") => (tipo === "atencao" ? c?.atencaoMesa : c?.obsMesa) ?? "";
  function abrirObs(tipo: "obs" | "atencao") {
    const c = comandas.find((x) => textoDe(x, tipo)) ?? comandas[0];
    setObsTipo(tipo);
    setObsComanda(c?.id ?? "");
    setObsTexto(textoDe(c, tipo));
    setObsOpen(true);
  }
  function gravarObs(texto: string) {
    if (!obsComanda) return;
    const atencao = obsTipo === "atencao";
    start(async () => {
      try {
        const r = await salvarObsMesa(obsComanda, texto, obsTipo);
        if (r.ok) {
          setObsOpen(false);
          setToast(r.obs ? (atencao ? "Atenção marcada na mesa!" : "Observação da mesa salva!") : (atencao ? "Atenção tirada." : "Observação tirada."));
          setTimeout(() => setToast(null), 1500);
          router.refresh();
        } else {
          setToast(r.mensagem || "Não foi possível salvar.");
          setTimeout(() => setToast(null), 3000);
        }
      } catch (e) {
        if (pareceVersaoVelha(e)) { recarregarUmaVez(); return; }
        setToast("Não foi possível salvar. Confira a internet e tente de novo.");
        setTimeout(() => setToast(null), 3000);
      }
    });
  }

  const abas = [MAIS_PEDIDOS, ...categorias];
  const posicao = useMemo(() => new Map(maisPedidos.map((id, i) => [id, i])), [maisPedidos]);

  const visiveis = useMemo(() => {
    const q = busca.trim().toLowerCase();
    const lista = itens.filter((i) => {
      if (aba !== MAIS_PEDIDOS && i.categoria !== aba) return false;
      if (q && !i.nome.toLowerCase().includes(q)) return false;
      return true;
    });
    // "Mais pedidos" mostra tudo, do que mais sai pro que menos sai.
    if (aba === MAIS_PEDIDOS) lista.sort((a, b) => (posicao.get(a.id) ?? 1e9) - (posicao.get(b.id) ?? 1e9));
    return lista;
  }, [itens, aba, busca, posicao]);

  const comComplSet = useMemo(() => new Set(comComplemento), [comComplemento]);
  const gruposDe = (itemId: string) => complementos.grupos.filter((g) => g.item_id === itemId);
  const opcoesDe = (grupoId: string) => complementos.opcoes.filter((o) => o.grupo_id === grupoId);

  const cartCount = cart.reduce((s, l) => s + (l.porKg ? 1 : l.qtd), 0);
  const cartTotal = cart.reduce((s, l) => s + l.preco * l.qtd, 0);

  // Quantidade daquele produto no carrinho (itens simples e combos dele).
  const qtdDoItem = (id: string) =>
    cart.filter((l) => "itemId" in l.payload && l.payload.itemId === id).reduce((s, l) => s + (l.porKg ? 1 : l.qtd), 0);

  const addLinha = (l: CartLine) => setCart((c) => [...c, l]);
  const setQtdLinha = (uid: string, q: number) =>
    setCart((c) => c.map((l) => (l.uid === uid ? { ...l, qtd: q } : l)).filter((l) => l.qtd > 0));

  // Toque no produto: com complementos abre o montador; simples soma 1.
  const add = async (i: ItemMenu) => {
    if (comComplSet.has(i.id) && gruposDe(i.id).length) { setComboItem(i); return; }
    // Vendido por kg (migration 0259): pede o peso; cada pesagem é uma linha.
    if (i.porKg) {
      const txt = await perguntar(`Peso — ${i.nome}`, "", { detalhe: "Em kg (ex.: 0,452) ou em gramas (452).", obrigatorio: true });
      if (txt == null) return;
      const kg = lerPesoKg(txt);
      if (!kg) { void avisar("Peso inválido. Ex.: 0,452 ou 452."); return; }
      setCart((c) => [...c, { uid: novoUid(), descricao: `${i.nome} (${fmtKg(kg)})`, preco: i.preco, qtd: kg, porKg: true, payload: { kind: "item", itemId: i.id, qtd: kg } }]);
      return;
    }
    setCart((c) => {
      const simples = c.find((l) => l.payload.kind === "item" && l.payload.itemId === i.id);
      if (simples) return c.map((l) => (l.uid === simples.uid ? { ...l, qtd: l.qtd + 1 } : l));
      return [...c, { uid: novoUid(), descricao: i.nome, preco: i.preco, qtd: 1, payload: { kind: "item", itemId: i.id, qtd: 1 } }];
    });
  };
  // "−" no card do produto: tira 1 da última linha daquele produto.
  const tiraUm = (id: string) => {
    setCart((c) => {
      const idx = [...c].reverse().findIndex((l) => "itemId" in l.payload && l.payload.itemId === id);
      if (idx < 0) return c;
      const real = c.length - 1 - idx;
      const l = c[real];
      if (l.qtd <= 1) return c.filter((_, j) => j !== real);
      return c.map((x, j) => (j === real ? { ...x, qtd: x.qtd - 1 } : x));
    });
  };

  const totalMesa = comandas.reduce((s, c) => s + c.total, 0);

  function transferir() {
    if (!trocaComanda || !trocaMesa) return;
    start(async () => {
      try {
        const r = await transferirComanda(trocaComanda, trocaMesa);
        if (r.ok) {
          setTrocaOpen(false);
          setToast(`Comanda movida para ${trocaMesa}!`);
          setTimeout(() => router.push(`/garcom/mesa/${encodeURIComponent(trocaMesa)}`), 900);
        } else {
          setToast(r.mensagem || "Não foi possível transferir.");
          setTimeout(() => setToast(null), 3000);
        }
      } catch (e) {
        if (pareceVersaoVelha(e)) { guardarERecarregar(); return; }
        setToast("Sem conexão. Tente de novo.");
        setTimeout(() => setToast(null), 3000);
      }
    });
  }

  function novoId() {
    try { return crypto.randomUUID(); } catch { return ""; }
  }

  function lancar() {
    if (cart.length === 0 || proc) return;
    if (!lancIdRef.current) lancIdRef.current = novoId();
    start(async () => {
      try {
        const r = await lancarPedidoGarcomLinhas(
          mesa,
          cart.map((l) => ({ ...l.payload, qtd: l.qtd })),
          obs,
          comandaSel === "nova" ? undefined : comandaSel,
          lancIdRef.current || undefined,
        );
        if (r.ok) {
          lancIdRef.current = "";
          setToast("jaLancado" in r && r.jaLancado ? "Esse pedido já tinha sido lançado ✓" : "Pedido realizado com sucesso!");
          setTimeout(() => router.push("/garcom"), 900);
        } else {
          setToast(r.mensagem || "Não foi possível lançar.");
          setTimeout(() => setToast(null), 3500);
        }
      } catch (e) {
        if (pareceVersaoVelha(e)) { setToast("O app foi atualizado, recarregando…"); guardarERecarregar(); return; }
        // Rede caiu no meio: o carrinho fica como está; ao tentar de novo vai
        // com a mesma chave, então não duplica se o servidor já tiver gravado.
        setToast("Sem conexão. Toque em Lançar de novo — não vai duplicar.");
        setTimeout(() => setToast(null), 4000);
      }
    });
  }

  return (
    <div className="area-segura fixed inset-0 z-40 flex flex-col bg-painel-fundo text-texto">
      {/* Topo */}
      <div className="flex items-center justify-between border-b border-borda px-3 py-3">
        <div className="flex items-center gap-2">
          <Link href="/garcom" className="btn-icone">←</Link>
          <span className="text-lg font-bold">{mesa}</span>
        </div>
        <div className="flex items-center gap-4 text-sm font-medium text-info-texto">
          <button onClick={() => setContaOpen(true)} className="btn-mini"><Icone nome="cupom" tamanho={14} /> Conta</button>
          <button onClick={() => { setTrocaComanda(comandas[0]?.id ?? ""); setTrocaMesa(""); setTrocaOpen(true); }} className="btn-mini">⇄ Trocar mesa</button>
        </div>
      </div>

      {/* Observação e atenção da mesa: aparecem no mapa da TV da saída do rodízio */}
      {comandas.length > 0 && (
        <div className="flex gap-2 border-b border-borda px-3 py-2">
          <button
            onClick={() => abrirObs("obs")}
            className={`flex min-h-11 min-w-0 flex-1 items-center gap-2 rounded-controle px-3 text-left text-sm ${obsDaMesa.length ? "bg-destaque font-semibold text-texto" : "border border-borda-forte text-texto-suave"}`}
          >
            <Icone nome="editar" tamanho={14} />
            <span className="min-w-0 flex-1 truncate">{obsDaMesa.length ? `Obs: ${obsDaMesa.join(" · ")}` : "Obs da mesa"}</span>
          </button>
          <button
            onClick={() => abrirObs("atencao")}
            className={`flex min-h-11 min-w-0 flex-1 items-center gap-2 rounded-controle px-3 text-left text-sm ${atencaoDaMesa.length ? "pilula-urgente-solido font-semibold" : "border border-borda-forte text-texto-suave"}`}
          >
            <span aria-hidden>⚠</span>
            <span className="min-w-0 flex-1 truncate">{atencaoDaMesa.length ? atencaoDaMesa.join(" · ") : "Atenção"}</span>
          </button>
        </div>
      )}

      {/* Busca (quando ativa) */}
      {buscaOn && (
        <div className="border-b border-borda p-2">
          <input aria-label="Buscar produto"
            autoFocus
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            placeholder="Buscar produto..."
            className="w-full rounded-controle border border-borda-forte bg-painel-cartao px-3 py-2 text-sm "
          />
        </div>
      )}

      {/* Conteúdo: produtos (esq) + categorias (dir) */}
      <div className="flex flex-1 overflow-hidden">
        <div className="flex-1 overflow-y-auto p-2">
          {aba === PIZZAS && !busca.trim() ? (
            <div className="space-y-2">
              {pizza.tamanhos.map((t) => {
                const ps = pizza.saborPrecos.filter((p) => p.tamanho_id === t.id).map((p) => Number(p.preco));
                return (
                  <button key={t.id} type="button" onClick={() => setPzTam(t.id)} className="flex w-full flex-col rounded-controle border border-borda bg-painel-cartao p-3 text-left">
                    <span className="font-medium">{t.nome}</span>
                    <span className="text-sm text-ok-texto">{ps.length ? `A partir de ${brl(Math.min(...ps))}` : ""} <span className="text-texto-fraco">· {t.max_sabores} sabor{t.max_sabores > 1 ? "es" : ""}</span></span>
                  </button>
                );
              })}
            </div>
          ) : visiveis.length === 0 ? (
            <p className="py-10 text-center text-sm text-texto-fraco">Nenhum produto com esse nome nesta categoria. Tente outra palavra ou outra categoria.</p>
          ) : (
            <div className="space-y-2">
              {visiveis.map((i) => {
                const q = qtdDoItem(i.id);
                const temCompl = comComplSet.has(i.id) && gruposDe(i.id).length > 0;
                return (
                  <div
                    key={i.id}
                    onClick={() => (q === 0 || temCompl) && add(i)}
                    className={`flex items-center justify-between rounded-controle border p-3 ${q > 0 ? "border-info-texto/40 bg-info-fundo" : "border-borda bg-painel-cartao"}`}
                  >
                    <div className="min-w-0">
                      <div className="truncate font-medium">{i.nome}{temCompl && <Icone nome="ajustes" tamanho={12} className="ml-1 text-texto-suave" />}</div>
                      <div className="text-sm text-ok-texto">{i.preco > 0 ? brl(i.preco) : "Preço variável"}</div>
                    </div>
                    {q > 0 && (
                      <div className="flex items-center gap-3 rounded-controle border border-info-texto/40 px-2 py-1">
                        <button onClick={(e) => { e.stopPropagation(); tiraUm(i.id); }} className="btn-icone">{q === 1 ? <Icone nome="lixeira" tamanho={16} titulo="Tirar" /> : "−"}</button>
                        <span className="w-5 text-center font-bold">{q}</span>
                        <button aria-label="Mais um" onClick={(e) => { e.stopPropagation(); add(i); }} className="btn-icone">+</button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Rail de categorias */}
        <div className="w-28 shrink-0 overflow-y-auto border-l border-borda bg-painel-cartao/50 p-1.5">
          {pizza.tamanhos.length > 0 && (
            <button
              onClick={() => setAba(PIZZAS)}
              aria-pressed={aba === PIZZAS}
              className={`mb-1.5 min-h-11 w-full rounded-controle px-2 py-3 text-xs font-bold ${aba === PIZZAS ? "bg-destaque text-texto-marca-pilula shadow-[inset_0_0_0_2px_var(--marca-primaria)]" : "bg-orange-500 text-marca-sobre-primaria"}`}
            >
              <Icone nome="pizza" tamanho={16} className="mr-1.5" /> Pizzas
            </button>
          )}
          {abas.map((c) => (
            <button
              key={c}
              onClick={() => setAba(c)}
              aria-pressed={aba === c}
              className={`mb-1.5 min-h-11 w-full rounded-controle px-2 py-3 text-xs font-medium ${aba === c ? "bg-destaque font-semibold text-texto-marca-pilula shadow-[inset_0_0_0_2px_var(--marca-primaria)]" : "bg-superficie-suave text-texto-suave"}`}
            >
              {c}
            </button>
          ))}
        </div>
      </div>

      {/* Rodapé */}
      <div className="flex items-center gap-3 border-t border-borda p-3">
        <button onClick={() => { setBuscaOn((v) => !v); if (buscaOn) setBusca(""); }} className="flex h-11 w-11 items-center justify-center rounded-full border border-borda-forte"><Icone nome="buscar" tamanho={19} titulo="Buscar" /></button>
        <button
          onClick={() => setCartOpen(true)}
          disabled={cartCount === 0}
          className={`flex flex-1 items-center justify-center gap-2 rounded-cartao py-3 text-base font-bold ${cartCount > 0 ? "bg-primaria text-marca-sobre-primaria" : "bg-superficie-suave text-texto-fraco"}`}
        >
          <Icone nome="compras" tamanho={16} className="mr-1.5" /> Carrinho{cartCount > 0 ? ` (${cartCount})` : ""}
        </button>
      </div>

      {/* Carrinho */}
      {cartOpen && (
        <TelaCheia rotulo="Carrinho" onFechar={() => setCartOpen(false)} className="area-segura z-50 flex flex-col bg-painel-fundo">
          <div className="flex items-center justify-between border-b border-borda p-3">
            <span className="text-lg font-bold">Carrinho · {mesa}</span>
            <button aria-label="Fechar" onClick={() => setCartOpen(false)} className="btn-icone">✕</button>
          </div>
          <div className="flex-1 overflow-y-auto p-3">
            {cart.length === 0 ? (
              <p className="py-10 text-center text-sm text-texto-fraco">Carrinho vazio.</p>
            ) : (
              <div className="space-y-2">
                {cart.map((l) => (
                  <div key={l.uid} className="flex items-start justify-between rounded-controle border border-borda bg-painel-cartao p-3">
                    <div className="min-w-0 flex-1">
                      <div className="whitespace-pre-line text-sm font-medium leading-tight">{l.descricao}</div>
                      <div className="mt-0.5 text-sm text-ok-texto">{brl(l.preco * l.qtd)}</div>
                    </div>
                    {l.porKg ? (
                      <button onClick={() => setQtdLinha(l.uid, 0)} className="ml-2 flex min-h-11 items-center rounded-controle border border-borda-forte px-3" aria-label="Tirar"><Icone nome="lixeira" tamanho={16} titulo="Tirar" /></button>
                    ) : (
                    <div className="ml-2 flex items-center gap-3 rounded-controle border border-borda-forte px-2 py-1">
                      <button onClick={() => setQtdLinha(l.uid, l.qtd - 1)} className="btn-icone">{l.qtd === 1 ? <Icone nome="lixeira" tamanho={16} titulo="Tirar" /> : "−"}</button>
                      <span className="w-5 text-center font-bold">{l.qtd}</span>
                      <button aria-label="Mais um" onClick={() => setQtdLinha(l.uid, l.qtd + 1)} className="btn-icone">+</button>
                    </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
          <div className="max-h-[60vh] shrink-0 overflow-y-auto border-t border-borda p-3">
            {/* Escolher a comanda (lista rola quando a mesa tem muitas) */}
            <p className="mb-1 text-xs text-texto-suave">Lançar na comanda:{comandas.length > 6 ? " (" + comandas.length + " abertas — role a lista)" : ""}</p>
            <div className="mb-2 flex max-h-24 flex-wrap gap-2 overflow-y-auto rounded-controle">
              {comandas.map((c) => (
                <button
                  key={c.id}
                  onClick={() => setComandaSel(c.id)}
                  className={`rounded-controle px-3 py-1.5 text-sm font-medium ${comandaSel === c.id ? "border border-transparent bg-texto text-fundo" : "border border-borda-forte text-texto-suave"}`}
                >
                  Comanda {c.numero}
                </button>
              ))}
              <button
                onClick={() => setComandaSel("nova")}
                className={`rounded-controle px-3 py-1.5 text-sm font-medium ${comandaSel === "nova" ? "border border-transparent bg-texto text-fundo" : "border border-borda-forte text-texto-suave"}`}
              >
                + Nova comanda
              </button>
            </div>
            <textarea aria-label="Observações do pedido (opcional)"
              value={obs}
              onChange={(e) => setObs(e.target.value)}
              placeholder="Observações do pedido (opcional)"
              rows={2}
              className="mb-2 w-full rounded-controle border border-borda-forte bg-painel-cartao px-3 py-2 text-sm "
            />
            <div className="mb-2 flex justify-between text-sm">
              <span className="text-texto-suave">Total</span>
              <span className="font-bold">{brl(cartTotal)}</span>
            </div>
            <button
              onClick={lancar}
              disabled={proc || cart.length === 0}
              className="btn-principal w-full text-base"
            >
              {proc ? "Lançando..." : "✓ Lançar pedido"}
            </button>
          </div>
        </TelaCheia>
      )}

      {/* Conta / histórico do que foi lançado */}
      {contaOpen && (
        <TelaCheia rotulo="Conta da mesa" onFechar={() => setContaOpen(false)} className="area-segura z-[65] flex flex-col bg-painel-fundo">
          <div className="flex items-center justify-between border-b border-borda p-3">
            <span className="text-lg font-bold">Conta · {mesa}</span>
            <button aria-label="Fechar" onClick={() => setContaOpen(false)} className="btn-icone">✕</button>
          </div>
          <div className="flex-1 overflow-y-auto p-3">
            {comandas.length === 0 ? (
              <p className="py-10 text-center text-sm text-texto-fraco">Esta mesa não tem comanda aberta.</p>
            ) : (
              <div className="space-y-4">
                {comandas.map((c) => (
                  <div key={c.id} className="rounded-controle border border-borda bg-painel-cartao">
                    <div className="flex items-center justify-between border-b border-borda px-3 py-2">
                      <span className="font-bold">Comanda {c.numero}</span>
                      <span className="font-bold text-ok-texto">{brl(c.total)}</span>
                    </div>
                    {/* Avisa o caixa que a mesa chamou pra fechar: pinta a mesa
                        no mapa da tela inicial. O caixa também pode marcar. */}
                    {c.contaPedida ? (
                      <div className="flex min-h-11 items-center justify-between gap-2 border-b border-borda px-3 py-1.5">
                        <span role="status" className="inline-flex items-center gap-1.5 text-sm font-semibold text-ok-texto">
                          <Icone nome="certo" tamanho={15} /> Caixa avisado às {c.contaPedida.hora}{c.contaPedida.por ? ` por ${c.contaPedida.por}` : ""}
                        </span>
                        <button onClick={() => avisarConta(c.id, false)} disabled={avisando === c.id} className="btn-mini shrink-0">Desmarcar</button>
                      </div>
                    ) : (
                      <button
                        onClick={() => avisarConta(c.id, true)}
                        disabled={avisando === c.id}
                        className="flex min-h-11 w-full items-center justify-center gap-2 border-b border-borda text-sm font-semibold text-aviso-texto disabled:opacity-60"
                      >
                        <Icone nome="cupom" tamanho={15} />
                        Avisar o caixa que pediu a conta
                      </button>
                    )}
                    <div className="divide-y divide-borda/60">
                      {c.buffet > 0 && (
                        <div className="flex justify-between px-3 py-1.5 text-sm">
                          <span className="text-texto-suave">Buffet (balança)</span>
                          <span>{brl(c.buffet)}</span>
                        </div>
                      )}
                      {c.itens.length === 0 && c.buffet === 0 ? (
                        <p className="px-3 py-2 text-sm text-texto-fraco">Nada lançado ainda.</p>
                      ) : (
                        porPedido(c.itens).map((g, gi) => (
                          <div key={g.lanc ?? `solto-${gi}`}>
                            {/* Cada pedido que foi pra cozinha, com o botão de mandar de novo. */}
                            <div className="flex items-center justify-between gap-2 bg-superficie-suave px-3 py-1">
                              <span className="text-xs font-semibold text-texto-suave">{g.lanc ? `Pedido das ${g.hora}` : "Lançado no caixa"}</span>
                              <BotaoAcao
                                aoClicar={async () => {
                                  const r = await reimprimirPedidoGarcom(c.id, g.lanc);
                                  void avisar(r.ok ? `Mandado de novo pra cozinha (${r.vias} via${r.vias === 1 ? "" : "s"}).` : r.mensagem);
                                }}
                                className="inline-flex min-h-9 items-center gap-1 rounded-full px-2 text-xs font-semibold text-texto-marca"
                              >
                                <Icone nome="imprimir" tamanho={13} /> Reimprimir na cozinha
                              </BotaoAcao>
                            </div>
                            {g.itens.map((it, idx) => (
                              <div key={idx} className="flex justify-between px-3 py-1.5 text-sm">
                                <span className="min-w-0 flex-1 truncate whitespace-pre-line text-texto">
                                  {Number.isInteger(Number(it.qtd)) ? `${it.qtd}× ` : ""}{it.descricao}
                                </span>
                                {it.pago && <span className="pilula pilula-ok ml-2 shrink-0">{it.pago}</span>}
                                <span className="ml-2 shrink-0">{it.preco > 0 ? brl(it.qtd * it.preco) : "—"}</span>
                              </div>
                            ))}
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
          <div className="flex items-center justify-between border-t border-borda p-3 text-lg">
            <span className="font-medium text-texto-suave">Total da mesa</span>
            <span className="font-bold text-ok-texto">{brl(totalMesa)}</span>
          </div>
        </TelaCheia>
      )}

      {/* Trocar mesa: mover a comanda para outra mesa */}
      {trocaOpen && (
        <TelaCheia rotulo="Trocar mesa" onFechar={() => setTrocaOpen(false)} className="area-segura z-[65] flex flex-col bg-painel-fundo">
          <div className="flex items-center justify-between border-b border-borda p-3">
            <span className="text-lg font-bold">Trocar mesa</span>
            <button aria-label="Fechar" onClick={() => setTrocaOpen(false)} className="btn-icone">✕</button>
          </div>
          <div className="flex-1 overflow-y-auto p-3">
            {comandas.length === 0 ? (
              <p className="py-10 text-center text-sm text-texto-fraco">Esta mesa não tem comanda para mover.</p>
            ) : (
              <>
                {comandas.length > 1 && (
                  <>
                    <p className="mb-1 text-xs text-texto-suave">Qual comanda mover?</p>
                    <div className="mb-4 flex flex-wrap gap-2">
                      {comandas.map((c) => (
                        <button
                          key={c.id}
                          onClick={() => setTrocaComanda(c.id)}
                          className={`rounded-controle px-3 py-1.5 text-sm font-medium ${trocaComanda === c.id ? "border border-transparent bg-texto text-fundo" : "border border-borda-forte text-texto-suave"}`}
                        >
                          Comanda {c.numero}
                        </button>
                      ))}
                    </div>
                  </>
                )}
                <p className="mb-1 text-xs text-texto-suave">Mover para qual mesa?</p>
                <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                  {mesas.map((m) => (
                    <button
                      key={m}
                      onClick={() => setTrocaMesa(m)}
                      className={`rounded-controle px-2 py-2.5 text-sm font-medium ${trocaMesa === m ? "border border-transparent bg-texto text-fundo" : "border border-borda-forte text-texto-suave"}`}
                    >
                      {m}
                    </button>
                  ))}
                </div>
              </>
            )}
          </div>
          {comandas.length > 0 && (
            <div className="border-t border-borda p-3">
              <button
                onClick={transferir}
                disabled={proc || !trocaComanda || !trocaMesa}
                className="btn-principal w-full text-base"
              >
                {proc ? "Movendo..." : trocaMesa ? `⇄ Mover para ${trocaMesa}` : "Escolha a mesa"}
              </button>
            </div>
          )}
        </TelaCheia>
      )}

      {/* Observação / atenção da mesa */}
      {obsOpen && (
        <TelaCheia rotulo={obsTipo === "atencao" ? "Atenção na mesa" : "Observação da mesa"} onFechar={() => setObsOpen(false)} className="area-segura z-[65] flex flex-col bg-painel-fundo">
          <div className="flex items-center justify-between border-b border-borda p-3">
            <span className="text-lg font-bold">{obsTipo === "atencao" ? "Atenção na mesa" : "Observação da mesa"}</span>
            <button aria-label="Fechar" onClick={() => setObsOpen(false)} className="btn-icone">✕</button>
          </div>
          <div className="flex-1 overflow-y-auto p-3">
            <p className="mb-3 text-sm text-texto-suave">
              {obsTipo === "atencao"
                ? `Para quando o cliente reclamou de alguma coisa. A ${mesa} fica em vermelho na TV da saída do rodízio até alguém tirar.`
                : `Aparece no mapa da TV da saída do rodízio, em cima da ${mesa}. Some sozinha quando a comanda é paga.`}
            </p>
            {comandas.length > 1 && (
              <>
                <p className="mb-1 text-xs text-texto-suave">Em qual comanda?</p>
                <div className="mb-4 flex flex-wrap gap-2">
                  {comandas.map((c) => (
                    <button
                      key={c.id}
                      onClick={() => { setObsComanda(c.id); setObsTexto(textoDe(c, obsTipo)); }}
                      className={`min-h-11 rounded-controle px-3 py-1.5 text-sm font-medium ${obsComanda === c.id ? "border border-transparent bg-texto text-fundo" : "border border-borda-forte text-texto-suave"}`}
                    >
                      Comanda {c.numero}
                    </button>
                  ))}
                </div>
              </>
            )}
            <label className="block">
              <span className="rotulo mb-1 block">{obsTipo === "atencao" ? "O que o cliente falou" : "O que avisar"}</span>
              <input
                value={obsTexto}
                onChange={(e) => setObsTexto(e.target.value)}
                maxLength={obsTipo === "atencao" ? 90 : 60}
                placeholder={obsTipo === "atencao" ? "Ex.: reclamou de pouca pizza" : "Ex.: vegetariana"}
                className="campo w-full"
              />
            </label>
            <p className="mb-1 mt-4 text-xs text-texto-suave">Toque para preencher:</p>
            <div className="flex flex-wrap gap-2">
              {(obsTipo === "atencao"
                ? ["Reclamou de pouca pizza", "Não veio a pizza que pediu: ", "Está demorando", "Pizza chegou fria", "Faltou grelhados", "Quer falar com o gerente"]
                : ["Vegetariana", "Sem glúten", "Sem lactose", "Alergia a camarão", "Aniversário", "Criança pequena", "Só doces"]
              ).map((s) => (
                <button key={s} onClick={() => setObsTexto(s)} className="btn-mini">{s.replace(/: $/, "…")}</button>
              ))}
            </div>
          </div>
          <div className="flex gap-2 border-t border-borda p-3">
            {textoDe(comandas.find((c) => c.id === obsComanda), obsTipo) && (
              <button onClick={() => gravarObs("")} disabled={proc} className="btn-secundario min-h-11 px-4 text-sm">{obsTipo === "atencao" ? "Resolvido, tirar" : "Tirar"}</button>
            )}
            <button onClick={() => gravarObs(obsTexto)} disabled={proc || !obsComanda || !obsTexto.trim()} className="btn-principal flex-1 text-base">
              {proc ? "Salvando..." : obsTipo === "atencao" ? "Marcar atenção" : "Salvar observação"}
            </button>
          </div>
        </TelaCheia>
      )}

      {/* Montador de pizza / combos (compartilhados com o delivery) */}
      {pzTam && <PizzaModal pizza={pizza} tamanhoInicial={pzTam} comObs onClose={() => setPzTam(null)} onAdd={(l) => { addLinha(l); setPzTam(null); }} />}
      {comboItem && <ComboModal item={comboItem} grupos={gruposDe(comboItem.id)} opcoesDe={opcoesDe} comObs onClose={() => setComboItem(null)} onAdd={(l) => { addLinha(l); setComboItem(null); }} />}

      {/* Toast */}
      {toast && (
        <div className="area-segura fixed inset-0 z-[60] flex items-center justify-center bg-black/50">
          <div className="rounded-cartao bg-superficie-suave px-8 py-6 text-center">
            <div className="mb-2 flex justify-center"><Icone nome="certo" tamanho={42} className="text-ok-texto" /></div>
            <p className="font-semibold">{toast}</p>
          </div>
        </div>
      )}
    </div>
  );
}
