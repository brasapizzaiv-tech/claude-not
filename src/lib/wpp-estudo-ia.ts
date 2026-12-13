// Estudo das conversas antigas do WhatsApp (migration 0360): só no servidor.
// O dono pede o estudo na tela da Atendente; a rotina lê a amostra em partes
// com a IA e guarda uma PROPOSTA de "jeito da casa". Nada muda na atendente
// até o dono aprovar o texto. As regras (trocas, amostra, textos) estão em
// wpp-estudo.ts.
import Anthropic from "@anthropic-ai/sdk";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  ESQUEMA_RESUMO, MINIMO_TROCAS, MODELO_ESTUDO, custoEstudo, instrucoesLeitura, instrucoesResumo, lerProposta,
  montarPedidoDoResumo, prepararEstudo, semMeioEmoji,
  type EstadoEstudo, type MsgEstudo, type Preparo, type UsoEstudo,
} from "@/lib/wpp-estudo";

type Admin = ReturnType<typeof createAdminClient>;

const JUNTAS = 3;                 // partes lidas ao mesmo tempo
const COMECA_PARTE_ATE_MS = 150_000;   // depois disso não começa outra parte (a rotina tem 300 s)
const COMECA_RESUMO_ATE_MS = 110_000;  // o resumo final demora mais: só começa com folga
const TEMPO_PARTE_MS = 120_000;
const TEMPO_RESUMO_MS = 170_000;
const TRAVA_MS = 6 * 60_000;
const MAX_TENTATIVAS = 4;

type Parcial = { lote: number; notas: string };
type Estudo = {
  id: string; empresa_id: string; estado: EstadoEstudo; lotes: number; lotes_feitos: number; parciais: Parcial[] | null;
  tentativas: number; tokens_entrada: number; tokens_saida: number; custo_usd: number; criado_em: string;
};

type LinhaHistorico = { telefone: string; direcao: "entrada" | "saida"; tipo: string | null; texto: string | null; enviado_em: string };
const PAGINA = 1000;
const MAX_LINHAS = 300_000;

/**
 * As conversas antigas guardadas até `corte` (o que chegar depois não entra, pra
 * amostra ser a mesma em todas as rodadas do estudo). Lê em páginas até acabar:
 * o histórico passa de 20 mil linhas. Página que falha derruba a rodada, pra não
 * estudar só um pedaço achando que é tudo.
 */
async function carregarHistorico(admin: Admin, emp: string, corte: string): Promise<MsgEstudo[]> {
  const todas: MsgEstudo[] = [];
  for (let de = 0; de < MAX_LINHAS; de += PAGINA) {
    const { data, error } = await admin.from("wpp_historico").select("telefone, direcao, tipo, texto, enviado_em")
      .eq("empresa_id", emp).lte("criado_em", corte).order("enviado_em").order("id").range(de, de + PAGINA - 1);
    if (error) throw new Error(`não deu pra ler as conversas guardadas: ${error.message}`);
    const lote = (data as LinhaHistorico[] | null) ?? [];
    for (const l of lote) todas.push({ telefone: l.telefone, direcao: l.direcao, tipo: l.tipo ?? "text", texto: l.texto, em: Date.parse(l.enviado_em) });
    if (lote.length < PAGINA) break;
  }
  return todas;
}

async function nomeDaLoja(admin: Admin, emp: string) {
  const { data } = await admin.from("empresas").select("nome, nome_curto").eq("id", emp).maybeSingle();
  const e = (data ?? {}) as { nome?: string | null; nome_curto?: string | null };
  return e.nome_curto?.trim() || e.nome?.trim() || "restaurante";
}

