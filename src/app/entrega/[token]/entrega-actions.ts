"use server";

// Ações do app do entregador (/entrega/{token}). Sem login: o token do link
// identifica o boy; tudo roda no servidor com o admin client e só devolve os
// pedidos de entrega que dizem respeito a ele.
//
// A chave administrativa passa por cima das regras do banco, então TODA
// consulta daqui sai presa à empresa do entregador (adminDaEmpresa): sem isso,
// num banco com dois restaurantes, o boy de um via e pegava pedido do outro.
// A chave solta (createAdminClient) só serve pra achar o boy pelo token.
import { createAdminClient } from "@/lib/supabase/admin";
import { avisarPedido } from "@/lib/whatsapp";
import { avisarIfoodDepois } from "@/lib/ifood/saida";
import { FORMA_IFOOD, pedeCodigoEntrega, tentouCodigoEntrega } from "@/lib/ifood/pedido";
import { anotarEntregaSemCodigo, conferirCodigoEntrega } from "@/lib/ifood/entrega";
import type { Db as DbSolto } from "@/lib/delivery-core";
import { acertoDoDia, type EntregaAcerto } from "@/lib/entregador-pagamento";
import { formasParaTipo } from "@/lib/formas-pagamento-server";
import { codigoDaForma } from "@/lib/formas-pagamento";
import { lerPartes, parteDoVale, textoPartes } from "@/lib/pagamento-dividido";
import { adminDaEmpresa } from "@/lib/supabase/admin-empresa";

type Db = ReturnType<typeof adminDaEmpresa>;

const r2 = (n: number) => Math.round(n * 100) / 100;
const hojeSP = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
const inicioDiaSP = (iso: string) => `${iso}T00:00:00-03:00`;
const fimDiaSP = (iso: string) => `${iso}T23:59:59-03:00`;

const horaSP = (iso: string) => Number(new Date(iso).toLocaleTimeString("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", hour12: false }).slice(0, 2));
const diaSP = (iso: string) => new Date(iso).toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });

// Quanto o boy ganha em cada entrega pela regra dele (a mesma do acerto do
// painel): no almoço, as primeiras teles grátis ficam no fixo.
type PedGanho = { id: string; entregue_em: string | null; saiu_em: string | null; taxa_entrega: number | null; area_id: string | null; taxa_motoboy: number | null };
async function ganhoPorEntrega(admin: Db, boyId: string, peds: PedGanho[]) {
  const areaIds = [...new Set(peds.map((p) => p.area_id).filter(Boolean))] as string[];
  const [{ data: b }, { data: areas }] = await Promise.all([
    admin.from("entregadores").select("valor_fixo_dia, valor_fixo_noite, valor_tele, gratis_incluidas_dia, valor_gratis_extra_dia, trabalha_dia, trabalha_noite").eq("id", boyId).maybeSingle(),
    areaIds.length ? admin.from("delivery_areas").select("id, taxa_motoboy, valor").in("id", areaIds) : Promise.resolve({ data: [] }),
  ]);
  const r = b as { valor_fixo_dia: number | null; valor_fixo_noite: number | null; valor_tele: number | null; gratis_incluidas_dia: number | null; valor_gratis_extra_dia: number | null; trabalha_dia: boolean; trabalha_noite: boolean } | null;
  const areaBoy = new Map(((areas ?? []) as { id: string; taxa_motoboy: number | null; valor: number }[]).map((a) => [a.id, Number(a.taxa_motoboy ?? a.valor)]));
  const regra = { fixoDia: r?.valor_fixo_dia ?? null, fixoNoite: r?.valor_fixo_noite ?? null, valorTele: r?.valor_tele ?? null, gratisIncluidasDia: r?.gratis_incluidas_dia ?? null, valorGratisExtraDia: r?.valor_gratis_extra_dia ?? null, trabalhaDia: r?.trabalha_dia ?? true, trabalhaNoite: r?.trabalha_noite ?? true };
  const porDia = new Map<string, EntregaAcerto[]>();
  for (const p of peds) {
    const quando = p.entregue_em ?? p.saiu_em;
    if (!quando) continue;
    const e = { id: p.id, quando, hora: horaSP(quando), gratis: Number(p.taxa_entrega ?? 0) === 0, valorArea: p.taxa_motoboy != null ? Number(p.taxa_motoboy) : p.area_id ? areaBoy.get(p.area_id) ?? null : null };
    porDia.set(diaSP(quando), [...(porDia.get(diaSP(quando)) ?? []), e]);
  }
  const valor = new Map<string, number>();
  for (const lista of porDia.values()) for (const [id, v] of acertoDoDia(regra, lista).porEntrega) valor.set(id, v);
  return valor;
}

