"use client";

import { Icone } from "@/components/icone";
import { avisar, confirmar, perguntar } from "@/components/dialogo";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { adicionarItensRetirada, buscarItensAvulsos, definirStatusDelivery, trocarParaRetirada, definirEntregador, desfazerRecebimentoDelivery, enviarStatusWhatsapp, marcarDeliveryRecebidoNoSalao, receberDeliveryCaixa, reimprimirDelivery, salvarFormasDelivery } from "../actions";
import { textoPartes, type Parte } from "@/lib/pagamento-dividido";
import { codigoDaForma, tipoDe, type FormaOpcao } from "@/lib/formas-pagamento";
import { TelaPagamento, type DadosPagamento } from "@/components/caixa/tela-pagamento";
import type { Convenio } from "@/lib/convenios";
import { AlterarCliente } from "./alterar-cliente";
import { emitirNfceComanda } from "../../salao/fiscal-actions";
import { BlocoIfood, CancelarIfood, pagoNoIfood, type DadosIfood } from "../ifood-ui";

export type PedidoDetalhe = {
  id: string;
  numero: number | null;
  comandaId: string | null;
  clienteId: string | null;
  nome: string;
  telefone: string;
  tipo: "entrega" | "retirada";
  endereco: { logradouro: string; numero: string; complemento: string; bairro: string; cidade: string; referencia: string };
  status: string;
  origem: string;
  formaPagamento: string | null;
  /** Pagamento dividido (combinado ou recebido): [{forma, valor}]. */
  pagamentos?: Parte[] | null;
  /** Código do cupom (ex.: Juntos Sicredi) que o cliente digitou no app. */
  pagamentoCodigo?: string | null;
  trocoPara: number | null;
  pago: boolean;
  taxaEntrega: number;
  /** Desconto TODO do pedido (do pedido, cupom, cashback + o dado no caixa). */
  desconto: number;
  descontoMotivo: string | null;
  /** A parte do desconto dada na tela de pagamento (migration 0348). */
  descontoCaixa: number;
  descontoCaixaMotivo: string | null;
  /** A comanda já foi recebida inteira no caixa do salão. */
  recebidoNoSalao: boolean;
  observacao: string | null;
  entregadorId: string | null;
  previsaoEm: string | null;
  carimbos: {
    criado_em: string; aceito_em: string | null; preparo_em: string | null; pronto_em: string | null;
    saiu_em: string | null; entregue_em: string | null; cancelado_em: string | null;
  };
  canceladoMotivo: string | null;
  itens: { descricao: string; qtd: number; preco: number }[];
  historicoCliente: number;
  historico: { numero: number | null; criado_em: string; status: string; tipo: string }[];
  /** Pedido que veio do iFood: o número de lá e o que o iFood mandou. */
  ifood?: { numero: string | null; dados: DadosIfood } | null;
};

const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const ORIGEM: Record<string, string> = { app: "App", whatsapp: "WhatsApp", instagram: "Instagram", telefone: "Telefone", balcao: "Balcão", convenio: "Convênio", ifood: "iFood" };
const hhmm = (iso: string | null) => (iso ? new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }) : "—");

const ETAPAS: { key: string; label: string; carimbo: keyof PedidoDetalhe["carimbos"] }[] = [
  { key: "pendente", label: "Pendente", carimbo: "criado_em" },
  { key: "aceito", label: "Aceito", carimbo: "aceito_em" },
  { key: "em_preparo", label: "Em preparo", carimbo: "preparo_em" },
  { key: "pronto", label: "Pronto", carimbo: "pronto_em" },
  { key: "saiu", label: "Saiu", carimbo: "saiu_em" },
  { key: "entregue", label: "Entregue", carimbo: "entregue_em" },
];
const PROX: Record<string, string> = { pendente: "aceito", aceito: "em_preparo", em_preparo: "pronto", pronto: "saiu", saiu: "entregue" };

