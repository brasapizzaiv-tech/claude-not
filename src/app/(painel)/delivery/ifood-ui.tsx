"use client";

// Peças do iFood no painel do Delivery: o bloco com o que o iFood mandou
// (código de coleta, quem entrega, pagamento com bandeira e troco, cupom e quem
// paga) e a janela de cancelar com os motivos que o iFood aceita.
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Icone } from "@/components/icone";
import { Janela } from "@/components/janela";
import { BotaoAcao } from "@/components/enviar";
import { avisar, confirmar, perguntar } from "@/components/dialogo";
import type { ResumoIfood } from "@/lib/ifood/pedido";
import type { MotivoCancelamento } from "@/lib/ifood/api";
import { cancelarIfoodSoAqui, cancelarPedidoIfood, motivosCancelamentoIfood, responderDisputaIfood } from "./ifood-actions";

/** O resumo guardado no pedido + o que os avisos do iFood foram juntando. */
export type DadosIfood = Partial<ResumoIfood> & {
  cancelamento?: { motivo?: string; pedidoEm?: string; recusado?: string } | null;
  disputa?: { id?: string; acao?: string; mensagem?: string; expiraEm?: string | null; aberta?: boolean; resultado?: string } | null;
  entregadorIfood?: { nome?: string; veiculo?: string } | null;
};

const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const hhmm = (iso?: string | null) => (iso && !Number.isNaN(Date.parse(iso)) ? new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }) : "");

// Só o que diz alguma coisa pra quem lê ("DEFAULT" não diz).
const MODO_ENTREGA: Record<string, string> = { EXPRESS: "Entrega expressa", ECONOMIC: "Entrega econômica", HIGH_DENSITY: "Entrega agrupada" };
const VEICULO: Record<string, string> = { MOTORCYCLE: "moto", BICYCLE: "bicicleta", BIKE: "bicicleta", CAR: "carro", SCOOTER: "patinete" };
const QUEM_ENTREGA: Record<string, string> = { ifood: "Entregador do iFood", loja: "Entrega da casa" };
const ALVO_CUPOM: Record<string, string> = { CART: "no pedido", ITEM: "em item", DELIVERY_FEE: "na entrega", PROGRESSIVE_DISCOUNT_ITEM: "em item" };

/** Quanto deste pedido já foi pago pelo app do iFood. */
export function pagoNoIfood(d: DadosIfood | null | undefined): number {
  return Math.round(((d?.pagamentos ?? []).filter((p) => p.online).reduce((s, p) => s + p.valor, 0)) * 100) / 100;
}

