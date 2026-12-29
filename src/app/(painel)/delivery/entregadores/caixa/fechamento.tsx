"use client";

import { useState } from "react";
import { dinheiroOuZero } from "@/lib/dinheiro";
import { useRouter } from "next/navigation";
import { BotaoAcao } from "@/components/enviar";
import { fecharCaixaMotoboy } from "../../actions";
import { confirmar } from "@/components/dialogo";
import { Icone } from "@/components/icone";
import { Bloco, Cartao, Dado, Escolha } from "@/components/painel-pecas";
import { Campo } from "@/components/pecas";
import { campoDinheiro } from "@/lib/dinheiro";
import { diferencaEmTexto } from "@/lib/entregadores-tela";
import { FORMA_DIVIDIDA } from "@/lib/pagamento-dividido";

const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const r2 = (n: number) => Math.round(n * 100) / 100;
const lerValor = dinheiroOuZero;
const inp = "campo w-full text-right font-numero";

function Dif({ v }: { v: number | null }) {
  if (v == null) return null;
  return <p role="status" className={`mt-2 flex items-center gap-1.5 font-semibold ${v === 0 ? "text-ok-texto" : "text-urgente-texto"}`}><Icone nome={v === 0 ? "certo" : "alerta"} tamanho={16} />{diferencaEmTexto(v)}</p>;
}

export type PedidoDoBoy = { id: string; numero: number | null; nome: string; total: number; formaBoy: string | null; valorBoy: number | null; sugerida: string; dividido?: { dinheiro: number; outra: string } | null;
  /** "Juntos Sicredi R$ 44,00": parte paga com cupom no app (o total aqui já é só o que ficou com o boy). */
  cupom?: string | null };

