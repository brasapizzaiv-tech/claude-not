import Link from "next/link";
import { Cartao, Numeros } from "@/components/painel-pecas";
import { moedaBR } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";
import { conferir } from "@/lib/supabase/todas";
import { listarFormas } from "@/lib/formas-pagamento-server";
import { ChaveCashback, RegrasCashback, type ConfigCashback } from "./regras";
import { perfilDaSessao } from "@/lib/sessao";

export const metadata = { title: "Cashback · Delivery" };

const sp = (iso: string, o: Intl.DateTimeFormatOptions) => new Date(iso).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", ...o });
/** "hoje, 12h31" ou "26/12, 19h40". */
function quando(iso: string, agora: string): string {
  const dia = { day: "2-digit", month: "2-digit" } as const;
  return `${sp(iso, dia) === sp(agora, dia) ? "hoje" : sp(iso, dia)}, ${sp(iso, { hour: "2-digit", minute: "2-digit" }).replace(":", "h")}`;
}

type Mov = {
  id: string; tipo: "credito" | "resgate" | "ajuste"; valor: number; restante: number | null; expira_em: string | null;
  estornado_em: string | null; criado_em: string; pedido_id: string | null; obs: string | null; criado_por: string | null;
  clientes: { nome: string | null } | { nome: string | null }[] | null;
};

// Cashback do delivery (Etapa 6): o cliente ganha uma parte do pedido como saldo quando
// ele é entregue, e usa no próximo. À esquerda o que aconteceu, à direita as regras.
export default async function CashbackPage() {
  const supabase = await createClient();
  const agora = new Date().toISOString();
  // SEC-09: percentual, limite e formas valem dinheiro — só o dono muda.
  const souDono = (await perfilDaSessao())?.papel === "dono";
  const [{ data: cfgRow }, { data: movRows }, { data: ativos }, formasDelivery, formasApp] = await Promise.all([
    supabase.from("cashback_config").select("*").maybeSingle().then(conferir),
    supabase.from("cashback_mov")
      .select("id, tipo, valor, restante, expira_em, estornado_em, criado_em, pedido_id, obs, criado_por, clientes(nome)")
      .order("criado_em", { ascending: false }).limit(30).then(conferir),
    supabase.from("cashback_mov").select("cliente_id, restante")
      .eq("tipo", "credito").is("estornado_em", null).gt("restante", 0).gt("expira_em", agora).then(conferir),
    listarFormas("delivery"),
    listarFormas("app"),
  ]);
  const c: ConfigCashback = (cfgRow as ConfigCashback | null) ?? {
    ativo: false, percentual: 2, max_resgate: 20, validade_dias: 30,
    canais: ["app", "delivery", "pdv"], formas_excluidas: [], sem_combos: true, sem_promos: true,
  };
  const movs = (movRows as unknown as Mov[]) ?? [];
  const abertos = (ativos as { cliente_id: string; restante: number }[]) ?? [];
  const saldoTotal = abertos.reduce((s, r) => s + Number(r.restante), 0);
  const clientesComSaldo = new Set(abertos.map((r) => r.cliente_id)).size;
  const nomesFormas = [...new Set([...formasDelivery, ...formasApp].map((f) => f.nome).concat(["Pix online"], c.formas_excluidas))];

  return (
    <div className="pagina">
      <div className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-3">
        <div className="mr-auto min-w-0"><h1 className="titulo-pagina">Cashback</h1><p className="mt-0.5 text-[15px] text-texto-suave">Uma parte do pedido volta como saldo na entrega, e o cliente usa como desconto no próximo.</p></div>
        <ChaveCashback ligado={c.ativo} souDono={souDono} />
      </div>
      <Numeros itens={[{ nome: "Guardado pelos clientes", valor: moedaBR(saldoTotal), destaque: true }, { nome: "Clientes com saldo", valor: String(clientesComSaldo) }]} />
      <div className="grid items-start gap-4 min-[1100px]:grid-cols-[minmax(0,1fr)_392px]">
        <Cartao titulo="Últimas movimentações">
          {movs.length === 0 ? <p className="border-t border-borda px-5 py-10 text-center text-texto-suave">Nenhum cashback ainda.</p> : (
            <ul>
              {movs.map((m) => {
                const cli = Array.isArray(m.clientes) ? m.clientes[0] : m.clientes, credito = m.tipo === "credito";
                const oque = credito ? (m.criado_por ? `Colocado à mão${m.obs ? `: ${m.obs}` : ""}` : "Ganhou num pedido")
                  : m.tipo === "ajuste" ? `Tirado à mão${m.obs ? `: ${m.obs}` : ""}` : "Usou num pedido";
                const depois = [credito && m.expira_em && `vale até ${sp(m.expira_em, { day: "2-digit", month: "2-digit", year: "numeric" })}`, m.estornado_em && (credito ? "desfeito" : "devolvido, o pedido foi cancelado")].filter(Boolean).join(", ");
                return (
                  <li key={m.id} className="relative flex min-h-[64px] items-center justify-between gap-4 border-t border-borda px-5 py-2.5">
                    <div className="min-w-0">
                      <p className="text-[15.5px] font-semibold text-texto [overflow-wrap:anywhere]">{m.pedido_id ? <Link href={`/delivery/${m.pedido_id}`} title="Ver o pedido" className="hover:underline after:absolute after:inset-0 after:content-['']">{cli?.nome ?? "Cliente sem nome"}</Link> : cli?.nome ?? "Cliente sem nome"}</p>
                      <p className="text-[13.5px] text-texto-suave [overflow-wrap:anywhere]">{oque}, {quando(m.criado_em, agora)}{depois ? `, ${depois}` : ""}</p>
                    </div>
                    <b className={`shrink-0 font-numero text-[15.5px] font-semibold ${m.estornado_em ? "text-texto-fraco line-through" : credito ? "text-ok-texto" : "text-texto"}`}>{credito ? "+" : "−"} {moedaBR(Number(m.valor))}</b>
                  </li>
                );
              })}
            </ul>
          )}
        </Cartao>
        <RegrasCashback c={c} souDono={souDono} formas={nomesFormas} />
      </div>
    </div>
  );
}