export function Detalhe({ pedido: p, entregadores, formas = [], colaboradores = [], convenios = [], fiado = null, pixAtivo = false, cidades = [] }: {
  pedido: PedidoDetalhe;
  entregadores: { id: string; nome: string }[];
  formas?: FormaOpcao[];
  colaboradores?: { id: string; nome: string; aberto: number }[];
  /** Convênios de empresa (o mesmo botão do caixa do salão). */
  convenios?: Convenio[];
  /** Cliente ligado ao pedido, pro "Saldo cliente": quanto já deve e o limite. */
  fiado?: { nome: string; saldo: number; limite: number | null } | null;
  pixAtivo?: boolean;
  /** Cidades onde o restaurante entrega (Config). */
  cidades?: string[];
}) {
  const [alterandoCliente, setAlterandoCliente] = useState(false);
  // Pedido do iFood: itens, valores e cliente são os de lá (não se edita aqui)
  // e o cancelamento é pedido ao iFood, com um motivo da lista dele.
  const doIfood = p.origem === "ifood";
  const [cancelandoIfood, setCancelandoIfood] = useState(false);
  const pagoIfood = doIfood ? pagoNoIfood(p.ifood?.dados) : 0;
  // Receber abre a tela de pagamento, a mesma do caixa do salão e do PDV
  // (08/12/2026): desconto, convênio, funcionário, várias formas, pinpad.
  const [pagando, setPagando] = useState(false);
  const router = useRouter();
  const [proc, start] = useTransition();

  const subtotal = p.itens.reduce((s, i) => s + i.preco * i.qtd, 0);
  const taxa = p.tipo === "retirada" ? 0 : p.taxaEntrega;
  const total = Math.round((subtotal + taxa - p.desconto) * 100) / 100;
  // O desconto que o caixa já deu fica à parte: a tela de pagamento abre com
  // ele preenchido, pra trocar ou tirar.
  const descPedido = Math.max(0, Math.round((p.desconto - p.descontoCaixa) * 100) / 100);
  const antesDoCaixa = Math.round((subtotal + taxa - descPedido) * 100) / 100;
  const consumoPedido = Math.max(0, Math.round((subtotal - descPedido) * 100) / 100);
  // Motivo do desconto pro caixa: convênio e funcionário já vêm com nome; só os 5% do dinheiro ganha o dele.
  const motivoDe = (dados: DadosPagamento) => dados.rotuloDesconto ?? (dados.descDinheiro > 0.005 && dados.descDigitado < 0.005 ? "5% no dinheiro" : null);
  const cancelado = p.status === "cancelado";
  const idxAtual = ETAPAS.findIndex((e) => e.key === p.status);
  const mapaUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent([p.endereco.logradouro, p.endereco.numero, p.endereco.bairro, p.endereco.cidade].filter(Boolean).join(", "))}`;

  const act = (fn: () => Promise<unknown>) => start(async () => { const r = (await fn()) as { ok?: boolean; mensagem?: string; aviso?: string } | undefined; if (r && r.ok === false && r.mensagem) void avisar(r.mensagem); if (r?.ok && r.aviso) void avisar(r.aviso); router.refresh(); });
  // Só anota como o cliente vai pagar, sem receber (05/12/2026): o boy cobra na
  // entrega. Leva junto o desconto dado na tela. Salvou → oferece reimprimir a
  // via da entrega com as formas novas.
  async function soSalvar(dados: DadosPagamento) {
    const porForma = new Map<string, number>();
    for (const x of dados.pagamentos) porForma.set(x.forma, Math.round(((porForma.get(x.forma) ?? 0) + x.valor) * 100) / 100);
    const lista: Parte[] = [...porForma].map(([forma, valor]) => ({ forma, valor }));
    if (lista.length === 0) return { ok: false, mensagem: "Lance como o cliente vai pagar." };
    if (lista.length > 2) return { ok: false, mensagem: "Pro boy cobrar, combine no máximo duas formas." };
    // Forma com código (ex.: Juntos Sicredi): o painel guarda como "Código do cupom: XXXX".
    const comCodigo = dados.pagamentos.find((x) => codigoDaForma(x.forma, formas));
    const codigo = comCodigo?.observacao?.split(": ").slice(1).join(": ").trim() || null;
    // Dinheiro com nota maior: é o "troco para" da via do boy.
    const nota = dados.pagamentos.find((x) => tipoDe(x.forma, formas) === "dinheiro" && (x.recebido ?? 0) > x.valor + 0.005)?.recebido;
    const r = await salvarFormasDelivery(p.id, {
      forma: lista[0].forma,
      partes: lista.length === 2 ? lista : null,
      codigo,
      ...(nota ? { trocoPara: nota } : {}),
      descontoCaixa: dados.desconto,
      descontoMotivo: motivoDe(dados),
    });
    if (!r.ok) return { ok: false, mensagem: r.mensagem };
    setPagando(false);
    router.refresh();
    const ok = await confirmar(`Salvo: ${lista.length === 2 ? textoPartes(lista) : lista[0].forma}. Reimprimir a via da entrega pro boy?`, {
      detalhe: "O pedido continua sem receber: o boy cobra na entrega e o valor entra no caixa no acerto dele.",
      okTexto: "Reimprimir a via",
    });
    if (ok) {
      const i = await reimprimirDelivery(p.id, "entrega");
      if (!i.ok && i.mensagem) void avisar(i.mensagem);
    }
    return { ok: true };
  }
  async function desfazerRecebimento() {
    if (!(await confirmar("Desfazer o recebimento? A venda sai do caixa e o pedido volta pra receber de novo, na forma certa.", { okTexto: "Desfazer recebimento" }))) return;
    act(() => desfazerRecebimentoDelivery(p.id));
  }

  return (
    <div className="mt-3">
      {/* Cabeçalho + status */}
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <h1 className="titulo-pagina">Pedido #{p.numero ?? "—"}</h1>
        <span className="text-sm text-texto-suave">{ORIGEM[p.origem] ?? p.origem} · {new Date(p.carimbos.criado_em).toLocaleString("pt-BR")}</span>
        <div className="ml-auto flex gap-2">
          {PROX[p.status] && !cancelado && (
            <button onClick={() => act(() => definirStatusDelivery(p.id, PROX[p.status]))} disabled={proc} className="btn-principal text-sm">→ {ETAPAS.find((e) => e.key === PROX[p.status])?.label}</button>
          )}
          {/* Pular direto pra qualquer etapa (ex.: Kern de "aceito" pra "entregue"). */}
          {!cancelado && (
            <select
              value=""
              onChange={(e) => { const v = e.target.value; if (v) act(() => definirStatusDelivery(p.id, v)); }}
              disabled={proc}
              aria-label="Mudar a etapa direto"
              className="min-h-[46px] rounded-controle bg-painel-cartao px-3 text-sm text-texto shadow-controle"
            >
              <option value="">Mudar etapa…</option>
              {ETAPAS.filter((e) => e.key !== p.status && e.key !== "pendente").map((e) => <option key={e.key} value={e.key}>{e.label}</option>)}
            </select>
          )}
          {/* Editar itens (trocar sabor, tirar/pôr) e endereço enquanto não saiu. */}
          {!doIfood && !["saiu", "entregue", "cancelado"].includes(p.status) && (
            <Link href={`/delivery/${p.id}/editar`} className="btn-secundario text-sm"><span className="inline-flex items-center gap-1.5"><Icone nome="editar" tamanho={14} /> Editar pedido</span></Link>
          )}
          {/* O cliente ligou: vem buscar (03/12/2026). Tira taxa e motoboy num clique. */}
          {!doIfood && p.tipo === "entrega" && !["saiu", "entregue", "cancelado"].includes(p.status) && (
            <button
              onClick={async () => {
                const msg = p.taxaEntrega > 0
                  ? `Trocar pra retirada? A taxa de entrega (${brl(p.taxaEntrega)}) sai do total e o pedido fica sem motoboy.`
                  : "Trocar pra retirada? O pedido fica sem motoboy.";
                if (await confirmar(msg, { okTexto: "Trocar pra retirada" })) act(() => trocarParaRetirada(p.id));
              }}
              disabled={proc}
              className="btn-secundario text-sm"
            >
              <span className="inline-flex items-center gap-1.5"><Icone nome="loja" tamanho={14} /> Trocar pra retirada</span>
            </button>
          )}
          <button onClick={() => act(() => reimprimirDelivery(p.id, "cozinha"))} disabled={proc} className="btn-secundario text-sm"><span className="inline-flex items-center gap-1.5"><Icone nome="imprimir" tamanho={14} /> Reimprimir cozinha</span></button>
          <button onClick={() => act(() => reimprimirDelivery(p.id, "entrega"))} disabled={proc} className="btn-secundario text-sm"><span className="inline-flex items-center gap-1.5"><Icone nome="imprimir" tamanho={14} /> Reimprimir via do caixa</span></button>
          {!cancelado && !doIfood && (
            <button onClick={() => act(() => enviarStatusWhatsapp(p.id))} disabled={proc} className="btn-secundario text-sm"><span className="inline-flex items-center gap-1.5"><Icone nome="zap" tamanho={14} /> Enviar status no WhatsApp</span></button>
          )}
          {p.comandaId && (
            <button
              onClick={async () => {
                const cpf = await perguntar("CPF na nota? (deixe vazio pra emitir sem CPF)") ?? "";
                start(async () => {
                  const r = await emitirNfceComanda(p.comandaId!, cpf.trim() || undefined);
                  if (r.ok) {
                    void avisar(`NFC-e ${"jaEmitida" in r && r.jaEmitida ? "já estava emitida" : "emitida"}!${"numero" in r && r.numero ? ` Nº ${r.numero}` : ""}`);
                    if ("urlDanfe" in r && r.urlDanfe) window.open(r.urlDanfe as string, "_blank");
                  } else {
                    void avisar(`${"mensagem" in r && r.mensagem ? r.mensagem : "Não foi possível emitir."}`);
                  }
                  router.refresh();
                });
              }}
              disabled={proc}
              className="btn-secundario text-sm"
              title="Emitir a nota fiscal do consumidor deste pedido"
            >
              <Icone nome="cupom" tamanho={15} className="mr-1.5" /> NFC-e
            </button>
          )}
          {doIfood && !cancelado && p.status !== "entregue" && (
            <button type="button" onClick={() => setCancelandoIfood(true)} disabled={proc} className="btn-secundario text-sm !text-urgente-texto">Cancelar no iFood</button>
          )}
          {!doIfood && !cancelado && p.status !== "entregue" && (
            <button onClick={async () => { const m = await perguntar("Motivo do cancelamento (o cliente vai ver):", "", { perigo: true, okTexto: "Cancelar o pedido", obrigatorio: true }); if (m && m.trim()) act(async () => {
              // DEL-06: pedido já pago pede confirmação antes de cancelar.
              const r = await definirStatusDelivery(p.id, "cancelado", { motivo: m.trim() });
              if (!r.ok && "precisaConfirmar" in r && r.precisaConfirmar) {
                return (await confirmar(r.mensagem, { perigo: true, okTexto: "Cancelar mesmo assim" })) ? definirStatusDelivery(p.id, "cancelado", { motivo: m.trim(), cancelarPago: true }) : { ok: true };
              }
              return r;
            }); }} disabled={proc} className="btn-secundario text-sm !text-urgente-texto">Cancelar</button>
          )}
        </div>
      </div>

      {/* Timeline */}
      {cancelado ? (
        <div className="mb-4 rounded-cartao bg-rose-500/10 px-4 py-3 font-semibold text-rose-600">Pedido cancelado {p.carimbos.cancelado_em ? `às ${hhmm(p.carimbos.cancelado_em)}` : ""}{p.canceladoMotivo ? <span className="block text-sm font-normal">Motivo: {p.canceladoMotivo}</span> : null}</div>
      ) : (
        <div className="cartao mb-4 flex items-center gap-1 overflow-x-auto p-4">
          {ETAPAS.map((e, i) => {
            const feito = p.carimbos[e.carimbo];
            const atual = i === idxAtual;
            return (
              <div key={e.key} className="flex items-center gap-1">
                <div className="text-center">
                  <div className={`rounded-full px-3 py-1 text-xs font-bold ${atual ? "bg-marca-escuro text-painel-foco-rotulo dark:bg-painel-foco-fundo" : feito ? "bg-destaque text-texto-marca-pilula" : "bg-superficie-suave text-texto-fraco"}`}>{e.label}</div>
                  <div className="mt-1 text-mini text-texto-fraco">{hhmm(feito)}</div>
                </div>
                {i < ETAPAS.length - 1 && <div className={`h-0.5 w-6 ${feito ? "bg-primaria" : "bg-borda"}`} />}
              </div>
            );
          })}
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        {/* Esquerda: cliente + entrega */}
        <div className="space-y-4">
          <div className="cartao p-5">
            <div className="mb-2 flex items-center justify-between">
              <h2 className="flex items-center gap-1.5 font-bold"><Icone nome="pessoa" tamanho={15} /> {p.nome}</h2>
              {p.historicoCliente > 0 && <span className="rounded-full bg-superficie-suave px-2 py-0.5 text-xs text-texto-suave">{p.historicoCliente} pedido(s) antes</span>}
            </div>
            <div className="flex flex-wrap items-center gap-2 text-sm text-texto-suave">
              <span>{p.telefone}</span>
              {!alterandoCliente && !doIfood && (
                <button type="button" disabled={proc} onClick={() => setAlterandoCliente(true)} className="btn-mini">
                  <Icone nome="editar" tamanho={13} /> Alterar cliente
                </button>
              )}
            </div>
            {alterandoCliente && (
              <AlterarCliente
                pedidoId={p.id} clienteId={p.clienteId} nome={p.nome} telefone={p.telefone} endereco={p.endereco} cidades={cidades}
                entrega={p.tipo === "entrega"} temCadastro={!!p.clienteId}
                jaSaiu={["saiu", "entregue", "cancelado"].includes(p.status)}
                situacao={p.status === "saiu" ? "já saiu pra entrega" : p.status === "entregue" ? "já foi entregue" : "foi cancelado"}
                aoFechar={() => setAlterandoCliente(false)}
              />
            )}
            {p.tipo === "entrega" ? (
              <div className="mt-2 text-sm">
                <div className="flex items-start gap-1.5"><Icone nome="local" tamanho={14} className="mt-0.5" /> {[p.endereco.logradouro, p.endereco.numero].filter(Boolean).join(", ")}</div>
                {p.endereco.complemento && <div className="text-texto-suave">{p.endereco.complemento}</div>}
                <div className="text-texto-suave">Bairro: {p.endereco.bairro || "—"} · {p.endereco.cidade || "—"}</div>
                {p.endereco.referencia && <div className="text-texto-suave">Ref.: {p.endereco.referencia}</div>}
                <a href={mapaUrl} target="_blank" rel="noreferrer" className="btn-mini mt-1">Ver no mapa</a>
              </div>
            ) : (
              <div className="mt-2 flex items-center gap-1.5 font-medium text-texto-suave"><Icone nome="loja" tamanho={14} /> Retirada no balcão</div>
            )}
          </div>

          {doIfood && p.ifood && <BlocoIfood pedidoId={p.id} numero={p.ifood.numero} tipo={p.tipo} status={p.status} dados={p.ifood.dados} />}

          {p.tipo === "entrega" && !(doIfood && p.ifood?.dados.entregaPor === "ifood") && (
            <div className="cartao p-5">
              <h2 className="mb-2 flex items-center gap-1.5 font-bold"><Icone nome="entrega" tamanho={15} /> Entregador</h2>
              <select value={p.entregadorId ?? ""} onChange={(e) => act(() => definirEntregador(p.id, e.target.value || null))} className="w-full rounded-controle border border-borda-forte bg-transparent px-3 py-2 text-sm">
                <option value="">Não informado</option>
                {entregadores.map((e) => <option key={e.id} value={e.id}>{e.nome}</option>)}
              </select>
            </div>
          )}

          {p.observacao && (
            <div className="rounded-cartao border border-amber-300 bg-amber-500/5 p-4 dark:border-amber-800">
              <h2 className="mb-1 flex items-center gap-1.5 font-bold text-aviso-texto"><Icone nome="editar" tamanho={15} /> Observação</h2>
              <p className="text-sm">{p.observacao}</p>
            </div>
          )}

          {p.historico.length > 0 && (
            <div className="cartao p-5">
              <h2 className="mb-2 flex items-center gap-1.5 font-bold"><Icone nome="relogio" tamanho={15} /> Últimos pedidos do cliente</h2>
              <div className="space-y-1">
                {p.historico.map((h, i) => (
                  <div key={i} className="flex items-center justify-between text-sm">
                    <span>#{h.numero ?? "—"} · {new Date(h.criado_em).toLocaleDateString("pt-BR")}</span>
                    <span className="text-texto-suave">{h.tipo === "retirada" ? "Retirada" : "Entrega"} · {h.status}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Direita: valores + pagamento */}
        <div className="cartao p-5">
          <h2 className="mb-3 font-bold">Resumo de valores</h2>
          <div className="space-y-1.5">
            {p.itens.map((i, idx) => (
              <div key={idx} className="flex justify-between gap-2 text-sm">
                <span className="whitespace-pre-line"><b>{i.qtd}x</b> {i.descricao}</span>
                <span className="shrink-0">{brl(i.preco * i.qtd)}</span>
              </div>
            ))}
          </div>
          {/* Cliente que veio retirar quer levar mais (uma bebida): entra na mesma conta. */}
          {p.tipo === "retirada" && !p.pago && !cancelado && !doIfood && <AdicionarItens pedidoId={p.id} aoAdicionar={() => router.refresh()} />}
          <div className="mt-3 space-y-1 border-t border-borda pt-3 text-sm">
            <div className="flex justify-between"><span>Subtotal</span><span>{brl(subtotal)}</span></div>
            {p.tipo === "entrega" && <div className="flex justify-between"><span>Taxa de entrega</span><span>{brl(taxa)}</span></div>}
            {descPedido > 0 && <div className="flex justify-between text-rose-500"><span>Desconto {p.descontoMotivo ? `· ${p.descontoMotivo}` : ""}</span><span>− {brl(descPedido)}</span></div>}
            {p.descontoCaixa > 0 && <div className="flex justify-between text-rose-500"><span>Desconto no caixa {p.descontoCaixaMotivo ? `· ${p.descontoCaixaMotivo}` : ""}</span><span>− {brl(p.descontoCaixa)}</span></div>}
            <div className="flex justify-between pt-1 text-lg font-bold"><span>Total</span><span>{brl(total)}</span></div>
          </div>
          <div className="mt-3 border-t border-borda pt-3">
            {p.pago ? (
              <div className="flex items-center justify-between">
                <div>
                  {/* Pago dividido: cada forma com o seu valor. */}
                  {p.pagamentos?.length ? (
                    p.pagamentos.map((pt) => (
                      <div key={pt.forma} className="flex gap-3 text-sm font-semibold"><span>{pt.forma}</span><span className="font-numero">{brl(pt.valor)}</span></div>
                    ))
                  ) : (
                    <div className="text-sm font-semibold">{p.formaPagamento ?? "—"}</div>
                  )}
                  <div className="text-xs text-ok-texto">✓ Pago{doIfood && p.formaPagamento === "iFood" ? " pelo app do iFood (não cobre do cliente; o dinheiro vem no repasse do iFood)" : ""}</div>
                </div>
                {!(doIfood && p.formaPagamento === "iFood") && <button onClick={desfazerRecebimento} disabled={proc} className="btn-mini" title="Tira a venda do caixa e deixa o pedido pra receber de novo (ex.: lançou Dinheiro e era cartão).">Desfazer recebimento</button>}
              </div>
            ) : cancelado ? (
              <div className="text-sm text-texto-suave">Pedido cancelado.</div>
            ) : p.recebidoNoSalao ? (
              <div className="space-y-2">
                <p className="text-sm text-texto">Este pedido já foi recebido no caixa do salão, pela comanda. Aqui é só marcar como pago: nada entra no caixa de novo.</p>
                <button type="button" onClick={() => act(() => marcarDeliveryRecebidoNoSalao(p.id))} disabled={proc} className="btn-principal w-full text-sm">Marcar como pago</button>
              </div>
            ) : (
              <div className="space-y-2">
                {doIfood && pagoIfood > 0.005 && (
                  <div className="rounded-controle bg-destaque px-3 py-2 text-sm text-texto">
                    <b>{brl(Math.min(pagoIfood, total))} já {pagoIfood >= total - 0.005 ? "foram pagos" : "foi pago"} pelo app do iFood.</b>{" "}
                    {pagoIfood >= total - 0.005 ? "Não cobre nada do cliente: o dinheiro vem no repasse do iFood." : `Cobre do cliente só ${brl(Math.max(0, total - pagoIfood))}.`}
                  </div>
                )}
                <div className="text-xs text-texto-suave">Cliente disse: <b>{p.pagamentos?.length ? textoPartes(p.pagamentos) : p.formaPagamento ?? "não informado"}</b>{[p.formaPagamento, ...(p.pagamentos ?? []).map((x) => x.forma)].some((n) => tipoDe(n, formas) === "dinheiro") && p.trocoPara ? ` · troco para ${brl(p.trocoPara)}` : ""}</div>
                {p.pagamentoCodigo && (
                  <div className="rounded-controle bg-destaque px-3 py-2 text-sm text-texto">Código do cupom informado no app: <b className="font-numero select-all">{p.pagamentoCodigo}</b></div>
                )}
                <button type="button" onClick={() => setPagando(true)} disabled={proc} className="btn-principal w-full text-sm">
                  Receber {brl(total)}
                </button>
                <p className="text-xs text-texto-fraco">
                  Abre o pagamento completo, igual ao do caixa: desconto em R$ ou %, convênio, funcionário, várias formas, cartão e Pix na maquininha.
                  {p.tipo === "entrega" ? " Se é o boy quem vai cobrar, lance as formas lá e toque em “Só salvar”." : ""}
                </p>
              </div>
            )}
          </div>
        </div>
      </div>

      {cancelandoIfood && <CancelarIfood pedidoId={p.id} aoFechar={() => setCancelandoIfood(false)} />}
      {!p.pago && !cancelado && !p.recebidoNoSalao && (
        <TelaPagamento
          aberta={pagando}
          conta={{
            conta: `Delivery #${p.numero ?? "—"} · ${p.nome}`,
            subtitulo: `Pedido #${p.numero ?? "—"} · ${p.nome} · ${p.tipo === "retirada" ? "retirada" : "entrega"}`,
            bruto: antesDoCaixa,
            consumo: consumoPedido,
            // A taxa de entrega é o "por fora" da conta (como o serviço no salão): os 5% do dinheiro não pegam nela.
            servFrac: p.tipo === "entrega" && taxa > 0 && consumoPedido > 0 ? taxa / consumoPedido : 0,
            linhas: [
              ...(p.tipo === "entrega" && taxa > 0 ? [{ rotulo: "Taxa de entrega (inclusa)", valor: taxa }] : []),
              ...(descPedido > 0 ? [{ rotulo: `Desconto do pedido${p.descontoMotivo ? ` · ${p.descontoMotivo}` : ""} (já tirado)`, valor: descPedido }] : []),
            ],
            itens: p.itens.map((i, idx) => ({ key: String(idx), nome: i.descricao, preco: i.preco })).filter((i) => i.preco > 0),
          }}
          formas={formas}
          colaboradores={colaboradores}
          convenios={convenios}
          fiado={fiado}
          avisoFiado="Saldo cliente: este pedido não está ligado a um cliente cadastrado. Volte e use Alterar cliente, ou receba de outra forma."
          pix={pixAtivo ? { descricao: `Delivery #${p.numero ?? ""} ${p.nome}`.trim().slice(0, 120), origem: "caixa" } : null}
          semAcrescimo
          descontoInicial={p.descontoCaixa}
          topo={
            <div className="space-y-1 text-xs text-texto-suave">
              <p>Cliente disse: <b className="text-texto">{p.pagamentos?.length ? textoPartes(p.pagamentos) : p.formaPagamento ?? "não informado"}</b>{p.trocoPara ? ` · troco para ${brl(p.trocoPara)}` : ""}</p>
              {p.pagamentoCodigo && <p className="rounded-controle bg-destaque px-3 py-2 text-sm text-texto">Código do cupom informado no app: <b className="font-numero select-all">{p.pagamentoCodigo}</b></p>}
            </div>
          }
          outraAcao={p.tipo === "entrega" ? {
            rotulo: "Só salvar (o boy cobra na entrega)",
            titulo: "Não lança nada no caixa. A via da entrega sai com as formas e o desconto pro boy cobrar.",
            executar: soSalvar,
          } : undefined}
          receber={(dados) => receberDeliveryCaixa(p.id, {
            pagamentos: dados.pagamentos.map((x) => ({ forma: x.forma, valor: x.valor, bandeira: x.bandeira, observacao: x.observacao, tef: x.tef, valeCodigo: x.valeCodigo, colaboradorId: x.colaboradorId })),
            descontoCaixa: dados.desconto,
            descontoMotivo: motivoDe(dados),
          })}
          aoReceber={(dados) => {
            setPagando(false);
            router.refresh();
            if (dados.troco > 0.005) void avisar(`Recebido ${brl(dados.total)}. Troco: ${brl(dados.troco)}.`);
          }}
          aoVoltar={() => setPagando(false)}
          aoAtualizar={() => { setPagando(false); router.refresh(); }}
        />
      )}
    </div>
  );
}