// Conferência do caixa de um motoboy: forma de cada pedido (vem a que ele
// marcou no app), dinheiro devolvido e comprovantes da maquininha, com a
// diferença calculada na hora.
export function FechamentoMotoboy({ boy, formas, pedidos, children }: { boy: { id: string; nome: string; troco: number }; formas: { nome: string; dinheiro: boolean }[]; pedidos: PedidoDoBoy[]; /** Embaixo dos pedidos, na mesma coluna. */ children?: React.ReactNode }) {
  const router = useRouter();
  const [forma, setForma] = useState<Record<string, string>>(() => Object.fromEntries(pedidos.map((p) => [p.id, p.sugerida])));
  // Pagamento dividido: quanto foi em dinheiro e em que forma foi o resto.
  const outras = formas.filter((f) => !f.dinheiro).map((f) => f.nome);
  const [div, setDiv] = useState<Record<string, { dinheiro: string; outra: string }>>(() => Object.fromEntries(pedidos.map((p) => [p.id, { dinheiro: campoDinheiro(p.dividido?.dinheiro), outra: p.dividido?.outra ?? outras[0] ?? "" }])));
  const partesDe = (p: PedidoDoBoy) => {
    if (p.total <= 0) return []; // o cupom cobriu tudo: nada com o boy
    if (forma[p.id] !== FORMA_DIVIDIDA) return [{ valor: p.total, dinheiro: ehDinheiro(forma[p.id]) }];
    const d = Math.min(p.total, Math.max(0, lerValor(div[p.id]?.dinheiro ?? "")));
    return [{ valor: d, dinheiro: true }, { valor: r2(p.total - d), dinheiro: false }];
  };
  const [troco, setTroco] = useState(campoDinheiro(boy.troco));
  const [contado, setContado] = useState("");
  const [maquina, setMaquina] = useState("");
  const [obs, setObs] = useState("");
  const [msg, setMsg] = useState<string | null>(null);

  const ehDinheiro = (n: string) => formas.find((f) => f.nome === n)?.dinheiro ?? false;
  const emDinheiro = r2(pedidos.flatMap(partesDe).filter((x) => x.dinheiro).reduce((s, x) => s + x.valor, 0));
  const naMaquina = r2(pedidos.flatMap(partesDe).filter((x) => !x.dinheiro).reduce((s, x) => s + x.valor, 0));
  const esperadoDinheiro = r2(lerValor(troco) + emDinheiro);
  const difD = contado.trim() ? r2(lerValor(contado) - esperadoDinheiro) : null;
  const difM = maquina.trim() || naMaquina === 0 ? r2(lerValor(maquina) - naMaquina) : null;

  async function fechar() {
    setMsg(null);
    if (!contado.trim()) { setMsg("Conte o dinheiro que ele devolveu e preencha."); return; }
    if (naMaquina > 0 && !maquina.trim()) { setMsg("Some os comprovantes da maquininha e preencha."); return; }
    const avisos = [difD ? `dinheiro ${difD > 0 ? "sobrando" : "faltando"} ${brl(Math.abs(difD))}` : "", difM ? `máquina ${difM > 0 ? "sobrando" : "faltando"} ${brl(Math.abs(difM))}` : ""].filter(Boolean);
    if (avisos.length && !(await confirmar(`O caixa de ${boy.nome} não bateu: ${avisos.join(" e ")}. Fechar mesmo assim?`, { detalhe: "A diferença fica registrada.", okTexto: "Fechar mesmo assim" }))) return;
    const ruim = pedidos.find((p) => p.total > 0 && forma[p.id] === FORMA_DIVIDIDA && !(lerValor(div[p.id]?.dinheiro ?? "") > 0 && lerValor(div[p.id]?.dinheiro ?? "") < p.total));
    if (ruim) { setMsg(`Pedido ${ruim.numero ?? "sem número"}: preencha quanto foi em dinheiro (menos que o total).`); return; }
    const divisoes = Object.fromEntries(pedidos.filter((p) => p.total > 0 && forma[p.id] === FORMA_DIVIDIDA).map((p) => [p.id, { dinheiro: lerValor(div[p.id].dinheiro), outra: div[p.id].outra }]));
    const r = await fecharCaixaMotoboy({ entregadorId: boy.id, troco: lerValor(troco), contado: lerValor(contado), maquina: lerValor(maquina), obs, formas: forma, divisoes });
    if (!r.ok) { setMsg(r.mensagem); router.refresh(); return; }
    router.refresh();
  }

  const FORMAS: [string, string][] = [...formas.map((f): [string, string] => [f.nome, f.nome]), ...(outras.length > 0 && formas.some((f) => f.dinheiro) ? [[FORMA_DIVIDIDA, "Dividido"] as [string, string]] : [])];
  return (
    <div className="grid items-start gap-4 min-[1100px]:grid-cols-[minmax(0,1fr)_392px]">
      <Cartao titulo={`${pedidos.length} ${pedidos.length === 1 ? "pedido" : "pedidos"} para conferir`} direita={<span className="text-[13.5px] text-texto-suave">Como cada um pagou</span>}>
        <ul>
          {pedidos.map((p) => {
            const aviso = p.total <= 0 ? null
              : p.formaBoy === "Já pago" ? "Ele marcou “já pago”, mas não consta pago. Confira."
              : p.valorBoy != null && Math.abs(p.valorBoy - p.total) > 0.009 ? `Ele marcou ${brl(p.valorBoy)} neste pedido. Confira o comprovante.` : null;
            const nome = `Pedido ${p.numero ?? "sem número"}`, d = div[p.id], resto = r2(p.total - Math.min(p.total, lerValor(d?.dinheiro ?? "")));
            return (
              <li key={p.id} aria-label={nome} className="border-t border-borda px-5 py-3.5">
                <div className="flex items-baseline justify-between gap-4">
                  <div className="min-w-0"><p className="text-[15.5px] font-semibold text-texto">{nome}</p><p className="text-[13.5px] text-texto-suave [overflow-wrap:anywhere]">{p.nome}{p.formaBoy ? `, no app: ${p.formaBoy}` : ""}</p></div>
                  <b className="shrink-0 font-numero text-[17px] font-bold text-texto">{brl(p.total)}</b>
                </div>
                {p.cupom && <p className="mt-1 text-[13.5px] text-texto-suave">Cupom {p.cupom}, com o código do app: entra no caixa junto{p.total > 0 ? "; aqui é só o resto" : ""}.</p>}
                {p.total <= 0 ? <span className="pilula pilula-ok mt-2">Pago com cupom</span> : (
                  <div role="group" aria-label={`Forma do ${nome.toLowerCase()}`} className="mt-2.5 flex flex-wrap gap-1.5">
                    {FORMAS.map(([v, rot]) => <Escolha key={v} ligado={forma[p.id] === v} aoTocar={() => setForma({ ...forma, [p.id]: v })}>{rot}</Escolha>)}
                  </div>
                )}
                {p.total > 0 && forma[p.id] === FORMA_DIVIDIDA && (
                  <div className="mt-2.5 grid max-w-[460px] grid-cols-2 gap-2.5">
                    <Campo rotulo="Em dinheiro"><input value={d?.dinheiro ?? ""} onChange={(e) => setDiv({ ...div, [p.id]: { ...d, dinheiro: e.target.value } })} inputMode="decimal" placeholder="0,00" autoComplete="off" className={inp} /></Campo>
                    <Campo rotulo={`O resto, ${brl(resto)}, em`}><select value={d?.outra ?? ""} onChange={(e) => setDiv({ ...div, [p.id]: { ...d, outra: e.target.value } })} className="campo w-full">{outras.map((n) => <option key={n} value={n}>{n}</option>)}</select></Campo>
                  </div>
                )}
                {aviso && <p role="status" className="mt-2.5 rounded-controle bg-superficie-suave px-3.5 py-2.5 text-[14.5px] text-urgente-texto">{aviso}</p>}
              </li>
            );
          })}
        </ul>
      </Cartao>

      <section aria-label={`Conferir o caixa de ${boy.nome}`} className="cartao min-[1100px]:row-span-2">
        <h2 className="px-5 py-3.5 font-numero text-lg font-bold text-texto">Conferir e fechar</h2>
        <Bloco titulo="Dinheiro">
          <label className="flex items-center justify-between gap-4 text-[15px] text-texto-suave">Troco que levou<input value={troco} onChange={(e) => setTroco(e.target.value)} inputMode="decimal" autoComplete="off" className="campo w-28 text-right font-numero" /></label>
          <Dado nome="Teles em dinheiro">{brl(emDinheiro)}</Dado>
          <Dado nome="Tem que ter" grande>{brl(esperadoDinheiro)}</Dado>
          <Campo rotulo="Contei" className="mt-2"><input value={contado} onChange={(e) => setContado(e.target.value)} inputMode="decimal" placeholder="0,00" autoComplete="off" className={inp} /></Campo>
          <Dif v={difD} />
        </Bloco>
        <Bloco titulo="Maquininha, cartão e Pix">
          <Dado nome="Tem que ter nos comprovantes">{brl(naMaquina)}</Dado>
          <Campo rotulo="Soma dos comprovantes" className="mt-2"><input value={maquina} onChange={(e) => setMaquina(e.target.value)} inputMode="decimal" placeholder="0,00" autoComplete="off" className={inp} /></Campo>
          <Dif v={difM} />
        </Bloco>
        <Bloco>
          <Campo rotulo="Observação"><input value={obs} onChange={(e) => setObs(e.target.value)} placeholder={difD || difM ? "O que aconteceu com a diferença" : "Se precisar"} autoComplete="off" className="campo w-full" /></Campo>
          {msg && <p className="mt-3 text-[15px] font-semibold text-urgente-texto" role="alert">{msg}</p>}
          <BotaoAcao aoClicar={fechar} className="btn-principal mt-3.5 w-full">Fechar o caixa de {boy.nome}</BotaoAcao>
        </Bloco>
      </section>
      {children && <div className="min-w-0">{children}</div>}
    </div>
  );
}