export type Boy = { id: string; nome: string; valor_tele: number | null; valor_fixo_dia: number | null; valor_fixo_noite: number | null };

// O boy com a empresa dele. O token é único no banco inteiro (migration 0193),
// então é a única busca que pode usar a chave solta; a empresa que sai daqui é
// a que prende todas as outras. Sem empresa, o link não vale.
type BoyDaCasa = Boy & { empresa_id: string };

async function boyDoToken(token: string): Promise<BoyDaCasa | null> {
  if (!/^[0-9a-f]{16,64}$/i.test(token || "")) return null;
  const admin = createAdminClient();
  const { data } = await admin.from("entregadores").select("id, nome, ativo, empresa_id, valor_tele, valor_fixo_dia, valor_fixo_noite").eq("token", token).maybeSingle();
  const b = data as (BoyDaCasa & { ativo: boolean }) | null;
  if (!b || !b.ativo || !b.empresa_id) return null;
  return { id: b.id, nome: b.nome, empresa_id: b.empresa_id, valor_tele: b.valor_tele != null ? Number(b.valor_tele) : null, valor_fixo_dia: b.valor_fixo_dia != null ? Number(b.valor_fixo_dia) : null, valor_fixo_noite: b.valor_fixo_noite != null ? Number(b.valor_fixo_noite) : null };
}

/** O que vai pra tela: o boy sem a empresa (ela só serve aqui no servidor). */
const paraTela = (b: BoyDaCasa): Boy => ({ id: b.id, nome: b.nome, valor_tele: b.valor_tele, valor_fixo_dia: b.valor_fixo_dia, valor_fixo_noite: b.valor_fixo_noite });

export async function sessaoEntregador(token: string): Promise<Boy | null> {
  const b = await boyDoToken(token);
  return b ? paraTela(b) : null;
}

export type EntregaBoy = {
  id: string; numero: number | null; nome: string; telefone: string | null;
  endereco: string; referencia: string | null; lat: number | null; lng: number | null;
  status: string; forma_pagamento: string | null; troco_para: number | null; pago: boolean;
  total: number; taxa_entrega: number; taxa_motoboy: number | null;
  /** Quanto ELE cobra na porta: o total menos o cupom com código (Juntos) que o cliente já passou no app. */
  cobrar: number;
  /** Como cobrar quando o pedido combinou duas formas ("Dinheiro R$ 50,00 + Cartão R$ 45,90"). */
  cobrar_como: string | null;
  /** "Juntos Sicredi R$ 44,00": parte paga com cupom, não é pra cobrar. */
  cupom: string | null;
  previsao_em: string | null; agendado_para: string | null; saiu_em: string | null; entregue_em: string | null;
  observacao: string | null; recebido_forma: string | null; recebido_valor: number | null;
  entregador_id: string | null; area_nome: string | null;
  /** iFood com entrega da casa: o "Entreguei" pede o código de entrega que o cliente fala (e ainda não foi conferido). */
  codigo_ifood: boolean;
  /** Já tentou conferir o código (não conferiu, ou o iFood não respondeu): libera o "Entregar sem o código". */
  codigo_ifood_tentou: boolean;
};

const CAMPOS = "id, comanda_id, nome, telefone, logradouro, numero, complemento, bairro, cidade, referencia, lat, lng, status, forma_pagamento, pagamentos, pagamento_codigo, troco_para, pago, taxa_entrega, taxa_motoboy, desconto, previsao_em, agendado_para, saiu_em, entregue_em, observacao, recebido_forma, recebido_valor, entregador_id, area_id, area_nome, numero_turno, origem, ifood, pdv_comandas(numero)";
// Entrega feita pelo entregador do iFood: não é corrida da casa.
const entregaDoIfood = (r: Record<string, unknown>) => (r.ifood as { entregaPor?: string } | null | undefined)?.entregaPor === "ifood";

