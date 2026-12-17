// Campanhas e gatilhos automáticos pelo WhatsApp oficial (Meta).
//
// Toda mensagem é um modelo aprovado pela Meta; as variáveis {{1}}, {{2}}...
// recebem dados escolhidos na tela (nome, link, cupom, cashback...).
// A rotina /api/whatsapp/disparos roda a cada 5 minutos: dispara os gatilhos
// (dentro da janela de horário dos automáticos) e manda as campanhas em lotes,
// sem passar do limite diário do número na Meta.
import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/admin";
import { buscarTodas } from "@/lib/supabase/todas";
import { enviarModeloWpp, enviarTexto, telefoneWa, whatsappConfigurado } from "@/lib/whatsapp";
import { foneChave } from "@/lib/telefone";
import { lembrarCarrinho, lerConfigHorarios } from "@/lib/delivery-horarios";
import { fechadosDoDelivery } from "@/lib/feriados-fechados";
import { GATILHO_TESTE, LEMBRETE_LIMITE_H, RESPOSTA_CUPOM_ENCERRADO, cupomValendo, horaDoLembrete, textoDoBotao, type CupomSituacao } from "@/lib/wpp-botao";

export const SITE = "https://www.brasarestaurante.com.br";

import { GATILHOS, VARIAVEIS, PUBLICOS, GUARDADA_TETO, STATUS_SAIU, type GatilhoDef, type Variavel, type TipoPublico } from "@/lib/whatsapp-catalogo";
export { GATILHOS, VARIAVEIS, PUBLICOS, type GatilhoDef, type Variavel, type TipoPublico };

