import { after, NextResponse } from "next/server";
import type { createAdminClient } from "@/lib/supabase/admin";
import { agoraBR, parseLista, type Cfg } from "@/lib/marmitas-regras";
import { ERRADAS, FIM_ERRADA, erradaAberta, lerAvaliacao, lerErrada, lerVoto, marmitaParaAvaliar, type Opcao } from "@/lib/kern-pesquisa";
import { chaveVapid, lerOpcoesKern } from "@/lib/kern-avisos";
import { guardarFotoErrada } from "@/lib/kern-foto";
import { chavesValidas, enderecoDeAviso } from "@/lib/web-push";
import { notificarColaboradores } from "@/lib/push";
import { registrarErro } from "@/lib/saude";

// Parte aberta (sem senha) da pesquisa e dos avisos do app da Kern. A pessoa
// só escolhe o nome, como no pedido; por isso nada aqui devolve o que os
// outros responderam, e tudo é conferido de novo contra o pedido de verdade.
type Db = ReturnType<typeof createAdminClient>;

const json = (o: unknown, s = 200) => NextResponse.json(o, { status: s });
const erro = (m: string, s = 400) => json({ erro: m }, s);
const MAX_CELULARES = 5;

type LinhaPedido = { id: string; empresa_id: string; data: string; numero: number | null; filial: string; cliente: string; pratos: string | null; proteina: string | null; salada: string | null };
const lerPedido = (p: LinhaPedido) => ({ ...p, pratos: parseLista(p.pratos), proteina: p.proteina || "", salada: p.salada && p.salada !== "0" ? (p.salada === "1" ? "Salada" : p.salada) : "" });

async function ultimosPedidos(db: Db, colaboradorId: string) {
  const { data, error } = await db.from("mkt_pedidos").select("id, empresa_id, data, numero, filial, cliente, pratos, proteina, salada")
    .eq("colaborador_id", colaboradorId).order("data", { ascending: false }).limit(4);
  if (error) throw new Error(`pedidos da pessoa: ${error.message}`);
  return ((data ?? []) as LinhaPedido[]).map(lerPedido);
}

async function votacaoAberta(db: Db, hoje: string) {
  const { data } = await db.from("mkt_votacoes").select("id, empresa_id, opcoes, ate").is("encerrada_em", null).gte("ate", hoje).limit(1).maybeSingle();
  return data as { id: string; empresa_id: string; opcoes: Opcao[]; ate: string } | null;
}

/** O que vai junto do /publico para a tela saber quais botões mostrar. Nunca derruba o pedido. */
export async function extrasPublico(db: Db, cfg: Cfg) {
  try {
    const ag = agoraBR();
    const o = await lerOpcoesKern(db);
    if (!o.empresaId) return {};
    const [v, chave, { count }] = await Promise.all([
      votacaoAberta(db, ag.data),
      chaveVapid(db, o.empresaId),
      db.from("mkt_pedidos").select("id", { count: "exact", head: true }).eq("data", ag.data),
    ]);
    return {
      pesquisa: o.pesquisa,
      errada: o.errada && (count ?? 0) > 0 && erradaAberta(ag, cfg.horaEntrega),
      votacao: v ? { id: v.id, ate: v.ate } : null,
      avisos: chave ? { chave: chave.publica, minutos: o.minutosFecha } : null,
    };
  } catch (e) {
    await registrarErro("marmitas:pesquisa", e);
    return {};
  }
}