/** Começa um estudo: confere se há conversa suficiente e deixa pra rotina ler. */
export async function iniciarEstudo(admin: Admin, emp: string, userId: string | null): Promise<{ ok: true; trocas: number; partes: number } | { ok: false; mensagem: string }> {
  if (!process.env.ANTHROPIC_API_KEY) return { ok: false, mensagem: "Falta a chave da IA neste sistema." };
  const { data: andando } = await admin.from("wpp_ia_estudos").select("id").eq("empresa_id", emp).eq("estado", "lendo").limit(1).maybeSingle();
  if (andando) return { ok: false, mensagem: "Já tem um estudo em andamento. Ele aparece aqui quando terminar." };
  const corte = new Date().toISOString();
  let p: Preparo;
  try { p = prepararEstudo(await carregarHistorico(admin, emp, corte)); }
  catch (e) { return { ok: false, mensagem: e instanceof Error ? e.message : "Não deu pra ler as conversas guardadas." }; }
  if (p.trocas < MINIMO_TROCAS) {
    return { ok: false, mensagem: `Ainda há pouca conversa guardada pra estudar (${p.trocas} trocas de pergunta e resposta; precisa de pelo menos ${MINIMO_TROCAS}).` };
  }
  const { error } = await admin.from("wpp_ia_estudos").insert({
    empresa_id: emp, estado: "lendo", lotes: p.lotes.length, trocas: p.trocas, conversas: p.conversas,
    de_em: p.de ? new Date(p.de).toISOString() : null, ate_em: p.ate ? new Date(p.ate).toISOString() : null,
    modelo: MODELO_ESTUDO, criado_por: userId, criado_em: corte,
  });
  // 23505 = outro clique começou o estudo no mesmo instante.
  if (error) return { ok: false, mensagem: error.code === "23505" ? "Já tem um estudo em andamento." : error.message };
  return { ok: true, trocas: p.trocas, partes: p.lotes.length };
}

type Resposta = { ok: true; texto: string; uso: UsoEstudo } | { ok: false; erro: string; uso: UsoEstudo };

/** Uma chamada à IA, em streaming (as respostas são longas). */
async function chamar(client: Anthropic, p: { sistema: string; conteudo: string; maxTokens: number; esforco: "medium" | "high"; json: boolean; tempoMs: number }): Promise<Resposta> {
  let uso: UsoEstudo = { entrada: 0, saida: 0 };
  try {
    const stream = client.messages.stream({
      model: MODELO_ESTUDO,
      max_tokens: p.maxTokens,
      output_config: p.json ? { effort: p.esforco, format: { type: "json_schema", schema: ESQUEMA_RESUMO } } : { effort: p.esforco },
      system: semMeioEmoji(p.sistema),
      messages: [{ role: "user", content: semMeioEmoji(p.conteudo) }],
    }, { timeout: p.tempoMs, maxRetries: 0 });
    const r = await stream.finalMessage();
    uso = { entrada: (r.usage.input_tokens ?? 0) + (r.usage.cache_read_input_tokens ?? 0) + (r.usage.cache_creation_input_tokens ?? 0), saida: r.usage.output_tokens ?? 0 };
    const texto = r.content.map((b) => (b.type === "text" ? b.text : "")).join("").trim();
    if (r.stop_reason === "refusal") return { ok: false, erro: "a IA se recusou a responder", uso };
    // Anotação cortada pelo limite ainda serve (se veio bastante coisa); resumo cortado não, porque é JSON.
    if (r.stop_reason === "max_tokens" && (p.json || texto.length < 400)) return { ok: false, erro: "a resposta da IA passou do tamanho", uso };
    if (!texto) return { ok: false, erro: "a IA devolveu uma resposta vazia", uso };
    return { ok: true, texto, uso };
  } catch (e) {
    return { ok: false, erro: e instanceof Error ? e.message.slice(0, 300) : "falhou", uso };
  }
}

