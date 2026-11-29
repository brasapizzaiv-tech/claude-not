import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { buscarTodas } from "@/lib/supabase/todas";
import { hojeSP } from "@/lib/etiqueta-vencimentos";
import {
  conferir,
  diaSP,
  fimDoMes,
  grupoDaVendaAvulsa,
  grupoDaVendaTef,
  grupoDoDeposito,
  lerTaxas,
  somarDiasISO,
  type Deposito,
  type LinhaPagamento,
  type ResumoGrupo,
  type Venda,
} from "@/lib/maquininhas";

export const metadata = { title: "Maquininhas · Financeiro" };

// Conferência das maquininhas (src/lib/maquininhas.ts): o que passou na máquina
// × o que caiu na conta, dia a dia, e a taxa que cada uma cobrou de verdade.

const PRIMEIRO_MES = "2026-10"; // pinpad desde 07/10/2026
const BANCOS = ["Sicredi", "Banrisul", "Sicoob"];

const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const pct = (n: number) => `${n.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}%`;
const dm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
const NOME_MES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const nomeMes = (m: string) => `${NOME_MES[Number(m.slice(5)) - 1]} ${m.slice(0, 4)}`;
const mesSeguinte = (m: string) => {
  const [a, n] = m.split("-").map(Number);
  return n === 12 ? `${a + 1}-01` : `${a}-${String(n + 1).padStart(2, "0")}`;
};

