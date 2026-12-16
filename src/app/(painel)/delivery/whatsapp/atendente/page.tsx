import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { empresaAtualId } from "@/lib/empresa";
import { buscarTodas } from "@/lib/supabase/todas";
import { foneChave } from "@/lib/telefone";
import { atendenteConfigurada, dadosDaCasa } from "@/lib/wpp-atendente-ia";
import { montarBlocoPedir } from "@/lib/wpp-pedido";
import { dadosParaPedir } from "@/lib/wpp-pedido-ia";
import { situacaoHistorico, type SituacaoHistorico } from "@/lib/wpp-historico-meta";
import type { SituacaoEstudo } from "@/lib/wpp-estudo-ia";
import type { EstadoEstudo } from "@/lib/wpp-estudo";
import { ASSUNTOS, comAutomaticas, lerAssuntosLiberados, lerModoIA, montarConhecimento, respostasDaEquipe, resumoRascunhos, textosAutomaticos, type MsgConversa } from "@/lib/wpp-atendente";
import type { RascunhoTela } from "./rascunho";
import { DIAS, POR_TELA, TelaAtendente, VER, type Ver } from "./tela";

export const metadata = { title: "Atendente · WhatsApp" };
export const dynamic = "force-dynamic";

const dataHora = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
const soHora = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" });
const quando = (iso: string) => dataHora.format(new Date(iso)).replace(",", "");

type Linha = {
  id: string; telefone: string; nome: string | null; ate_em: string; pergunta: string; assunto: string | null; acao: string | null;
  resposta: string | null; faltou: string | null; erro: string | null; avaliacao: "boa" | "ruim" | "corrigida" | null; avaliacao_nota: string | null;
  resposta_corrigida: string | null; envio: "enviando" | "enviada" | "falhou" | null; envio_em: string | null; envio_motivo: string | null;
  pedido_passo: "resumo" | "criando" | "criado" | "falhou" | null;
};
type Resumo = { assunto: string | null; acao: string | null; avaliacao: string | null; erro: string | null; faltou: string | null; custo_usd: number | null; envio: string | null };