type Row = Record<string, unknown> & { comanda_id: string | null; pdv_comandas: { numero: number } | { numero: number }[] | null };

async function montarCom(admin: Db, rows: Row[]): Promise<EntregaBoy[]> {
  const ids = [...new Set(rows.map((r) => r.comanda_id).filter(Boolean))] as string[];
  const soma = new Map<string, number>();
  if (ids.length) {
    const { data: itens } = await admin.from("pdv_comanda_itens").select("comanda_id, qtd, preco_unit").in("comanda_id", ids);
    for (const it of (itens as { comanda_id: string; qtd: number; preco_unit: number | null }[]) ?? []) {
      soma.set(it.comanda_id, (soma.get(it.comanda_id) ?? 0) + Number(it.qtd) * Number(it.preco_unit || 0));
    }
  }
  const formasCad = await formasParaTipo();
  const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  return rows.map((r) => {
    const c = Array.isArray(r.pdv_comandas) ? r.pdv_comandas[0] : r.pdv_comandas;
    const sub = soma.get(r.comanda_id ?? "") ?? 0;
    const g = (k: string) => r[k];
    // Cupom com código (Juntos): o cliente já passou o código no app, o boy
    // cobra só o resto. Cupom cobrindo tudo: nada a cobrar.
    const totalPed = r2(sub + Number(g("taxa_entrega") ?? 0) - Number(g("desconto") ?? 0));
    const partes = lerPartes(g("pagamentos"));
    // iFood: o que o cliente pagou pelo app do iFood ninguém cobra na porta
    // (vale como o cupom: tudo pago = nada a cobrar; pago em parte = cobra o resto).
    const doIfood = g("origem") === "ifood";
    const vale = (doIfood ? partes?.find((x) => x.forma === FORMA_IFOOD) : null) ?? parteDoVale(partes, formasCad);
    const tudoNoCupom = !partes && (doIfood ? g("forma_pagamento") === FORMA_IFOOD : !!codigoDaForma(g("forma_pagamento") as string | null, formasCad));
    const resto = partes && vale ? partes.filter((x) => x !== vale) : partes;
    const cobrar = g("pago") || tudoNoCupom ? 0 : vale ? r2(Math.max(0, totalPed - vale.valor)) : totalPed;
    return {
      cobrar,
      cobrar_como: resto && resto.length >= 2 ? textoPartes(resto) : vale && resto?.length === 1 ? resto[0].forma : null,
      cupom: vale ? `${vale.forma} ${brl(vale.valor)}` : tudoNoCupom ? `${g("forma_pagamento")} ${brl(totalPed)}` : null,
      id: g("id") as string,
      numero: (r.numero_turno as number | null) ?? c?.numero ?? null,
      nome: g("nome") as string,
      telefone: (g("telefone") as string) ?? null,
      endereco: [g("logradouro"), g("numero")].filter(Boolean).join(", ") + [g("complemento"), g("bairro"), g("cidade")].filter(Boolean).map((x) => ` · ${x}`).join(""),
      referencia: (g("referencia") as string) ?? null,
      lat: g("lat") != null ? Number(g("lat")) : null,
      lng: g("lng") != null ? Number(g("lng")) : null,
      status: g("status") as string,
      forma_pagamento: (g("forma_pagamento") as string) ?? null,
      troco_para: g("troco_para") != null ? Number(g("troco_para")) : null,
      pago: !!g("pago"),
      total: r2(sub + Number(g("taxa_entrega") ?? 0) - Number(g("desconto") ?? 0)),
      taxa_entrega: Number(g("taxa_entrega") ?? 0),
      taxa_motoboy: g("taxa_motoboy") != null ? Number(g("taxa_motoboy")) : null,
      previsao_em: (g("previsao_em") as string) ?? null,
      agendado_para: (g("agendado_para") as string) ?? null,
      saiu_em: (g("saiu_em") as string) ?? null,
      entregue_em: (g("entregue_em") as string) ?? null,
      observacao: (g("observacao") as string) ?? null,
      recebido_forma: (g("recebido_forma") as string) ?? null,
      recebido_valor: g("recebido_valor") != null ? Number(g("recebido_valor")) : null,
      entregador_id: (g("entregador_id") as string) ?? null,
      area_nome: (g("area_nome") as string) ?? null,
      codigo_ifood: pedeCodigoEntrega({ origem: g("origem"), ifood: g("ifood") }),
      codigo_ifood_tentou: tentouCodigoEntrega({ origem: g("origem"), ifood: g("ifood") }),
    };
  });
}

