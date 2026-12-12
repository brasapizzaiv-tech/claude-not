import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { NovoPedido, type EditarPedido } from "../../novo/novo-client";
import { dadosDoPedido } from "../../novo/dados";
import { lerPartes } from "@/lib/pagamento-dividido";
import { descontoDoCupom, type CupomAplicado } from "@/lib/cupom";

export const metadata = { title: "Editar pedido · Delivery" };

// Editar o pedido já lançado: a mesma tela do Novo pedido, preenchida.
export default async function EditarPedidoPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const { data: ped } = await supabase
    .from("delivery_pedidos")
    .select("id, numero_turno, status, comanda_id, cliente_id, nome, telefone, tipo, logradouro, numero, complemento, bairro, cidade, referencia, cep, taxa_entrega, taxa_motivo, lat, lng, distancia_km, area_id, area_nome, desconto, desconto_motivo, forma_pagamento, pagamentos, troco_para, observacao, pago, pix_status, agendado_para, cupom_id")
    .eq("id", id)
    .maybeSingle();
  if (!ped) notFound();
  const p = ped as Record<string, unknown> & { comanda_id: string | null; status: string };

  if (["saiu", "entregue", "cancelado"].includes(p.status)) {
    return (
      <div className="pagina">
        <Link href={`/delivery/${id}`} className="btn-mini">← Voltar pro pedido</Link>
        <p className="cartao mt-4 p-6 text-texto">Este pedido já saiu (ou foi encerrado): não dá mais pra editar.</p>
      </div>
    );
  }

  const { data: itensRaw } = p.comanda_id
    ? await supabase.from("pdv_comanda_itens").select("id, descricao, qtd, preco_unit").eq("comanda_id", p.comanda_id).order("criado_em").order("id")
    : { data: [] };
  const obs = ((p.observacao as string) ?? "").trim();
  // Cupom do pedido: na tela ele aparece separado do desconto dado à mão. A
  // parte dele sai do desconto gravado (a mesma conta de quando foi aplicado).
  const { data: cupRaw } = p.cupom_id
    ? await supabase.from("cupons").select("codigo, tipo, valor, minimo").eq("id", p.cupom_id as string).maybeSingle()
    : { data: null };
  const cup = cupRaw as { codigo: string; tipo: "percent" | "valor"; valor: number; minimo: number | null } | null;
  const cupom: CupomAplicado | null = cup ? { codigo: cup.codigo, tipo: cup.tipo, valor: Number(cup.valor), minimo: cup.minimo != null ? Number(cup.minimo) : null } : null;
  const subItens = ((itensRaw as { qtd: number; preco_unit: number | null }[] | null) ?? []).reduce((s, i) => s + Number(i.qtd) * Number(i.preco_unit ?? 0), 0);
  const descontoGravado = Number(p.desconto ?? 0);
  const parteCupom = cupom ? Math.min(descontoGravado, descontoDoCupom(cupom, subItens)) : 0;
  const motivoSemCupom = cupom
    ? ((p.desconto_motivo as string) ?? "").split(" · ").filter((m) => m.trim().toLowerCase() !== `cupom ${cupom.codigo}`.toLowerCase()).join(" · ")
    : ((p.desconto_motivo as string) ?? "");
  const editar: EditarPedido = {
    id,
    numero: (p.numero_turno as number | null) ?? null,
    nome: (p.nome as string) ?? "",
    telefone: (p.telefone as string) ?? "",
    clienteId: (p.cliente_id as string) ?? null,
    tipo: p.tipo === "retirada" ? "retirada" : "entrega",
    end: {
      logradouro: (p.logradouro as string) ?? "", numero: (p.numero as string) ?? "", complemento: (p.complemento as string) ?? "",
      bairro: (p.bairro as string) ?? "", cidade: (p.cidade as string) ?? "", referencia: (p.referencia as string) ?? "", cep: (p.cep as string) ?? "",
    },
    taxa: Number(p.taxa_entrega ?? 0),
    taxaMotivo: (p.taxa_motivo as string | null) ?? null,
    geo: p.lat != null && p.lng != null
      ? { km: p.distancia_km != null ? Number(p.distancia_km) : null, lat: Number(p.lat), lng: Number(p.lng), areaId: (p.area_id as string | null) ?? null, areaNome: (p.area_nome as string | null) ?? null }
      : null,
    desconto: Math.round((descontoGravado - parteCupom) * 100) / 100,
    descMotivo: motivoSemCupom,
    cupom,
    forma: (p.forma_pagamento as string) ?? "",
    troco: p.troco_para != null ? Number(p.troco_para) : null,
    obs,
    pago: !!p.pago,
    pixEsperando: !p.pago && p.pix_status === "aguardando",
    // Horário marcado no fuso de SP, no formato do campo (AAAA-MM-DDTHH:MM).
    agendar: p.agendado_para ? new Date(Date.parse(p.agendado_para as string) - 3 * 3600 * 1000).toISOString().slice(0, 16) : "",
    pagamentos: lerPartes(p.pagamentos),
    // A observação do pedido vai colada no 1º item (é como sai na cozinha): aqui
    // ela aparece só no campo de observação.
    existentes: ((itensRaw as { id: string; descricao: string; qtd: number; preco_unit: number | null }[]) ?? []).map((i) => ({
      id: i.id,
      descricao: obs && i.descricao.endsWith(`\nObs: ${obs}`) ? i.descricao.slice(0, -`\nObs: ${obs}`.length) : i.descricao,
      qtd: Number(i.qtd),
      preco: Number(i.preco_unit ?? 0),
    })),
  };

  return <NovoPedido {...await dadosDoPedido()} editar={editar} />;
}