/** Avança UM estudo o quanto der nesta rodada. */
async function avancar(admin: Admin, client: Anthropic, e: Estudo, inicio: number): Promise<{ partes: number; pronto: boolean; falhas: number; erro: string | null }> {
  const [msgs, loja] = await Promise.all([carregarHistorico(admin, e.empresa_id, e.criado_em), nomeDaLoja(admin, e.empresa_id)]);
  const p: Preparo = prepararEstudo(msgs);
  let parciais = (e.parciais ?? []).filter((x) => x && typeof x.notas === "string" && x.lote < p.lotes.length);
  const uso: UsoEstudo = { entrada: 0, saida: 0 };
  let partes = 0, falhas = 0;
  let erro: string | null = null;
  let chamadas = 0;

  const gravar = async (extra: Record<string, unknown>) => {
    await admin.from("wpp_ia_estudos").update({
      lotes: p.lotes.length, lotes_feitos: parciais.length, parciais, trocas: p.trocas, conversas: p.conversas,
      tokens_entrada: e.tokens_entrada + uso.entrada, tokens_saida: e.tokens_saida + uso.saida,
      custo_usd: Math.round((Number(e.custo_usd) + custoEstudo(uso)) * 100000) / 100000,
      erro, trabalhando_ate: null, ...extra,
    }).eq("id", e.id);
  };

  if (p.trocas < MINIMO_TROCAS) {
    erro = "As conversas guardadas não são mais suficientes pra estudar.";
    parciais = [];
    await gravar({ estado: "erro" });
    return { partes, pronto: false, falhas: 1, erro };
  }

  // 1) As partes que faltam, algumas ao mesmo tempo.
  const feitos = new Set(parciais.map((x) => x.lote));
  const faltam = p.lotes.map((_, i) => i).filter((i) => !feitos.has(i));
  const sistemaLeitura = instrucoesLeitura(loja);
  let proximo = 0;
  const trabalhar = async () => {
    while (proximo < faltam.length && Date.now() - inicio < COMECA_PARTE_ATE_MS) {
      const lote = faltam[proximo++];
      const r = await chamar(client, {
        sistema: sistemaLeitura, conteudo: `Parte ${lote + 1} de ${p.lotes.length}.\n\n${p.lotes[lote]}`,
        maxTokens: 16_000, esforco: "medium", json: false, tempoMs: TEMPO_PARTE_MS,
      });
      chamadas++;
      uso.entrada += r.uso.entrada; uso.saida += r.uso.saida;
      if (r.ok) { parciais = [...parciais, { lote, notas: r.texto.slice(0, 12_000) }]; partes++; }
      else { falhas++; erro ??= r.erro; }
    }
  };
  await Promise.all(Array.from({ length: Math.min(JUNTAS, faltam.length) }, trabalhar));

  // 2) Com todas as partes lidas e tempo de sobra, o resumo final.
  let proposta: { jeito: string; conferir: string[] } | null = null;
  if (parciais.length >= p.lotes.length && Date.now() - inicio < COMECA_RESUMO_ATE_MS) {
    const r = await chamar(client, {
      sistema: instrucoesResumo(loja), conteudo: montarPedidoDoResumo(parciais, p),
      maxTokens: 32_000, esforco: "medium", json: true, tempoMs: TEMPO_RESUMO_MS,
    });
    chamadas++;
    uso.entrada += r.uso.entrada; uso.saida += r.uso.saida;
    proposta = r.ok ? lerProposta(r.texto) : null;
    if (!proposta) { falhas++; erro ??= r.ok ? "a IA devolveu um resumo que não deu pra ler" : r.erro; }
  }

  if (proposta) {
    erro = null;
    const lidas = parciais.length;
    // As anotações já serviram: não ficam guardadas.
    parciais = [];
    await gravar({ estado: "pronto", proposta: proposta.jeito, conferir: proposta.conferir, pronto_em: new Date().toISOString(), lotes_feitos: lidas, tentativas: 0 });
  } else {
    // Rodada que não avançou nada conta como tentativa; depois de 4 seguidas, para.
    const tentativas = partes > 0 ? 0 : falhas > 0 ? e.tentativas + 1 : e.tentativas;
    const parou = tentativas >= MAX_TENTATIVAS;
    // Estudo que parou não guarda as anotações (o próximo começa do zero).
    if (parou) parciais = [];
    await gravar({ tentativas, ...(parou ? { estado: "erro" } : {}) });
  }
  const pronto = !!proposta;

  if (chamadas > 0) {
    // Custo no mesmo registro do Ajudante (sem pessoa e sem texto de cliente).
    try {
      await admin.from("ajudante_uso").insert({
        empresa_id: e.empresa_id, user_id: null, pergunta: `[estudo das conversas do WhatsApp] ${chamadas} chamada(s)`, tela: "/delivery/whatsapp/atendente",
        modelo: MODELO_ESTUDO, tokens_entrada: uso.entrada, tokens_cache_escrita: 0, tokens_cache_leitura: 0,
        tokens_saida: uso.saida, custo_usd: custoEstudo(uso), erro,
      });
    } catch { /* registrar o custo é extra */ }
  }
  return { partes, pronto, falhas, erro };
}

