// Caixa do motoboy (migration 0262): o que está com cada boy — pedidos
// entregues e ainda não pagos — e a conta da conferência no fim do turno.
// Dinheiro esperado = troco que ele levou + pedidos em dinheiro; máquina
// esperada = o resto (cartão, pix na máquina...). Pix online já sai pago e
// não aparece aqui; convênio (Saldo cliente, ex.: Kern) e Compra da equipe
// também não — não é dinheiro com o boy, recebe na tela do pedido.
import type { createClient } from "@/lib/supabase/server";
import { formasParaTipo, listarFormas } from "@/lib/formas-pagamento-server";
import { codigoDaForma, tipoDe } from "@/lib/formas-pagamento";
import { lerPartes, parteDoVale, type Parte } from "@/lib/pagamento-dividido";
export { FORMA_DIVIDIDA } from "@/lib/pagamento-dividido";

type Supa = Awaited<ReturnType<typeof createClient>>;

export type PedidoComBoy = {
  id: string; entregadorId: string; numero: number | null; nome: string;
  /** O que está COM O BOY: o total do pedido menos o cupom com código (Juntos) que o cliente passou no app. */
  total: number;
  /** A parte paga com cupom de código (não é dinheiro com o boy; entra no caixa junto no fechamento). */
  vale: Parte | null;
  formaBoy: string | null; // o que ele marcou no "Entreguei"
  valorBoy: number | null;
  formaPedido: string | null; // o que o cliente disse
  partesPedido: Parte[] | null; // dividido combinado no pedido (dinheiro + cartão...)
  entregueEm: string | null;
};

const r2 = (n: number) => Math.round(n * 100) / 100;

// Formas que o boy cobra na porta: dinheiro e o que passa na maquininha.
const TIPOS_DA_RUA = ["dinheiro", "cartao", "credito", "debito", "pix_maquina", "pix", "vale"];
export async function formasDoMotoboy() {
  return (await listarFormas("delivery")).filter((f) => TIPOS_DA_RUA.includes(f.tipo) && !f.pedeCodigo);
}

export async function pedidosComMotoboy(supabase: Supa, entregadorId?: string): Promise<PedidoComBoy[]> {
  let q = supabase.from("delivery_pedidos")
    .select("id, entregador_id, comanda_id, nome, taxa_entrega, desconto, forma_pagamento, pagamentos, recebido_forma, recebido_valor, entregue_em, numero_turno, pdv_comandas(numero)")
    .eq("tipo", "entrega").eq("status", "entregue").eq("pago", false).not("entregador_id", "is", null)
    .order("entregue_em").limit(500);
  if (entregadorId) q = q.eq("entregador_id", entregadorId);
  const { data } = await q;
  type Row = { id: string; entregador_id: string; comanda_id: string | null; nome: string; taxa_entrega: number | null; desconto: number | null; forma_pagamento: string | null; pagamentos: unknown; recebido_forma: string | null; recebido_valor: number | null; entregue_em: string | null; numero_turno: number | null; pdv_comandas: { numero: number } | { numero: number }[] | null };
  const tipos = await formasParaTipo();
  const rows = ((data as Row[] | null) ?? []).filter((r) => !["saldo", "equipe"].includes(tipoDe(r.forma_pagamento, tipos)));
  const ids = [...new Set(rows.map((r) => r.comanda_id).filter(Boolean))] as string[];
  const soma = new Map<string, number>();
  if (ids.length) {
    const { data: itens } = await supabase.from("pdv_comanda_itens").select("comanda_id, qtd, preco_unit").in("comanda_id", ids);
    for (const it of (itens as { comanda_id: string; qtd: number; preco_unit: number | null }[]) ?? []) soma.set(it.comanda_id, (soma.get(it.comanda_id) ?? 0) + Number(it.qtd) * Number(it.preco_unit || 0));
  }
  return rows.map((r) => {
    const c = Array.isArray(r.pdv_comandas) ? r.pdv_comandas[0] : r.pdv_comandas;
    const totalPedido = r2((soma.get(r.comanda_id ?? "") ?? 0) + Number(r.taxa_entrega ?? 0) - Number(r.desconto ?? 0));
    // Cupom com código (Juntos, 05/12/2026): essa parte o boy não cobrou.
    const partes = lerPartes(r.pagamentos);
    const valeParte = parteDoVale(partes, tipos);
    const vale: Parte | null = valeParte
      ? { forma: valeParte.forma, valor: Math.min(valeParte.valor, totalPedido) }
      : !partes && r.forma_pagamento && codigoDaForma(r.forma_pagamento, tipos) ? { forma: r.forma_pagamento, valor: totalPedido } : null;
    const resto = partes && valeParte ? partes.filter((x) => x !== valeParte) : partes;
    return {
      id: r.id, entregadorId: r.entregador_id, numero: r.numero_turno ?? c?.numero ?? null, nome: r.nome,
      total: vale ? r2(Math.max(0, totalPedido - vale.valor)) : totalPedido,
      vale,
      formaBoy: r.recebido_forma, valorBoy: r.recebido_valor != null ? Number(r.recebido_valor) : null,
      formaPedido: valeParte ? (resto?.[0]?.forma ?? null) : vale ? null : r.forma_pagamento,
      partesPedido: resto && resto.length >= 2 ? resto : null, entregueEm: r.entregue_em,
    };
  });
}