export default async function AtendentePage({ searchParams }: { searchParams: Promise<{ ver?: string; assunto?: string }> }) {
  const sp = await searchParams;
  const ver: Ver = VER.some((v) => v.chave === sp.ver) ? (sp.ver as Ver) : "avaliar";
  const assunto = ASSUNTOS.some((a) => a.chave === sp.assunto) ? sp.assunto! : null;
  const supabase = await createClient();
  const desde = new Date(new Date().getTime() - DIAS * 86400_000).toISOString();

  let lista = supabase.from("wpp_ia_rascunhos")
    .select("id, telefone, nome, ate_em, pergunta, assunto, acao, resposta, faltou, erro, avaliacao, avaliacao_nota, resposta_corrigida, envio, envio_em, envio_motivo, pedido_passo")
    .gte("criado_em", desde).order("ate_em", { ascending: false }).limit(POR_TELA);
  if (ver === "avaliar") lista = lista.is("avaliacao", null).is("erro", null);
  if (ver === "boas") lista = lista.eq("avaliacao", "boa");
  if (ver === "corrigidas") lista = lista.eq("avaliacao", "corrigida");
  if (ver === "ruins") lista = lista.eq("avaliacao", "ruim");
  if (ver === "faltou") lista = lista.not("faltou", "is", null);
  if (assunto) lista = lista.eq("assunto", assunto);

  const [{ data: cfg }, resumoRows, { data: linhasRaw }, { data: ecos }, { data: estudoRaw }] = await Promise.all([
    supabase.from("wpp_config").select("ia_modo, ia_conhecimento, ia_jeito, ia_jeito_em, ia_assuntos, ia_avisa_espera, ia_pedidos").maybeSingle(),
    buscarTodas<Resumo>((de, ate) => supabase.from("wpp_ia_rascunhos").select("assunto, acao, avaliacao, erro, faltou, custo_usd, envio").gte("criado_em", desde).order("criado_em", { ascending: false }).order("id").range(de, ate)),
    lista,
    // Já chegou alguma resposta mandada pelo celular da loja? (só olha o período, pelo índice de 0358)
    supabase.from("whatsapp_mensagens").select("id").eq("direcao", "saida").eq("payload->>origem", "celular").gte("criado_em", desde).limit(1),
    // O estudo das conversas antigas que ainda pede atenção (0360).
    supabase.from("wpp_ia_estudos").select("id, estado, lotes, lotes_feitos, trocas, conversas, de_em, ate_em, proposta, conferir, erro, custo_usd, criado_em")
      .in("estado", ["lendo", "pronto", "erro"]).order("criado_em", { ascending: false }).limit(1).maybeSingle(),
  ]);
  const c = (cfg ?? {}) as { ia_modo?: string; ia_conhecimento?: string | null; ia_jeito?: string | null; ia_jeito_em?: string | null; ia_assuntos?: unknown; ia_avisa_espera?: boolean | null; ia_pedidos?: boolean | null };
  const modo = lerModoIA(c.ia_modo);
  const linhas = (linhasRaw as Linha[] | null) ?? [];
  const escutaCelular = (ecos?.length ?? 0) > 0;

  // O que a equipe respondeu pelo celular depois de cada rascunho da tela.
  const conversas = new Map<string, MsgConversa[]>();
  if (escutaCelular && linhas.length > 0) {
    const ini = linhas[linhas.length - 1].ate_em;
    const fim = new Date(Date.parse(linhas[0].ate_em) + 3 * 3600_000).toISOString();
    const chaves = new Set(linhas.map((l) => foneChave(l.telefone)));
    const msgs = await buscarTodas<{ id: string; direcao: "entrada" | "saida"; telefone: string; texto: string | null; template: string | null; payload: { tipo?: string | null; origem?: string | null } | null; criado_em: string }>(
      (de, ate) => supabase.from("whatsapp_mensagens").select("id, direcao, telefone, texto, template, payload, criado_em").gte("criado_em", ini).lte("criado_em", fim).order("criado_em").order("id").range(de, ate),
    );
    for (const m of msgs) {
      const k = foneChave(m.telefone);
      if (!k || !chaves.has(k)) continue;
      conversas.set(k, [...(conversas.get(k) ?? []), { id: m.id, direcao: m.direcao, texto: m.texto, tipo: m.direcao === "entrada" ? m.payload?.tipo ?? "text" : null, em: Date.parse(m.criado_em), modelo: m.template, origem: m.direcao === "saida" ? m.payload?.origem ?? null : null }]);
    }
    // A saudação automática do celular não é resposta da equipe.
    const automaticos = textosAutomaticos([...conversas.values()]);
    for (const [k, v] of conversas) conversas.set(k, comAutomaticas(v, automaticos));
  }
  const cartoes: RascunhoTela[] = linhas.map((l) => {
    const primeiro = String(l.nome ?? "").trim().split(/\s+/)[0] || "Cliente";
    const k = foneChave(l.telefone);
    return {
      id: l.id, quem: `${primeiro} · final ${l.telefone.replace(/\D/g, "").slice(-4)}`, quando: quando(l.ate_em),
      pergunta: l.pergunta, assunto: l.assunto, acao: l.acao, resposta: l.resposta, faltou: l.faltou, erro: l.erro,
      avaliacao: l.avaliacao, avaliacaoNota: l.avaliacao_nota, corrigida: l.resposta_corrigida,
      envio: l.envio ? { estado: l.envio, quando: l.envio_em ? soHora.format(new Date(l.envio_em)) : null } : null, envioMotivo: l.envio_motivo, pedido: l.pedido_passo,
      equipe: escutaCelular
        ? respostasDaEquipe((k && conversas.get(k)) || [], Date.parse(l.ate_em)).slice(0, 5).map((m) => ({ quando: soHora.format(new Date(m.em)), texto: String(m.texto ?? "").slice(0, 600) }))
        : null,
    };
  });

  const r = resumoRascunhos(resumoRows);
  const custo = resumoRows.reduce((s, x) => s + (Number(x.custo_usd) || 0), 0);
  const contador: Record<Ver, number> = {
    avaliar: resumoRows.filter((x) => !x.erro && !x.avaliacao).length,
    todas: resumoRows.length,
    boas: resumoRows.filter((x) => x.avaliacao === "boa").length,
    corrigidas: resumoRows.filter((x) => x.avaliacao === "corrigida").length,
    ruins: resumoRows.filter((x) => x.avaliacao === "ruim").length,
    faltou: resumoRows.filter((x) => x.faltou).length,
  };
  const faltas = [...new Set(resumoRows.map((x) => x.faltou?.trim()).filter((x): x is string => !!x))].slice(0, 8);

  // O que a IA lê do cadastro (horários, taxa, cardápio): pra conferir aqui.
  let leitura: string | null = null;
  let historico: SituacaoHistorico | null = null;
  const emp = await empresaAtualId();
  if (emp) {
    const admin = createAdminClient();
    try { leitura = montarConhecimento((await dadosDaCasa(admin, emp, { daCasa: c.ia_conhecimento ?? null, jeito: c.ia_jeito ?? null })).dados); } catch { leitura = null; }
    // Com o pedido pela conversa ligado, mostra também o que ela pode anotar hoje.
    if (leitura && c.ia_pedidos === true) { try { leitura += `\n\n${montarBlocoPedir(await dadosParaPedir(admin, emp))}`; } catch { /* fica sem o bloco */ } }
    // Histórico antigo do celular (0359): só os números, nada de conversa.
    try { historico = await situacaoHistorico(admin, emp); } catch { historico = null; }
  }

  const e = estudoRaw as {
    id: string; estado: EstadoEstudo; lotes: number; lotes_feitos: number; trocas: number | null; conversas: number | null; de_em: string | null; ate_em: string | null;
    proposta: string | null; conferir: unknown; erro: string | null; custo_usd: number | null; criado_em: string;
  } | null;
  const estudo: SituacaoEstudo = {
    jeito: c.ia_jeito ?? null, jeitoEm: c.ia_jeito_em ?? null,
    estudo: e ? {
      id: e.id, estado: e.estado, partes: e.lotes, partesFeitas: e.lotes_feitos, trocas: e.trocas, conversas: e.conversas, de: e.de_em, ate: e.ate_em,
      proposta: e.proposta, conferir: Array.isArray(e.conferir) ? e.conferir.filter((x): x is string => typeof x === "string") : [],
      erro: e.erro, custo: Number(e.custo_usd) || 0, criadoEm: e.criado_em,
    } : null,
    temHistorico: (historico?.mensagens ?? 0) > 0, temChave: atendenteConfigurada(),
  };

  return (
    <TelaAtendente
      ver={ver} assunto={assunto} contador={contador} cartoes={cartoes} noPeriodo={resumoRows.length} cheio={linhas.length === POR_TELA}
      modo={modo} assuntos={lerAssuntosLiberados(c.ia_assuntos)} avisaEspera={c.ia_avisa_espera === true} pedidos={c.ia_pedidos === true} conhecimento={c.ia_conhecimento ?? null} temChave={atendenteConfigurada()} escutaCelular={escutaCelular}
      r={r} custo={custo} faltas={faltas} leitura={leitura} historico={historico} estudo={estudo}
    />
  );
}
