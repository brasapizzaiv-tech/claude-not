import { createAdminClient } from "@/lib/supabase/admin";
import { registrarErro } from "@/lib/saude";
import { PIX_PRAZO_MIN } from "@/lib/delivery-pix-prazo";
import { lerPartes } from "@/lib/pagamento-dividido";
import { limparBotao } from "@/lib/wpp-botao";

// WhatsApp oficial (Meta Cloud API). Fica "dormindo" até as variáveis existirem
// na Vercel: WHATSAPP_TOKEN (token permanente do usuário do sistema),
// WHATSAPP_PHONE_ID (ID do número), WHATSAPP_VERIFY_TOKEN (senha do webhook),
// WHATSAPP_APP_SECRET (opcional, valida a assinatura do webhook).
// Nada de segredo é logado nem devolvido pra tela.

const TOKEN = process.env.WHATSAPP_TOKEN || "";
const PHONE_ID = process.env.WHATSAPP_PHONE_ID || "";
const WABA_ENV = (process.env.WHATSAPP_WABA_ID || "1173523463104133").trim();
export const API = "https://graph.facebook.com/v21.0";
const SITE = "https://www.brasarestaurante.com.br";

export function whatsappConfigurado() {
  return !!(TOKEN && PHONE_ID);
}

// Número em uso: o conectado pelo botão "Conectar WhatsApp" (whatsapp_conta,
// migration 0268, coexistência com o app do celular); sem ele, as variáveis da
// Vercel. Token da linha vazio = usa o WHATSAPP_TOKEN (usuário do sistema).
// Cache curto pra não ler o banco a cada mensagem de uma campanha.
type Cred = { token: string; phoneId: string; waba: string };
let cacheCred: { em: number; c: Cred | null } | null = null;
export function esquecerCredWpp() { cacheCred = null; }
async function cred(): Promise<Cred | null> {
  if (cacheCred && Date.now() - cacheCred.em < 60_000) return cacheCred.c;
  let c: Cred | null = null;
  try {
    const { data } = await createAdminClient().from("whatsapp_conta").select("token, phone_id, waba_id").order("conectado_em", { ascending: false }).limit(1).maybeSingle();
    const r = data as { token: string | null; phone_id: string; waba_id: string } | null;
    if (r?.phone_id && (r.token || TOKEN)) c = { token: r.token || TOKEN, phoneId: r.phone_id, waba: r.waba_id };
  } catch { /* sem a tabela: segue com a Vercel */ }
  if (!c && TOKEN && PHONE_ID) c = { token: TOKEN, phoneId: PHONE_ID, waba: WABA_ENV };
  cacheCred = { em: Date.now(), c };
  return c;
}

// 55 + DDD + número. Celular brasileiro tem 9 dígitos depois do DDD; se vier
// com 8 (cadastro antigo), põe o 9 na frente.
export function telefoneWa(t: string | null | undefined): string | null {
  let d = String(t ?? "").replace(/\D/g, "");
  if (d.startsWith("55") && d.length >= 12) d = d.slice(2);
  if (d.length === 10) d = d.slice(0, 2) + "9" + d.slice(2);
  if (d.length !== 11) return null;
  return "55" + d;
}

type Resultado = { ok: true; waId: string } | { ok: false; erro: string };

// Envia um modelo aprovado (categoria Utilidade) com as variáveis do corpo.
export async function enviarTemplate(telefone: string, template: string, params: string[], pedidoId?: string | null, idioma = "pt_BR"): Promise<Resultado> {
  const admin = createAdminClient();
  const to = telefoneWa(telefone);
  if (!to) return { ok: false, erro: "telefone inválido" };
  const c = await cred();
  if (!c) return { ok: false, erro: "WhatsApp não configurado" };
  const corpo = {
    messaging_product: "whatsapp",
    to,
    type: "template",
    template: {
      name: template,
      language: { code: idioma },
      components: params.length ? [{ type: "body", parameters: params.map((p) => ({ type: "text", text: String(p).slice(0, 1000) })) }] : [],
    },
  };
  try {
    const r = await fetch(`${API}/${c.phoneId}/messages`, {
      method: "POST",
      headers: { Authorization: `Bearer ${c.token}`, "Content-Type": "application/json" },
      body: JSON.stringify(corpo),
      signal: AbortSignal.timeout(10000),
    });
    const j = (await r.json().catch(() => ({}))) as { messages?: { id: string }[]; error?: { message?: string } };
    const waId = j.messages?.[0]?.id ?? null;
    await admin.from("whatsapp_mensagens").insert({
      direcao: "saida", telefone: to, template, texto: params.join(" | "), pedido_id: pedidoId ?? null,
      wa_id: waId, status: r.ok ? "accepted" : "failed", erro: r.ok ? null : (j.error?.message ?? `HTTP ${r.status}`).slice(0, 300),
    });
    if (!r.ok || !waId) return { ok: false, erro: j.error?.message ?? `HTTP ${r.status}` };
    return { ok: true, waId };
  } catch (e) {
    const erro = e instanceof Error ? e.message : "falha de rede";
    await admin.from("whatsapp_mensagens").insert({ direcao: "saida", telefone: to, template, texto: params.join(" | "), pedido_id: pedidoId ?? null, status: "failed", erro: erro.slice(0, 300) });
    return { ok: false, erro };
  }
}

