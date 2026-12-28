import { createClient } from "@/lib/supabase/server";
import { diasDaSemana, segundaDe, somarDias } from "@/lib/equipe";
import { hojeSP } from "@/lib/etiqueta-vencimentos";
import type { Pessoa } from "./linha";
import { SemanaClient } from "./semana";
import { descontoDezPadrao, sincronizarDezDoCaixa } from "@/lib/dez-caixa";
import { cofreIniciado, saldoAtual } from "@/lib/cofre-core";
import { empresaAtualId } from "@/lib/empresa";
import { buscarPorLotesOuErro, buscarTodasOuErro } from "@/lib/supabase/todas";

export const dynamic = "force-dynamic";

export default async function SemanaPage({ searchParams }: { searchParams: Promise<{ s?: string; aba?: string }> }) {
  const { s, aba } = await searchParams;
  const segunda = segundaDe(/^\d{4}-\d{2}-\d{2}$/.test(s ?? "") ? (s as string) : hojeSP());
  const dias = diasDaSemana(segunda);
  const fim = somarDias(segunda, 6);

  const supabase = await createClient();

  // 10% da noite puxado do CAIXA (migration 0250) — ver src/lib/dez-caixa.ts.
  const servicoCaixa = await sincronizarDezDoCaixa(supabase, segunda, fim);
  const [{ data: colabs }, { data: dez }, { data: pagos }, { data: fiado }, { data: extras }, { data: adiantamentos }] = await Promise.all([
    // Salário e diária: pela visão que só abre pra quem tem Colaboradores (SEC-04).
    supabase
      .from("colaboradores_dados")
      .select("id, nome, turno, vinculo, vinculo_noite, funcao, valor_dia, valor_noite, valor_free, dias_dia, dias_noite, salario_base, recebe_10, peso_10, esporadico, ativo, bate_ponto, pix_tipo, pix_chave, cpf")
      .eq("ativo", true)
      .order("nome"),
    // 10%: noites pagas NESTA semana (normalmente da semana passada) + noites desta semana (pagas na próxima).
    supabase
      .from("dez_por_cento_noites")
      .select("data, valor, pagar_em, origem, desconto_pct, divisao")
      .or(`pagar_em.eq.${segunda},and(data.gte.${segunda},data.lte.${fim})`)
      .order("data"),
    supabase.from("semana_pagamentos").select("id, colaborador_id, valor, lancamento_id, desconto").eq("segunda", segunda).order("criado_em").order("id"),
    // Fiado em aberto (compras internas) — pra poder descontar no acerto.
    buscarTodasOuErro<Record<string, unknown>>((de, ate) => supabase.from("retiradas").select("colaborador_id, valor").eq("status", "aberto").order("id").range(de, ate)).then((data) => ({ data })),
    supabase.from("semana_extras").select("colaborador_id, valor, motivo, turno, desconto, desconto_motivo").eq("segunda", segunda),
    // Adiantamentos ainda não descontados — saem no próximo acerto lançado.
    supabase.from("adiantamentos").select("id, colaborador_id, nome, valor, data, motivo").eq("status", "aberto").order("data"),
  ]);

  // Saldo do cofre, nota por nota: o acerto e o adiantamento podem sair dele.
  // Cofre que ainda não começou (sem a primeira contagem) = não oferece.
  const empresaCofre = await empresaAtualId();
  const ctxCofre = empresaCofre ? { db: supabase, empresaId: empresaCofre, quem: null } : null;
  const cofreSaldo = ctxCofre && (await cofreIniciado(ctxCofre)) ? await saldoAtual(ctxCofre) : null;
  // As contas dos acertos desta semana: de onde vieram e como foram pagas.
  const psComConta = ((pagos ?? []) as { id: string; colaborador_id: string; lancamento_id: string | null }[]).filter((p) => p.lancamento_id);
  const idsContas = psComConta.map((p) => p.lancamento_id as string);
  type ContaAcerto = { id: string; pago: boolean; forma_pagamento: string | null; origem: string | null; data: string };
  const contas = idsContas.length
    ? await buscarPorLotesOuErro<ContaAcerto>(idsContas, (lote) => supabase.from("lancamentos").select("id, pago, forma_pagamento, origem, data").in("id", lote))
    : [];
  const contaDe = new Map(contas.map((l) => [l.id, l]));
  // Acerto LIGADO a um pagamento que já tinha saído do caixa ou do cofre (dá pra soltar).
  const ligados = psComConta
    .map((p) => ({ p, l: contaDe.get(p.lancamento_id as string) }))
    .filter((x) => x.l && (x.l.origem === "caixa" || x.l.origem === "cofre"))
    .map((x) => ({ pagamentoId: x.p.id, colaborador_id: x.p.colaborador_id, origem: x.l!.origem as "caixa" | "cofre", data: String(x.l!.data).slice(0, 10) }));
  // Semana já paga em dinheiro sem ter saído do cofre: dá pra tirar agora.
  // (O que saiu do caixa não entra: o dinheiro veio da gaveta.)
  let pagosParaCofre: string[] = [];
  let noCofre = new Set<string>();
  if (cofreSaldo && idsContas.length) {
    const movs = await buscarPorLotesOuErro<{ lancamento_id: string }>(idsContas, (lote) => supabase.from("cofre_movimentos").select("lancamento_id").in("lancamento_id", lote));
    noCofre = new Set(movs.map((m) => m.lancamento_id));
    const porPessoa = new Map<string, boolean>();
    for (const p of psComConta) {
      const l = contaDe.get(p.lancamento_id as string);
      const ok = !!l && l.pago && l.forma_pagamento === "Dinheiro" && l.origem !== "caixa" && !noCofre.has(l.id);
      porPessoa.set(p.colaborador_id, (porPessoa.get(p.colaborador_id) ?? true) && ok);
    }
    pagosParaCofre = [...porPessoa].filter(([, ok]) => ok).map(([id]) => id);
  }
  // O último lançamento de cada pessoa dá pra desfazer, se saiu desta tela (o que
  // é ligação com o caixa ou o cofre tem o botão dele).
  const ultimo = new Map(((pagos ?? []) as { id: string; colaborador_id: string; valor: number; desconto: number; lancamento_id: string | null }[]).map((p) => [p.colaborador_id, p]));
  const desfaziveis = [...ultimo.values()].flatMap((p) => {
    const l = p.lancamento_id ? contaDe.get(p.lancamento_id) : null;
    if (p.lancamento_id && l?.origem !== "manual") return [];
    return [{ pagamentoId: p.id, colaborador_id: p.colaborador_id, valor: Number(p.valor), temDesconto: Number(p.desconto) > 0, conta: !l ? "sumiu" as const : noCofre.has(l.id) ? "cofre" as const : l.pago ? "paga" as const : "aberta" as const }];
  });

  // Pagamentos que já saíram do caixa (sangria) ou do cofre (Pagar conta) a
  // partir desta semana e ainda não estão ligados a acerto nenhum: quem pagou
  // por lá em vez de lançar aqui liga a semana a um deles ("Já foi pago?").
  type PagoFora = { id: string; data: string; descricao: string | null; valor: number; origem: string | null; dre_categorias: { nome: string } | { nome: string }[] | null };
  const { data: foraRows } = await supabase
    .from("lancamentos")
    .select("id, data, descricao, valor, origem, dre_categorias(nome)")
    .eq("pago", true)
    .in("origem", ["caixa", "cofre"])
    .gte("data", segunda)
    .lte("data", somarDias(segunda, 27))
    .order("data", { ascending: false })
    .order("id")
    .limit(400);
  const fora = (foraRows ?? []) as PagoFora[];
  const jaLigados = fora.length
    ? new Set((await buscarPorLotesOuErro<{ lancamento_id: string }>(fora.map((l) => l.id), (lote) => supabase.from("semana_pagamentos").select("lancamento_id").in("lancamento_id", lote))).map((x) => x.lancamento_id))
    : new Set<string>();
  const pagosFora = fora
    .filter((l) => !jaLigados.has(l.id) && Number(l.valor) > 0)
    .map((l) => {
      const cat = Array.isArray(l.dre_categorias) ? l.dre_categorias[0] : l.dre_categorias;
      return {
        id: l.id,
        data: String(l.data).slice(0, 10),
        // Só o que a pessoa escreveu ("Pago pelo cofre: " já está na etiqueta).
        descricao: String(l.descricao ?? "").replace(/^Pago (pelo cofre|no caixa): /, ""),
        valor: Number(l.valor),
        origem: l.origem as "caixa" | "cofre",
        categoria: cat?.nome ?? null,
      };
    });

  // Presenças da semana + das noites de 10% que entram neste acerto (podem ser de outra semana).
  const datasExtras = ((dez ?? []) as { data: string }[]).map((d) => d.data).filter((d) => d < segunda || d > fim);
  const [{ data: presSemana }, { data: presExtras }] = await Promise.all([
    supabase.from("presencas").select("colaborador_id, data, turno").gte("data", segunda).lte("data", fim),
    datasExtras.length
      ? supabase.from("presencas").select("colaborador_id, data, turno").in("data", datasExtras)
      : Promise.resolve({ data: [] as { colaborador_id: string; data: string; turno: string }[] }),
  ]);

  // Quem trabalhou numa noite de 10% e depois foi DESATIVADO continua na divisão
  // daquela noite. Sem isso, desativar alguém (ex.: Giovana, 10/2026) fazia a
  // parte dela "sobrar" pros outros e aparecia "Lançar diferença" em todo mundo
  // de uma semana já paga — pagando a parte dela duas vezes.
  const noites10 = new Set(((dez ?? []) as { data: string }[]).map((d) => String(d.data).slice(0, 10)));
  const ativos = new Set(((colabs ?? []) as { id: string }[]).map((c) => c.id));
  const idsInativos = [...new Set(
    ([...(presSemana ?? []), ...(presExtras ?? [])] as { colaborador_id: string; data: string; turno: string }[])
      .filter((p) => p.turno === "noite" && noites10.has(String(p.data).slice(0, 10)) && !ativos.has(p.colaborador_id))
      .map((p) => p.colaborador_id),
  )];
  // A divisão do 10% congela no 1º acerto da semana (EQP-02). Quem foi
  // CADASTRADO depois disso não estava lá pra entrar — esqueceram de pôr e
  // cadastraram depois (Lidiane, noites 06–07/11). Esses entram com a
  // configuração de hoje; quem já existia segue com a congelada.
  const { data: primeiroAcerto } = await supabase.from("semana_pagamentos").select("criado_em")
    .eq("segunda", segunda).order("criado_em").limit(1).maybeSingle();
  const congeladoEm = (primeiroAcerto as { criado_em?: string } | null)?.criado_em ?? null;
  const { data: novosRows } = congeladoEm
    ? await supabase.from("colaboradores").select("id").eq("recebe_10", true).gt("criado_em", congeladoEm)
    : { data: [] as { id: string }[] };
  const novos10 = ((novosRows ?? []) as { id: string }[]).map((r) => r.id);
  const { data: inativos } = idsInativos.length
    ? await supabase.from("colaboradores").select("id, peso_10").in("id", idsInativos).eq("recebe_10", true)
    : { data: [] as { id: string; peso_10: number | null }[] };

  // Relógio de ponto (migration 0221): horários de cada um na semana + batidas
  // de quem ainda não está ligado a um colaborador (CPF não cadastrado).
  const { data: batRows } = await buscarTodasOuErro<Record<string, unknown>>((de, ate) => supabase
    .from("ponto_batidas")
    .select("colaborador_id, data, turno, data_hora, cpf, nome")
    .gte("data", segunda)
    .lte("data", fim)
    .order("data_hora").order("id").range(de, ate)).then((data) => ({ data }));
  const hhmm = (iso: string) => new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });
  type Bat = { colaborador_id: string | null; data: string; turno: "dia" | "noite"; data_hora: string; cpf: string; nome: string | null };
  const batidas = (batRows ?? []) as Bat[];
  const batidasPonto = batidas.filter((b) => b.colaborador_id).map((b) => ({ colaborador_id: b.colaborador_id as string, data: String(b.data).slice(0, 10), turno: b.turno, hora: hhmm(b.data_hora) }));
  const semPessoa = new Map<string, { nome: string | null; cpf: string; n: number }>();
  for (const b of batidas.filter((x) => !x.colaborador_id)) {
    const s = semPessoa.get(b.cpf) ?? { nome: b.nome, cpf: b.cpf, n: 0 };
    s.n++;
    semPessoa.set(b.cpf, s);
  }

  // "Bate ponto" = carteira assinada: sem diária no turno do dia (src/lib/equipe.ts).
  // Vale a partir da semana em que o ponto começou (assiduidade_config.inicio,
  // 12/10/2026); as semanas antes disso seguem calculando como foram pagas.
  const { data: cfgPonto } = await supabase.from("assiduidade_config").select("inicio").maybeSingle();
  const inicioPonto = String((cfgPonto as { inicio: string | null } | null)?.inicio ?? "9999-12-31").slice(0, 10);
  // O CPF não vai pra tela: só se tem (o arquivo Pix do Sicoob exige o CPF de quem recebe).
  const pessoasDaSemana = ((colabs ?? []) as (Pessoa & { cpf?: string | null })[]).map(({ cpf, ...c }) => ({
    ...c,
    bate_ponto: !!c.bate_ponto && fim >= inicioPonto,
    tem_cpf: String(cpf ?? "").replace(/\D/g, "").length === 11,
  }));

  const fiadoPor: Record<string, { valor: number; n: number }> = {};
  for (const r of (fiado ?? []) as { colaborador_id: string | null; valor: number }[]) {
    if (!r.colaborador_id) continue;
    const f = (fiadoPor[r.colaborador_id] ??= { valor: 0, n: 0 });
    f.valor += Number(r.valor) || 0;
    f.n++;
  }

  return (
    <SemanaClient
      key={segunda}
      cofreSaldo={cofreSaldo}
      pagosParaCofre={pagosParaCofre}
      ligados={ligados}
      desfaziveis={desfaziveis}
      pagosFora={pagosFora}
      segunda={segunda}
      dias={dias}
      abaInicial={aba === "dez" || aba === "pagar" ? aba : "presenca"}
      pessoas={pessoasDaSemana}
      presencasIniciais={[...(presSemana ?? []), ...(presExtras ?? [])] as { colaborador_id: string; data: string; turno: "dia" | "noite" }[]}
      dezIniciais={(dez ?? []) as { data: string; valor: number; pagar_em: string; origem?: string; desconto_pct?: number; divisao?: Record<string, number> | null }[]}
      servicoCaixa={servicoCaixa}
      descontoDezPadrao={await descontoDezPadrao(supabase)}
      pagos={(pagos ?? []) as { id: string; colaborador_id: string; valor: number; lancamento_id: string | null; desconto: number }[]}
      fiadoPor={fiadoPor}
      extrasIniciais={(extras ?? []) as { colaborador_id: string; valor: number; motivo: string | null; turno: "dia" | "noite"; desconto: number; desconto_motivo: string | null }[]}
      adiantamentos={(adiantamentos ?? []) as { id: string; colaborador_id: string; nome: string; valor: number; data: string; motivo: string | null }[]}
      inativos10={(inativos ?? []) as { id: string; peso_10: number | null }[]}
      novos10={novos10}
      batidasPonto={batidasPonto}
      pontoSemPessoa={[...semPessoa.values()]}
    />
  );
}
