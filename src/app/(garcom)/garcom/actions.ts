"use server";

import { revalidatePath } from "next/cache";
import { sessaoGarcom } from "@/lib/garcom-auth";
import { resolverLinhas, enfileirarCozinha, reimprimirNaCozinha, type LinhaPedido } from "@/lib/delivery-core";
import { moverComanda } from "@/lib/comanda-mesa";
import { explicarErro } from "@/lib/erro-amigavel";

// Lança um pedido com PIZZA/COMBO/itens (Fase C): as linhas chegam como ids e
// os preços/descrições são resolvidos no servidor (mesmo motor do delivery).
export async function lancarPedidoGarcomLinhas(
  mesa: string,
  itens: LinhaPedido[],
  observacao?: string,
  comandaId?: string,
  // Chave de idempotência gerada no celular: se a resposta se perder (Wi-Fi do
  // salão) e o garçom tentar de novo, o mesmo pedido NÃO é lançado duas vezes.
  lancamentoIdCliente?: string,
) {
  const sessao = await sessaoGarcom();
  if (!sessao) return { ok: false as const, mensagem: "Sem acesso. Abra o app de novo." };
  const supabase = sessao.db;
  if (!mesa || !Array.isArray(itens) || itens.length === 0) return { ok: false as const, mensagem: "Carrinho vazio." };

  const idCli = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(lancamentoIdCliente || "") ? lancamentoIdCliente! : null;
  if (idCli) {
    const { data: ja, error } = await supabase.from("pdv_comanda_itens").select("comanda_id").eq("lancamento_id", idCli).limit(1).maybeSingle();
    // Sem saber se a primeira tentativa gravou, lançar de novo podia duplicar.
    if (error) return { ok: false as const, mensagem: "Não consegui conferir o pedido. Confira a internet e tente de novo." };
    if (ja?.comanda_id) {
      const { data: com } = await supabase.from("pdv_comandas").select("numero").eq("id", ja.comanda_id as string).single();
      return { ok: true as const, comandaId: ja.comanda_id as string, numero: com?.numero as number | undefined, jaLancado: true as const };
    }
  }

  const linhas = await resolverLinhas(supabase, itens);
  if (linhas.length === 0) return { ok: false as const, mensagem: "Não consegui montar os itens." };
  // Item que saiu do cardápio depois de entrar no pedido: antes sumia sem aviso.
  if (linhas.length < itens.length) return { ok: false as const, mensagem: "Um item deste pedido saiu do cardápio. Tire do pedido e escolha de novo." };

  const uid = sessao.uid;

  let cid = comandaId;
  let numero: number | undefined;
  if (!cid) {
    const { data: com } = await supabase
      .from("pdv_comandas")
      .insert({ mesa, peso: 0, tara: 0, valor_buffet: 0, livre: false })
      .select("id, numero")
      .single();
    cid = com?.id as string | undefined;
    numero = com?.numero as number | undefined;
  } else {
    const { data: com } = await supabase.from("pdv_comandas").select("numero, status").eq("id", cid).maybeSingle();
    if (!com) return { ok: false as const, mensagem: "Comanda não encontrada." };
    if (com.status !== "aberta") return { ok: false as const, mensagem: "Essa comanda já foi fechada no caixa. Abra uma nova." };
    numero = com.numero as number | undefined;
  }
  if (!cid) return { ok: false as const, mensagem: "Não foi possível criar a comanda." };

  const obs = (observacao || "").trim();
  const lancamentoId = idCli ?? crypto.randomUUID();
  const rows = linhas.map((l, idx) => ({
    comanda_id: cid,
    item_id: l.itemId,
    descricao: l.descricao + (idx === 0 && obs ? `\nObs: ${obs}` : ""),
    qtd: l.qtd,
    preco_unit: l.preco,
    criado_por: uid,
    criado_colab_id: sessao.colabId,
    lancamento_id: lancamentoId,
  }));
  const { error: errIns } = await supabase.from("pdv_comanda_itens").insert(rows);
  if (errIns) return { ok: false as const, mensagem: "Não consegui gravar o pedido. Tente de novo." };

  const itemIds = linhas.map((l) => l.itemId).filter(Boolean) as string[];
  const vias = await enfileirarCozinha(supabase, lancamentoId, itemIds, linhas.some((l) => l.itemId === null));

  revalidatePath("/garcom");
  revalidatePath("/salao");
  return { ok: true as const, comandaId: cid, numero, semPapel: vias < 0 };
}

// A tentativa que ficou sem resposta (a internet caiu no "Lançar") chegou a ser
// gravada? O app pergunta antes de mandar um pedido que MUDOU depois da tentativa.
export async function pedidoJaGravado(lancamentoId: string) {
  const sessao = await sessaoGarcom();
  if (!sessao) return { ok: false as const, mensagem: "Sem acesso. Abra o app de novo." };
  if (!/^[0-9a-f-]{36}$/i.test(lancamentoId || "")) return { ok: true as const, gravado: false as const };
  const { data, error } = await sessao.db.from("pdv_comanda_itens").select("comanda_id").eq("lancamento_id", lancamentoId).limit(1).maybeSingle();
  if (error) return { ok: false as const, mensagem: "Não consegui conferir o pedido. Confira a internet e tente de novo." };
  return data?.comanda_id ? { ok: true as const, gravado: true as const, comandaId: data.comanda_id as string } : { ok: true as const, gravado: false as const };
}