// Texto livre — só vale dentro da janela de 24 h depois de o cliente falar com a gente.
// `extra`: a empresa dona da mensagem e o que guardar junto (a atendente marca origem "ia").
export async function enviarTexto(telefone: string, texto: string, pedidoId?: string | null, extra?: { empresaId?: string; payload?: Record<string, unknown> }): Promise<Resultado> {
  const admin = createAdminClient();
  const to = telefoneWa(telefone);
  if (!to) return { ok: false, erro: "telefone inválido" };
  const c = await cred();
  if (!c) return { ok: false, erro: "WhatsApp não configurado" };
  try {
    const r = await fetch(`${API}/${c.phoneId}/messages`, {
      method: "POST",
      headers: { Authorization: `Bearer ${c.token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ messaging_product: "whatsapp", to, type: "text", text: { body: texto.slice(0, 4000) } }),
      signal: AbortSignal.timeout(10000),
    });
    const j = (await r.json().catch(() => ({}))) as { messages?: { id: string }[]; error?: { message?: string } };
    const waId = j.messages?.[0]?.id ?? null;
    await admin.from("whatsapp_mensagens").insert({
      direcao: "saida", telefone: to, texto, pedido_id: pedidoId ?? null, wa_id: waId, status: r.ok ? "accepted" : "failed", erro: r.ok ? null : (j.error?.message ?? `HTTP ${r.status}`).slice(0, 300),
      ...(extra?.empresaId ? { empresa_id: extra.empresaId } : {}), ...(extra?.payload ? { payload: extra.payload } : {}),
    });
    if (!r.ok || !waId) return { ok: false, erro: j.error?.message ?? `HTTP ${r.status}` };
    return { ok: true, waId };
  } catch (e) {
    return { ok: false, erro: e instanceof Error ? e.message : "falha de rede" };
  }
}

// ---------- avisos do pedido ----------
// Modelos (nomes exatos cadastrados na Meta, categoria Utilidade, pt_BR):
//   pedido_recebido   {{1}} nome · {{2}} nº · {{3}} link
//   pedido_confirmado {{1}} nº · {{2}} previsão · {{3}} link
//   pedido_saiu       {{1}} nº · {{2}} entregador
//   pedido_finalizado {{1}} nº  (o antigo pedido_entregue ficou em inglês/Marketing na Meta, 27/11/2026)
//   pedido_aguardando_pix {{1}} nome · {{2}} nº · {{3}} total · {{4}} Pix copia e cola · {{5}} link (27/11/2026)
//   pedido_pronto_retirada {{1}} nome · {{2}} nº · {{3}} link (retirada, 27/11/2026)
//   pedido_pix_lembrete {{1}} nome · {{2}} nº · {{3}} total · {{4}} hora do cancelamento · {{5}} Pix copia e cola · {{6}} link
//     (02/12/2026: 5 min sem Pix; a rotina /api/delivery/pix manda, uma vez só)
export type EventoPedido = "recebido" | "pix" | "pix_lembrete" | "confirmado" | "pronto" | "saiu" | "entregue";

const hhmmSP = (iso: string) => new Date(iso).toLocaleTimeString("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" });

// Variável de modelo da Meta não aceita quebra de linha, tab nem 4+ espaços.
const umaLinha = (s: string, max: number) => s.replace(/[\t\r\n]+/g, " ").replace(/ {2,}/g, " ").trim().slice(0, max);
const brlWpp = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

// Resumo do pedido pro "pedido confirmado": itens (com as escolhas), total com
// a forma de pagamento e onde/quando.
export async function resumoDoPedido(admin: ReturnType<typeof createAdminClient>, pedidoId: string, quando: string) {
  const { data } = await admin
    .from("delivery_pedidos")
    .select("comanda_id, tipo, logradouro, numero, taxa_entrega, desconto, forma_pagamento, pagamentos, troco_para, pago")
    .eq("id", pedidoId)
    .maybeSingle();
  const p = data as { comanda_id: string | null; tipo: string; logradouro: string | null; numero: string | null; taxa_entrega: number | null; desconto: number | null; forma_pagamento: string | null; pagamentos?: unknown; troco_para: number | null; pago: boolean } | null;
  if (!p?.comanda_id) return null;
  const { data: its } = await admin.from("pdv_comanda_itens").select("descricao, qtd, preco_unit").eq("comanda_id", p.comanda_id).order("criado_em");
  const lista = (its as { descricao: string; qtd: number; preco_unit: number }[] | null) ?? [];
  if (lista.length === 0) return null;
  const itens = lista.map((i) => {
    const [nome, ...resto] = String(i.descricao || "").split("\n");
    const escolhas = resto.filter((l) => !/^Obs:/i.test(l.trim()) && !l.trim().startsWith("»")).map((l) => l.replace(/^\s*-\s*/, "").trim()).filter(Boolean);
    const q = Number(i.qtd);
    const qtd = Number.isInteger(q) ? `${q}x` : `${q.toLocaleString("pt-BR", { maximumFractionDigits: 3 })} kg`;
    return `${qtd} ${nome.trim()}${escolhas.length ? ` (${escolhas.join(", ")})` : ""}`;
  }).join(" ▪ ");
  const subtotal = lista.reduce((s, i) => s + Number(i.qtd) * Number(i.preco_unit), 0);
  const total = Math.max(0, Math.round((subtotal + Number(p.taxa_entrega ?? 0) - Number(p.desconto ?? 0)) * 100) / 100);
  // Duas formas ou cupom + resto: cada parte com o seu valor.
  const partes = lerPartes(p.pagamentos);
  const forma = partes ? partes.map((x) => `${x.forma} ${brlWpp(x.valor)}`).join(" + ") : (p.forma_pagamento || "").trim();
  const pagamento = p.pago ? `pago${forma ? ` (${forma})` : ""}` : forma ? `${forma}${Number(p.troco_para) > 0 ? `, troco pra ${brlWpp(Number(p.troco_para))}` : ""}` : "";
  const onde = p.tipo === "retirada"
    ? `Retirada no balcão · ${quando}`
    : `Entrega${p.logradouro ? ` na ${p.logradouro}${p.numero ? `, ${p.numero}` : ""}` : ""} · ${quando}`;
  return {
    itens: umaLinha(itens, 900),
    total: umaLinha(`${brlWpp(total)}${pagamento ? ` · ${pagamento}` : ""}`, 200),
    onde: umaLinha(onde, 200),
  };
}

// O cliente mandou mensagem pra gente nas últimas 24 h? Aí a Meta deixa texto
// livre (com quebra de linha), que o modelo não deixa nas variáveis.
export async function janelaAberta(admin: ReturnType<typeof createAdminClient>, telefone: string) {
  const to = telefoneWa(telefone);
  if (!to) return false;
  // O WhatsApp às vezes manda o número sem o 9 (55 + DDD + 8 dígitos).
  const sem9 = to.length === 13 ? to.slice(0, 4) + to.slice(5) : to;
  const { count } = await admin.from("whatsapp_mensagens").select("id", { count: "exact", head: true })
    .eq("direcao", "entrada").in("telefone", [to, sem9]).gte("criado_em", new Date(Date.now() - 23.5 * 3600_000).toISOString());
  return (count ?? 0) > 0;
}

// "Pedido confirmado" organizado como no sistema antigo (Rafael, 27/11/2026):
// um item por linha, as escolhas embaixo, entrega/retirada, total e pagamento.
// Só sai como texto livre (janela de 24 h); fora dela vai o modelo.
export async function textoPedidoConfirmado(admin: ReturnType<typeof createAdminClient>, pedidoId: string, primeiroNome: string, numero: string, quando: string, link: string) {
  const { data } = await admin
    .from("delivery_pedidos")
    .select("comanda_id, tipo, logradouro, numero, bairro, complemento, taxa_entrega, desconto, forma_pagamento, troco_para, pago, empresas(nome, nome_curto)")
    .eq("id", pedidoId)
    .maybeSingle();
  // Nome da casa do próprio pedido (antes era "na Brasa" fixo — errado pros
  // outros clientes do sistema; revisão 29/11/2026).
  const emp = (data as { empresas?: { nome: string | null; nome_curto: string | null } | { nome: string | null; nome_curto: string | null }[] | null } | null)?.empresas;
  const e1 = Array.isArray(emp) ? emp[0] : emp;
  const casa = (e1?.nome_curto || e1?.nome || "").trim();
  const p = data as { comanda_id: string | null; tipo: string; logradouro: string | null; numero: string | null; bairro: string | null; complemento: string | null; taxa_entrega: number | null; desconto: number | null; forma_pagamento: string | null; troco_para: number | null; pago: boolean } | null;
  if (!p?.comanda_id) return null;
  const { data: its } = await admin.from("pdv_comanda_itens").select("descricao, qtd, preco_unit").eq("comanda_id", p.comanda_id).order("criado_em");
  const lista = (its as { descricao: string; qtd: number; preco_unit: number }[] | null) ?? [];
  if (lista.length === 0) return null;
  const L: string[] = [`Olá ${primeiroNome}! Seu pedido *#${numero}*${casa ? ` na ${casa}` : ""} foi confirmado ✅ e já vai pra cozinha.`, ""];
  if (p.tipo === "retirada") L.push(`🛍️ *RETIRADA NO BALCÃO*`, `⏰ ${quando}`);
  else {
    const end = [p.logradouro && `${p.logradouro}${p.numero ? `, ${p.numero}` : ""}`, p.bairro].filter(Boolean).join(" · ");
    L.push(`🛵 *ENTREGA*`, `⏰ ${quando}`);
    if (end) L.push(`📍 ${end}`);
    if (p.complemento?.trim()) L.push(`🏠 ${p.complemento.trim()}`);
  }
  L.push("", "🧾 *PEDIDO*");
  for (const i of lista) {
    const [nome, ...resto] = String(i.descricao || "").split("\n");
    const q = Number(i.qtd);
    const qtd = Number.isInteger(q) ? `${q}x` : `${q.toLocaleString("pt-BR", { maximumFractionDigits: 3 })} kg`;
    L.push(`▸ *${qtd} ${nome.trim()}* — ${brlWpp(q * Number(i.preco_unit))}`);
    for (const linha of resto) {
      const t = linha.trim();
      if (!t) continue;
      if (t.startsWith("»")) L.push(`   _${t.replace(/^»\s*/, "")}_`);
      else if (/^Obs:/i.test(t)) L.push(`   📝 ${t}`);
      else L.push(`      • ${t.replace(/^-\s*/, "")}`);
    }
  }
  const subtotal = lista.reduce((s, i) => s + Number(i.qtd) * Number(i.preco_unit), 0);
  const taxa = Number(p.taxa_entrega ?? 0), desc = Number(p.desconto ?? 0);
  const total = Math.max(0, Math.round((subtotal + taxa - desc) * 100) / 100);
  L.push("");
  if (taxa > 0 || desc > 0) L.push(`Produtos: ${brlWpp(subtotal)}`);
  if (taxa > 0) L.push(`Taxa de entrega: ${brlWpp(taxa)}`);
  if (desc > 0) L.push(`Desconto: −${brlWpp(desc)}`);
  L.push(`💰 *TOTAL: ${brlWpp(total)}*`);
  const forma = (p.forma_pagamento || "").trim();
  if (forma) L.push(`💳 ${forma}${!p.pago && Number(p.troco_para) > 0 ? ` · troco pra ${brlWpp(Number(p.troco_para))}` : ""}`);
  if (p.pago) L.push(p.tipo === "retirada" ? "✔️ Pedido pago, é só retirar" : "✔️ Pedido pago, não precisa pagar na entrega");
  L.push("", `Acompanhe por aqui: ${link}`, "Obrigado pela preferência! 🧡");
  return L.join("\n");
}

// Manda o aviso de um evento do pedido, uma vez só (marca em wpp_avisos).
// Nunca derruba a ação que chamou: erro vira registro na tabela e segue.
// forcar: botão "Enviar status no WhatsApp" do pedido — manda de novo, com o
// resumo de agora (pedido mudou, cliente não recebeu).
export async function avisarPedido(pedidoId: string, evento: EventoPedido, opts?: { forcar?: boolean }): Promise<{ ok: boolean; erro?: string }> {
  if (!whatsappConfigurado()) return { ok: false, erro: "WhatsApp não configurado." };
  try {
    const admin = createAdminClient();
    const { data } = await admin
      .from("delivery_pedidos")
      .select("id, nome, telefone, tipo, previsao_em, agendado_para, wpp_avisos, entregador_id, numero_turno, origem, pdv_comandas(numero), entregadores(nome)")
      .eq("id", pedidoId)
      .maybeSingle();
    if (!data) return { ok: false, erro: "Pedido não encontrado." };
    // iFood: o telefone é mascarado (um 0800 com código) e quem avisa o cliente é o iFood.
    if ((data as { origem?: string }).origem === "ifood") return { ok: false, erro: "Pedido do iFood: quem avisa o cliente é o iFood." };
    const p = data as {
      id: string; nome: string; telefone: string | null; tipo: string; previsao_em: string | null; agendado_para: string | null;
      wpp_avisos: Record<string, string> | null; pdv_comandas: { numero: number } | { numero: number }[] | null; entregadores: { nome: string } | { nome: string }[] | null;
    };
    const avisos = p.wpp_avisos ?? {};
    if (avisos[evento] && !opts?.forcar) return { ok: true }; // já foi
    if (!p.telefone) return { ok: false, erro: "O pedido está sem telefone." };
    const com = Array.isArray(p.pdv_comandas) ? p.pdv_comandas[0] : p.pdv_comandas;
    const boy = Array.isArray(p.entregadores) ? p.entregadores[0] : p.entregadores;
    const numero = String((p as { numero_turno?: number | null }).numero_turno ?? com?.numero ?? "");
    const link = `${SITE}/pedir/acompanhar/${p.id}`;
    const primeiroNome = (p.nome || "").trim().split(/\s+/)[0] || "cliente";
    let r: Resultado;
    if (evento === "recebido") r = await enviarTemplate(p.telefone, "pedido_recebido", [primeiroNome, numero, link], p.id);
    else if (evento === "pix" || evento === "pix_lembrete") {
      // Pix online esperando pagamento: avisa que só entra em produção quando
      // o Pix cair, com o copia e cola (a página de acompanhar não mostra o QR).
      const { data: px } = await admin.from("delivery_pedidos").select("pix_copia_cola, pix_criado_em, pix_status, pago, status, taxa_entrega, desconto, comanda_id, pagamentos").eq("id", p.id).maybeSingle();
      const pp = px as { pagamentos?: unknown; pix_copia_cola: string | null; pix_criado_em: string | null; pix_status: string | null; pago: boolean; status: string; taxa_entrega: number | null; desconto: number | null; comanda_id: string | null } | null;
      // Lembrete dos 5 min: só se o Pix ainda está esperando de verdade.
      if (evento === "pix_lembrete" && (!pp?.pix_copia_cola || !pp.pix_criado_em || pp.pago || pp.pix_status !== "aguardando" || pp.status !== "pendente")) return { ok: true };
      let total = 0;
      if (pp?.comanda_id) {
        const { data: its } = await admin.from("pdv_comanda_itens").select("qtd, preco_unit").eq("comanda_id", pp.comanda_id);
        total = ((its as { qtd: number; preco_unit: number }[] | null) ?? []).reduce((s, i) => s + Number(i.qtd) * Number(i.preco_unit), 0);
      }
      total = Math.max(0, Math.round((total + Number(pp?.taxa_entrega ?? 0) - Number(pp?.desconto ?? 0)) * 100) / 100);
      // Com cupom de código (Juntos) o Pix é só o resto: o valor da mensagem é o do QR.
      const noPix = lerPartes(pp?.pagamentos)?.find((x) => x.forma === "Pix online")?.valor;
      if (noPix && noPix > 0 && noPix < total) total = noPix;
      if (evento === "pix_lembrete") {
        // "Se o Pix não for feito até as HH:MM, o pedido é cancelado" (delivery-pix-prazo).
        const prazo = new Date(new Date(pp!.pix_criado_em!).getTime() + PIX_PRAZO_MIN * 60_000).toISOString();
        r = await enviarTemplate(p.telefone, "pedido_pix_lembrete", [primeiroNome, numero, brlWpp(total), umaLinha(pp!.pix_copia_cola!, 1000), hhmmSP(prazo), link], p.id);
      } else {
        r = pp?.pix_copia_cola
          ? await enviarTemplate(p.telefone, "pedido_aguardando_pix", [primeiroNome, numero, brlWpp(total), umaLinha(pp.pix_copia_cola, 1000), link], p.id)
          : { ok: false, erro: "sem Pix" };
        if (!r.ok) r = await enviarTemplate(p.telefone, "pedido_recebido", [primeiroNome, numero, link], p.id);
      }
    }
    else if (evento === "confirmado") {
      const quando = p.agendado_para ? `agendado pras ${hhmmSP(p.agendado_para)}` : p.previsao_em ? `${p.tipo === "retirada" ? "pronto" : "chega"} por volta das ${hhmmSP(p.previsao_em)}` : "em breve";
      // Uma mensagem só, com o resumo do pedido (27/11/2026). Sem o modelo
      // novo aprovado, cai no "pedido_confirmado" curto.
      // Cliente falou com a gente nas últimas 24 h: vai organizado (texto livre).
      const texto = (await janelaAberta(admin, p.telefone).catch(() => false))
        ? await textoPedidoConfirmado(admin, p.id, primeiroNome, numero, quando, link).catch(() => null)
        : null;
      r = texto ? await enviarTexto(p.telefone, texto, p.id) : { ok: false, erro: "fora da janela" };
      if (!r.ok) {
        const resumo = await resumoDoPedido(admin, p.id, quando).catch(() => null);
        r = resumo
          ? await enviarTemplate(p.telefone, "pedido_confirmado_resumo", [primeiroNome, numero, resumo.itens, resumo.total, resumo.onde, link], p.id)
          : { ok: false, erro: "sem resumo" };
      }
      if (!r.ok) r = await enviarTemplate(p.telefone, "pedido_confirmado", [numero, quando, link], p.id);
    } else if (evento === "pronto") {
      // Só retirada: "pronto pra retirar no balcão". Entrega não avisa o pronto (avisa o "saiu").
      if (p.tipo !== "retirada") return { ok: true };
      r = await enviarTemplate(p.telefone, "pedido_pronto_retirada", [primeiroNome, numero, link], p.id);
    } else if (evento === "saiu") r = await enviarTemplate(p.telefone, "pedido_saiu", [numero, boy?.nome ?? "nosso entregador"], p.id);
    else r = await enviarTemplate(p.telefone, "pedido_finalizado", [numero], p.id);
    if (r.ok) await admin.from("delivery_pedidos").update({ wpp_avisos: { ...avisos, [evento]: new Date().toISOString() } }).eq("id", p.id);
    return r.ok ? { ok: true } : { ok: false, erro: r.erro };
  } catch (e) {
    // Nunca derruba o pedido por causa do aviso, mas fica o rastro (COD-004).
    await registrarErro("whatsapp:aviso-pedido", e, { evento });
    return { ok: false, erro: "Falha ao enviar. Tente de novo." };
  }
}

// Modelos cadastrados na conta (nome, idioma, categoria, status de aprovação).
// Usa WHATSAPP_WABA_ID; sem ela, o ID da conta da Brasa.
export async function listarModelos(): Promise<{ ok: true; modelos: { nome: string; idioma: string; categoria: string; status: string; motivo: string | null }[] } | { ok: false; erro: string }> {
  const c = await cred();
  if (!c) return { ok: false, erro: "WhatsApp não configurado" };
  const waba = c.waba;
  try {
    const r = await fetch(`${API}/${waba}/message_templates?fields=name,language,category,status,rejected_reason&limit=100`, {
      headers: { Authorization: `Bearer ${c.token}` }, signal: AbortSignal.timeout(10000),
    });
    const j = (await r.json().catch(() => ({}))) as { data?: { name: string; language: string; category: string; status: string; rejected_reason?: string }[]; error?: { message?: string } };
    if (!r.ok) return { ok: false, erro: j.error?.message ?? `HTTP ${r.status}` };
    return { ok: true, modelos: (j.data ?? []).map((m) => ({ nome: m.name, idioma: m.language, categoria: m.category, status: m.status, motivo: m.rejected_reason && m.rejected_reason !== "NONE" ? m.rejected_reason : null })) };
  } catch (e) {
    return { ok: false, erro: e instanceof Error ? e.message : "falha de rede" };
  }
}

// ---------- modelos completos (campanhas e gatilhos) ----------
export type ModeloWpp = {
  nome: string; idioma: string; categoria: string; status: string; motivo: string | null;
  corpo: string;                     // texto do corpo, com {{1}}, {{2}}...
  nVars: number;                     // quantas variáveis o corpo tem
  cabecalho: "IMAGE" | "TEXT" | "VIDEO" | "DOCUMENT" | null;
  rodape: string | null;
  /** Botões de resposta do modelo (o toque do cliente abre a janela de 24 h). */
  botoes: string[];
};

export async function listarModelosCompletos(): Promise<{ ok: true; modelos: ModeloWpp[] } | { ok: false; erro: string }> {
  const c = await cred();
  if (!c) return { ok: false, erro: "WhatsApp não configurado" };
  try {
    const r = await fetch(`${API}/${c.waba}/message_templates?fields=name,language,category,status,rejected_reason,components&limit=200`, {
      headers: { Authorization: `Bearer ${c.token}` }, signal: AbortSignal.timeout(10000), cache: "no-store",
    });
    type Comp = { type: string; format?: string; text?: string; buttons?: { type: string; text?: string }[] };
    const j = (await r.json().catch(() => ({}))) as { data?: { name: string; language: string; category: string; status: string; rejected_reason?: string; components?: Comp[] }[]; error?: { message?: string } };
    if (!r.ok) return { ok: false, erro: j.error?.message ?? `HTTP ${r.status}` };
    return {
      ok: true,
      modelos: (j.data ?? []).map((m) => {
        const corpo = m.components?.find((c) => c.type === "BODY")?.text ?? "";
        const head = m.components?.find((c) => c.type === "HEADER");
        const vars = [...corpo.matchAll(/\{\{(\d+)\}\}/g)].map((x) => Number(x[1]));
        return {
          nome: m.name, idioma: m.language, categoria: m.category, status: m.status,
          motivo: m.rejected_reason && m.rejected_reason !== "NONE" ? m.rejected_reason : null,
          corpo, nVars: vars.length ? Math.max(...vars) : 0,
          cabecalho: (head?.format as ModeloWpp["cabecalho"]) ?? null,
          rodape: m.components?.find((c) => c.type === "FOOTER")?.text ?? null,
          botoes: (m.components?.find((c) => c.type === "BUTTONS")?.buttons ?? []).filter((b) => b.type === "QUICK_REPLY" && b.text).map((b) => b.text!),
        };
      }),
    };
  } catch (e) {
    return { ok: false, erro: e instanceof Error ? e.message : "falha de rede" };
  }
}

// Cria um modelo de texto na Meta (vai pra aprovação). Nome: minúsculas e _.
// As variáveis {{1}}, {{2}}... precisam de exemplo — a Meta recusa sem.
// botao: botão de resposta ("Quero meu cupom", até 25 letras); o toque do
// cliente conta como mensagem dele e abre a janela de 24 h (0357).
export async function criarModeloWpp(input: { nome: string; categoria: "MARKETING" | "UTILITY"; corpo: string; rodape?: string | null; exemplos: string[]; botao?: string | null }) {
  const c = await cred();
  if (!c) return { ok: false as const, erro: "WhatsApp não configurado" };
  const nome = input.nome.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9_]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 60);
  if (!nome) return { ok: false as const, erro: "Dê um nome ao modelo." };
  const corpo = input.corpo.trim();
  if (!corpo) return { ok: false as const, erro: "Escreva o texto da mensagem." };
  const nVars = Math.max(0, ...[...corpo.matchAll(/\{\{(\d+)\}\}/g)].map((x) => Number(x[1])));
  const components: Record<string, unknown>[] = [{
    type: "BODY", text: corpo,
    ...(nVars > 0 ? { example: { body_text: [Array.from({ length: nVars }, (_, i) => input.exemplos[i] || `exemplo${i + 1}`)] } } : {}),
  }];
  if (input.rodape?.trim()) components.push({ type: "FOOTER", text: input.rodape.trim().slice(0, 60) });
  const botao = limparBotao(input.botao);
  if (botao) components.push({ type: "BUTTONS", buttons: [{ type: "QUICK_REPLY", text: botao }] });
  try {
    const r = await fetch(`${API}/${c.waba}/message_templates`, {
      method: "POST",
      headers: { Authorization: `Bearer ${c.token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ name: nome, language: "pt_BR", category: input.categoria, components }),
      signal: AbortSignal.timeout(15000),
    });
    const j = (await r.json().catch(() => ({}))) as { id?: string; status?: string; error?: { message?: string; error_user_msg?: string } };
    if (!r.ok) return { ok: false as const, erro: j.error?.error_user_msg ?? j.error?.message ?? `HTTP ${r.status}` };
    return { ok: true as const, nome, status: j.status ?? "PENDING" };
  } catch (e) {
    return { ok: false as const, erro: e instanceof Error ? e.message : "falha de rede" };
  }
}

// Envia um modelo com variáveis no corpo e, se o modelo tiver, imagem no topo.
export async function enviarModeloWpp(telefone: string, modelo: string, idioma: string, params: string[], imagemUrl?: string | null): Promise<Resultado> {
  const to = telefoneWa(telefone);
  if (!to) return { ok: false, erro: "telefone inválido" };
  const c = await cred();
  if (!c) return { ok: false, erro: "WhatsApp não configurado" };
  const components: Record<string, unknown>[] = [];
  if (imagemUrl) components.push({ type: "header", parameters: [{ type: "image", image: { link: imagemUrl } }] });
  if (params.length) components.push({ type: "body", parameters: params.map((p) => ({ type: "text", text: (String(p).trim() || "-").slice(0, 1000) })) });
  try {
    const r = await fetch(`${API}/${c.phoneId}/messages`, {
      method: "POST",
      headers: { Authorization: `Bearer ${c.token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ messaging_product: "whatsapp", to, type: "template", template: { name: modelo, language: { code: idioma || "pt_BR" }, components } }),
      signal: AbortSignal.timeout(10000),
    });
    const j = (await r.json().catch(() => ({}))) as { messages?: { id: string }[]; error?: { message?: string } };
    const waId = j.messages?.[0]?.id ?? null;
    if (!r.ok || !waId) return { ok: false, erro: (j.error?.message ?? `HTTP ${r.status}`).slice(0, 300) };
    return { ok: true, waId };
  } catch (e) {
    return { ok: false, erro: e instanceof Error ? e.message : "falha de rede" };
  }
}

// ---------- modelo com arquivo no topo (24/12/2026) ----------
// O arquivo vai direto para a Meta (não vira link público): a lista tem nome de
// gente. No modelo ele é só um exemplo, que a Meta exige para aprovar.
type RespostaMeta = { id?: string; h?: string; status?: string; messages?: { id: string }[]; error?: { message?: string; error_user_msg?: string } };
const erroMeta = (j: RespostaMeta, http: number) => (j.error?.error_user_msg ?? j.error?.message ?? `HTTP ${http}`).slice(0, 300);

export async function criarModeloComPdf(input: { nome: string; corpo: string; exemplos: string[]; pdf: Buffer; arquivo: string }): Promise<{ ok: true; status: string } | { ok: false; erro: string }> {
  const c = await cred();
  if (!c) return { ok: false, erro: "WhatsApp não configurado" };
  const app = process.env.NEXT_PUBLIC_META_APP_ID || "2564086317384633";
  try {
    const q = new URLSearchParams({ file_name: input.arquivo, file_length: String(input.pdf.length), file_type: "application/pdf" });
    const r1 = await fetch(`${API}/${app}/uploads?${q}`, { method: "POST", headers: { Authorization: `Bearer ${c.token}` }, signal: AbortSignal.timeout(15000) });
    const j1 = (await r1.json().catch(() => ({}))) as RespostaMeta;
    if (!r1.ok || !j1.id) return { ok: false, erro: erroMeta(j1, r1.status) };
    const r2 = await fetch(`${API}/${j1.id}`, { method: "POST", headers: { Authorization: `OAuth ${c.token}`, file_offset: "0" }, body: new Uint8Array(input.pdf), signal: AbortSignal.timeout(20000) });
    const j2 = (await r2.json().catch(() => ({}))) as RespostaMeta;
    if (!r2.ok || !j2.h) return { ok: false, erro: erroMeta(j2, r2.status) };
    const r3 = await fetch(`${API}/${c.waba}/message_templates`, {
      method: "POST",
      headers: { Authorization: `Bearer ${c.token}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        name: input.nome, language: "pt_BR", category: "UTILITY",
        components: [
          { type: "HEADER", format: "DOCUMENT", example: { header_handle: [j2.h] } },
          { type: "BODY", text: input.corpo, example: { body_text: [input.exemplos] } },
        ],
      }),
      signal: AbortSignal.timeout(15000),
    });
    const j3 = (await r3.json().catch(() => ({}))) as RespostaMeta;
    return r3.ok ? { ok: true, status: j3.status ?? "PENDING" } : { ok: false, erro: erroMeta(j3, r3.status) };
  } catch (e) {
    return { ok: false, erro: e instanceof Error ? e.message : "falha de rede" };
  }
}

export async function enviarModeloComPdf(telefone: string, modelo: string, params: string[], pdf: Buffer, arquivo: string, registro: { texto: string; empresaId: string; origem: string }): Promise<Resultado> {
  const to = telefoneWa(telefone);
  if (!to) return { ok: false, erro: "telefone inválido" };
  const c = await cred();
  if (!c) return { ok: false, erro: "WhatsApp não configurado" };
  let res: Resultado;
  try {
    const fd = new FormData();
    fd.set("messaging_product", "whatsapp");
    fd.set("type", "application/pdf");
    fd.set("file", new Blob([new Uint8Array(pdf)], { type: "application/pdf" }), arquivo);
    const r1 = await fetch(`${API}/${c.phoneId}/media`, { method: "POST", headers: { Authorization: `Bearer ${c.token}` }, body: fd, signal: AbortSignal.timeout(20000) });
    const j1 = (await r1.json().catch(() => ({}))) as RespostaMeta;
    if (!r1.ok || !j1.id) res = { ok: false, erro: erroMeta(j1, r1.status) };
    else {
      const components = [
        { type: "header", parameters: [{ type: "document", document: { id: j1.id, filename: arquivo } }] },
        { type: "body", parameters: params.map((p) => ({ type: "text", text: umaLinha(p, 500) || "-" })) },
      ];
      const r2 = await fetch(`${API}/${c.phoneId}/messages`, {
        method: "POST",
        headers: { Authorization: `Bearer ${c.token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ messaging_product: "whatsapp", to, type: "template", template: { name: modelo, language: { code: "pt_BR" }, components } }),
        signal: AbortSignal.timeout(15000),
      });
      const j2 = (await r2.json().catch(() => ({}))) as RespostaMeta;
      const waId = j2.messages?.[0]?.id;
      res = r2.ok && waId ? { ok: true, waId } : { ok: false, erro: erroMeta(j2, r2.status) };
    }
  } catch (e) {
    res = { ok: false, erro: e instanceof Error ? e.message : "falha de rede" };
  }
  await createAdminClient().from("whatsapp_mensagens").insert({
    direcao: "saida", telefone: to, texto: registro.texto.slice(0, 4000), template: modelo, wa_id: res.ok ? res.waId : null,
    status: res.ok ? "accepted" : "failed", erro: res.ok ? null : res.erro, empresa_id: registro.empresaId, payload: { origem: registro.origem },
  });
  return res;
}