export default async function MaquininhasPage({ searchParams }: { searchParams: Promise<{ mes?: string }> }) {
  const sp = await searchParams;
  const hoje = hojeSP();
  const mesAtual = hoje.slice(0, 7);
  const meses: string[] = [];
  for (let m = PRIMEIRO_MES; m <= mesAtual; m = mesSeguinte(m)) meses.push(m);
  const mes = sp.mes && meses.includes(sp.mes) ? sp.mes : mesAtual;
  const ini = `${mes}-01`;
  const fim = fimDoMes(mes);
  // Vendas desde 12 dias antes (as do fim do mês passado que caem neste mês);
  // depósitos até 12 dias depois (as do fim deste mês que caem no outro).
  const vendaDe = `${somarDiasISO(ini, -12)}T03:00:00.000Z`;
  const vendaAte = `${somarDiasISO(fim, 1)}T03:00:00.000Z`;

  const supabase = await createClient();
  const [tef, avulsas, creditos, ultimos, { data: cfgRows }] = await Promise.all([
    buscarTodas<{ criado_em: string; rede: string | null; produto: string | null; bandeira: string | null; valor: number }>((de, ate) =>
      supabase
        .from("tef_transacoes")
        .select("criado_em, rede, produto, bandeira, valor")
        .in("status", ["confirmada", "aprovada"])
        .gte("criado_em", vendaDe)
        .lt("criado_em", vendaAte)
        .order("criado_em")
        .order("id")
        .range(de, ate),
    ),
    buscarTodas<{ criado_em: string; forma_pagamento: string | null; bandeira: string | null; valor: number }>((de, ate) =>
      supabase
        .from("pdv_caixa_mov")
        .select("criado_em, forma_pagamento, bandeira, valor")
        .eq("tipo", "venda")
        .is("tef_nsu", null)
        .ilike("forma_pagamento", "%cart%")
        .gte("criado_em", vendaDe)
        .lt("criado_em", vendaAte)
        .order("criado_em")
        .order("id")
        .range(de, ate),
    ),
    buscarTodas<{ data: string; valor: number; descricao: string | null; banco: string | null }>((de, ate) =>
      supabase
        .from("transacoes_banco")
        .select("data, valor, descricao, banco")
        .gt("valor", 0)
        .gte("data", ini)
        .lte("data", somarDiasISO(fim, 12))
        .order("data")
        .order("id")
        .range(de, ate),
    ),
    Promise.all(
      BANCOS.map((b) =>
        supabase.from("transacoes_banco").select("data").eq("banco", b).order("data", { ascending: false }).limit(1).maybeSingle(),
      ),
    ),
    supabase.from("pdv_config").select("chave, valor").eq("chave", "maquininha_taxas"),
  ]);

  const cfg: Record<string, string> = {};
  for (const r of (cfgRows as { chave: string; valor: string }[] | null) ?? []) cfg[r.chave] = r.valor;
  const taxas = lerTaxas(cfg);
  const extratoAte: Record<string, string | undefined> = {};
  BANCOS.forEach((b, i) => (extratoAte[b] = (ultimos[i].data as { data: string } | null)?.data ?? undefined));

  const vendas: Venda[] = [];
  for (const t of tef) {
    const k = grupoDaVendaTef(t.rede, t.produto, t.bandeira);
    if (k) vendas.push({ dia: diaSP(t.criado_em), ...k, valor: Number(t.valor), avulsa: false });
  }
  for (const t of avulsas) {
    const k = grupoDaVendaAvulsa(t.forma_pagamento, t.bandeira);
    if (k) vendas.push({ dia: diaSP(t.criado_em), ...k, valor: Number(t.valor), avulsa: true });
  }
  const depositos: Deposito[] = [];
  for (const d of creditos) {
    const k = grupoDoDeposito(d.descricao, d.banco);
    if (k) depositos.push({ dia: d.data, ...k, valor: Number(d.valor), banco: d.banco ?? "", descricao: d.descricao ?? "" });
  }

  const grupos = conferir(mes, vendas, depositos, taxas, extratoAte);
  const vendido = grupos.reduce((s, g) => s + g.vendido, 0);
  const taxaTotal = grupos.reduce((s, g) => s + g.taxaEsperada, 0);
  const caiu = grupos.reduce((s, g) => s + g.recebido, 0);
  const aReceber = grupos.reduce((s, g) => s + g.aReceber, 0);
  const comDiferenca = grupos.reduce((s, g) => s + g.divergencias, 0);
  const comDia = grupos.filter((g) => g.grupo.regra !== "livre" && g.linhas.length);

  // Banco cujo extrato não chega até o fim do mês (ou até hoje, no mês corrente).
  const precisaAte = mes === mesAtual ? somarDiasISO(hoje, -1) : fim;
  const faltaExtrato = ["Sicredi", "Banrisul"].filter((b) => !extratoAte[b] || extratoAte[b]! < precisaAte);

  return (
    <div className="pagina">
      <h1 className="titulo-pagina">Maquininhas</h1>
      <p className="mb-4 mt-1 max-w-3xl text-sm text-texto-suave">
        O que passou na máquina contra o que caiu na conta. Cada venda tem o dia em que deveria cair: o débito no dia útil
        seguinte, o crédito do Sicredi (antecipado) na segunda-feira. A diferença entre o vendido e o que caiu é a taxa que
        cada máquina cobrou.
      </p>

      <nav className="mb-4 flex flex-wrap gap-2" aria-label="Mês">
        {meses.map((m) => (
          <Link key={m} href={`/financeiro/maquininhas?mes=${m}`} aria-current={m === mes ? "page" : undefined} className="filtro capitalize">
            {nomeMes(m)}
          </Link>
        ))}
      </nav>

      {(faltaExtrato.length > 0 || mes <= "2026-11") && (
        <div className="cartao mb-4 space-y-2 p-4 text-sm">
          {faltaExtrato.length > 0 && (
            <p>
              <span className="pilula pilula-urgente mr-2">Falta extrato</span>
              {faltaExtrato.map((b) => `${b}: importado até ${extratoAte[b] ? dm(extratoAte[b]!) : "—"}`).join(" · ")}. Suba o OFX em{" "}
              <Link href="/financeiro/banco" className="font-semibold text-texto-marca hover:underline">
                Conciliação bancária
              </Link>{" "}
              pra conferir o que já caiu.
            </p>
          )}
          {mes <= "2026-11" && (
            <p className="text-texto-suave">
              Até 26/11 o delivery rodava no Suitable com as mesmas máquinas. Essas vendas não estão no sistema, então nesses
              dias os depósitos aparecem “a mais”. O pinpad começou em 07/10; antes disso valem os cartões lançados no caixa.
            </p>
          )}
        </div>
      )}

      <div className="mb-4 grid gap-4 xl:grid-cols-[340px_1fr]">
        <div className="cartao-foco flex flex-col px-5 py-[18px]">
          <span className="rotulo !text-painel-foco-rotulo">Taxas das maquininhas em {nomeMes(mes)}</span>
          <p className="numero-grande mt-1.5 text-[36px]">{brl(taxaTotal)}</p>
          <p className="mt-0.5 text-[12.5px] text-painel-foco-suave">
            {vendido ? pct((taxaTotal / vendido) * 100) : "—"} de {brl(vendido)} no cartão, pelas taxas combinadas.
          </p>
        </div>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Bloco destaque rotulo="Passou no cartão" valor={brl(vendido)} linha="débito, crédito e vale (sem o Pix)" />
          <Bloco rotulo="Caiu na conta" valor={brl(caiu)} linha="depósitos das máquinas no extrato" />
          <Bloco rotulo="Falta conferir" valor={brl(aReceber)} linha="débito e crédito que caem depois do último extrato" />
          <Bloco rotulo="Dias com diferença" valor={String(comDiferenca)} linha="débito e crédito, dia a dia" />
        </div>
      </div>

      <section className="cartao mb-4 overflow-x-auto p-4">
        <p className="rotulo mb-2">Por máquina</p>
        {!grupos.length ? (
          <p className="py-4 text-sm text-texto-suave">Nenhuma venda no cartão nem depósito de máquina neste mês.</p>
        ) : (
          <table className="w-full min-w-[860px] text-sm [&_td]:py-2 [&_td]:pl-3 [&_th]:whitespace-nowrap [&_th]:pl-3 [&_tr>*:first-child]:pl-0">
            <thead className="rotulo text-left">
              <tr>
                <th className="py-1.5">Máquina</th>
                <th className="text-right">Passou</th>
                <th className="text-right">Taxa combinada</th>
                <th className="text-right">Caiu na conta</th>
                <th className="text-right">Taxa cobrada</th>
                <th>Situação</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-borda">
              {grupos.map((g) => (
                <LinhaGrupo key={g.grupo.chave} g={g} />
              ))}
            </tbody>
          </table>
        )}
        <p className="mt-3 text-xs text-texto-suave">
          Taxas combinadas: as do relatório da Sifra de outubro/2026; no crédito do Sicredi soma a antecipação (
          {pct(taxas.antecipacao)}). Nos vales é a média do mês, porque a venda não diz se o cartão é PAT. Vale e outras
          bandeiras pagam cada um no seu ciclo: ali só dá pra comparar o total do mês.
        </p>
      </section>

      {comDia.map((g) => (
        <details key={g.grupo.chave} className="cartao mb-4 p-4" open={g.divergencias > 0 && comDia.length <= 2}>
          <summary className="flex min-h-11 cursor-pointer items-center gap-3">
            <span className="font-semibold text-texto">Dia a dia · {g.grupo.nome}</span>
            {g.divergencias > 0 ? (
              <span className="pilula pilula-urgente">{g.divergencias} com diferença</span>
            ) : (
              <span className="pilula pilula-ok">Tudo certo</span>
            )}
          </summary>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[760px] text-sm [&_td]:py-1.5 [&_td]:pl-3 [&_th]:whitespace-nowrap [&_th]:pl-3 [&_tr>*:first-child]:pl-0">
              <thead className="rotulo text-left">
                <tr>
                  <th className="py-1.5">Pagamento</th>
                  <th>Vendas de</th>
                  <th className="text-right">Passou</th>
                  <th className="text-right">Devia cair</th>
                  <th className="text-right">Caiu</th>
                  <th className="text-right">Diferença</th>
                  <th>Situação</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-borda">
                {g.linhas.map((l) => (
                  <LinhaDia key={l.de} l={l} />
                ))}
              </tbody>
            </table>
          </div>
        </details>
      ))}
    </div>
  );
}