export async function rotaPesquisa(db: Db, cfg: Cfg, path: string, method: string, url: URL, body: Record<string, unknown> | null): Promise<NextResponse | null> {
  if (!path.startsWith("/api/publico/")) return null;
  const ag = agoraBR();
  const pessoa = (id: unknown) => cfg.colaboradores.find((c) => c.id === String(id ?? "")) ?? null;

  // Nomes para escolher: todos, ou só quem pediu marmita para hoje.
  if (path === "/api/publico/nomes" && method === "GET") {
    let lista = cfg.colaboradores;
    if (url.searchParams.get("de") === "hoje") {
      const { data, error } = await db.from("mkt_pedidos").select("colaborador_id").eq("data", ag.data).limit(1000);
      if (error) throw new Error(`quem pediu hoje: ${error.message}`);
      const ids = new Set((data ?? []).map((x) => x.colaborador_id));
      lista = lista.filter((c) => ids.has(c.id));
    }
    const vezes = new Map<string, number>();
    const k = (n: string) => n.trim().toLowerCase();
    for (const c of lista) vezes.set(k(c.nome), (vezes.get(k(c.nome)) ?? 0) + 1);
    return json(lista.map((c) => ({ id: c.id, nome: c.nome, ...((vezes.get(k(c.nome)) ?? 0) > 1 && c.matricula ? { final: c.matricula.slice(-2) } : {}) })));
  }

  if (path === "/api/publico/pessoa" && method === "GET") {
    const c = pessoa(url.searchParams.get("id"));
    if (!c) return erro("Nome não encontrado na lista", 404);
    const [o, peds, v] = await Promise.all([lerOpcoesKern(db), ultimosPedidos(db, c.id), votacaoAberta(db, ag.data)]);
    const ids = peds.map((p) => p.id);
    const [{ data: avs, error: eAv }, { data: err }] = await Promise.all([
      db.from("mkt_avaliacoes").select("pedido_id").in("pedido_id", ids),
      db.from("mkt_erradas").select("pedido_id").in("pedido_id", ids),
    ]);
    if (eAv) throw new Error(`avaliações: ${eAv.message}`);
    const pend = o.pesquisa ? marmitaParaAvaliar(peds, new Set((avs ?? []).map((a) => a.pedido_id as string)), ag, cfg.horaEntrega) : null;
    const deHoje = peds.find((p) => p.data === ag.data);
    const mostra = (p: (typeof peds)[number]) => ({ id: p.id, data: p.data, numero: p.numero, filial: p.filial, pratos: p.pratos, proteina: p.proteina, salada: p.salada });
    return json({
      avaliar: pend ? mostra(pend) : null,
      hoje: deHoje ? { ...mostra(deHoje), avisou: (err ?? []).some((e) => e.pedido_id === deHoje.id) } : null,
      // O voto não volta daqui: a rota é aberta e outra pessoa veria. Quem votou
      // tem o seu guardado no próprio celular.
      votacao: v ? { id: v.id, ate: v.ate, opcoes: v.opcoes } : null,
    });
  }

  if (path === "/api/publico/avaliacao" && method === "POST") {
    const c = pessoa(body?.colaboradorId);
    if (!c) return erro("Nome não encontrado na lista", 404);
    const p = (await ultimosPedidos(db, c.id)).find((x) => x.id === body?.pedidoId);
    if (!p || !marmitaParaAvaliar([p], new Set(), ag, cfg.horaEntrega)) return erro("Essa marmita não pode mais ser avaliada.", 409);
    const r = lerAvaliacao(body, p);
    if ("erro" in r) return erro(r.erro);
    const { error } = await db.from("mkt_avaliacoes").insert({ empresa_id: p.empresa_id, pedido_id: p.id, data: p.data, filial: p.filial, colaborador_id: c.id, cliente: p.cliente, ...r });
    // Dois toques: a primeira resposta já valeu.
    if (error && error.code !== "23505") throw new Error(`gravar avaliação: ${error.message}`);
    return json({ ok: true, repetida: !!error });
  }

  if (path === "/api/publico/errada" && method === "POST") {
    const c = pessoa(body?.colaboradorId);
    if (!c) return erro("Nome não encontrado na lista", 404);
    const o = await lerOpcoesKern(db);
    if (!o.errada || !erradaAberta(ag, cfg.horaEntrega)) return erro(`Dá para avisar das ${cfg.horaEntrega} às ${FIM_ERRADA}. Depois disso, fale com quem recebe as marmitas na sua loja.`, 409);
    const p = (await ultimosPedidos(db, c.id)).find((x) => x.data === ag.data);
    if (!p) return erro("Não achei marmita sua para hoje.", 409);
    const r = lerErrada(body);
    if ("erro" in r) return erro(r.erro);
    const { data: novo, error } = await db.from("mkt_erradas").insert({ empresa_id: p.empresa_id, pedido_id: p.id, data: p.data, filial: p.filial, numero: p.numero, cliente: p.cliente, ...r }).select("id").single();
    if (error?.code === "23505") return json({ ok: true, repetida: true });
    if (error) throw new Error(`gravar marmita errada: ${error.message}`);
    const comFoto = body?.foto ? await guardarFotoErrada(db, { id: novo.id as string, empresa_id: p.empresa_id, data: p.data }, body.foto) : false;
    after(async () => {
      if (!o.avisar.length) return;
      const n = await notificarColaboradores(o.avisar, {
        titulo: `Marmita errada na Kern: ${p.filial}${p.numero != null ? ` nº ${p.numero}` : ""}`,
        corpo: `${p.cliente}: ${ERRADAS[r.tipo].toLowerCase()}.${r.comentario ? ` ${r.comentario}` : ""}${comFoto ? " (tem foto no painel)" : ""}`,
      });
      if (!n) await registrarErro("marmitas:errada", "ninguém recebeu o aviso no celular (confira quem está marcado em Delivery > Kern > Pesquisa)");
    });
    return json({ ok: true, numero: p.numero, filial: p.filial, foto: comFoto });
  }

  if (path === "/api/publico/voto" && method === "POST") {
    const c = pessoa(body?.colaboradorId);
    if (!c) return erro("Nome não encontrado na lista", 404);
    const v = await votacaoAberta(db, ag.data);
    if (!v || v.id !== body?.votacaoId) return erro("Essa votação já terminou.", 409);
    const r = lerVoto(body, v.opcoes);
    if ("erro" in r) return erro(r.erro);
    const { error } = await db.from("mkt_votos").upsert({ votacao_id: v.id, empresa_id: v.empresa_id, colaborador_id: c.id, ...r, atualizado_em: new Date().toISOString() }, { onConflict: "votacao_id,colaborador_id" });
    if (error) throw new Error(`gravar voto: ${error.message}`);
    return json({ ok: true });
  }

  if (path === "/api/publico/avisos" && method === "POST") {
    const c = pessoa(body?.colaboradorId);
    if (!c) return erro("Nome não encontrado na lista", 404);
    const d = { endereco: String(body?.endereco ?? ""), p256dh: String(body?.p256dh ?? ""), auth: String(body?.auth ?? "") };
    if (!enderecoDeAviso(d.endereco) || !chavesValidas(d)) return erro("Este navegador não aceita avisos. Abra pelo Chrome.");
    const o = await lerOpcoesKern(db);
    if (!o.empresaId) return erro("Avisos indisponíveis agora.", 503);
    const { error } = await db.from("mkt_dispositivos").upsert({ empresa_id: o.empresaId, colaborador_id: c.id, ...d, avisa_abrir: body?.abrir !== false, avisa_fechar: body?.fechar !== false, visto_em: new Date().toISOString() }, { onConflict: "endereco" });
    if (error) throw new Error(`gravar celular: ${error.message}`);
    const { data: dela } = await db.from("mkt_dispositivos").select("id").eq("colaborador_id", c.id).order("visto_em", { ascending: false }).limit(50);
    const sobra = (dela ?? []).slice(MAX_CELULARES).map((x) => x.id as string);
    if (sobra.length) await db.from("mkt_dispositivos").delete().in("id", sobra);
    return json({ ok: true });
  }
  if (path === "/api/publico/avisos/desligar" && method === "POST") {
    const { error } = await db.from("mkt_dispositivos").delete().eq("endereco", String(body?.endereco ?? ""));
    if (error) throw new Error(`desligar avisos: ${error.message}`);
    return json({ ok: true });
  }
  return null;
}
