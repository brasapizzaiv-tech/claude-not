import { createClient } from "@/lib/supabase/server";
import { lerMarca } from "@/lib/marca";
import { exigirAcesso } from "@/lib/permissoes-server";
import { diasEntre } from "@/lib/assiduidade-core";
import { hojeSP, lerConfig } from "@/lib/assiduidade-server";
import { carregarBasePonto, type BasePonto } from "@/lib/ponto-dados";
import { acharPorNome } from "@/lib/ponto-core";
import { espelho, inconsistenciasDia } from "@/lib/ponto-relatorio-core";
import { ASSINATURA_DESDE, assinaturasDoCiclo, cicloDoDia, fechamentosDoCiclo, resumoParaAssinar } from "@/lib/ponto-espelho";
import { estadoDoMes, normaisDoMes, rotuloPeriodo, somarDia } from "@/lib/ponto-tela";
import type { TipoJustOpcao } from "./dia";
import { PontoPessoa } from "./pessoa";
import { ResumoPonto, type LinhaResumo } from "./resumo";
import type { CpfSemDono } from "./sem-colaborador";

export const metadata = { title: "Ponto" };
export const dynamic = "force-dynamic";

const DATA = /^\d{4}-\d{2}-\d{2}$/;
const DOW = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
const quandoAss = (iso: string) => new Date(iso).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
type Db = Awaited<ReturnType<typeof createClient>>;