/** Forma sugerida pro caixa: SEMPRE a que o boy marcou no app ("Pix" na porta
 *  = máquina; "Cartão" = o cartão que o cliente disse, senão crédito). Só sem
 *  marcação do boy vale o que o cliente disse (28/11/2026: o "Cartão" do boy
 *  não casava com nenhum nome e a tela caía no que o cliente tinha dito). */
export function formaSugerida(p: PedidoComBoy, formas: { nome: string; tipo: string }[]) {
  const nomes = formas.map((f) => f.nome);
  const tem = (n: string) => nomes.find((f) => f.toLowerCase() === n.toLowerCase());
  const doTipo = (...tipos: string[]) => formas.find((f) => tipos.includes(f.tipo))?.nome;
  const tipoPedido = formas.find((f) => f.nome === p.formaPedido)?.tipo ?? null;
  const boy = p.formaBoy === "Já pago" ? null : (p.formaBoy ?? "").trim() || null;
  if (boy) {
    const b = boy.toLowerCase();
    if (b === "pix") return tem("Pix na máquina") ?? doTipo("pix_maquina", "pix") ?? nomes[0];
    if (b.startsWith("cart")) {
      if (tipoPedido && ["credito", "debito", "cartao"].includes(tipoPedido)) return p.formaPedido as string;
      if (b.includes("déb") || b.includes("deb")) return doTipo("debito") ?? doTipo("credito", "cartao") ?? nomes[0];
      return doTipo("credito", "cartao") ?? doTipo("debito") ?? nomes[0];
    }
    if (b === "dinheiro") return doTipo("dinheiro") ?? nomes[0];
    const igual = tem(boy);
    if (igual) return igual;
  }
  return (p.formaPedido && tem(p.formaPedido)) || doTipo("dinheiro") || nomes[0];
}

/** A conta da conferência. ehDinheiro diz se a forma é dinheiro. */
export function contaDoMotoboy(troco: number, itens: { total: number; forma: string }[], ehDinheiro: (forma: string) => boolean, contado: number, maquina: number) {
  const vendasDinheiro = r2(itens.filter((i) => ehDinheiro(i.forma)).reduce((s, i) => s + i.total, 0));
  const esperadoMaquina = r2(itens.filter((i) => !ehDinheiro(i.forma)).reduce((s, i) => s + i.total, 0));
  const esperadoDinheiro = r2(troco + vendasDinheiro);
  return { vendasDinheiro, esperadoDinheiro, esperadoMaquina, difDinheiro: r2(contado - esperadoDinheiro), difMaquina: r2(maquina - esperadoMaquina) };
}
