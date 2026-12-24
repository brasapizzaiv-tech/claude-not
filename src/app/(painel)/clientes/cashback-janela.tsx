"use client";

// Janela "Cashback" de um cliente (05/12/2026): saldo, extrato e, pro dono,
// pôr ou tirar na mão com motivo.
import { useEffect, useState } from "react";
import { dinheiroOuZero } from "@/lib/dinheiro";
import Link from "next/link";
import { Janela } from "@/components/janela";
import { BotaoAcao } from "@/components/enviar";
import { ajustarCashback, extratoCashback, type MovCashback } from "./actions";

const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const dataHora = (iso: string) =>
  new Date(iso).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "2-digit", hour: "2-digit", minute: "2-digit" });
const data = (iso: string) => new Date(iso).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });

type Extrato = { saldo: number; movs: MovCashback[]; validadeDias: number; percentual: number; ativo: boolean };

function descricao(m: MovCashback) {
  const ped = m.numero != null ? `pedido #${m.numero}` : m.pedido_id ? "pedido do delivery" : m.comanda_id ? "comanda do balcão" : "";
  if (m.tipo === "credito") {
    const origem = m.criado_por || (!m.pedido_id && !m.comanda_id) ? `Colocado à mão${m.obs ? `: ${m.obs}` : ""}` : `Ganhou no ${ped}`;
    const vale = m.expira_em ? ` · vale até ${data(m.expira_em)}` : "";
    return `${origem}${vale}${m.estornado_em ? " · desfeito" : ""}`;
  }
  if (m.tipo === "resgate") return `Usou no ${ped || "pedido"}${m.estornado_em ? " · devolvido (cancelado)" : ""}`;
  return `Tirado à mão${m.obs ? `: ${m.obs}` : ""}`;
}

export function CashbackJanela({
  cliente, souDono, semBeneficios, onFechar, onMudou,
}: {
  cliente: { id: string; nome: string };
  souDono: boolean;
  semBeneficios: boolean;
  onFechar: () => void;
  onMudou: (saldo: number) => void;
}) {
  const [ext, setExt] = useState<Extrato | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [valor, setValor] = useState("");
  const [motivo, setMotivo] = useState("");

  async function carregar() {
    const r = await extratoCashback(cliente.id);
    if (!r.ok) { setErro(r.mensagem); return; }
    setExt({ saldo: r.saldo, movs: r.movs, validadeDias: r.validadeDias, percentual: r.percentual, ativo: r.ativo });
  }
  useEffect(() => {
    let vivo = true;
    extratoCashback(cliente.id).then((r) => {
      if (!vivo) return;
      if (!r.ok) setErro(r.mensagem);
      else setExt({ saldo: r.saldo, movs: r.movs, validadeDias: r.validadeDias, percentual: r.percentual, ativo: r.ativo });
    });
    return () => { vivo = false; };
  }, [cliente.id]);

  async function ajustar(sinal: 1 | -1) {
    setErro(null);
    const v = dinheiroOuZero(valor);
    if (!Number.isFinite(v) || v <= 0) { setErro("Informe o valor."); return; }
    const r = await ajustarCashback(cliente.id, sinal * v, motivo);
    if (!r.ok) { setErro(r.mensagem); return; }
    setValor(""); setMotivo("");
    onMudou(r.saldo);
    await carregar();
  }

  return (
    <Janela onFechar={onFechar} rotulo={`Cashback de ${cliente.nome}`} fundoFecha>
      <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-cartao bg-painel-cartao p-5">
        <div className="mb-3 flex items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-texto">Cashback</h2>
            <p className="text-sm text-texto-suave">{cliente.nome}</p>
          </div>
          <button aria-label="Fechar" type="button" onClick={onFechar} className="btn-icone">✕</button>
        </div>

        {!ext && !erro && <p className="py-6 text-center text-sm text-texto-fraco">Carregando…</p>}

        {ext && (
          <>
            <div className="grid gap-3 sm:grid-cols-[1fr_2fr]">
              <div className="rounded-cartao bg-destaque p-4">
                <div className="rotulo">Saldo hoje</div>
                <div className="numero-grande text-[30px] text-texto">{brl(ext.saldo)}</div>
              </div>
              <div className="rounded-cartao bg-superficie-suave p-4 text-sm text-texto-suave">
                {semBeneficios
                  ? <>Este cliente está <b className="text-texto">sem benefícios</b>: não ganha cashback, não usa cupom e não recebe promoção pelo WhatsApp. Para mudar, use Editar.</>
                  : <>Ganha {String(ext.percentual).replace(".", ",")}% de volta em cada pedido entregue{ext.ativo ? "" : " (o cashback está desligado agora)"}. O que for colocado à mão vale {ext.validadeDias} dias.</>}
              </div>
            </div>

            {souDono ? (
              <div className="mt-4 rounded-cartao bg-superficie-suave p-4">
                <div className="rotulo mb-2">Ajustar na mão</div>
                <div className="grid gap-2 sm:grid-cols-[120px_1fr]">
                  <label className="block">
                    <span className="mb-1 block text-xs text-texto-suave">Valor (R$)</span>
                    <input value={valor} onChange={(e) => setValor(e.target.value)} inputMode="decimal" placeholder="0,00" className="campo w-full" />
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-xs text-texto-suave">Motivo (fica no extrato)</span>
                    <input value={motivo} onChange={(e) => setMotivo(e.target.value)} maxLength={200} placeholder="Ex.: pedido atrasou, cortesia, lançado errado" className="campo w-full" />
                  </label>
                </div>
                <div className="mt-3 flex flex-wrap justify-end gap-2">
                  <BotaoAcao className="btn-secundario min-h-11 px-4 text-sm" aoClicar={() => ajustar(-1)}>Tirar do saldo</BotaoAcao>
                  {!semBeneficios && <BotaoAcao className="btn-principal min-h-11 px-4 text-sm" aoClicar={() => ajustar(1)}>Colocar no saldo</BotaoAcao>}
                </div>
              </div>
            ) : (
              <p className="mt-4 text-sm text-texto-suave">Só o dono põe ou tira cashback na mão.</p>
            )}
            {erro && <p role="alert" className="mt-2 text-sm text-urgente-texto">{erro}</p>}

            <div className="rotulo mb-2 mt-5">Extrato</div>
            <div className="overflow-hidden rounded-cartao border border-borda">
              <table className="w-full text-sm">
                <tbody className="divide-y divide-borda">
                  {ext.movs.length === 0 && (
                    <tr><td className="px-3 py-6 text-center text-texto-fraco">Nenhum movimento de cashback ainda.</td></tr>
                  )}
                  {ext.movs.map((m) => {
                    const mais = m.tipo === "credito";
                    const d = descricao(m);
                    return (
                      <tr key={m.id} className={m.estornado_em ? "opacity-50" : ""}>
                        <td className="px-3 py-2">
                          <div className="text-texto">{m.pedido_id ? <Link href={`/delivery/${m.pedido_id}`} className="link">{d}</Link> : d}</div>
                          <div className="text-xs text-texto-fraco">{dataHora(m.criado_em)}</div>
                        </td>
                        <td className={`px-3 py-2 text-right font-numero font-semibold whitespace-nowrap ${mais ? "text-ok-texto" : "text-texto"}`}>
                          {mais ? "+" : "−"} {brl(Number(m.valor))}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
        {!ext && erro && <p role="alert" className="mt-2 text-sm text-urgente-texto">{erro}</p>}
      </div>
    </Janela>
  );
}