// PONTO (migrations 0221–0223): o mês da folha (21 a 20) de quem bate ponto no
// relógio. Sem `p`, a lista de todo mundo; com `p`, os dias da pessoa. Cada um
// assina o mês fechado no app da equipe (Meu ponto, migration 0254).
export default async function PontoPage({ searchParams }: { searchParams: Promise<{ de?: string; ate?: string; p?: string; inc?: string }> }) {
  await exigirAcesso("/colaboradores");
  const sp = await searchParams;
  const hoje = hojeSP();
  // Sem datas: do dia 21 até hoje.
  const deHoje = cicloDoDia(hoje).de;
  const de = DATA.test(sp.de ?? "") ? (sp.de as string) : deHoje;
  const ate = DATA.test(sp.ate ?? "") && (sp.ate as string) >= de ? (sp.ate as string) : de <= hoje ? hoje : cicloDoDia(de).ate;
  const ciclo = cicloDoDia(de);
  const supabase = await createClient();
  const cfg = await lerConfig(supabase);
  const base = await carregarBasePonto(supabase, de, ate, { incluirInativos: true });
  const naLista = base.pessoas.filter((p) => p.ativo || (base.batidas.get(p.id)?.size ?? 0) > 0);
  const dias = diasEntre(de, ate);

  const espelhoDe = (p: BasePonto["pessoas"][number]) => espelho({
    dias, hoje, horarioDoDia: base.horarioDe(p.id), escala: p.escala, entradas: cfg.entradas, saidas: cfg.saidas,
    batidas: base.batidas.get(p.id) ?? new Map(), folgas: base.folgas.get(p.id) ?? new Set(),
    atestados: base.atestados.get(p.id) ?? new Set(), abonos: base.abonos.get(p.id) ?? new Set(), fechados: base.fechados,
    tolerancia: cfg.tolerancia_batida_min, limite: cfg.limite_diario_min, admissao: p.admissao, desligamento: p.desligamento,
    justificativas: base.justificativas.get(p.id), ajustes: base.ajustes.get(p.id),
  });

  // Fechar e assinar: só um ciclo inteiro (21 a 20) a partir de ASSINATURA_DESDE.
  // O mês em andamento (21 até hoje) também vale, como "Mês aberto".
  const acabou = ate === ciclo.ate && ate < hoje;
  const valeFechar = ciclo.de === de && de >= ASSINATURA_DESDE && (ate === ciclo.ate || (de === deHoje && ate === hoje));
  const podeFechar = valeFechar && acabou;
  const ids = base.pessoas.map((p) => p.id);
  const [assinaturas, fechamentos] = valeFechar
    ? await Promise.all([assinaturasDoCiclo(supabase, de, ciclo.ate, ids), fechamentosDoCiclo(supabase, de, ids)])
    : [new Map(), new Map()];
  const mesDe = (id: string, e: ReturnType<typeof espelho>) => {
    const a = assinaturas.get(id) ?? null;
    return { a, estado: estadoDoMes({ valeFechar, acabou, fechado: fechamentos.has(id), resposta: a?.resposta ?? null, mudou: !!a && a.hash !== resumoParaAssinar(e).hash }) };
  };

  // As setas andam de mês em mês; depois do mês de hoje não tem o que ver.
  const endereco = (o: { de?: string; ate?: string; p?: string }) => {
    const u = new URLSearchParams(Object.entries(o).filter((x): x is [string, string] => !!x[1]));
    return `/colaboradores/ponto?${u.toString()}`;
  };
  const doCiclo = (c: { de: string; ate: string }) => (c.de === deHoje ? {} : { de: c.de, ate: c.ate });
  const antes = cicloDoDia(somarDia(ciclo.de, -1)), depois = cicloDoDia(somarDia(ciclo.ate, 1));
  const padrao = de === deHoje && ate === hoje;
  const periodo = (p?: string) => ({
    rotulo: rotuloPeriodo(de, ate, hoje),
    anterior: endereco({ ...doCiclo(antes), p }),
    proximo: depois.de <= deHoje ? endereco({ ...doCiclo(depois), p }) : null,
  });
  const datas = padrao ? {} : { de, ate };

  const pessoa = sp.p ? base.pessoas.find((p) => p.id === sp.p) : undefined;
  if (pessoa) {
    const e = espelhoDe(pessoa);
    const { a, estado } = mesDe(pessoa.id, e);
    const i = naLista.findIndex((p) => p.id === pessoa.id);
    const vizinho = (n: number) => endereco({ ...datas, p: naLista[(i + n + naLista.length) % naLista.length].id });
    // Cabeçalho do papel: matrícula, cargo, departamento, PIS, admissão e
    // observações (migration 0257). O PIS é dado pessoal: vem da visão que só
    // abre para quem tem Colaboradores (SEC-04).
    const [{ nome: empresa }, { data: fichaRow }, { data: pisRow }, { data: tiposRows }] = await Promise.all([
      lerMarca(),
      supabase.from("colaboradores").select("matricula, funcao, obs_cartao_ponto, departamentos(nome)").eq("id", pessoa.id).maybeSingle(),
      supabase.from("colaboradores_dados").select("pis").eq("id", pessoa.id).maybeSingle(),
      supabase.from("justificativa_tipos").select("id, nome, efeito, tira_premio").eq("ativo", true).order("nome"),
    ]);
    const f = fichaRow as { matricula: string | null; funcao: string | null; obs_cartao_ponto: string | null; departamentos: { nome: string } | { nome: string }[] | null } | null;
    return (
      <PontoPessoa
        key={`${pessoa.id}|${de}|${ate}`}
        pessoa={{ id: pessoa.id, nome: pessoa.nome, ativo: pessoa.ativo }}
        ficha={{
          cpf: pessoa.cpf, admissao: pessoa.admissao, matricula: f?.matricula ?? null, funcao: f?.funcao ?? null, obs: f?.obs_cartao_ponto ?? null,
          pis: (pisRow as { pis: string | null } | null)?.pis ?? null,
          departamento: (Array.isArray(f?.departamentos) ? f?.departamentos[0]?.nome : f?.departamentos?.nome) ?? null,
        }}
        linhas={e.linhas} totais={e.totais} regras={cfg.inconsistencias} tipos={(tiposRows ?? []) as TipoJustOpcao[]}
        periodo={periodo(pessoa.id)} de={de} ate={ate} voltar={endereco(datas)}
        posicao={i < 0 ? null : { n: i + 1, de: naLista.length }} vizinhos={i < 0 ? null : { anterior: vizinho(-1), proximo: vizinho(1) }}
        estado={estado} podeFechar={podeFechar} soProblemas={sp.inc === "1"} empresa={empresa}
        resposta={a ? { resposta: a.resposta, comentario: a.comentario, quando: quandoAss(a.criado_em) } : null}
      />
    );
  }

  const linhas: LinhaResumo[] = naLista.map((p) => {
    const e = espelhoDe(p);
    const { a, estado } = mesDe(p.id, e);
    const problemas = e.linhas.map((l) => inconsistenciasDia(l, cfg.inconsistencias)).filter((r) => r.length);
    return {
      id: p.id, nome: p.nome, ativo: p.ativo, horario: base.horarioNomeDe(p.id, ate < hoje ? ate : hoje) ?? "Sem horário", href: endereco({ ...datas, p: p.id }),
      dias: e.totais.diasTrabalhados, normais: normaisDoMes(e.totais), falta: e.totais.faltante, extra: e.totais.extra,
      problemas: problemas.length, faltaVermelha: problemas.some((r) => r.some((x) => x.campo !== "extra")),
      mes: estado, comentario: a?.comentario ?? null,
    };
  });
  const sem = await batidasSemDono(supabase);
  return <ResumoPonto linhas={linhas} periodo={periodo()} de={de} ate={ate} podeFechar={podeFechar} valeFechar={valeFechar} semDono={sem.lista} colaboradores={sem.colaboradores} />;
}