// ------------------------------------------------------------------ helpers
const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const dataBR = (iso: string | null | undefined) => (iso ? new Date(iso).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" }) : "");
const primeiroNome = (nome: string | null | undefined) => {
  const n = String(nome ?? "").trim().split(/\s+/)[0] || "";
  return n ? n.charAt(0).toUpperCase() + n.slice(1).toLowerCase() : "cliente";
};

export function linkCardapio(opts: { campanhaId?: string | null; cupom?: string | null }) {
  const qs = new URLSearchParams();
  if (opts.campanhaId) qs.set("c", opts.campanhaId);
  if (opts.cupom) qs.set("cupom", opts.cupom);
  const s = qs.toString();
  return `${SITE}/pedir${s ? `?${s}` : ""}`;
}

type Ctx = {
  nome: string | null; link: string; cupom: string | null;
  extra?: Record<string, unknown> | null; saldo?: number | null;
};
export function resolverVariaveis(vars: string[], ctx: Ctx): string[] {
  const ex = ctx.extra ?? {};
  return vars.map((v) => {
    switch (v) {
      case "nome": return primeiroNome(ctx.nome);
      case "link": return ctx.link;
      case "cupom": return String(ex.cupom ?? ctx.cupom ?? "") || "-";
      case "cashback_saldo": return brl(Number(ctx.saldo ?? ex.valor ?? 0));
      case "cashback_valor": return brl(Number(ex.valor ?? ctx.saldo ?? 0));
      case "cashback_vence": return dataBR(ex.vence as string) || "-";
      case "dias_sem": return String(ex.dias_sem ?? "-");
      case "restaurante": return "Brasa";
      default: return "-";
    }
  });
}

// Agora em São Paulo: dia da semana (0 = domingo) e "HH:MM".
export function agoraSP() {
  const p = new Intl.DateTimeFormat("en-US", { timeZone: "America/Sao_Paulo", weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date());
  const w = p.find((x) => x.type === "weekday")?.value ?? "Sun";
  const dow = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(w);
  const hhmm = `${p.find((x) => x.type === "hour")?.value ?? "00"}:${p.find((x) => x.type === "minute")?.value ?? "00"}`;
  return { dow, hhmm };
}
export const dentroDaJanela = (ini: string, fim: string, hhmm: string) => (ini <= fim ? hhmm >= ini && hhmm < fim : hhmm >= ini || hhmm < fim);

function inicioDoDiaSP() {
  const hoje = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
  return new Date(`${hoje}T00:00:00-03:00`).toISOString();
}

// ------------------------------------------------------------------ teto
type Db = SupabaseClient<any, any, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

// Campanha com teto ("parar depois de N mensagens", 0355): deixa na fila só
// quem ainda cabe (teto − o que já saiu). O excesso fica "pulada" com o erro
// GUARDADA_TETO; se sobrar vaga, guardados voltam pra fila. Sem teto, todos os
// guardados voltam. A ordem é o id, então os mesmos ficam e os mesmos voltam.
// Devolve quantos ficaram na fila e quantos já saíram.
export async function equilibrarTeto(db: Db, campanhaId: string, max: number | null) {
  const contar = async (status: string | readonly string[], erro?: string) => {
    let q = db.from("wpp_envios").select("id", { count: "exact", head: true }).eq("campanha_id", campanhaId);
    q = typeof status === "string" ? q.eq("status", status) : q.in("status", [...status]);
    if (erro) q = q.eq("erro", erro);
    const { count } = await q;
    return count ?? 0;
  };
  const guardados = () => db.from("wpp_envios").update({ status: "fila", erro: null }).eq("campanha_id", campanhaId).eq("status", "pulada").eq("erro", GUARDADA_TETO);
  const saiu = await contar(STATUS_SAIU);
  if (max == null) {
    await guardados();
    return { fila: await contar("fila"), saiu };
  }
  const vaga = Math.max(0, max - saiu);
  const fila = await contar("fila");
  if (fila > vaga) {
    // Corta pelo id: o (vaga+1)º da fila em diante fica guardado.
    const { data: corte } = await db.from("wpp_envios").select("id").eq("campanha_id", campanhaId).eq("status", "fila").order("id").range(vaga, vaga);
    const id = (corte as { id: string }[] | null)?.[0]?.id;
    if (id) await db.from("wpp_envios").update({ status: "pulada", erro: GUARDADA_TETO }).eq("campanha_id", campanhaId).eq("status", "fila").gte("id", id);
  } else if (fila < vaga) {
    const falta = vaga - fila;
    const { data: corte } = await db.from("wpp_envios").select("id").eq("campanha_id", campanhaId).eq("status", "pulada").eq("erro", GUARDADA_TETO).order("id").range(falta, falta);
    const id = (corte as { id: string }[] | null)?.[0]?.id;
    await (id ? guardados().lt("id", id) : guardados());
  }
  return { fila: await contar("fila"), saiu };
}

// ------------------------------------------------------------------ motor
type Admin = ReturnType<typeof createAdminClient>;
const POR_RODADA = 60;

async function enviarUm(admin: Admin, envioId: string, telefone: string, modelo: string, idioma: string, params: string[], imagem: string | null) {
  const r = await enviarModeloWpp(telefone, modelo, idioma, params, imagem);
  await admin.from("wpp_envios").update(r.ok
    ? { status: "enviada", wa_id: r.waId, params, enviado_em: new Date().toISOString(), erro: null }
    : { status: "falha", params, erro: r.erro.slice(0, 300), enviado_em: new Date().toISOString() },
  ).eq("id", envioId);
  return r.ok;
}

// ------------------------------------------------------------------ botão de resposta (0357)
// O modelo da campanha leva um botão ("Quero meu cupom"). O toque do cliente
// conta como mensagem dele e abre a janela de 24 h da Meta: aí o sistema
// responde na hora em texto livre (cupom + link) e, se ele não pedir, manda UM
// lembrete antes de a janela fechar. Os textos são da campanha.
type EnvioBotao = {
  id: string; empresa_id: string; campanha_id: string | null; gatilho: string | null; ref: string | null;
  cliente_id: string | null; telefone: string; nome: string | null; tocou_em: string | null;
};
const CAMPOS_BOTAO = "id, empresa_id, campanha_id, gatilho, ref, cliente_id, telefone, nome, tocou_em";
// A mensagem de teste da conversa não é da campanha (não entra nos números dela):
// fica como "gatilho" de teste e guarda a campanha no começo do ref.
const campanhaDoEnvio = (e: EnvioBotao) => e.campanha_id ?? (e.gatilho === GATILHO_TESTE ? (e.ref ?? "").split(":")[0] || null : null);
const hojeSP = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());

async function cupomDaCampanha(admin: Admin, empresaId: string, codigo: string | null) {
  if (!codigo) return { codigo: null, valendo: true };
  const { data } = await admin.from("cupons").select("ativo, validade, max_usos, usos").eq("empresa_id", empresaId).eq("codigo", codigo).maybeSingle();
  return { codigo, valendo: cupomValendo(data as CupomSituacao, hojeSP()) };
}

export type ResultadoToque = "sem-envio" | "repetido" | "sem-resposta" | "respondido" | "falhou";

// Chamado pelo webhook quando chega um toque em botão de modelo. `waIdModelo` é
// a mensagem que tinha o botão (context.id). Marca o toque (uma vez só: a Meta
// repete o aviso quando demora) e manda a resposta da campanha.
export async function responderToque(admin: Admin, toque: { waIdModelo: string; de: string; botao: string }): Promise<ResultadoToque> {
  const { data: env } = await admin.from("wpp_envios").select(CAMPOS_BOTAO).eq("wa_id", toque.waIdModelo).maybeSingle();
  const e = env as EnvioBotao | null;
  const campanhaId = e ? campanhaDoEnvio(e) : null;
  if (!e || !campanhaId) return "sem-envio";
  const { data: marcou } = await admin.from("wpp_envios")
    .update({ tocou_em: new Date().toISOString(), tocou_botao: toque.botao.slice(0, 60) })
    .eq("id", e.id).is("tocou_em", null).select("id");
  if (!((marcou as { id: string }[] | null)?.length)) return "repetido";
  const { data: c } = await admin.from("wpp_campanhas").select("cupom, resposta_texto").eq("id", campanhaId).maybeSingle();
  const camp = c as { cupom: string | null; resposta_texto: string | null } | null;
  if (!camp?.resposta_texto?.trim()) return "sem-resposta";
  const cupom = await cupomDaCampanha(admin, e.empresa_id, camp.cupom);
  // Cupom vencido ou esgotado: não manda um código que não funciona.
  const texto = cupom.valendo
    ? textoDoBotao(camp.resposta_texto, { nome: e.nome, cupom: cupom.codigo, link: linkCardapio({ campanhaId: e.campanha_id, cupom: cupom.codigo }) })
    : textoDoBotao(RESPOSTA_CUPOM_ENCERRADO, { nome: e.nome, cupom: cupom.codigo, link: linkCardapio({ campanhaId: e.campanha_id }) });
  const r = await enviarTexto(toque.de, texto);
  if (!r.ok) return "falhou";
  await admin.from("wpp_envios").update({ resposta_em: new Date().toISOString() }).eq("id", e.id);
  return "respondido";
}

// Lembrete de quem tocou no botão e não pediu: um só, depois das horas da
// campanha, dentro do horário dos automáticos e só com a janela de 24 h aberta.
// Quem já pediu, saiu da lista (SAIR) ou perdeu a janela fica marcado como
// "sem lembrete" e a rotina não olha mais.
async function rodarLembretes(admin: Admin, emp: string): Promise<number> {
  const agora = Date.now();
  const desde = new Date(agora - LEMBRETE_LIMITE_H * 3600000).toISOString();
  const { data: rows } = await admin.from("wpp_envios").select(CAMPOS_BOTAO)
    .eq("empresa_id", emp).not("tocou_em", "is", null).is("lembrete_em", null).gte("tocou_em", desde).order("tocou_em").limit(200);
  const envios = ((rows ?? []) as EnvioBotao[]).map((e) => ({ e, campanhaId: campanhaDoEnvio(e) })).filter((x) => x.campanhaId);
  if (!envios.length) return 0;
  const { data: cs } = await admin.from("wpp_campanhas").select("id, status, cupom, lembrete_texto, lembrete_horas")
    .in("id", [...new Set(envios.map((x) => x.campanhaId!))]).not("lembrete_texto", "is", null);
  type Camp = { id: string; status: string; cupom: string | null; lembrete_texto: string; lembrete_horas: number };
  const camps = new Map(((cs ?? []) as Camp[]).map((c) => [c.id, c]));
  // Na hora pelo relógio? (o resto das conferências só pra esses)
  const prontos = envios.filter(({ e, campanhaId }) => {
    const c = camps.get(campanhaId!);
    return !!c?.lembrete_texto.trim() && c.status !== "cancelada" && agora >= Date.parse(e.tocou_em!) + c.lembrete_horas * 3600000;
  });
  if (!prontos.length) return 0;

  // Quem já pediu depois do toque (pelo telefone ou pelo cadastro).
  const { data: peds } = await admin.from("delivery_pedidos").select("telefone, cliente_id, criado_em")
    .eq("empresa_id", emp).gte("criado_em", prontos[0].e.tocou_em!).neq("status", "cancelado").limit(1000);
  const pedidos = (peds ?? []) as { telefone: string | null; cliente_id: string | null; criado_em: string }[];
  const idsCli = [...new Set(prontos.map((x) => x.e.cliente_id).filter(Boolean))] as string[];
  const { data: clis } = idsCli.length ? await admin.from("clientes").select("id, wpp_sair_em, sem_beneficios").in("id", idsCli) : { data: [] };
  const fora = new Set(((clis ?? []) as { id: string; wpp_sair_em: string | null; sem_beneficios: boolean | null }[]).filter((c) => c.wpp_sair_em || c.sem_beneficios).map((c) => c.id));
  const cupons = new Map<string, Awaited<ReturnType<typeof cupomDaCampanha>>>();

  let mandou = 0;
  const semLembrete = (id: string) => admin.from("wpp_envios").update({ lembrete_em: new Date().toISOString(), lembrete_ok: false }).eq("id", id).is("lembrete_em", null);
  for (const { e, campanhaId } of prontos) {
    const c = camps.get(campanhaId!)!;
    const chave = foneChave(e.telefone);
    const jaPediu = pedidos.some((p) => p.criado_em >= e.tocou_em! && ((e.cliente_id && p.cliente_id === e.cliente_id) || (chave && foneChave(p.telefone) === chave)));
    if (jaPediu || (e.cliente_id && fora.has(e.cliente_id))) { await semLembrete(e.id); continue; }
    // A janela conta da ÚLTIMA mensagem do cliente (o WhatsApp às vezes manda o número sem o 9).
    const to = telefoneWa(e.telefone);
    if (!to) { await semLembrete(e.id); continue; }
    const sem9 = to.length === 13 ? to.slice(0, 4) + to.slice(5) : to;
    const { data: ult } = await admin.from("whatsapp_mensagens").select("criado_em").eq("direcao", "entrada").in("telefone", [to, sem9])
      .order("criado_em", { ascending: false }).limit(1).maybeSingle();
    const hora = horaDoLembrete({ tocouEm: e.tocou_em!, ultimaMensagemEm: (ult as { criado_em: string } | null)?.criado_em ?? null, horas: c.lembrete_horas, agora });
    if (hora === "cedo") continue;
    if (hora === "fechou") { await semLembrete(e.id); continue; }
    if (!cupons.has(c.id)) cupons.set(c.id, await cupomDaCampanha(admin, emp, c.cupom));
    const cupom = cupons.get(c.id)!;
    // Lembrar de um cupom que já venceu só irrita: fica sem lembrete.
    if (!cupom.valendo) { await semLembrete(e.id); continue; }
    // Marca antes de mandar: duas rodadas juntas não mandam dois lembretes.
    const { data: peguei } = await admin.from("wpp_envios").update({ lembrete_em: new Date().toISOString(), lembrete_ok: false }).eq("id", e.id).is("lembrete_em", null).select("id");
    if (!((peguei as { id: string }[] | null)?.length)) continue;
    const texto = textoDoBotao(c.lembrete_texto, { nome: e.nome, cupom: cupom.codigo, link: linkCardapio({ campanhaId: e.campanha_id, cupom: cupom.codigo }) });
    const r = await enviarTexto(e.telefone, texto);
    if (r.ok) { await admin.from("wpp_envios").update({ lembrete_ok: true }).eq("id", e.id); mandou++; }
  }
  return mandou;
}

/**
 * Carrinho abandonado: de quem dá pra lembrar agora. Montou com a casa aceitando
 * pedido e o mesmo turno ainda aceita; com a casa fechada ninguém recebe (o
 * cupom VOLTA10 ia de quarta à noite pra quem não tinha como pedir, 17/12/2026).
 */
async function carrinhosPraLembrar(admin: Admin, emp: string, clientes: string[], agora = Date.now()): Promise<Set<string>> {
  if (clientes.length === 0) return new Set();
  const { data: cfg, error } = await admin.from("delivery_config").select("aberto, config").eq("empresa_id", emp).maybeSingle();
  if (error || (cfg as { aberto?: boolean | null } | null)?.aberto === false) return new Set();
  const hcfg = lerConfigHorarios((cfg as { config?: unknown } | null)?.config);
  const fechados = await fechadosDoDelivery(admin, emp, agora);
  // Só os recentes: o gatilho olha as últimas 6 horas.
  const carrinhos = await buscarTodas<{ cliente_id: string; atualizado_em: string }>((de, ate) => admin.from("vitrine_carrinhos").select("cliente_id, atualizado_em")
    .eq("empresa_id", emp).is("fechado_em", null).not("cliente_id", "is", null).gte("atualizado_em", new Date(agora - 7 * 3600_000).toISOString()).order("telefone").range(de, ate));
  const quem = new Set(clientes);
  return new Set(carrinhos.filter((c) => quem.has(c.cliente_id) && lembrarCarrinho(hcfg, Date.parse(c.atualizado_em), agora, fechados)).map((c) => c.cliente_id));
}

export async function rodarDisparos() {
  if (!whatsappConfigurado()) return { ok: false as const, motivo: "WhatsApp não configurado" };
  const admin = createAdminClient();
  const { data: cfgs } = await admin.from("wpp_config").select("*");
  const { dow, hhmm } = agoraSP();
  const resumo: Record<string, number> = { gatilhos: 0, campanhas: 0, falhas: 0, lembretes: 0 };

  for (const cfg of (cfgs ?? []) as { empresa_id: string; limite_dia: number; intervalo_auto_dias: number; auto_hora_ini: string; auto_hora_fim: string }[]) {
    const emp = cfg.empresa_id;
    const { count: hoje } = await admin.from("wpp_envios").select("id", { count: "exact", head: true })
      .eq("empresa_id", emp).in("status", ["enviada", "entregue", "lida"]).gte("enviado_em", inicioDoDiaSP());
    let restante = Math.min(POR_RODADA, Math.max(0, cfg.limite_dia - (hoje ?? 0)));
    // Cliente "sem benefícios" (convênio) não recebe promoção (05/12/2026).
    const bloqueados = new Set(
      (await buscarTodas<{ id: string }>((de, ate) => admin.from("clientes").select("id").eq("empresa_id", emp).eq("sem_beneficios", true).order("id").range(de, ate)))
        .map((x) => x.id),
    );

    // ---------- lembretes de quem tocou no botão da campanha (texto livre:
    // não gasta o limite de modelos do dia). Um tropeço aqui não segura o resto.
    if (dentroDaJanela(cfg.auto_hora_ini, cfg.auto_hora_fim, hhmm)) {
      try { resumo.lembretes += await rodarLembretes(admin, emp); } catch { /* segue pros gatilhos e campanhas */ }
    }

    // ---------- gatilhos (primeiro: são respostas a algo que o cliente fez)
    if (restante > 0 && dentroDaJanela(cfg.auto_hora_ini, cfg.auto_hora_fim, hhmm)) {
      const { data: gats } = await admin.from("wpp_gatilhos").select("*").eq("empresa_id", emp).eq("ativo", true).not("modelo", "is", null);
      const ordem = GATILHOS.map((g) => g.chave);
      const lista = ((gats ?? []) as { chave: string; modelo: string; idioma: string; variaveis: string[]; dias: number | null; cupom: string | null; imagem_url: string | null }[])
        .sort((a, b) => ordem.indexOf(a.chave) - ordem.indexOf(b.chave));
      for (const g of lista) {
        if (restante <= 0) break;
        const { data: cands } = await admin.rpc("wpp_candidatos", { p_empresa: emp, p_chave: g.chave, p_dias: g.dias ?? GATILHOS.find((x) => x.chave === g.chave)?.dias?.padrao ?? 0, p_intervalo: cfg.intervalo_auto_dias });
        const candidatos = (cands ?? []) as { cliente_id: string; nome: string; telefone: string; ref: string; extra: Record<string, unknown> | null }[];
        const lembrar = g.chave === "carrinho_abandonado" ? await carrinhosPraLembrar(admin, emp, candidatos.map((c) => c.cliente_id)) : null;
        for (const c of candidatos) {
          if (restante <= 0) break;
          if (lembrar && !lembrar.has(c.cliente_id)) continue;
          if (bloqueados.has(c.cliente_id)) continue;
          const { data: novo } = await admin.from("wpp_envios").insert({
            empresa_id: emp, gatilho: g.chave, ref: c.ref, cliente_id: c.cliente_id, telefone: c.telefone, nome: c.nome, modelo: g.modelo, status: "fila",
          }).select("id").maybeSingle();
          if (!novo) continue; // já existia (outra rodada pegou)
          let saldo: number | null = null;
          if (g.variaveis.includes("cashback_saldo")) {
            const { data: s } = await admin.rpc("cashback_saldo", { p_cliente: c.cliente_id });
            saldo = Number(s ?? 0);
          }
          const params = resolverVariaveis(g.variaveis, { nome: c.nome, link: linkCardapio({ cupom: g.cupom }), cupom: g.cupom, extra: c.extra, saldo });
          const ok = await enviarUm(admin, (novo as { id: string }).id, c.telefone, g.modelo, g.idioma, params, g.imagem_url);
          restante--;
          if (ok) resumo.gatilhos++; else resumo.falhas++;
        }
      }
    }

    // ---------- campanhas
    const { data: camps } = await admin.from("wpp_campanhas").select("*").eq("empresa_id", emp).in("status", ["agendada", "enviando"]).order("lancada_em");
    for (const c of (camps ?? []) as {
      id: string; publico: { tipo?: string; dias?: number; min?: number }; dias: number[]; hora_ini: string; hora_fim: string;
      cupom: string | null; modelo: string; idioma: string; variaveis: string[]; imagem_url: string | null; montada_em: string | null;
      max_envios: number | null;
    }[]) {
      if (!c.dias.includes(dow) || !dentroDaJanela(c.hora_ini, c.hora_fim, hhmm)) continue;
      if (!c.montada_em) {
        // Monta a lista de quem recebe (uma vez, na primeira janela).
        // Em páginas: o banco corta cada consulta em 1000 e "todos" já tem
        // 3,2 mil clientes — o resto ficaria sem a mensagem.
        const pub = await buscarTodas<{ cliente_id: string; nome: string; telefone: string }>((de, ate) =>
          admin.rpc("wpp_publico", { p_empresa: emp, p_tipo: c.publico?.tipo ?? "todos", p_dias: c.publico?.dias ?? null, p_min: c.publico?.min ?? null }).order("cliente_id").range(de, ate),
        );
        const linhas = pub.filter((p) => !bloqueados.has(p.cliente_id)).map((p) => ({
          empresa_id: emp, campanha_id: c.id, cliente_id: p.cliente_id, telefone: p.telefone, nome: p.nome, modelo: c.modelo, status: "fila",
        }));
        // Índice único (campanha, cliente): se uma rodada anterior caiu no meio, o
        // lote repetido só falha e segue — ninguém recebe duas vezes.
        for (let i = 0; i < linhas.length; i += 500) await admin.from("wpp_envios").insert(linhas.slice(i, i + 500));
        await admin.from("wpp_campanhas").update({ montada_em: new Date().toISOString(), total_clientes: linhas.length, status: "enviando" }).eq("id", c.id);
        if (c.max_envios) await equilibrarTeto(admin, c.id, c.max_envios);
      }
      if (restante <= 0) continue;
      // Teto da campanha ("parar depois de N mensagens", 0355): conta tudo o que
      // já saiu, inclusive o que falhou.
      let cota = restante;
      let saiuAntes = 0;
      if (c.max_envios) {
        const { count } = await admin.from("wpp_envios").select("id", { count: "exact", head: true }).eq("campanha_id", c.id).in("status", [...STATUS_SAIU]);
        saiuAntes = count ?? 0;
        cota = Math.min(cota, Math.max(0, c.max_envios - saiuAntes));
      }
      let saiuAgora = 0;
      const { data: fila } = cota > 0
        ? await admin.from("wpp_envios").select("id, cliente_id, telefone, nome").eq("campanha_id", c.id).eq("status", "fila").limit(cota)
        : { data: [] };
      const link = linkCardapio({ campanhaId: c.id, cupom: c.cupom });
      for (const e of (fila ?? []) as { id: string; cliente_id: string | null; telefone: string; nome: string | null }[]) {
        // Marcado sem benefícios depois de a lista ser montada: pula.
        if (e.cliente_id && bloqueados.has(e.cliente_id)) {
          await admin.from("wpp_envios").update({ status: "pulada", erro: "cliente sem benefícios" }).eq("id", e.id);
          continue;
        }
        let saldo: number | null = null;
        if (c.variaveis.includes("cashback_saldo") && e.cliente_id) {
          const { data: s } = await admin.rpc("cashback_saldo", { p_cliente: e.cliente_id });
          saldo = Number(s ?? 0);
        }
        const params = resolverVariaveis(c.variaveis, { nome: e.nome, link, cupom: c.cupom, saldo });
        const ok = await enviarUm(admin, e.id, e.telefone, c.modelo, c.idioma, params, c.imagem_url);
        restante--;
        saiuAgora++;
        if (ok) resumo.campanhas++; else resumo.falhas++;
      }
      // Chegou no teto: quem sobrou fica guardado (volta pra fila se o teto subir).
      if (c.max_envios && saiuAntes + saiuAgora >= c.max_envios) await equilibrarTeto(admin, c.id, c.max_envios);
      const { count: faltam } = await admin.from("wpp_envios").select("id", { count: "exact", head: true }).eq("campanha_id", c.id).eq("status", "fila");
      if ((faltam ?? 0) === 0) await admin.from("wpp_campanhas").update({ status: "concluida", concluida_em: new Date().toISOString() }).eq("id", c.id);
    }
  }
  return { ok: true as const, ...resumo };
}