/** A rotina: avança os estudos em andamento. Sem estudo, é uma consulta só. */
export async function avancarEstudos(admin: Admin, inicio = Date.now()): Promise<{ ok: boolean; estudos: number; partes: number; prontos: number; falhas: number; erro: string | null; motivo?: string }> {
  const agora = new Date().toISOString();
  const { data } = await admin.from("wpp_ia_estudos")
    .select("id, empresa_id, estado, lotes, lotes_feitos, parciais, tentativas, tokens_entrada, tokens_saida, custo_usd, criado_em")
    .eq("estado", "lendo").or(`trabalhando_ate.is.null,trabalhando_ate.lt.${agora}`).order("criado_em").limit(3);
  const fila = (data as Estudo[] | null) ?? [];
  const r = { ok: true, estudos: 0, partes: 0, prontos: 0, falhas: 0, erro: null as string | null };
  if (fila.length === 0) return { ...r, motivo: "nenhum estudo em andamento" };
  if (!process.env.ANTHROPIC_API_KEY) return { ...r, motivo: "falta a chave da IA (ANTHROPIC_API_KEY)" };
  const client = new Anthropic({ maxRetries: 0 });
  for (const e of fila) {
    if (Date.now() - inicio > COMECA_PARTE_ATE_MS) break;
    // Trava: só segue quem conseguir marcar o estudo como seu.
    const { data: meu } = await admin.from("wpp_ia_estudos").update({ trabalhando_ate: new Date(Date.now() + TRAVA_MS).toISOString() })
      .eq("id", e.id).eq("estado", "lendo").or(`trabalhando_ate.is.null,trabalhando_ate.lt.${agora}`).select("id").maybeSingle();
    if (!meu) continue;
    r.estudos++;
    try {
      const a = await avancar(admin, client, e, inicio);
      r.partes += a.partes; r.falhas += a.falhas; r.erro ??= a.erro;
      if (a.pronto) r.prontos++;
    } catch (err) {
      r.falhas++;
      r.erro ??= err instanceof Error ? err.message.slice(0, 300) : "falhou";
      await admin.from("wpp_ia_estudos").update({ trabalhando_ate: null, erro: r.erro, tentativas: e.tentativas + 1, ...(e.tentativas + 1 >= MAX_TENTATIVAS ? { estado: "erro", parciais: [] } : {}) }).eq("id", e.id);
    }
  }
  // Tudo falhando (chave errada, IA fora do ar) acende o aviso na Saúde do sistema.
  r.ok = r.falhas === 0 || r.partes > 0 || r.prontos > 0;
  return r;
}

export type SituacaoEstudo = {
  /** O texto aprovado que a atendente lê hoje. */
  jeito: string | null;
  jeitoEm: string | null;
  /** O estudo mais recente que ainda pede atenção (lendo, pronto ou com erro). */
  estudo: {
    id: string; estado: EstadoEstudo; partes: number; partesFeitas: number; trocas: number | null; conversas: number | null;
    de: string | null; ate: string | null; proposta: string | null; conferir: string[]; erro: string | null; custo: number; criadoEm: string;
  } | null;
  /** Há conversa antiga guardada pra estudar? */
  temHistorico: boolean;
  temChave: boolean;
};