/** Batidas com CPF fora do cadastro (não viram presença até alguém dizer de quem são). */
async function batidasSemDono(supabase: Db) {
  const horasDe = new Map<string, string[]>();
  const nomeRelogio = new Map<string, string>();
  // De 1000 em 1000: o Supabase corta cada consulta em 1000 linhas.
  for (let ini = 0; ini < 20000; ini += 1000) {
    const { data } = await supabase.from("ponto_batidas").select("cpf, nome, data_hora").is("colaborador_id", null).eq("desconsiderada", false)
      .order("data_hora", { ascending: false }).order("id").range(ini, ini + 999);
    const pagina = (data as { cpf: string; nome: string | null; data_hora: string }[]) ?? [];
    for (const b of pagina) {
      horasDe.set(b.cpf, [...(horasDe.get(b.cpf) ?? []), b.data_hora]);
      if (b.nome?.trim() && !nomeRelogio.has(b.cpf)) nomeRelogio.set(b.cpf, b.nome.trim());
    }
    if (pagina.length < 1000) break;
  }
  if (!horasDe.size) return { lista: [], colaboradores: [] };
  // "Qui 16/10 08:03" no fuso de Brasília.
  const quando = (iso: string) => {
    const local = new Date(new Date(iso).getTime() - 3 * 3600000), t = local.toISOString();
    return `${DOW[local.getUTCDay()]} ${t.slice(8, 10)}/${t.slice(5, 7)} ${t.slice(11, 16)}`;
  };
  const { data: cols } = await supabase.from("colaboradores_dados").select("id, nome, cpf").eq("ativo", true).order("nome");
  const colaboradores = ((cols as { id: string; nome: string; cpf: string | null }[]) ?? []).map((c) => ({ id: c.id, nome: c.nome, temCpf: String(c.cpf ?? "").replace(/\D/g, "").length === 11 }));
  // O nome que está no relógio já sugere de quem é (só entre quem ainda não tem CPF).
  const semCpf = colaboradores.filter((c) => !c.temCpf);
  const lista: CpfSemDono[] = [...horasDe.entries()].filter(([cpf]) => /^\d{11}$/.test(cpf)).map(([cpf, horas]) => {
    const nome = nomeRelogio.get(cpf) ?? null;
    return { cpf, nome, sugestao: nome ? acharPorNome(nome, semCpf)?.id ?? null : null, batidas: horas.length, ultimas: horas.slice(0, 4).map(quando) };
  });
  return { lista, colaboradores };
}