// "Adicionar item" da retirada: busca no banco (nunca o cardápio todo na
// tela), escolhe a quantidade e lança na conta do pedido.
function AdicionarItens({ pedidoId, aoAdicionar }: { pedidoId: string; aoAdicionar: () => void }) {
  const [aberto, setAberto] = useState(false);
  const [termo, setTermo] = useState("");
  const [achados, setAchados] = useState<{ id: string; nome: string; preco: number }[]>([]);
  const [buscando, setBuscando] = useState(false);
  const [escolhidos, setEscolhidos] = useState<{ id: string; nome: string; preco: number; qtd: number }[]>([]);
  const [cozinha, setCozinha] = useState(false);
  const [proc, start] = useTransition();

  useEffect(() => {
    const t = termo.trim();
    if (!aberto || t.length < 2) return;
    let vale = true;
    const h = setTimeout(async () => {
      setBuscando(true);
      const r = await buscarItensAvulsos(t).catch(() => []);
      if (vale) { setAchados(r); setBuscando(false); }
    }, 250);
    return () => { vale = false; clearTimeout(h); };
  }, [termo, aberto]);

  const por = (a: { id: string; nome: string; preco: number }) =>
    setEscolhidos((l) => (l.some((x) => x.id === a.id) ? l.map((x) => (x.id === a.id ? { ...x, qtd: x.qtd + 1 } : x)) : [...l, { ...a, qtd: 1 }]));
  const mudar = (id: string, d: number) => setEscolhidos((l) => l.map((x) => (x.id === id ? { ...x, qtd: x.qtd + d } : x)).filter((x) => x.qtd > 0));
  const soma = escolhidos.reduce((s, x) => s + x.preco * x.qtd, 0);
  const fechar = () => { setAberto(false); setTermo(""); setAchados([]); setEscolhidos([]); setCozinha(false); };
  const busca = termo.trim().length >= 2;

  if (!aberto) {
    return (
      <button type="button" onClick={() => setAberto(true)} className="btn-mini mt-3">
        <Icone nome="novo" tamanho={14} /> Adicionar item
      </button>
    );
  }
  return (
    <div className="mt-3 space-y-2 rounded-controle bg-superficie-suave p-3">
      <div className="flex items-center justify-between gap-2">
        <span className="rotulo">Adicionar ao pedido</span>
        <button type="button" onClick={fechar} className="btn-mini">Fechar</button>
      </div>
      <input
        autoFocus
        value={termo}
        onChange={(e) => setTermo(e.target.value)}
        placeholder="Buscar produto (ex.: coca, suco, água)"
        aria-label="Buscar produto"
        className="campo w-full"
      />
      {busca && (
        <div className="max-h-56 space-y-1 overflow-y-auto">
          {buscando && achados.length === 0 ? (
            <p className="text-sm text-texto-suave">Buscando...</p>
          ) : achados.length === 0 ? (
            <p className="text-sm text-texto-suave">Nada com esse nome. Pizza ou produto com complemento: use Editar pedido.</p>
          ) : (
            achados.map((a) => (
              <button key={a.id} type="button" onClick={() => por(a)} className="flex min-h-11 w-full items-center justify-between gap-2 rounded-controle bg-painel-cartao px-3 text-left text-sm text-texto shadow-controle">
                <span className="min-w-0 truncate">{a.nome}</span>
                <span className="shrink-0 font-numero">{brl(a.preco)} <span aria-hidden>+</span></span>
              </button>
            ))
          )}
        </div>
      )}
      {escolhidos.length > 0 && (
        <div className="space-y-1 border-t border-borda pt-2">
          {escolhidos.map((x) => (
            <div key={x.id} className="flex items-center gap-2 text-sm">
              <button type="button" onClick={() => mudar(x.id, -1)} className="btn-icone" aria-label={`Tirar um ${x.nome}`}>−</button>
              <b className="w-6 text-center font-numero">{x.qtd}</b>
              <button type="button" onClick={() => mudar(x.id, 1)} className="btn-icone" aria-label={`Mais um ${x.nome}`}>+</button>
              <span className="min-w-0 flex-1 truncate">{x.nome}</span>
              <span className="shrink-0 font-numero">{brl(x.preco * x.qtd)}</span>
            </div>
          ))}
          <label className="flex min-h-11 items-center gap-2 text-sm text-texto">
            <input type="checkbox" checked={cozinha} onChange={(e) => setCozinha(e.target.checked)} className="h-5 w-5 accent-orange-600" />
            Mandar pra cozinha (deixe sem marcar pra bebida pega no balcão)
          </label>
          <button
            type="button"
            disabled={proc}
            onClick={() => start(async () => {
              const r = await adicionarItensRetirada(pedidoId, escolhidos.map((x) => ({ itemId: x.id, qtd: x.qtd })), cozinha);
              if (!r.ok) { void avisar(r.mensagem); return; }
              fechar();
              aoAdicionar();
            })}
            className="btn-principal w-full text-sm"
          >
            {proc ? "Adicionando..." : `Adicionar ${brl(soma)} ao pedido`}
          </button>
        </div>
      )}
    </div>
  );
}
