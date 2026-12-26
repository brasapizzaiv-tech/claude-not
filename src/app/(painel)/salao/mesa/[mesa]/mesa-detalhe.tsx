"use client";
import { Icone } from "@/components/icone";
import { avisar, perguntar } from "@/components/dialogo";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Enviar } from "@/components/enviar";
import { Filtro, Filtros } from "@/components/pecas";
import { haQuanto } from "@/lib/caixa-novo";
import { FormAbrir } from "../../abrir-comanda";
import { cancelarItensComanda } from "../../fiscal-actions";

export type ComandaMesa = {
  id: string;
  numero: number;
  abertaEm: string | null;
  /** null = não pediu; texto = quem marcou (pode ser vazio). */
  contaPedida: string | null;
  obs: string | null;
  atencao: string | null;
  buffet: { valor: number; pago: boolean; valorPago: number; basePago: number } | null;
  // valorPago = dinheiro que entrou; basePago = quanto do preço ele cobriu (migration 0238)
  itens: { id: string; descricao: string; qtd: number; preco: number; pago: boolean; valorPago: number; basePago: number }[];
};

const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const hora = (iso: string | null) =>
  iso ? new Date(iso).toLocaleTimeString("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" }) : "";

// Linha achatada (produto de uma comanda) para as visões.
type Linha = {
  key: string;
  itemId: string | null; // null = buffet (não cancelável)
  comandaNumero: number;
  descricao: string;
  qtd: number;
  payable: number; // com serviço
  pago: number;
  pendente: number;
  quitado: boolean;
};