// Fila do boy: as dele (a caminho ou esperando sair), as prontas sem ninguém
// (pra "pegar") e as que ele já entregou hoje.
export async function minhasEntregas(token: string) {
  const b = await boyDoToken(token);
  if (!b) return null;
  const admin = adminDaEmpresa(b.empresa_id);
  const montar = (rows: Row[]) => montarCom(admin, rows);
  const hoje = hojeSP();
  const [{ data: minhas }, { data: livres }, { data: feitas }] = await Promise.all([
    admin.from("delivery_pedidos").select(CAMPOS).eq("tipo", "entrega").eq("entregador_id", b.id).in("status", ["aceito", "em_preparo", "pronto", "saiu"]).order("saiu_em", { ascending: true, nullsFirst: false }).order("previsao_em"),
    admin.from("delivery_pedidos").select(CAMPOS).eq("tipo", "entrega").is("entregador_id", null).in("status", ["pronto", "em_preparo"]).order("previsao_em"),
    admin.from("delivery_pedidos").select(CAMPOS).eq("tipo", "entrega").eq("entregador_id", b.id).eq("status", "entregue").gte("entregue_em", inicioDiaSP(hoje)).order("entregue_em", { ascending: false }),
  ]);
  return {
    boy: paraTela(b),
    minhas: await montar((minhas as Row[]) ?? []),
    disponiveis: await montar(((livres as Row[]) ?? []).filter((r) => !entregaDoIfood(r))),
    entreguesHoje: await montar((feitas as Row[]) ?? []),
  };
}

// "Peguei essa": vincula um pedido ao boy. ref = id do pedido (QR do cupom,
// "ENTREGA:<id>") ou o nº da comanda digitado.
export async function pegarEntrega(token: string, ref: string) {
  const b = await boyDoToken(token);
  if (!b) return { ok: false as const, mensagem: "Link inválido." };
  const admin = adminDaEmpresa(b.empresa_id);
  const txt = (ref || "").trim();
  const uuid = txt.match(/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/i)?.[1] ?? null;
  let pedidoId: string | null = null;
  if (uuid) {
    const { data } = await admin.from("delivery_pedidos").select("id").or(`id.eq.${uuid},comanda_id.eq.${uuid}`).limit(1).maybeSingle();
    pedidoId = (data as { id: string } | null)?.id ?? null;
  } else if (/^\d{1,6}$/.test(txt)) {
    // Nº do delivery (por turno): o pedido mais recente com esse nº ainda em andamento.
    const { data: dt } = await admin.from("delivery_pedidos").select("id").eq("numero_turno", Number(txt)).in("status", ["aceito", "em_preparo", "pronto"]).order("criado_em", { ascending: false }).limit(1).maybeSingle();
    pedidoId = (dt as { id: string } | null)?.id ?? null;
  }
  if (!pedidoId && /^\d{1,6}$/.test(txt)) {
    const { data: com } = await admin.from("pdv_comandas").select("id").eq("numero", Number(txt)).eq("status", "aberta").order("aberta_em", { ascending: false }).limit(1).maybeSingle();
    if (com) {
      const { data } = await admin.from("delivery_pedidos").select("id").eq("comanda_id", (com as { id: string }).id).limit(1).maybeSingle();
      pedidoId = (data as { id: string } | null)?.id ?? null;
    }
  }
  if (!pedidoId) return { ok: false as const, mensagem: "Não achei esse pedido." };
  const { data: p } = await admin.from("delivery_pedidos").select("id, tipo, status, entregador_id").eq("id", pedidoId).single();
  const ped = p as { id: string; tipo: string; status: string; entregador_id: string | null } | null;
  if (!ped) return { ok: false as const, mensagem: "Não achei esse pedido." };
  if (ped.tipo !== "entrega") return { ok: false as const, mensagem: "Esse pedido é de retirada." };
  if (["entregue", "cancelado"].includes(ped.status)) return { ok: false as const, mensagem: "Esse pedido já foi finalizado." };
  if (ped.entregador_id && ped.entregador_id !== b.id) {
    const { data: outro } = await admin.from("entregadores").select("nome").eq("id", ped.entregador_id).maybeSingle();
    return { ok: false as const, mensagem: `Esse pedido já está com ${(outro as { nome: string } | null)?.nome ?? "outro entregador"}.` };
  }
  const { error } = await admin.from("delivery_pedidos").update({ entregador_id: b.id }).eq("id", ped.id);
  if (error) return { ok: false as const, mensagem: "Não consegui pegar esse pedido. Confira a internet e tente de novo." };
  return { ok: true as const, id: ped.id };
}