function Bloco({ rotulo, valor, linha, destaque }: { rotulo: string; valor: string; linha: string; destaque?: boolean }) {
  return (
    <div className={`rounded-cartao p-4 ${destaque ? "bg-destaque" : "bg-superficie-suave"}`}>
      <p className="rotulo">{rotulo}</p>
      <p className="numero-grande mt-1 text-[24px] text-texto">{valor}</p>
      <p className="mt-0.5 text-xs text-texto-suave">{linha}</p>
    </div>
  );
}

function LinhaGrupo({ g }: { g: ResumoGrupo }) {
  const taxaPct = g.vendido ? (g.taxaEsperada / g.vendido) * 100 : 0;
  const bandeiras = g.bandeiras
    .slice(0, 5)
    .map((b) => `${b.bandeira} ${brl(b.bruto)}`)
    .join(" · ");
  return (
    <tr>
      <td>
        <p className="font-semibold text-texto">{g.grupo.nome}</p>
        <p className="text-xs text-texto-suave">
          {bandeiras || "sem venda no sistema"}
          {g.avulso > 0 && ` · ${brl(g.avulso)} lançado sem o pinpad`}
        </p>
      </td>
      <td className="text-right font-numero">{brl(g.vendido)}</td>
      <td className="text-right font-numero">
        {g.vendido ? (
          <>
            {brl(g.taxaEsperada)}
            <span className="block text-xs text-texto-suave">{pct(taxaPct)}</span>
          </>
        ) : (
          "—"
        )}
      </td>
      <td className="text-right font-numero">{brl(g.recebido)}</td>
      <td className="text-right font-numero">{g.taxaCobrada == null ? "—" : pct(g.taxaCobrada)}</td>
      <td>
        {g.grupo.regra === "livre" ? (
          <span className="pilula pilula-neutra">Total do mês</span>
        ) : g.divergencias > 0 ? (
          <span className="pilula pilula-urgente">{g.divergencias} dias com diferença</span>
        ) : g.linhas.length ? (
          <span className="pilula pilula-ok">Tudo certo</span>
        ) : (
          <span className="pilula pilula-neutra">Falta o extrato</span>
        )}
      </td>
    </tr>
  );
}

