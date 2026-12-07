"use client";

import { Icone } from "@/components/icone";
import { avisar, confirmar, perguntar } from "@/components/dialogo";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { adicionarItensRetirada, buscarItensAvulsos, definirStatusDelivery, trocarParaRetirada, definirEntregador, desfazerRecebimentoDelivery, enviarStatusWhatsapp, receberDelivery, reimprimirDelivery, salvarFormasDelivery } from "../actions";
import { dividir, textoPartes, type Parte } from "@/lib/pagamento-dividido";
import { codigoDaForma, formaPelaBandeira, tefDoTipo, tipoDe, type FormaOpcao } from "@/lib/formas-pagamento";
import { CobrarPinpad, useAgenteTef } from "@/components/cobrar-pinpad";
import { ReceberVarios } from "./receber-varios";
import { AlterarCliente } from "./alterar-cliente";
import { emitirNfceComanda } from "../../salao/fiscal-actions";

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
  desconto: number;
  descontoMotivo: string | null;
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
};

const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const ORIGEM: Record<string, string> = { app: "App", whatsapp: "WhatsApp", instagram: "Instagram", telefone: "Telefone", balcao: "Balcão" };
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

export function Detalhe({ pedido: p, entregadores, formas = [], colaboradores = [], cidades = [] }: { pedido: PedidoDetalhe; entregadores: { id: string; nome: string }[]; formas?: FormaOpcao[]; colaboradores?: { id: string; nome: string }[]; /** Cidades onde o restaurante entrega (Config). */ cidades?: string[] }) {
  const [alterandoCliente, setAlterandoCliente] = useState(false);
  // Recebimento: a forma que o cliente disse vem marcada; o operador pode trocar
  // (ex.: funcionário pediu pelo app → Compra da equipe).
  // Com pagamento combinado em partes, quem manda é a 1ª parte (o motoboy pode
  // ter trocado a forma do pedido no "Entreguei").
  const [formaSel, setFormaSel] = useState(() => {
    const combinada = p.pagamentos?.[0]?.forma ?? p.formaPagamento;
    return combinada && formas.some((f) => f.nome === combinada) ? combinada : (formas[0]?.nome ?? "Dinheiro");
  });
  const [colabId, setColabId] = useState("");
  // Forma que exige código (ex.: cupom do Juntos Sicredi).
  // O que o cliente digitou no app já vem preenchido.
  const [codigo, setCodigo] = useState(() => p.pagamentoCodigo ?? "");
  const tipoSel = tipoDe(formaSel, formas);
  const pedeCodigo = codigoDaForma(formaSel, formas);
  // Pagamento dividido (28/11/2026): parte numa forma, o resto noutra.
  // Forma com código (Juntos) entra no dividido; o código é pedido embaixo.
  const formasDividir = formas.filter((f) => !["saldo", "equipe"].includes(f.tipo));
  const [dividirOn, setDividirOn] = useState(() => !!p.pagamentos);
  // Retirada: o dividido abre o painel de pagamentos do caixa (várias formas,
  // cada uma pode ir pro pinpad). Entrega segue com as duas formas de sempre.
  const variosOn = dividirOn && p.tipo === "retirada";
  const formasVarios = formas.filter((f) => !["saldo", "equipe", "cortesia", "vale_presente"].includes(f.tipo));
  const [forma2, setForma2] = useState(() => p.pagamentos?.[1]?.forma ?? formasDividir.find((f) => f.nome !== formaSel)?.nome ?? "");
  const [valor1, setValor1] = useState(() => (p.pagamentos?.[0]?.valor ? String(p.pagamentos[0].valor).replace(".", ",") : ""));
  const faltaQuem = (tipoSel === "equipe" && !colabId) || (tipoSel === "saldo" && !p.clienteId) || (!!pedeCodigo && !codigo.trim());
  const router = useRouter();
  const [proc, start] = useTransition();
  // Pinpad neste PC: Pix na maquininha e cartão passam direto (o cliente que
  // vem retirar decide pagar no Pix na hora, mesmo tendo dito "dinheiro").
  const agenteTef = useAgenteTef();
  const tefSel = tefDoTipo(tipoSel);

  const subtotal = p.itens.reduce((s, i) => s + i.preco * i.qtd, 0);
  const taxa = p.tipo === "retirada" ? 0 : p.taxaEntrega;
  const total = Math.round((subtotal + taxa - p.desconto) * 100) / 100;
  const cancelado = p.status === "cancelado";
  const idxAtual = ETAPAS.findIndex((e) => e.key === p.status);
  const mapaUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent([p.endereco.logradouro, p.endereco.numero, p.endereco.bairro, p.endereco.cidade].filter(Boolean).join(", "))}`;

  const act = (fn: () => Promise<unknown>) => start(async () => { const r = (await fn()) as { ok?: boolean; mensagem?: string; aviso?: string } | undefined; if (r && r.ok === false && r.mensagem) void avisar(r.mensagem); if (r?.ok && r.aviso) void avisar(r.aviso); router.refresh(); });
  // Só anota como o cliente vai pagar, sem receber (05/12/2026): o boy cobra na
  // entrega. Salvou → oferece reimprimir a via da entrega com as formas novas.
  function soSalvar(partes: Parte[] | null) {
    start(async () => {
      const r = await salvarFormasDelivery(p.id, { forma: formaSel, partes, codigo: codigo || null });
      if (!r.ok) { void avisar(r.mensagem); return; }
      router.refresh();
      const ok = await confirmar(`Salvo: ${partes ? textoPartes(partes) : formaSel}. Reimprimir a via da entrega pro boy?`, {
        detalhe: "O pedido continua sem receber: o boy cobra na entrega e o valor entra no caixa no acerto dele.",
        okTexto: "Reimprimir a via",
      });
      if (!ok) return;
      const i = await reimprimirDelivery(p.id, "entrega");
      if (!i.ok && i.mensagem) void avisar(i.mensagem);
    });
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
          {!["saiu", "entregue", "cancelado"].includes(p.status) && (
            <Link href={`/delivery/${p.id}/editar`} className="btn-secundario text-sm"><span className="inline-flex items-center gap-1.5"><Icone nome="editar" tamanho={14} /> Editar pedido</span></Link>
          )}
          {/* O cliente ligou: vem buscar (03/12/2026). Tira taxa e motoboy num clique. */}
          {p.tipo === "entrega" && !["saiu", "entregue", "cancelado"].includes(p.status) && (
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
          {!cancelado && (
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
          {!cancelado && p.status !== "entregue" && (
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
              {!alterandoCliente && (
                <button type="button" disabled={proc} onClick={() => setAlterandoCliente(true)} className="btn-mini">
                  <Icone nome="editar" tamanho={13} /> Alterar cliente
                </button>
              )}
            </div>
            {alterandoCliente && (
              <AlterarCliente
                pedidoId={p.id} nome={p.nome} telefone={p.telefone} endereco={p.endereco} cidades={cidades}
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

          {p.tipo === "entrega" && (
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
          {p.tipo === "retirada" && !p.pago && !cancelado && <AdicionarItens pedidoId={p.id} aoAdicionar={() => router.refresh()} />}
          <div className="mt-3 space-y-1 border-t border-borda pt-3 text-sm">
            <div className="flex justify-between"><span>Subtotal</span><span>{brl(subtotal)}</span></div>
            {p.tipo === "entrega" && <div className="flex justify-between"><span>Taxa de entrega</span><span>{brl(taxa)}</span></div>}
            {p.desconto > 0 && <div className="flex justify-between text-rose-500"><span>Desconto {p.descontoMotivo ? `· ${p.descontoMotivo}` : ""}</span><span>− {brl(p.desconto)}</span></div>}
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
                  <div className="text-xs text-ok-texto">✓ Pago</div>
                </div>
                <button onClick={desfazerRecebimento} disabled={proc} className="btn-mini" title="Tira a venda do caixa e deixa o pedido pra receber de novo (ex.: lançou Dinheiro e era cartão).">Desfazer recebimento</button>
              </div>
            ) : cancelado ? (
              <div className="text-sm text-texto-suave">Pedido cancelado.</div>
            ) : (
              <div className="space-y-2">
                <div className="text-xs text-texto-suave">Cliente disse: <b>{p.pagamentos?.length ? textoPartes(p.pagamentos) : p.formaPagamento ?? "não informado"}</b>{[p.formaPagamento, ...(p.pagamentos ?? []).map((x) => x.forma)].some((n) => tipoDe(n, formas) === "dinheiro") && p.trocoPara ? ` · troco para ${brl(p.trocoPara)}` : ""}</div>
                {p.pagamentoCodigo && (
                  <div className="rounded-controle bg-destaque px-3 py-2 text-sm text-texto">Código do cupom informado no app: <b className="font-numero select-all">{p.pagamentoCodigo}</b></div>
                )}
                {!variosOn && (
                <select value={formaSel} onChange={(e) => { setFormaSel(e.target.value); setColabId(""); }} className="campo w-full">
                  {formas.map((f) => <option key={f.nome} value={f.nome}>{f.nome}</option>)}
                </select>
                )}
                {!variosOn && tipoSel === "equipe" && (
                  <select value={colabId} onChange={(e) => setColabId(e.target.value)} className="campo w-full">
                    <option value="">— funcionário (vai pra Compras internas) —</option>
                    {colaboradores.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
                  </select>
                )}
                {!variosOn && pedeCodigo && (
                  <input value={codigo} onChange={(e) => setCodigo(e.target.value.slice(0, 120))} placeholder={`${pedeCodigo} (obrigatório)`} aria-label={pedeCodigo} className="campo w-full" />
                )}
                {!variosOn && tipoSel === "saldo" && !p.clienteId && (
                  <p className="text-xs text-aviso-texto">Este pedido não está ligado a um cliente cadastrado. Receba no caixa do salão, vinculando o cliente.</p>
                )}
                {formasDividir.length > 1 && (
                  <label className="flex min-h-11 items-center gap-2 text-sm text-texto">
                    <input type="checkbox" checked={dividirOn} onChange={(e) => setDividirOn(e.target.checked)} className="h-5 w-5 accent-orange-600" />
                    {p.tipo === "retirada"
                      ? "Dividir o pagamento (várias formas ou pessoas; cartão e Pix vão pra maquininha)"
                      : "Dividir em duas formas (ex.: parte em dinheiro, parte no cartão)"}
                  </label>
                )}
                {variosOn && (
                  <ReceberVarios pedidoId={p.id} numero={p.numero} total={total} formas={formasVarios} aoReceber={() => router.refresh()} />
                )}
                {dividirOn && !variosOn && (() => {
                  const v1 = Number(valor1.replace(/\./g, "").replace(",", ".")) || 0;
                  const partes = dividir(total, formaSel, v1, forma2);
                  return (
                    <div className="space-y-2 rounded-controle bg-superficie-suave p-2">
                      <label className="flex items-center gap-2 text-sm text-texto-suave">Em {formaSel}: R$
                        <input aria-label={`Valor em ${formaSel}`} value={valor1} onChange={(e) => setValor1(e.target.value)} inputMode="decimal" placeholder="0,00" className="campo w-28 font-numero" />
                      </label>
                      <div className="flex flex-wrap items-center gap-2 text-sm text-texto-suave">
                        Resto <b className="font-numero text-texto">{brl(Math.max(0, Math.round((total - v1) * 100) / 100))}</b> em
                        <select aria-label="Forma do resto" value={forma2} onChange={(e) => setForma2(e.target.value)} className="campo w-auto">
                          {formasDividir.filter((f) => f.nome !== formaSel).map((f) => <option key={f.nome} value={f.nome}>{f.nome}</option>)}
                        </select>
                      </div>
                      {!pedeCodigo && codigoDaForma(forma2, formas) && (
                        <input value={codigo} onChange={(e) => setCodigo(e.target.value.slice(0, 120))} placeholder={`${codigoDaForma(forma2, formas)} (obrigatório)`} aria-label={codigoDaForma(forma2, formas) ?? "Código"} className="campo w-full" />
                      )}
                      <button onClick={() => act(() => receberDelivery(p.id, { forma: formaSel, partes, codigo: codigo || null }))} disabled={proc || !partes || ((!!pedeCodigo || !!codigoDaForma(forma2, formas)) && !codigo.trim())} className="btn-principal w-full text-sm">
                        {proc ? "Recebendo..." : partes ? `Receber ${brl(partes[0].valor)} + ${brl(partes[1].valor)}` : "Preencha o valor da 1ª forma"}
                      </button>
                      {/* O boy é quem cobra: só anota as duas formas e deixa o pedido sem receber. */}
                      <button onClick={() => soSalvar(partes)} disabled={proc || !partes || ((!!pedeCodigo || !!codigoDaForma(forma2, formas)) && !codigo.trim())} className="btn-secundario min-h-11 w-full text-sm" title="Não lança nada no caixa. A via da entrega sai com as duas formas pro boy cobrar.">
                        Só salvar as formas (o boy cobra na entrega)
                      </button>
                    </div>
                  );
                })()}
                {dividirOn ? null : tefSel && agenteTef ? (
                  <CobrarPinpad
                    tipo={tefSel}
                    valor={total}
                    agente={agenteTef}
                    conta={`Pedido #${p.numero ?? "—"}`}
                    desabilitado={proc}
                    aoAprovar={async (tef) => {
                      const r = await receberDelivery(p.id, { forma: formaPelaBandeira(formaSel, tef, formas), tef, valorTef: total });
                      return r.ok ? { ok: true, transacaoId: "tefTransacaoId" in r ? r.tefTransacaoId : null } : { ok: false, mensagem: r.mensagem };
                    }}
                    aoTerminar={() => router.refresh()}
                  />
                ) : (
                  <button onClick={() => act(() => receberDelivery(p.id, { forma: formaSel, colaboradorId: colabId || null, codigo: codigo || null }))} disabled={proc || faltaQuem} className="btn-principal w-full text-sm">
                    {proc ? "Recebendo..." : `Receber ${brl(total)}`}
                  </button>
                )}
                {/* Entrega: trocou a forma (ou desfez a divisão) e é o boy quem cobra. */}
                {!dividirOn && p.tipo === "entrega" && !["saldo", "equipe"].includes(tipoSel ?? "") && (formaSel !== p.formaPagamento || !!p.pagamentos?.length) && (
                  <button onClick={() => soSalvar(null)} disabled={proc || (!!pedeCodigo && !codigo.trim())} className="btn-secundario min-h-11 w-full text-sm" title="Não lança nada no caixa. A via da entrega sai com a forma nova pro boy cobrar.">
                    Só salvar a forma (o boy cobra na entrega)
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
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