// "Saí com essas": vira "saiu" e fixa quanto o boy ganha em cada uma
// (taxa da área, senão o valor por tele do boy).
export async function sairComEntregas(token: string, ids: string[]) {
  const b = await boyDoToken(token);
  if (!b) return { ok: false as const, mensagem: "Link inválido." };
  const admin = adminDaEmpresa(b.empresa_id);
  const lista = (ids ?? []).filter((x) => /^[0-9a-f-]{36}$/i.test(x));
  if (!lista.length) return { ok: false as const, mensagem: "Marque pelo menos uma entrega." };
  const { data: peds, error: erroLer } = await admin.from("delivery_pedidos").select("id, status, entregador_id, area_id, taxa_motoboy, ifood").in("id", lista);
  if (erroLer) return { ok: false as const, mensagem: "Não consegui marcar a saída. Confira a internet e tente de novo." };
  const agora = new Date().toISOString();
  let n = 0;
  let falhou = 0;
  for (const p of (peds as { id: string; status: string; entregador_id: string | null; area_id: string | null; taxa_motoboy: number | null; ifood: unknown }[]) ?? []) {
    if (p.entregador_id && p.entregador_id !== b.id) continue;
    if (!["aceito", "em_preparo", "pronto"].includes(p.status)) continue;
    if (entregaDoIfood(p)) continue; // quem leva é o entregador do iFood
    let taxaBoy = p.taxa_motoboy != null ? Number(p.taxa_motoboy) : null;
    if (taxaBoy == null && p.area_id) {
      const { data: a } = await admin.from("delivery_areas").select("taxa_motoboy").eq("id", p.area_id).maybeSingle();
      const t = (a as { taxa_motoboy: number | null } | null)?.taxa_motoboy;
      if (t != null) taxaBoy = Number(t);
    }
    if (taxaBoy == null) taxaBoy = b.valor_tele ?? 0;
    const { error } = await admin.from("delivery_pedidos").update({ entregador_id: b.id, status: "saiu", saiu_em: agora, taxa_motoboy: taxaBoy }).eq("id", p.id);
    if (error) { falhou++; continue; } // não avisa o cliente de uma saída que não ficou gravada
    await avisarPedido(p.id, "saiu");
    await avisarIfoodDepois(p.id); // pedido do iFood com entrega da casa: "saiu pra entrega"
    n++;
  }
  if (falhou) return { ok: false as const, mensagem: `${falhou} entrega${falhou > 1 ? "s não ficaram marcadas" : " não ficou marcada"} como saiu. Marque de novo.` };
  return { ok: true as const, n };
}

/**
 * O que o boy informou do código de entrega do iFood: o código que o cliente
 * falou, ou por que está entregando sem ele (o cliente não tinha / o iFood não
 * respondeu).
 */
export type CodigoNaPorta = { codigo?: string; semCodigo?: "cliente" | "ifood" };

