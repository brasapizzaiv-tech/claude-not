import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { Detalhe, type PedidoDetalhe } from "./detalhe";
import { listarFormas } from "@/lib/formas-pagamento-server";
import { FORMAS_FIXAS_VENDA } from "@/lib/formas-pagamento";
import { lerPartes } from "@/lib/pagamento-dividido";
import { lerCidades } from "@/lib/delivery-cidades";
import { conveniosDoCaixa, equipeDoCaixa, fiadoDoCliente } from "@/lib/caixa-dados-server";
import { pixConfigurado } from "@/lib/pix";
import type { DadosIfood } from "../ifood-ui";

export const metadata = { title: "Pedido · Delivery" };

export default async function DeliveryDetalhePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();

  const { data: ped } = await supabase
    .from("delivery_pedidos")
    .select("*, pdv_comandas(numero)")
    .eq("id", id)
    .maybeSingle();
  if (!ped) notFound();

  const p = ped as Record<string, unknown> & { comanda_id: string | null; pdv_comandas: { numero: number } | { numero: number }[] | null };

  // iFood: o telefone é um 0800 igual pra todo mundo, não serve pra achar o histórico do cliente.
  const tel = p.origem === "ifood" ? "___" : (p.telefone as string) || "___";
  const [{ data: itensRaw }, { data: entregadores }, colaboradores, { data: histRows, count: histCount }, { data: cfg }, convenios, fiado] = await Promise.all([
    p.comanda_id
      ? supabase.from("pdv_comanda_itens").select("descricao, qtd, preco_unit, pago").eq("comanda_id", p.comanda_id).order("criado_em")
      : Promise.resolve({ data: [] as { descricao: string; qtd: number; preco_unit: number | null }[] }),
    supabase.from("entregadores").select("id, nome").eq("ativo", true).order("nome"),
    equipeDoCaixa(supabase),
    supabase.from("delivery_pedidos").select("id, criado_em, status, tipo, numero_turno, comanda_id, taxa_entrega, desconto, pdv_comandas(numero)", { count: "exact" }).eq("telefone", tel).neq("id", id).order("criado_em", { ascending: false }).limit(5),
    supabase.from("delivery_config").select("config").limit(1).maybeSingle(),
    // Pra tela de pagamento (a mesma do caixa do salão): convênios e o fiado do cliente.
    conveniosDoCaixa(supabase),
    fiadoDoCliente(supabase, (p.cliente_id as string | null) ?? null),
  ]);

  const anteriores = (histRows as unknown as {
    id: string; criado_em: string; status: string; tipo: string; numero_turno: number | null; comanda_id: string | null;
    taxa_entrega: number | null; desconto: number | null; pdv_comandas: { numero: number } | { numero: number }[] | null;
  }[] | null) ?? [];
  // O que veio em cada pedido anterior (até 5 comandas): a tela mostra ao tocar na linha.
  const comandasAntes = anteriores.map((h) => h.comanda_id).filter(Boolean) as string[];
  const { data: itensAntes } = comandasAntes.length
    ? await supabase.from("pdv_comanda_itens").select("comanda_id, descricao, qtd, preco_unit").in("comanda_id", comandasAntes).order("criado_em")
    : { data: [] as { comanda_id: string; descricao: string; qtd: number; preco_unit: number | null }[] };
  const historico = anteriores.map((h) => {
    const hc = Array.isArray(h.pdv_comandas) ? h.pdv_comandas[0] : h.pdv_comandas;
    return {
      id: h.id, numero: h.numero_turno ?? hc?.numero ?? null, criado_em: h.criado_em, status: h.status, tipo: h.tipo,
      taxaEntrega: Number(h.taxa_entrega ?? 0), desconto: Number(h.desconto ?? 0),
      itens: (itensAntes ?? []).filter((i) => i.comanda_id === h.comanda_id)
        .map((i) => ({ descricao: i.descricao as string, qtd: Number(i.qtd), preco: Number(i.preco_unit || 0) })),
    };
  });

  const com = Array.isArray(p.pdv_comandas) ? p.pdv_comandas[0] : p.pdv_comandas;
  const itens = ((itensRaw as { descricao: string; qtd: number; preco_unit: number | null }[]) ?? []).map((i) => ({
    descricao: i.descricao, qtd: Number(i.qtd), preco: Number(i.preco_unit || 0),
  }));

  const pedido: PedidoDetalhe = {
    id,
    // Nº do delivery é por turno (migration 0237); pedido antigo cai no da comanda.
    numero: (p.numero_turno as number | null) ?? com?.numero ?? null,
    comandaId: p.comanda_id,
    clienteId: (p.cliente_id as string) ?? null,
    nome: (p.nome as string) ?? "",
    telefone: (p.telefone as string) ?? "",
    tipo: (p.tipo as "entrega" | "retirada") ?? "entrega",
    endereco: {
      logradouro: (p.logradouro as string) ?? "", numero: (p.numero as string) ?? "",
      complemento: (p.complemento as string) ?? "", bairro: (p.bairro as string) ?? "",
      cidade: (p.cidade as string) ?? "", referencia: (p.referencia as string) ?? "",
    },
    status: (p.status as string) ?? "pendente",
    origem: (p.origem as string) ?? "balcao",
    formaPagamento: (p.forma_pagamento as string) ?? null,
    pagamentos: lerPartes(p.pagamentos),
    pagamentoCodigo: String(p.pagamento_codigo ?? "").trim() || null,
    trocoPara: (p.troco_para as number) ?? null,
    pago: !!p.pago,
    // O caixa do salão já recebeu a comanda inteira: aqui é só marcar o pedido.
    recebidoNoSalao: !p.pago && ((itensRaw as { pago?: boolean }[] | null) ?? []).length > 0 && ((itensRaw as { pago?: boolean }[] | null) ?? []).every((i) => !!i.pago),
    taxaEntrega: Number(p.taxa_entrega ?? 0),
    desconto: Number(p.desconto ?? 0),
    descontoMotivo: (p.desconto_motivo as string) ?? null,
    descontoCaixa: Number(p.desconto_caixa ?? 0),
    descontoCaixaMotivo: (p.desconto_caixa_motivo as string) ?? null,
    observacao: (p.observacao as string) ?? null,
    entregadorId: (p.entregador_id as string) ?? null,
    previsaoEm: (p.previsao_em as string) ?? null,
    carimbos: {
      criado_em: p.criado_em as string, aceito_em: (p.aceito_em as string) ?? null,
      preparo_em: (p.preparo_em as string) ?? null, pronto_em: (p.pronto_em as string) ?? null,
      saiu_em: (p.saiu_em as string) ?? null, entregue_em: (p.entregue_em as string) ?? null,
      cancelado_em: (p.cancelado_em as string) ?? null,
    },
    canceladoMotivo: (p.cancelado_motivo as string) ?? null,
    itens,
    historicoCliente: histCount ?? 0,
    historico,
    ifood: p.origem === "ifood" ? { numero: (p.ifood_numero as string | null) ?? null, dados: ((p.ifood as DadosIfood | null) ?? {}) } : null,
  };

  return (
    <div className="pagina">
      <Link href="/delivery" className="btn-mini">← Voltar pro painel</Link>
      <Detalhe
        pedido={pedido}
        entregadores={(entregadores ?? []) as { id: string; nome: string }[]}
        formas={[...(await listarFormas("delivery")), ...FORMAS_FIXAS_VENDA]}
        colaboradores={colaboradores}
        convenios={convenios}
        fiado={fiado}
        pixAtivo={pixConfigurado()}
        cidades={lerCidades((cfg as { config?: unknown } | null)?.config)}
      />
    </div>
  );
}
