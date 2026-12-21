import type { createAdminClient } from "@/lib/supabase/admin";
import { getCfg } from "@/lib/marmitas-cfg";
import { agoraBR, fmtDia, parseLista, resolveCardapioHoje, type Cfg } from "@/lib/marmitas-regras";
import { avisosDevidos } from "@/lib/kern-pesquisa";
import { enviarAviso } from "@/lib/push";

// Avisos no aplicativo Motelli Marmitas de quem pede marmita (0371): "abriram" e "estão fechando".
// A rotina roda de 5 em 5 minutos; a tabela mkt_avisos_envios garante que cada
// aviso saia uma vez só por dia de entrega.
type Db = ReturnType<typeof createAdminClient>;

export const MINUTOS_FECHA = 30;

export type OpcoesKern = { empresaId: string | null; pesquisa: boolean; errada: boolean; avisar: string[]; minutosFecha: number };

export async function lerOpcoesKern(db: Db): Promise<OpcoesKern> {
  const { data, error } = await db.from("mkt_config").select("chave, valor, empresa_id").in("chave", ["colaboradores", "pesquisaLigada", "erradaLigada", "pesquisaAvisar", "avisoFecharMin"]);
  if (error) throw new Error(`configuração do Kern: ${error.message}`);
  const linhas = (data ?? []) as { chave: string; valor: string; empresa_id: string }[];
  const m = new Map(linhas.map((l) => [l.chave, l.valor]));
  const minutos = Number(m.get("avisoFecharMin") ?? MINUTOS_FECHA);
  return {
    empresaId: linhas.find((l) => l.chave === "colaboradores")?.empresa_id ?? null,
    pesquisa: (m.get("pesquisaLigada") ?? "1") === "1",
    errada: (m.get("erradaLigada") ?? "1") === "1",
    avisar: parseLista(m.get("pesquisaAvisar")),
    minutosFecha: Number.isFinite(minutos) ? Math.min(Math.max(minutos, 0), 120) : MINUTOS_FECHA,
  };
}

function textoDoAviso(cfg: Cfg, tipo: "abre" | "fecha", data: string, faltam: number) {
  if (tipo === "fecha") return { titulo: `Faltam ${faltam} minutos para pedir a marmita`, corpo: `Você ainda não pediu a de hoje. Os pedidos fecham às ${cfg.horaLimite}.` };
  const carnes = resolveCardapioHoje(cfg, data).proteinas;
  return { titulo: `Pedidos abertos para ${fmtDia(data)}`, corpo: `${carnes.length ? `Tem ${carnes.map((c) => c.toLowerCase()).join(" ou ")}. ` : ""}Peça até ${cfg.horaLimite} do dia da entrega.` };
}

export async function rodarAvisosKern(db: Db): Promise<{ ok: boolean; detalhe: string; enviados: number }> {
  const o = await lerOpcoesKern(db);
  if (!o.empresaId) return { ok: true, detalhe: "sem app de marmitas", enviados: 0 };
  const cfg = await getCfg(db);
  const devidos = avisosDevidos(cfg, agoraBR(), o.minutosFecha);
  if (!devidos.length) return { ok: true, detalhe: "nada para avisar agora", enviados: 0 };

  let enviados = 0, falhas = 0;
  const feitos: string[] = [];
  for (const a of devidos) {
    const { data: disp, error: eDisp } = await db.from("mkt_dispositivos").select("colaborador_id, token")
      .eq("empresa_id", o.empresaId).eq(a.tipo === "abre" ? "avisa_abrir" : "avisa_fechar", true).order("id").limit(1000);
    if (eDisp) throw new Error(`celulares: ${eDisp.message}`);
    // Reserva o aviso ANTES de mandar: se a rotina rodar duas vezes, só uma manda.
    const { error: eTrava } = await db.from("mkt_avisos_envios").insert({ empresa_id: o.empresaId, data: a.data, tipo: a.tipo });
    if (eTrava?.code === "23505") continue;
    if (eTrava) throw new Error(`trava do aviso: ${eTrava.message}`);
    const { data: ped, error: ePed } = await db.from("mkt_pedidos").select("colaborador_id").eq("empresa_id", o.empresaId).eq("data", a.data).limit(1000);
    // Sem saber quem já pediu, é melhor não mandar do que cobrar quem pediu.
    if (ePed) throw new Error(`pedidos do dia: ${ePed.message}`);
    const jaPediu = new Set(((ped ?? []) as { colaborador_id: string | null }[]).map((p) => p.colaborador_id));
    const naLista = new Set(cfg.colaboradores.map((c) => c.id));
    const alvo = ((disp ?? []) as { token: string; colaborador_id: string }[]).filter((d) => naLista.has(d.colaborador_id) && !jaPediu.has(d.colaborador_id)).map((d) => d.token);
    if (alvo.length) {
      const aviso = { ...textoDoAviso(cfg, a.tipo, a.data, a.faltam), tag: `marmita-${a.tipo}`, segundos: a.tipo === "fecha" ? a.faltam * 60 : 6 * 3600 };
      const mortos: string[] = [];
      let ok = 0;
      for (let i = 0; i < alvo.length; i += 50) {
        const r = await enviarAviso(alvo.slice(i, i + 50), aviso);
        ok += r.enviados; mortos.push(...r.mortos);
      }
      const ruins = alvo.length - ok - mortos.length;
      if (mortos.length) await db.from("mkt_dispositivos").delete().in("token", mortos);
      await db.from("mkt_avisos_envios").update({ enviados: ok, falhas: ruins }).eq("empresa_id", o.empresaId).eq("data", a.data).eq("tipo", a.tipo);
      enviados += ok; falhas += ruins;
    }
    feitos.push(a.tipo === "abre" ? "pedidos abertos" : "pedidos fechando");
  }
  // Um celular com problema é normal; todos falhando é defeito nosso.
  return { ok: !(falhas > 0 && enviados === 0), detalhe: feitos.length ? `${feitos.join(" e ")}: ${enviados} enviado(s), ${falhas} falha(s)` : "já tinha saído", enviados };
}