// "Entreguei": fecha o pedido com o que foi recebido na porta. Não marca
// pago (migration 0262): o pedido fica "com o motoboy" até o caixa conferir
// o dinheiro e as maquininhas e fechar o caixa dele.
//
// Pedido do iFood com entrega da casa: antes de fechar, o código de entrega
// que o cliente fala é conferido com o iFood (`ifood.codigo`). Código errado
// não fecha. Pra não deixar o boy preso na porta, `ifood.semCodigo` entrega
// mesmo assim e deixa marcado pra loja ver. Os outros pedidos não mudam.
export async function marcarEntregue(token: string, id: string, recebido: { forma: string; valor: number }, ifood?: CodigoNaPorta): Promise<{ ok: true } | { ok: false; mensagem: string; motivo?: "errado" | "ifood" }> {
  const b = await boyDoToken(token);
  if (!b) return { ok: false as const, mensagem: "Link inválido." };
  const admin = adminDaEmpresa(b.empresa_id);
  const { data: p } = await admin.from("delivery_pedidos").select("id, status, entregador_id, comanda_id, pago, pagamentos, pagamento_codigo, origem, ifood, ifood_pedido_id, recebido_forma").eq("id", id).maybeSingle();
  const ped = p as { id: string; status: string; entregador_id: string | null; comanda_id: string | null; pago: boolean; pagamentos: unknown; pagamento_codigo: string | null; origem: string | null; ifood: Record<string, unknown> | null; ifood_pedido_id: string | null; recebido_forma: string | null } | null;
  if (!ped || ped.entregador_id !== b.id) return { ok: false as const, mensagem: "Esse pedido não está com você." };
  const forma =["Dinheiro", "Cartão", "Pix", "Já pago"].includes(recebido.forma) ? recebido.forma : "Já pago";
  const valor = forma === "Já pago" ? 0 : Math.max(0, r2(Number(recebido.valor) || 0));
  if (ped.status === "entregue") {
    // iFood: com o código conferido o próprio iFood conclui o pedido em
    // segundos, e o aviso dele pode fechar o pedido aqui antes deste toque (ou
    // de um toque repetido). O que o boy recebeu na porta não se perde.
    if (ped.origem === "ifood" && !ped.recebido_forma) await admin.from("delivery_pedidos").update({ recebido_forma: forma, recebido_valor: valor }).eq("id", ped.id).is("recebido_forma", null);
    return { ok: true as const };
  }
  // DEL-09: com a tela velha o boy "entregava" pedido cancelado (e o cashback creditava).
  if (ped.status === "cancelado") return { ok: false as const, mensagem: "Este pedido foi cancelado pelo restaurante. Não entregue: ligue pra loja." };
  if (pedeCodigoEntrega(ped)) {
    const alvo = { id: ped.id, ifood_pedido_id: ped.ifood_pedido_id, ifood: ped.ifood, empresa_id: b.empresa_id };
    // Sem `ifood`: tela aberta numa versão de antes do campo do código. Não
    // trava a entrega; fica anotado que foi sem código.
    const sem = !ifood ? ("app" as const) : ifood.semCodigo === "ifood" || ifood.semCodigo === "cliente" ? ifood.semCodigo : null;
    // Sem código só depois de tentar (um código que não conferiu, ou o iFood
    // sem responder): a tela só mostra o botão aí, e o servidor confere de novo.
    if (sem && sem !== "app" && !tentouCodigoEntrega(ped)) return { ok: false as const, mensagem: "Digite primeiro o código que o cliente falou. Entregar sem o código só libera depois de uma tentativa.", motivo: "errado" };
    if (sem) await anotarEntregaSemCodigo(admin as DbSolto, alvo, sem);
    else {
      const r = await conferirCodigoEntrega(admin as DbSolto, alvo, ifood?.codigo ?? "", "entregador");
      if (!r.ok) return { ok: false as const, mensagem: r.mensagem, motivo: r.motivo };
    }
  }
  const agora = new Date().toISOString();
  const { data: entregou, error: erroEntrega } = await admin.from("delivery_pedidos").update({
    status: "entregue", entregue_em: agora, saiu_em: ped.status === "saiu" ? undefined : agora,
    recebido_forma: forma, recebido_valor: valor,
    // Pagamento combinado em partes ou com cupom de código: a forma do pedido
    // fica como está (o que ele recebeu já está em recebido_forma) — trocar
    // aqui desencontrava as partes na hora de receber no caixa.
    ...(forma !== "Já pago" && !ped.pago && !lerPartes(ped.pagamentos) && !ped.pagamento_codigo ? { forma_pagamento: forma } : {}),
  }).eq("id", ped.id).neq("status", "cancelado").select("id"); // cancelado no meio-tempo não vira entregue
  if (erroEntrega) return { ok: false as const, mensagem: "A entrega não ficou marcada. Confira a internet e tente de novo." };
  if (!entregou || entregou.length === 0) return { ok: false as const, mensagem: "Este pedido foi cancelado pelo restaurante. Não entregue: ligue pra loja." };
  if (ped.comanda_id) await admin.from("pdv_comandas").update({ status: "fechada", fechada_em: agora }).eq("id", ped.comanda_id);
  await avisarPedido(ped.id, "entregue");
  return { ok: true as const };
}