export function MesaDetalhe({
  mesa,
  existe,
  comandas,
  fator,
  agora,
}: {
  mesa: string;
  /** A casa tem essa mesa (dá pra abrir comanda nela). */
  existe: boolean;
  comandas: ComandaMesa[];
  fator: number;
  agora: number;
}) {
  const router = useRouter();
  const [proc, start] = useTransition();
  const [aba, setAba] = useState<"produtos" | "comandas">("produtos");
  const [busca, setBusca] = useState("");
  const [ocultarPagos, setOcultarPagos] = useState(false);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [msg, setMsg] = useState<string | null>(null);

  // Constrói as linhas de cada comanda.
  const porComanda = useMemo(() => {
    return comandas.map((c) => {
      const linhas: Linha[] = [];
      if (c.buffet) {
        const payable = Math.round(c.buffet.valor * fator * 100) / 100;
        const pago = c.buffet.valorPago;
        linhas.push({
          key: `b-${c.id}`,
          itemId: null,
          comandaNumero: c.numero,
          descricao: "Buffet",
          qtd: 1,
          payable,
          pago,
          pendente: c.buffet.pago ? 0 : Math.max(0, Math.round((c.buffet.valor - c.buffet.basePago) * fator * 100) / 100),
          quitado: c.buffet.pago,
        });
      }
      for (const i of c.itens) {
        const payable = Math.round(i.qtd * i.preco * fator * 100) / 100;
        const pago = i.valorPago;
        linhas.push({
          key: `i-${i.id}`,
          itemId: i.id,
          comandaNumero: c.numero,
          descricao: i.descricao,
          qtd: i.qtd,
          payable,
          pago,
          pendente: i.pago ? 0 : Math.max(0, Math.round((i.qtd * i.preco - i.basePago) * fator * 100) / 100),
          quitado: i.pago,
        });
      }
      return { comanda: c, linhas };
    });
  }, [comandas, fator]);

  const todasLinhas = useMemo(() => porComanda.flatMap((g) => g.linhas), [porComanda]);

  const visivel = (l: Linha) => {
    const q = busca.trim().toLowerCase();
    if (q && !l.descricao.toLowerCase().includes(q) && !String(l.comandaNumero).includes(q)) return false;
    if (ocultarPagos && l.quitado) return false;
    return true;
  };

  const linhasVis = todasLinhas.filter(visivel);
  const selecionaveis = linhasVis.filter((l) => l.itemId && !l.quitado);

  const subtotal = todasLinhas.reduce((s, l) => s + l.payable, 0);
  const totalPago = todasLinhas.reduce((s, l) => s + l.pago, 0);
  const totalPendente = todasLinhas.reduce((s, l) => s + l.pendente, 0);

  function toggle(key: string) {
    setSel((s) => { const n = new Set(s); if (n.has(key)) n.delete(key); else n.add(key); return n; });
  }
  function marcarTodos() {
    const todos = selecionaveis.every((l) => sel.has(l.key));
    setSel(todos ? new Set() : new Set(selecionaveis.map((l) => l.key)));
  }

  async function cancelar() {
    const ids = todasLinhas.filter((l) => l.itemId && sel.has(l.key)).map((l) => l.itemId as string);
    if (ids.length === 0) { setMsg("Selecione ao menos um item (não pago)."); return; }
    const motivo = await perguntar(`Cancelar ${ids.length} item(ns)? Informe o motivo:`, "", { perigo: true, okTexto: ids.length > 1 ? "Cancelar os itens" : "Cancelar o item", obrigatorio: true });
    if (motivo == null) return;
    if (motivo.trim().length < 3) { void avisar("Informe o motivo (mín. 3 caracteres)."); return; }
    start(async () => {
      const r = await cancelarItensComanda(ids, motivo.trim());
      setMsg(r.ok ? `✓ ${r.cancelados} item(ns) cancelado(s).` : (r.mensagem || "Não deu pra cancelar."));
      setSel(new Set());
      router.refresh();
    });
  }

  const linhaUI = (l: Linha) => {
    const marcavel = !!l.itemId && !l.quitado;
    const dentro = (
      <>
        {marcavel ? <input type="checkbox" checked={sel.has(l.key)} onChange={() => toggle(l.key)} className="h-5 w-5 shrink-0 accent-[var(--marca-primaria)]" /> : <span className="h-5 w-5 shrink-0" />}
        <span className="w-8 shrink-0 font-numero text-[15px] font-bold text-texto-marca">{Number.isInteger(l.qtd) ? `${l.qtd}×` : ""}</span>
        <span className="min-w-0 flex-1 whitespace-pre-line text-[15px] text-texto [overflow-wrap:anywhere]">
          {l.descricao}
          {aba === "produtos" && comandas.length > 1 && <span className="block text-[13px] text-texto-suave">Comanda {l.comandaNumero}</span>}
        </span>
        <span className="flex shrink-0 flex-col items-end gap-1 sm:flex-row sm:items-center sm:gap-3">
        <span className={`pilula ${l.quitado ? "pilula-ok" : l.pago > 0.005 ? "pilula-aviso" : "pilula-neutra"}`}>
          {l.quitado ? "pago" : l.pago > 0.005 ? "pago em parte" : "pendente"}
        </span>
        <span className="text-right sm:w-28">
          <span className="block font-numero text-[15px] font-bold text-texto">{brl(l.payable)}</span>
          {l.pago > 0.005 && !l.quitado && <span className="block text-[13px] text-texto-suave">falta {brl(l.pendente)}</span>}
        </span>
        </span>
      </>
    );
    const cls = "flex min-h-[52px] items-center gap-3 px-2 py-1.5";
    return marcavel ? <label key={l.key} className={`${cls} cursor-pointer hover:bg-superficie-suave`}>{dentro}</label> : <div key={l.key} className={cls}>{dentro}</div>;
  };

  const abrir = (cls: string, texto: string) => existe && (
    <FormAbrir mesa={mesa}>
      <Enviar className={cls}><Icone nome="novo" tamanho={16} /> {texto}</Enviar>
    </FormAbrir>
  );
  const avisos = comandas.flatMap((c) => [
    ...(c.atencao ? [{ k: `a${c.id}`, cls: "pilula-urgente-solido", t: c.atencao }] : []),
    ...(c.contaPedida !== null ? [{ k: `c${c.id}`, cls: "", t: `pediu a conta${c.contaPedida ? ` · ${c.contaPedida}` : ""}` }] : []),
    ...(c.obs ? [{ k: `o${c.id}`, cls: "pilula-neutra", t: `Obs.: ${c.obs}` }] : []),
  ]);

  return (
    <div className="pagina">
      <header className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <Link href="/salao" aria-label="Voltar para as mesas" className="btn-icone"><Icone nome="voltar" tamanho={18} /></Link>
        <h1 className="titulo-pagina"><span className="max-sm:sr-only">Detalhes da mesa · </span>{mesa}</h1>
        {comandas.length > 0 && <span className="pilula pilula-neutra">{comandas.length} {comandas.length === 1 ? "comanda" : "comandas"}</span>}
        {avisos.map((a) => <span key={a.k} className={`pilula ${a.cls} whitespace-normal`}>{a.t}</span>)}
        <div className="ml-auto flex flex-wrap gap-2">
          <Link href="/salao/cancelados" className="btn-secundario text-sm"><Icone nome="documento" tamanho={16} /> Cancelados</Link>
          {comandas.length > 0 && abrir("btn-secundario text-sm", "Comanda")}
        </div>
      </header>

      {comandas.length === 0 ? (
        <div className="cartao mt-5 flex flex-col items-start gap-4 p-6">
          <p className="text-texto-suave">{existe ? "Mesa livre: nenhuma comanda aberta." : `Não existe "${mesa}" no salão. Confira o número.`}</p>
          {abrir("btn-principal text-sm", "Abrir comanda") || <Link href="/salao" className="btn-secundario text-sm">Ver as mesas</Link>}
        </div>
      ) : (
        <div className="mt-5 grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_380px]">
          <section aria-label="Itens da mesa" className="cartao p-4">
            <div className="flex flex-wrap items-center gap-2">
              <input aria-label="Buscar produto ou nº da comanda"
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
                placeholder="Buscar produto ou nº da comanda"
                className="campo min-w-48 flex-1"
              />
              <Filtros rotulo="Como mostrar">
                <Filtro ativo={aba === "produtos"} aoClicar={() => setAba("produtos")}>Produtos</Filtro>
                <Filtro ativo={aba === "comandas"} aoClicar={() => setAba("comandas")}>Comandas</Filtro>
              </Filtros>
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1">
              {selecionaveis.length > 0 && <button type="button" onClick={marcarTodos} className="btn-mini">Marcar/Desmarcar todos</button>}
              <label className="flex min-h-11 items-center gap-2 text-sm text-texto-suave">
                <input type="checkbox" className="h-5 w-5 accent-[var(--marca-primaria)]" checked={ocultarPagos} onChange={(e) => setOcultarPagos(e.target.checked)} />
                Pagos: não mostrar
              </label>
            </div>

            <div className="mt-2">
              {todasLinhas.length === 0 ? (
                <p className="px-2 py-6 text-sm text-texto-suave">Nenhum item lançado ainda.</p>
              ) : linhasVis.length === 0 ? (
                <p className="px-2 py-6 text-sm text-texto-suave">Nada com esse filtro.</p>
              ) : aba === "produtos" && <div className="divide-y divide-borda">{linhasVis.map(linhaUI)}</div>}
              {(aba === "comandas" || todasLinhas.length === 0) && (
                <div className="space-y-5">
                  {porComanda.map((g) => {
                    const vis = g.linhas.filter(visivel);
                    if (vis.length === 0 && g.linhas.length > 0) return null;
                    return (
                      <div key={g.comanda.id}>
                        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-borda pb-1.5">
                          <h2 className="font-numero text-[17px] font-bold tracking-apertada text-texto">
                            Comanda {g.comanda.numero}
                            {g.comanda.abertaEm && <span className="ml-2 font-sans text-[13px] font-normal text-texto-suave">aberta às {hora(g.comanda.abertaEm)}, {haQuanto(g.comanda.abertaEm, agora)}</span>}
                          </h2>
                          <Link href={`/salao/comandas/${g.comanda.id}`} className="btn-mini">Abrir</Link>
                        </div>
                        <div className="divide-y divide-borda">{vis.map(linhaUI)}</div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </section>

          <aside className="flex flex-col gap-3 lg:sticky lg:top-5">
            <div className="cartao-foco flex flex-col gap-3 p-5">
              <div>
                <p className="text-sm font-semibold text-painel-foco-rotulo">Falta receber</p>
                <p className="numero-grande text-[38px] leading-[1.1]">{brl(totalPendente)}</p>
              </div>
              <dl className="space-y-1 border-t border-painel-foco-linha pt-3 text-sm text-painel-foco-suave">
                <div className="flex justify-between"><dt>Total da mesa{fator > 1 ? " com serviço" : ""}</dt><dd className="font-numero">{brl(subtotal)}</dd></div>
                <div className="flex justify-between"><dt>Já pago</dt><dd className="font-numero">{brl(totalPago)}</dd></div>
              </dl>
              <Link href="/salao/caixa" className="btn-principal !min-h-[52px] w-full text-[15px]">Ir ao caixa</Link>
            </div>
            <button type="button" onClick={cancelar} disabled={proc || sel.size === 0} className="btn-mini btn-perigo !min-h-[46px] w-full !text-sm">
              {proc ? "Cancelando..." : sel.size > 0 ? `Cancelar ${sel.size} ${sel.size === 1 ? "produto" : "produtos"}` : "Marque os produtos para cancelar"}
            </button>
            {msg && <p role="status" className={`text-center text-sm ${msg.startsWith("✓") ? "text-ok-texto" : "text-urgente-texto"}`}>{msg}</p>}
          </aside>
        </div>
      )}
    </div>
  );
}