// "Últimos pedidos": os lançamentos mais recentes, com quem lançou.
export async function ultimosPedidosGarcom() {
  const sessao = await sessaoGarcom();
  if (!sessao) return { ok: false as const, mensagem: "Sem acesso. Abra o app de novo." };
  const supabase = sessao.db;
  const { data, error } = await supabase
    .from("pdv_comanda_itens")
    .select("descricao, qtd, preco_unit, criado_em, lancamento_id, criado_por, criado_colab_id, comanda_id")
    .order("criado_em", { ascending: false })
    .limit(150);
  if (error) return { ok: false as const, mensagem: "Não deu para carregar. Confira a internet e tente de novo." };
  const itens = (data ?? []) as { descricao: string; qtd: number; preco_unit: number; criado_em: string; lancamento_id: string | null; criado_por: string | null; criado_colab_id: string | null; comanda_id: string }[];
  const unicos = (l: (string | null)[]) => [...new Set(l.filter((x): x is string => !!x))];
  const [{ data: coms }, { data: profs }, { data: colabs }] = await Promise.all([
    supabase.from("pdv_comandas").select("id, numero, mesa").in("id", unicos(itens.map((i) => i.comanda_id))),
    supabase.from("profiles").select("id, nome").in("id", unicos(itens.map((i) => i.criado_por))),
    supabase.from("colaboradores").select("id, nome").in("id", unicos(itens.map((i) => i.criado_colab_id))),
  ]);
  const comanda = new Map((coms ?? []).map((c) => [c.id as string, c as { numero: number; mesa: string | null }]));
  const nome = new Map([...(profs ?? []), ...(colabs ?? [])].map((p) => [p.id as string, p.nome as string]));
  type Pedido = { chave: string; mesa: string; numero: number; quando: string; quem: string; total: number; itens: { desc: string; qtd: number; preco: number }[] };
  const pedidos = new Map<string, Pedido>();
  for (const i of itens) {
    const chave = i.lancamento_id || `${i.comanda_id}|${i.criado_em}`;
    const c = comanda.get(i.comanda_id);
    const p = pedidos.get(chave) ?? {
      chave,
      mesa: c?.mesa || "Balcão",
      numero: c?.numero ?? 0,
      quando: new Date(i.criado_em).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }),
      quem: nome.get(i.criado_por ?? i.criado_colab_id ?? "") ?? "",
      total: 0,
      itens: [],
    };
    p.itens.push({ desc: i.descricao, qtd: Number(i.qtd), preco: Number(i.preco_unit) });
    p.total += Number(i.qtd) * Number(i.preco_unit);
    pedidos.set(chave, p);
  }
  return { ok: true as const, pedidos: [...pedidos.values()].slice(0, 40) };
}

// Lança um pedido do garçom numa comanda da mesa (cria a comanda se não vier
// uma). Adiciona todos os itens do carrinho de uma vez. Impressão na cozinha
// fica para outra etapa.
// Itens simples (sem pizza/combo). O preço que vem do navegador é IGNORADO:
// é resolvido no servidor pelo mesmo motor (com promoção), como nos outros fluxos.
export async function lancarPedidoGarcom(
  mesa: string,
  itens: { itemId: string; nome: string; preco: number; qtd: number; obs?: string }[],
  observacao?: string,
  comandaId?: string,
) {
  const linhas: LinhaPedido[] = itens
    .filter((i) => i.qtd > 0 && i.itemId)
    .map((i) => ({ kind: "item" as const, itemId: i.itemId, qtd: i.qtd, obs: (i.obs || "").trim().slice(0, 200) || undefined }));
  if (!mesa || linhas.length === 0) return { ok: false as const, mensagem: "Carrinho vazio." };
  return lancarPedidoGarcomLinhas(mesa, linhas, observacao, comandaId);
}

// Acha uma comanda pelo código lido (QR do cupom = URL com o id, ou o número
// digitado/lido do cartão). Devolve a mesa para abrir o cardápio.
export async function acharComanda(codigo: string) {
  const sessao = await sessaoGarcom();
  if (!sessao) return { ok: false as const };
  const supabase = sessao.db;
  const v = (codigo || "").trim();
  if (!v) return { ok: false as const };
  const uuid = v.match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i)?.[0];

  let com: { id: string; mesa: string | null } | null = null;
  if (uuid) {
    com = (await supabase.from("pdv_comandas").select("id, mesa").eq("id", uuid).maybeSingle()).data;
  } else {
    // 1) pelo código do cartão físico (comanda aberta)
    com = (
      await supabase
        .from("pdv_comandas")
        .select("id, mesa")
        .eq("cartao", v)
        .eq("status", "aberta")
        .order("aberta_em", { ascending: false })
        .limit(1)
        .maybeSingle()
    ).data;
    // 2) pelo número interno da comanda
    if (!com) {
      const num = Number(v.replace(/\D/g, ""));
      if (num > 0) {
        com = (
          await supabase
            .from("pdv_comandas")
            .select("id, mesa")
            .eq("numero", num)
            .eq("status", "aberta")
            .order("aberta_em", { ascending: false })
            .limit(1)
            .maybeSingle()
        ).data;
      }
    }
  }
  if (!com) return { ok: false as const };
  return { ok: true as const, comandaId: com.id, mesa: com.mesa || "Balcão" };
}