// Posição do GPS (a cada ~4 s andando; parado, o celular não manda).
export async function registrarPosicao(token: string, lat: number, lng: number, precisao: number | null) {
  const b = await boyDoToken(token);
  if (!b) return { ok: false as const };
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return { ok: false as const };
  const admin = adminDaEmpresa(b.empresa_id);
  const em = new Date().toISOString();
  await Promise.all([
    admin.from("entregadores").update({ ultima_lat: lat, ultima_lng: lng, ultima_pos_em: em }).eq("id", b.id),
    admin.from("entregador_posicoes").insert({ entregador_id: b.id, lat, lng, precisao: precisao != null && Number.isFinite(precisao) ? Math.round(precisao) : null }),
  ]);
  return { ok: true as const };
}

// Meus ganhos no mês: entregas, o que ganhou por tele, o que recebeu na porta
// por forma e os acertos já pagos.
export async function meusGanhos(token: string, ano: number, mes: number) {
  const b = await boyDoToken(token);
  if (!b) return null;
  const admin = adminDaEmpresa(b.empresa_id);
  const ini = `${ano}-${String(mes).padStart(2, "0")}-01`;
  const fim = new Date(Date.UTC(ano, mes, 0)).toISOString().slice(0, 10);
  const [{ data: peds }, { data: acertos }] = await Promise.all([
    admin.from("delivery_pedidos").select("id, taxa_motoboy, taxa_entrega, area_id, saiu_em, recebido_forma, recebido_valor, entregue_em").eq("entregador_id", b.id).eq("status", "entregue").gte("entregue_em", inicioDiaSP(ini)).lte("entregue_em", fimDiaSP(fim)),
    admin.from("entregador_acertos").select("data, fixo, teles_qtd, teles_valor, total, obs").eq("entregador_id", b.id).gte("data", ini).lte("data", fim).order("data", { ascending: false }),
  ]);
  const rows = (peds as (PedGanho & { recebido_forma: string | null; recebido_valor: number | null })[]) ?? [];
  const ganho = await ganhoPorEntrega(admin, b.id, rows);
  const porForma = { Dinheiro: 0, Cartão: 0, Pix: 0 } as Record<string, number>;
  let teles = 0;
  for (const r of rows) {
    teles += ganho.get(r.id) ?? 0;
    if (r.recebido_forma && r.recebido_forma in porForma) porForma[r.recebido_forma] += Number(r.recebido_valor ?? 0);
  }
  const ac = (acertos as { data: string; fixo: number; teles_qtd: number; teles_valor: number; total: number; obs: string | null }[]) ?? [];
  return {
    entregas: rows.length,
    teles: r2(teles),
    fixos: r2(ac.reduce((s, a) => s + Number(a.fixo), 0)),
    // Acréscimo combinado no acerto = o que o total tem além de fixo + teles.
    acrescimos: r2(ac.reduce((s, a) => s + Math.max(0, Number(a.total) - Number(a.fixo) - Number(a.teles_valor)), 0)),
    porForma,
    acertos: ac.map((a) => ({ ...a, fixo: Number(a.fixo), teles_valor: Number(a.teles_valor), total: Number(a.total) })),
  };
}

export async function historicoEntregas(token: string, data: string) {
  const b = await boyDoToken(token);
  if (!b || !/^\d{4}-\d{2}-\d{2}$/.test(data)) return null;
  const admin = adminDaEmpresa(b.empresa_id);
  const montar = (rows: Row[]) => montarCom(admin, rows);
  const { data: rows } = await admin
    .from("delivery_pedidos").select(CAMPOS)
    .eq("entregador_id", b.id)
    .or(`and(entregue_em.gte.${inicioDiaSP(data)},entregue_em.lte.${fimDiaSP(data)}),and(saiu_em.gte.${inicioDiaSP(data)},saiu_em.lte.${fimDiaSP(data)})`)
    .order("entregue_em", { ascending: false });
  const lista = await montar((rows as Row[]) ?? []);
  const ganho = await ganhoPorEntrega(admin, b.id, ((rows ?? []) as unknown as PedGanho[]).filter((p) => p.entregue_em));
  return lista.map((p) => (ganho.has(p.id) ? { ...p, taxa_motoboy: ganho.get(p.id)! } : p));
}