export function BlocoIfood({ pedidoId, numero, tipo, status, dados }: { pedidoId: string; numero: string | null; tipo: "entrega" | "retirada"; status: string; dados: DadosIfood }) {
  const router = useRouter();
  const d = dados;
  const disputa = d.disputa?.aberta ? d.disputa : null;
  const encerrado = status === "cancelado" || status === "entregue";
  // Cancelamento pedido e ainda sem resposta (o resultado chega por aviso do iFood).
  const esperandoCancelar = !!d.cancelamento?.pedidoEm && !d.cancelamento.recusado && status !== "cancelado";

  // A tela do pedido não ficava sabendo do que o iFood avisava (teste de
  // 09/12/2026: cancelado no banco e a tela ainda em "Esperando a resposta").
  // Enquanto o pedido está vivo ela se atualiza sozinha: rápido quando espera
  // uma resposta, devagar no resto (entregador a caminho, cliente pedindo pra
  // cancelar, etapa mudada por outro sistema).
  const cadencia = encerrado ? 0 : esperandoCancelar || disputa ? 4000 : 20000;
  useEffect(() => {
    if (!cadencia) return;
    const t = setInterval(() => { if (document.visibilityState === "visible") router.refresh(); }, cadencia);
    return () => clearInterval(t);
  }, [cadencia, router]);

  async function responder(aceitar: boolean) {
    let motivo = "";
    if (aceitar) {
      if (!(await confirmar("Aceitar o pedido do cliente?", { detalhe: "O iFood cancela o pedido (ou aplica o que o cliente pediu) e avisa o cliente.", okTexto: "Aceitar" }))) return;
    } else {
      motivo = (await perguntar("Por que a casa não aceita? (o iFood mostra ao cliente)", "", { okTexto: "Recusar o pedido do cliente", obrigatorio: true })) ?? "";
      if (!motivo.trim()) return;
    }
    const r = await responderDisputaIfood(pedidoId, aceitar, motivo.trim());
    if (!r.ok) void avisar(r.mensagem);
    router.refresh();
  }

  return (
    <div className="cartao p-5">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <h2 className="flex items-center gap-1.5 font-bold"><Icone nome="viagem" tamanho={15} /> Pedido do iFood</h2>
        {numero && <span className="pilula pilula-grafite font-numero">nº {numero}</span>}
        {d.teste && <span className="pilula pilula-neutra">pedido de teste</span>}
      </div>

      {disputa && (
        <div role="alert" className="mb-3 rounded-controle bg-urgente-fundo p-3 text-sm text-urgente-texto">
          <p className="font-bold">O cliente pediu {disputa.acao === "CANCELLATION" ? "o cancelamento" : "uma mudança"} pelo iFood{hhmm(disputa.expiraEm) ? ` (responder até ${hhmm(disputa.expiraEm)})` : ""}</p>
          {disputa.mensagem && <p className="mt-1">{disputa.mensagem}</p>}
          <div className="mt-2 flex flex-wrap gap-2">
            <BotaoAcao aoClicar={() => responder(true)} className="btn-mini">Aceitar</BotaoAcao>
            <BotaoAcao aoClicar={() => responder(false)} className="btn-mini">Recusar</BotaoAcao>
          </div>
        </div>
      )}
      {d.cancelamento?.pedidoEm && status !== "cancelado" && (
        <div role="status" className={`mb-3 rounded-controle p-3 text-sm ${d.cancelamento.recusado ? "bg-urgente-fundo text-urgente-texto" : "bg-destaque text-texto"}`}>
          {d.cancelamento.recusado
            ? <>O iFood <b>recusou</b> o cancelamento pedido às {hhmm(d.cancelamento.pedidoEm)}: {d.cancelamento.recusado}. O pedido continua valendo.</>
            : <>Cancelamento pedido ao iFood às {hhmm(d.cancelamento.pedidoEm)}{d.cancelamento.motivo ? ` (${d.cancelamento.motivo})` : ""}. Esperando a resposta do iFood.</>}
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-2">
        {d.codigoColeta && (
          <div className="rounded-controle bg-destaque p-3">
            <div className="rotulo">Código de coleta</div>
            <div className="numero-grande text-3xl">{d.codigoColeta}</div>
            {/* Na entrega da casa ninguém vem buscar: o número fica sem a frase. */}
            {tipo === "retirada"
              ? <div className="text-xs text-texto-suave">Confira com o código que o cliente disser ao retirar.</div>
              : d.entregaPor !== "loja" && <div className="text-xs text-texto-suave">Confira com o código que o entregador do iFood disser.</div>}
          </div>
        )}
        <div className="rounded-controle bg-superficie-suave p-3">
          <div className="rotulo">Quem entrega</div>
          <div className="font-semibold">{tipo === "retirada" ? "O cliente retira no balcão" : QUEM_ENTREGA[d.entregaPor ?? ""] ?? "—"}</div>
          {tipo === "entrega" && MODO_ENTREGA[(d.modoEntrega ?? "").toUpperCase()] && <div className="text-xs text-texto-suave">{MODO_ENTREGA[(d.modoEntrega ?? "").toUpperCase()]}</div>}
          {d.entregadorIfood?.nome && <div className="mt-1 text-sm">Vem buscar: <b>{d.entregadorIfood.nome}</b>{VEICULO[(d.entregadorIfood.veiculo ?? "").toUpperCase()] ? ` (${VEICULO[(d.entregadorIfood.veiculo ?? "").toUpperCase()]})` : ""}</div>}
        </div>
        {d.localizador && (
          <div className="rounded-controle bg-superficie-suave p-3">
            <div className="rotulo">Pra ligar pro cliente</div>
            <div className="text-sm">Ligue no número do pedido e digite o código <b className="font-numero select-all">{d.localizador}</b></div>
          </div>
        )}
        {d.documento && (
          <div className="rounded-controle bg-superficie-suave p-3">
            <div className="rotulo">CPF/CNPJ na nota</div>
            <div className="font-numero font-semibold select-all">{d.documento}</div>
          </div>
        )}
        {d.janela?.de && (
          <div className="rounded-controle bg-superficie-suave p-3">
            <div className="rotulo">Agendado</div>
            <div className="font-semibold">Entre {hhmm(d.janela.de)} e {hhmm(d.janela.ate)}</div>
            {d.preparoAPartirDe && <div className="text-xs text-texto-suave">Começar o preparo a partir das {hhmm(d.preparoAPartirDe)}</div>}
          </div>
        )}
      </div>

      {(d.pagamentos?.length ?? 0) > 0 && (
        <div className="mt-4">
          <div className="rotulo mb-1">Pagamento</div>
          <ul className="space-y-1 text-sm">
            {d.pagamentos!.map((p, i) => (
              <li key={i} className="flex flex-wrap items-baseline justify-between gap-x-3">
                <span>
                  <b>{p.nome}</b>{p.bandeira ? ` · ${p.bandeira}` : ""}
                  {" "}
                  <span className={`pilula ${p.online ? "pilula-ok" : "pilula-urgente"}`}>{p.online ? "pago pelo app do iFood" : tipo === "retirada" ? "cobrar na retirada" : "cobrar na entrega"}</span>
                  {!p.online && p.trocoPara ? <span className="ml-1 font-semibold">troco para {brl(p.trocoPara)}</span> : null}
                </span>
                <span className="font-numero font-semibold">{brl(p.valor)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {(d.cupons?.length ?? 0) > 0 && (
        <div className="mt-4">
          <div className="rotulo mb-1">Cupom de desconto</div>
          <ul className="space-y-1 text-sm">
            {d.cupons!.map((c, i) => (
              <li key={i}>
                <b className="font-numero">{brl(c.valor)}</b> {ALVO_CUPOM[c.alvo] ?? ""}{c.descricao ? ` (${c.descricao})` : ""}:{" "}
                {[c.ifood > 0 ? `iFood paga ${brl(c.ifood)}` : "", c.loja > 0 ? `Loja paga ${brl(c.loja)}` : "", c.outros > 0 ? `outros ${brl(c.outros)}` : ""].filter(Boolean).join(" · ") || "sem informação de quem paga"}
              </li>
            ))}
          </ul>
        </div>
      )}

      {((d.taxaEntregaIfood ?? 0) > 0 || (d.taxasIfood ?? 0) > 0) && (
        <p className="mt-3 text-xs text-texto-suave">
          {(d.taxaEntregaIfood ?? 0) > 0 ? `A taxa de entrega (${brl(d.taxaEntregaIfood!)}) é do iFood e não entra na conta da casa. ` : ""}
          {(d.taxasIfood ?? 0) > 0 ? `O total inclui ${brl(d.taxasIfood!)} de taxa cobrada pelo iFood do cliente.` : ""}
        </p>
      )}
      {d.obsEntrega && <p className="mt-3 text-sm"><span className="rotulo">Observação da entrega</span><br />{d.obsEntrega}</p>}
    </div>
  );
}

/** Cancelar pedido do iFood: mostra os motivos que o iFood aceita e pede o cancelamento. */
export function CancelarIfood({ pedidoId, aoFechar }: { pedidoId: string; aoFechar: () => void }) {
  const router = useRouter();
  const [motivos, setMotivos] = useState<MotivoCancelamento[] | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [escolhido, setEscolhido] = useState("");
  // O iFood já encerrou o pedido lá e não aceita mais cancelamento.
  const [encerrado, setEncerrado] = useState(false);

  useEffect(() => {
    let vivo = true;
    motivosCancelamentoIfood(pedidoId)
      .then((r) => { if (!vivo) return; if (r.ok) setMotivos(r.motivos); else { setErro(r.mensagem); setEncerrado(!!r.encerrado); } })
      .catch(() => { if (vivo) setErro("Não consegui buscar os motivos no iFood. Confira a internet e tente de novo."); });
    return () => { vivo = false; };
  }, [pedidoId]);

  async function cancelar() {
    const m = motivos?.find((x) => x.codigo === escolhido);
    if (!m) { setErro("Escolha o motivo."); return; }
    const r = await cancelarPedidoIfood(pedidoId, m.codigo, m.descricao);
    if (!r.ok) { setErro(r.mensagem); return; }
    aoFechar();
    void avisar(r.aviso);
    router.refresh();
  }

  async function soAqui() {
    const r = await cancelarIfoodSoAqui(pedidoId);
    if (!r.ok) { setErro(r.mensagem); return; }
    aoFechar();
    router.refresh();
  }

  return (
    <Janela onFechar={aoFechar} rotulo="Cancelar pedido do iFood" fundoFecha>
      <div className="cartao w-full max-w-md p-5">
        <h2 className="mb-1 text-lg font-bold">Cancelar no iFood</h2>
        <p className="mb-3 text-sm text-texto-suave">Escolha o motivo. Quem cancela é o iFood: o pedido sai do board quando ele confirmar. Cancelar demais derruba a nota da loja no iFood.</p>
        {erro && <p role="alert" className="mb-3 rounded-controle bg-urgente-fundo p-3 text-sm text-urgente-texto">{erro}</p>}
        {encerrado && (
          <p className="mb-3 text-sm text-texto">
            Se o pedido foi entregue, feche esta janela e marque como entregue. Se ele não vale mais, cancele só aqui: o pedido sai do quadro e nada é mandado ao iFood.
          </p>
        )}
        {!motivos && !erro && <p className="py-6 text-center text-sm text-texto-suave">Buscando os motivos no iFood…</p>}
        {motivos && (
          <fieldset className="space-y-1">
            <legend className="rotulo mb-1">Motivo</legend>
            {motivos.map((m) => (
              <label key={m.codigo} className={`flex min-h-11 cursor-pointer items-center gap-2 rounded-controle border px-3 py-2 text-sm ${escolhido === m.codigo ? "border-texto-marca bg-destaque" : "border-borda"}`}>
                <input type="radio" name="motivo-ifood" value={m.codigo} checked={escolhido === m.codigo} onChange={() => { setEscolhido(m.codigo); setErro(null); }} />
                {m.descricao}
              </label>
            ))}
          </fieldset>
        )}
        <div className="mt-4 flex justify-end gap-2">
          <button type="button" onClick={aoFechar} className="btn-mini">Fechar</button>
          {motivos && <BotaoAcao aoClicar={cancelar} disabled={!escolhido} className="btn-mini btn-perigo">Cancelar o pedido</BotaoAcao>}
          {encerrado && <BotaoAcao aoClicar={soAqui} className="btn-mini btn-perigo">Cancelar só aqui</BotaoAcao>}
        </div>
      </div>
    </Janela>
  );
}