const SITUACAO: Record<LinhaPagamento["situacao"], { rotulo: string; classe: string }> = {
  ok: { rotulo: "Certo", classe: "pilula-ok" },
  a_mais: { rotulo: "Caiu a mais", classe: "pilula-info" },
  a_menos: { rotulo: "Caiu a menos", classe: "pilula-urgente" },
  nao_caiu: { rotulo: "Não caiu", classe: "pilula-urgente-solido" },
  sem_extrato: { rotulo: "Falta o extrato", classe: "pilula-neutra" },
};

function LinhaDia({ l }: { l: LinhaPagamento }) {
  const s = SITUACAO[l.situacao];
  return (
    <tr>
      <td className="whitespace-nowrap font-numero">{l.de === l.ate ? dm(l.de) : `${dm(l.de)} a ${dm(l.ate)}`}</td>
      <td className="text-texto-suave">{l.vendas.length ? l.vendas.map(dm).join(", ") : "—"}</td>
      <td className="text-right font-numero">{brl(l.bruto)}</td>
      <td className="text-right font-numero">{brl(l.esperado)}</td>
      <td className="text-right font-numero">{brl(l.recebido)}</td>
      <td className={`text-right font-numero ${l.situacao === "a_menos" || l.situacao === "nao_caiu" ? "text-urgente-texto" : ""}`}>
        {l.diferenca > 0 ? "+" : ""}
        {brl(l.diferenca)}
      </td>
      <td>
        <span className={`pilula ${s.classe}`}>{s.rotulo}</span>
      </td>
    </tr>
  );
}
