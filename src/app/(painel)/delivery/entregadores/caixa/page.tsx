import { createClient } from "@/lib/supabase/server";
import { conferir } from "@/lib/supabase/todas";
import { FORMA_DIVIDIDA, formaSugerida, formasDoMotoboy, pedidosComMotoboy, type PedidoComBoy } from "@/lib/caixa-motoboy";
import { moedaBR } from "@/lib/format";
import { resultadoDoFechamento } from "@/lib/entregadores-tela";
import { CaixaMotoboys, type Fechado } from "./client";

export const metadata = { title: "Caixa dos motoboys · Delivery" };
export const dynamic = "force-dynamic";

const hojeSP = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
// Dividido combinado no pedido (dinheiro + outra): já abre assim na conferência.
function divididoDo(p: PedidoComBoy, formas: { nome: string; tipo: string }[]) {
  const pts = p.partesPedido;
  if (!pts) return null;
  const din = pts.find((x) => formas.find((f) => f.nome === x.forma)?.tipo === "dinheiro");
  const outra = pts.find((x) => x !== din && formas.some((f) => f.nome === x.forma && f.tipo !== "dinheiro"));
  return din && outra ? { dinheiro: din.valor, outra: outra.forma } : null;
}
const horaFmt = (iso: string) => new Date(iso).toLocaleTimeString("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" }).replace(":", "h");
const r2 = (n: number) => Math.round(n * 100) / 100;

// Caixa dos motoboys (migration 0262): o que está com cada boy (entregue e
// não pago) e a conferência do fim do turno — dinheiro (troco + teles em
// dinheiro) e comprovantes da maquininha. Fechar lança cada pedido no caixa.
export default async function CaixaMotoboysPage() {
  const supabase = await createClient();
  const [pedidos, formas, { data: boys }, { data: fechs }] = await Promise.all([
    pedidosComMotoboy(supabase),
    formasDoMotoboy(),
    supabase.from("entregadores").select("id, nome, troco_inicial").order("nome").then(conferir),
    supabase.from("entregador_fechamentos").select("id, entregador_id, criado_em, troco, esperado_dinheiro, contado_dinheiro, esperado_maquina, conferido_maquina, pedidos, fechado_por, obs")
      .gte("criado_em", `${hojeSP()}T00:00:00-03:00`).order("criado_em", { ascending: false }).then(conferir),
  ]);
  const lista = (boys as { id: string; nome: string; troco_inicial: number | null }[] | null) ?? [];
  const nomeBoy = new Map(lista.map((b) => [b.id, b.nome]));
  type Fech = { id: string; entregador_id: string; criado_em: string; troco: number; esperado_dinheiro: number; contado_dinheiro: number; esperado_maquina: number; conferido_maquina: number; pedidos: string[]; fechado_por: string | null; obs: string | null };
  const fechados: Fechado[] = ((fechs as Fech[] | null) ?? []).map((f) => {
    const dd = r2(Number(f.contado_dinheiro) - Number(f.esperado_dinheiro)), dm = r2(Number(f.conferido_maquina) - Number(f.esperado_maquina));
    return {
      id: f.id, nome: nomeBoy.get(f.entregador_id) ?? "Entregador", resultado: resultadoDoFechamento(dd, dm), bateu: dd === 0 && dm === 0,
      quando: [horaFmt(f.criado_em), `${f.pedidos.length} ${f.pedidos.length === 1 ? "pedido" : "pedidos"}`, f.fechado_por && `por ${f.fechado_por}`].filter(Boolean).join(", "),
      valores: `Dinheiro ${moedaBR(Number(f.contado_dinheiro))} (com ${moedaBR(Number(f.troco))} de troco), maquininha ${moedaBR(Number(f.conferido_maquina))}`, obs: f.obs,
    };
  });
  return (
    <CaixaMotoboys
      formas={formas.map((f) => ({ nome: f.nome, dinheiro: f.tipo === "dinheiro" }))} fechados={fechados}
      boys={lista.map((b) => ({
        id: b.id, nome: b.nome, troco: Number(b.troco_inicial ?? 63),
        pedidos: pedidos.filter((p) => p.entregadorId === b.id).map((p) => { const dv = divididoDo(p, formas); return { id: p.id, numero: p.numero, nome: p.nome, total: p.total, formaBoy: p.formaBoy, valorBoy: p.valorBoy, sugerida: dv ? FORMA_DIVIDIDA : formaSugerida(p, formas), dividido: dv, cupom: p.vale ? `${p.vale.forma} ${moedaBR(p.vale.valor)}` : null }; }),
      })).filter((b) => b.pedidos.length > 0)}
    />
  );
}