// Abre uma nova comanda numa mesa. Se veio de um cartão lido, guarda o código
// para achar da próxima vez. Não guarda QR/URL (id de comanda) como cartão.
export async function abrirComanda(mesa: string, cartao?: string) {
  const sessao = await sessaoGarcom();
  if (!sessao) return { ok: false as const, mensagem: "Sem acesso. Abra o app de novo." };
  const supabase = sessao.db;
  const m = (mesa || "").trim();
  if (!m) return { ok: false as const, mensagem: "Escolha a mesa." };
  const raw = (cartao || "").trim();
  const ehUrlOuUuid = /https?:\/\//i.test(raw) || /[0-9a-f]{8}-[0-9a-f]{4}-/i.test(raw);
  const card = raw && !ehUrlOuUuid ? raw : null;
  // Cartão numerado da recepção (1 a 200, migration 0239): o número digitado
  // É o número da comanda. A numeração automática começa no 500 e pula os
  // abertos, então não briga com cartão.
  const numeroCartao = card && /^\d{1,4}$/.test(card) && Number(card) > 0 ? Number(card) : null;
  if (numeroCartao) {
    const { data: ja } = await supabase
      .from("pdv_comandas")
      .select("mesa")
      .eq("numero", numeroCartao)
      .eq("status", "aberta")
      .limit(1)
      .maybeSingle();
    if (ja) return { ok: false as const, mensagem: `A comanda ${numeroCartao} já está aberta${ja.mesa ? ` (${ja.mesa})` : ""}.` };
  }
  const { data: com, error } = await supabase
    .from("pdv_comandas")
    .insert({ mesa: m, peso: 0, tara: 0, valor_buffet: 0, livre: false, cartao: card, ...(numeroCartao ? { numero: numeroCartao } : {}) })
    .select("id, numero")
    .single();
  if (error || !com) return { ok: false as const, mensagem: explicarErro(error, "Não foi possível abrir a comanda.") };
  revalidatePath("/garcom");
  revalidatePath("/salao");
  return { ok: true as const, comandaId: com.id as string, mesa: m, numero: com.numero as number };
}

// Move uma comanda aberta para outra mesa.
export async function transferirComanda(comandaId: string, novaMesa: string) {
  const sessao = await sessaoGarcom();
  if (!sessao) return { ok: false as const, mensagem: "Sem acesso. Abra o app de novo." };
  const r = await moverComanda(sessao.db, comandaId, novaMesa);
  revalidatePath("/garcom");
  revalidatePath("/salao");
  return r;
}

// Observação da mesa (05/12/2026): "vegetariana", "alergia a camarão"... O garçom
// escreve aqui e ela aparece no mapa da TV da saída do rodízio (/tv/saida). Mora
// na comanda: troca de mesa junto com ela e some quando a comanda é quitada.
// tipo "atencao" = reclamação do cliente ("pouca pizza", "não veio a pizza
// tal"): fica em vermelho na TV até alguém tirar.
export async function salvarObsMesa(comandaId: string, texto: string, tipo: "obs" | "atencao" = "obs") {
  const sessao = await sessaoGarcom();
  if (!sessao) return { ok: false as const, mensagem: "Sem acesso. Abra o app de novo." };
  const cid = (comandaId || "").trim();
  if (!cid) return { ok: false as const, mensagem: "Escolha a comanda." };
  const obs = (texto || "").replace(/\s+/g, " ").trim().slice(0, tipo === "atencao" ? 90 : 60);
  const { data: mov, error } = await sessao.db
    .from("pdv_comandas")
    .update(tipo === "atencao"
      ? { atencao_mesa: obs || null, atencao_mesa_em: obs ? new Date().toISOString() : null }
      : { obs_mesa: obs || null })
    .eq("id", cid)
    .eq("status", "aberta")
    .select("id");
  if (error) return { ok: false as const, mensagem: explicarErro(error) };
  if (!mov || mov.length === 0) return { ok: false as const, mensagem: "Essa comanda já foi fechada." };
  revalidatePath("/garcom");
  return { ok: true as const, obs: obs || null };
}

// "Reimprimir na cozinha" na Conta: manda de novo um pedido já lançado (a
// impressora estava desligada, a via se perdeu...).
export async function reimprimirPedidoGarcom(comandaId: string, lancamentoId: string | null) {
  const sessao = await sessaoGarcom();
  if (!sessao) return { ok: false as const, mensagem: "Sem acesso. Abra o app de novo." };
  return reimprimirNaCozinha(sessao.db, comandaId, lancamentoId);
}
