import { createClient } from "@/lib/supabase/server";
import { buscarTodasOuErro, conferir } from "@/lib/supabase/todas";
import { dataBR, moedaBR as moeda } from "@/lib/format";
import { Topo } from "@/components/financeiro-pecas";
import { hojeSP } from "@/lib/etiqueta-vencimentos";
import { UploadOfx } from "./upload";
import { BancoTabela } from "./banco-tabela";
import { aprenderRegras, chaveTransacao, type Historico } from "@/lib/conciliacao-aprendida";

export const metadata = { title: "Conciliação" };

const somarDiasISO = (iso: string, n: number) => {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
const proximoMes = (mes: string) => {
  const [a, m] = mes.split("-").map(Number);
  return m === 12 ? `${a + 1}-01` : `${a}-${String(m + 1).padStart(2, "0")}`;
};

export default async function BancoPage({ searchParams }: { searchParams: Promise<{ mes?: string }> }) {
  const supabase = await createClient();
  const sp = await searchParams;

  // VELOCIDADE (DES-002): antes vinham o extrato inteiro (1,5 mil linhas) e
  // TODOS os lançamentos (3,9 mil) a cada clique, pra mostrar um mês só. Agora
  // vêm só as transações do mês escolhido e os lançamentos que podem casar com
  // elas (data do banco entre 8 meses antes e 4 depois — conferido: nenhuma sugestão dos últimos meses fica de fora). "Todos" ainda traz
  // tudo. Sempre em páginas de 1000 com ordem estável (o banco corta em 1000).
  const [{ data: datasData }, ligadosData, livresData, { data: ultimaData }] = await Promise.all([
    supabase.rpc("transacoes_meses").then(conferir),
    // Lançamento já ligado a QUALQUER transação (de qualquer mês) não vira sugestão.
    buscarTodasOuErro<{ lancamento_id: string }>((de, ate) =>
      supabase.from("transacoes_banco").select("lancamento_id").not("lancamento_id", "is", null).order("id").range(de, ate),
    ),
    // Quantas faltam em cada mês (o número do filtro).
    buscarTodasOuErro<{ data: string }>((de, ate) => supabase.from("transacoes_banco").select("data").is("lancamento_id", null).order("id").range(de, ate)),
    supabase.from("transacoes_banco").select("data").order("data", { ascending: false }).limit(1).then(conferir),
  ]);
  const faltam: Record<string, number> = {};
  for (const l of livresData) { const m = String(l.data).slice(0, 7); faltam[m] = (faltam[m] ?? 0) + 1; }
  const ultima = (ultimaData as { data: string }[] | null)?.[0]?.data;
  const meses = ((datasData as { mes: string }[] | null) ?? []).map((r) => r.mes);
  const mesSel = sp.mes === "todos" ? "todos" : sp.mes && meses.includes(sp.mes) ? sp.mes : (meses[0] ?? "todos");
  const de = mesSel === "todos" ? null : `${mesSel}-01`;
  const ate = mesSel === "todos" ? null : `${proximoMes(mesSel)}-01`;
  const janDe = de ? somarDiasISO(de, -240) : null;
  const janAte = ate ? somarDiasISO(ate, 120) : null;

  const [transData, lancData, { data: catData }, histData, descontosData] =
    await Promise.all([
      buscarTodasOuErro((a, b) => {
        let q = supabase
          .from("transacoes_banco")
          .select("id, data, valor, descricao, banco, lancamento_id, lancamentos(descricao)");
        if (de && ate) q = q.gte("data", de).lt("data", ate);
        return q.order("data", { ascending: false }).order("id").range(a, b);
      }),
      buscarTodasOuErro((a, b) => {
        let q = supabase
          .from("lancamentos")
          .select("id, data, vencimento, pago_em, valor, descricao, nota_id, grupo_id, dre_categorias(tipo, nome), fornecedores(nome)");
        if (janDe && janAte) {
          q = q.or(
            `and(pago_em.gte.${janDe},pago_em.lt.${janAte}),and(pago_em.is.null,vencimento.gte.${janDe},vencimento.lt.${janAte}),and(pago_em.is.null,vencimento.is.null,data.gte.${janDe},data.lt.${janAte})`,
          );
        }
        return q.order("data", { ascending: false }).order("id").range(a, b);
      }),
      supabase
        .from("dre_categorias")
        .select("id, nome, tipo, grupo")
        .eq("ativo", true)
        .order("grupo")
        .order("ordem")
        .then(conferir),
      // Como as transações de sempre foram lançadas antes (a tela aprende):
      // só lançamento criado do extrato, sem nota e sem divisão.
      buscarTodasOuErro<{ data: string; valor: number; descricao: string | null; banco: string | null; lancamentos: { categoria_id: string | null } | null }>((a, b) =>
        supabase
          .from("transacoes_banco")
          .select("data, valor, descricao, banco, lancamentos!inner(categoria_id)")
          .eq("lancamentos.origem", "manual")
          .is("lancamentos.nota_id", null)
          .is("lancamentos.grupo_id", null)
          .not("lancamentos.categoria_id", "is", null)
          .order("data", { ascending: false })
          .order("id")
          .range(a, b),
      ),
      // Semana da equipe com fiado/adiantamento descontado: a conta fica com o
      // valor cheio (é o custo), mas o Pix sai do banco com o desconto.
      buscarTodasOuErro<{ lancamento_id: string | null; desconto: number | null }>((a, b) =>
        supabase.from("semana_pagamentos").select("lancamento_id, desconto").gt("desconto", 0).not("lancamento_id", "is", null).order("id").range(a, b),
      ),
    ]);

  type Trans = {
    id: string;
    data: string;
    valor: number;
    descricao: string | null;
    banco: string | null;
    lancamento_id: string | null;
    lancamentos: { descricao?: string } | null;
  };
  type Lanc = {
    id: string;
    data: string;
    vencimento: string | null;
    pago_em: string | null;
    valor: number;
    descricao: string | null;
    nota_id: string | null;
    grupo_id: string | null;
    dre_categorias: { tipo?: string; nome?: string } | null;
    fornecedores: { nome?: string } | null;
  };
  const transacoes = (transData as unknown as Trans[]) ?? [];
  const lancs = (lancData as unknown as Lanc[]) ?? [];
  const categorias =
    (catData as { id: string; nome: string; tipo: string; grupo: string }[]) ?? [];

  // Data que o banco vê: quando pagou, senão o vencimento, senão a competência.
  // (A "data" do lançamento é a da nota — 01/08 numa nota que venceu 31/08 —
  // e mostrar ela aqui fazia a sugestão parecer errada.)
  const dataBanco = (l: Lanc) => l.pago_em ?? l.vencimento ?? l.data;
  // Pix em lote da Semana (03/12/2026): a conta de 215,49 com fiado de 11,20
  // sai do banco como 204,29. Sem isso, 15 dos 26 Pix de 23/11 ficaram sem
  // sugestão (e um de 215,49 de outra pessoa era sugerido pra essa conta).
  const descontoBanco = new Map<string, number>();
  for (const d of descontosData) if (d.lancamento_id) descontoBanco.set(d.lancamento_id, (descontoBanco.get(d.lancamento_id) ?? 0) + Number(d.desconto ?? 0));
  const r2 = (n: number) => Math.round(n * 100) / 100;
  const valorNoBanco = (l: Lanc) => r2(Number(l.valor) - (descontoBanco.get(l.id) ?? 0));
  // Diz de QUE data estamos falando: "vence" quando a conta tem vencimento e "pago"
  // quando a baixa foi em outro dia.
  const nomeDe = (l: Lanc) => l.descricao ?? l.fornecedores?.nome ?? l.dre_categorias?.nome ?? "Lançamento";
  const sobreDe = (l: Lanc, valor = valorNoBanco(l)) => {
    let quando: string;
    if (l.vencimento) {
      quando = "vence " + dataBR(l.vencimento);
      if (l.pago_em && l.pago_em !== l.vencimento) quando += ", pago " + dataBR(l.pago_em);
    } else quando = l.pago_em ? "pago " + dataBR(l.pago_em) : dataBR(l.data);
    // Com desconto, o valor que aparece é o que saiu do banco (a busca do "Já está
    // lançado" acha pelo valor do extrato) e o cheio vai entre parênteses.
    const desc = descontoBanco.get(l.id) ?? 0;
    return `${quando}, ${moeda(valor)}${desc > 0 ? ` (conta de ${moeda(Number(l.valor))}, descontou ${moeda(desc)})` : ""}`;
  };

  // Um BOLETO pode ser mais de um lançamento: quando o banco cobra custas, a
  // nota vira "NF 544773" (221,31) + "custas do boleto" (1,80) e o banco debita
  // 223,11 de uma vez. Procurar lançamento a lançamento nunca acha esse valor —
  // então a sugestão trabalha com o boleto somado (mesma nota + mesmo vencimento).
  type Boleto = { ids: string[]; principal: Lanc; valor: number; quando: string; receita: boolean; partes: string };
  const grupos = new Map<string, Lanc[]>();
  for (const l of lancs) {
    // grupo_id = rateio feito na mão (fatura do cartão dividida em categorias);
    // nota_id + vencimento = boleto da nota (pode ter custas ou mais de uma categoria).
    const chave = l.grupo_id ?? (l.nota_id ? `${l.nota_id}|${l.vencimento ?? ""}` : l.id);
    const g = grupos.get(chave) ?? [];
    g.push(l);
    grupos.set(chave, g);
  }
  const boletos: Boleto[] = [...grupos.values()].map((g) => {
    const principal = g.reduce((a, b) => (Math.abs(Number(b.valor)) > Math.abs(Number(a.valor)) ? b : a));
    // Por que o boleto tem mais de um lançamento: o banco cobrou custas, OU a
    // nota foi dividida por categoria do DRE (laticínios + insumos, p.ex.).
    const nomes = g.map((l) =>
      /custas/i.test(l.descricao ?? "") ? "custas do boleto" : l.dre_categorias?.nome ?? "sem categoria",
    );
    return {
      ids: g.map((l) => l.id),
      principal,
      valor: r2(g.reduce((s, l) => s + valorNoBanco(l), 0)),
      quando: dataBanco(principal),
      receita: principal.dre_categorias?.tipo === "receita",
      partes: g.length > 1 ? `, ${g.length} lançamentos: ${[...new Set(nomes)].join(" e ")}` : "",
    };
  });

  // Sugere um boleto para cada transação não conciliada (guloso, sem repetir).
  // Um boleto já conciliado em QUALQUER uma de suas partes está fora.
  const jaLigados = new Set(ligadosData.map((t) => t.lancamento_id));
  const usados = new Set<string>();
  for (const b of boletos) if (b.ids.some((id) => jaLigados.has(id))) b.ids.forEach((id) => usados.add(id));
  const diasEntre = (a: string, b: string) =>
    Math.abs((new Date(a).getTime() - new Date(b).getTime()) / 864e5);
  const sugId = new Map<string, string>();
  const sugTexto = new Map<string, { nome: string; sobre: string }>();
  // Distância em dias entre a conta e o que saiu do banco. Fornecedor de valor
  // fixo (Ecad, Petry, aluguel) casa com qualquer mês: acima de 10 dias a
  // sugestão é FRACA — aparece em amarelo e fica fora do "conciliar todas".
  const sugDias = new Map<string, number>();
  for (const t of transacoes) {
    if (t.lancamento_id) continue;
    const querReceita = Number(t.valor) > 0;
    const alvo = Math.abs(Number(t.valor));
    const cand = boletos
      .filter(
        (b) =>
          !b.ids.some((id) => usados.has(id)) &&
          Math.abs(b.valor - alvo) < 0.005 &&
          b.receita === querReceita,
      )
      .sort((a, b) => diasEntre(a.quando, t.data) - diasEntre(b.quando, t.data))[0];
    if (cand) {
      // A transação fica ligada ao lançamento principal; as partes do mesmo
      // boleto (custas) saem da lista pra não virarem sugestão de outra coisa.
      sugId.set(t.id, cand.principal.id);
      cand.ids.forEach((id) => usados.add(id));
      sugTexto.set(t.id, { nome: nomeDe(cand.principal), sobre: sobreDe(cand.principal, cand.valor) + cand.partes });
      sugDias.set(t.id, Math.round(diasEntre(cand.quando, t.data)));
    }
  }

  // Casa transações de saída sem par com notas PENDENTES (por valor) → oferece lançar a nota.
  const notasPend = await buscarTodasOuErro((a, b) => supabase
    .from("notas_fiscais")
    .select("id, numero, emit_nome, valor")
    .eq("situacao", "pendente")
    .order("id")
    .range(a, b));
  const notasP =
    (notasPend as { id: string; numero: string | null; emit_nome: string | null; valor: number }[]) ?? [];
  const notasUsadas = new Set<string>();
  const notaMatchId = new Map<string, string>();
  const notaMatchLabel = new Map<string, string>();
  for (const t of transacoes) {
    if (t.lancamento_id || Number(t.valor) >= 0 || sugId.has(t.id)) continue;
    const alvo = Math.abs(Number(t.valor));
    const cand = notasP.find(
      (n) => !notasUsadas.has(n.id) && Math.abs(Number(n.valor) - alvo) < 0.01,
    );
    if (cand) {
      notasUsadas.add(cand.id);
      notaMatchId.set(t.id, cand.id);
      notaMatchLabel.set(t.id, `Nota ${cand.numero ?? "sem número"}, ${cand.emit_nome ?? "fornecedor"}`);
    }
  }

  // Sem lançamento nem nota pra casar: olha como a mesma transação foi
  // lançada das outras vezes (Tarifa Pix → Tarifas, 42 de 42).
  const regras = aprenderRegras(
    histData
      .filter((h) => h.lancamentos?.categoria_id)
      .map((h): Historico => ({ banco: h.banco, valor: Number(h.valor), descricao: h.descricao, data: h.data, categoria_id: h.lancamentos!.categoria_id! })),
  );
  const catPorId = new Map(categorias.map((c) => [c.id, c]));
  const aprendida = (t: Trans) => {
    if (t.lancamento_id || sugId.has(t.id) || notaMatchId.has(t.id)) return null;
    const r = regras.get(chaveTransacao(t.banco, Number(t.valor), t.descricao));
    const cat = r ? catPorId.get(r.categoriaId) : undefined;
    // Categoria desativada ou do tipo errado (entrada x saída): não sugere.
    if (!r || !cat || (cat.tipo === "receita") !== Number(t.valor) > 0) return null;
    return { categoriaId: cat.id, nome: cat.nome, vezes: r.vezes, direto: r.direto };
  };

  const rows = transacoes.map((t) => ({
    id: t.id,
    data: t.data,
    valor: Number(t.valor),
    descricao: t.descricao,
    banco: t.banco,
    lancamento_id: t.lancamento_id,
    lancamento: t.lancamentos?.descricao ?? null,
    sugestaoId: sugId.get(t.id) ?? null,
    sugestao: sugTexto.get(t.id) ?? null,
    sugestaoDias: sugDias.get(t.id) ?? null,
    notaSugeridaId: notaMatchId.get(t.id) ?? null,
    notaSugerida: notaMatchLabel.get(t.id) ?? null,
    aprendida: aprendida(t),
  }));

  const lancamentosOpt = lancs.map((l) => ({
    id: l.id,
    label: `${nomeDe(l)}, ${sobreDe(l)}`,
    tipo: l.dre_categorias?.tipo ?? "",
  }));

  return (
    <div className="pagina">
      <Topo titulo="Conciliação" sobre={ultima ? `Extrato importado até ${dataBR(ultima)}` : "O que passou no banco contra o que está lançado"}><UploadOfx /></Topo>
      {meses.length === 0
        ? <div className="cartao p-10 text-center text-texto-suave">Nenhum extrato ainda. Escolha o banco e toque em <b className="text-texto">Importar extrato</b>: é o arquivo OFX, que se baixa no site do banco.</div>
        : <BancoTabela key={mesSel} transacoes={rows} categorias={categorias} lancamentos={lancamentosOpt} meses={meses} faltam={faltam} mes={mesSel} hoje={hojeSP()} />}
    </div>
  );
}
