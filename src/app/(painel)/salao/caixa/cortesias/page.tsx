import { Periodo, Topo } from "@/components/financeiro-pecas";
import { Vazio } from "@/components/lista-com-resumo";
import { Numeros } from "@/components/painel-pecas";
import { Etiqueta, Filtro, Filtros } from "@/components/pecas";
import { diaValido, quandoCurto } from "@/lib/caixa-historico";
import { hojeSP } from "@/lib/etiqueta-vencimentos";
import { moedaBR } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";
import { buscarTodasOuErro } from "@/lib/supabase/todas";

// CORTESIAS E VALES-PRESENTE (migration 0233)
// Contas fechadas sem entrar dinheiro: o que a casa deu (cortesia) e o que foi pago com
// vale vendido antes. Ficam fora do caixa e do faturamento; aqui é onde se contabiliza,
// com o motivo que o caixa escreveu.
export const metadata = { title: "Cortesias e vales" };

type Mov = { id: string; tipo: string; descricao: string | null; forma_pagamento: string | null; valor: number; observacao: string | null; criado_em: string };
const GRADE = "grid items-center gap-x-4 px-5 py-2.5 grid-cols-[minmax(0,1fr)_auto] @[760px]:grid-cols-[112px_130px_minmax(0,1.6fr)_minmax(0,1fr)_110px]";

export default async function CortesiasPage({ searchParams }: { searchParams: Promise<{ de?: string; ate?: string; ver?: string }> }) {
  const sp = await searchParams, hoje = hojeSP();
  const de = diaValido(sp.de) ? sp.de : `${hoje.slice(0, 8)}01`, ate = diaValido(sp.ate) ? sp.ate : hoje;
  const ver = sp.ver === "cortesia" || sp.ver === "vale_presente" ? sp.ver : "";
  const db = await createClient();
  const movs = await buscarTodasOuErro<Mov>((a, b) => db.from("pdv_caixa_mov")
    .select("id, tipo, descricao, forma_pagamento, valor, observacao, criado_em").in("tipo", ["cortesia", "vale_presente"])
    .gte("criado_em", `${de}T00:00:00-03:00`).lte("criado_em", `${ate}T23:59:59.999-03:00`)
    .order("criado_em", { ascending: false }).order("id").range(a, b));
  const doTipo = (t: string) => movs.filter((m) => !t || m.tipo === t), vistas = doTipo(ver);
  const total = (t: string) => moedaBR(doTipo(t).reduce((s, m) => s + Number(m.valor), 0));
  const contas = (t: string) => { const n = doTipo(t).length; return `${n.toLocaleString("pt-BR")} ${n === 1 ? "conta" : "contas"}`; };
  const endereco = (v: string, d = de, a = ate) => `/salao/caixa/cortesias?de=${d}&ate=${a}${v ? `&ver=${v}` : ""}`;

  return (
    <div className="pagina">
      <Topo titulo="Cortesias" sobre="Contas fechadas sem entrar dinheiro. Não contam no faturamento"><Periodo key={de + ate} de={de} ate={ate} para={endereco(ver, "{de}", "{ate}")} /></Topo>
      <Filtros rotulo="Mostrar" rola className="mb-4 max-w-full">
        {[["", "Todas"], ["cortesia", "Cortesias"], ["vale_presente", "Pagas com vale"]].map(([v, nome]) => <Filtro key={v} ativo={ver === v} contador={doTipo(v).length} href={endereco(v)}>{nome}</Filtro>)}
      </Filtros>
      <Numeros itens={[
        { nome: "Cortesias", valor: total("cortesia"), sobre: contas("cortesia"), destaque: true },
        { nome: "Pagas com vale", valor: total("vale_presente"), sobre: contas("vale_presente") },
      ]} />
      <section aria-label="Contas" className="cartao @container overflow-hidden">
        <div aria-hidden className={`${GRADE} rotulo @max-[760px]:hidden`}><span>Quando</span><span>Como</span><span>Motivo</span><span>Conta</span><span className="text-right">Valor</span></div>
        {!vistas.length && <Vazio texto={ver === "cortesia" ? "Nenhuma cortesia neste período." : ver ? "Nenhuma conta paga com vale neste período." : "Nenhuma cortesia nem vale usado neste período."} />}
        <ul>
          {vistas.map((m) => {
            const como = <Etiqueta tom={m.tipo === "cortesia" ? "marca" : "neutra"}>{m.forma_pagamento || (m.tipo === "cortesia" ? "Cortesia" : "Vale-presente")}</Etiqueta>;
            return (
              <li key={m.id} className={`${GRADE} min-h-[52px] border-t border-borda`}>
                <span className="text-[14.5px] text-texto-suave @max-[760px]:hidden">{quandoCurto(m.criado_em)}</span>
                <span className="@max-[760px]:hidden">{como}</span>
                <div className="min-w-0"><p className="text-[15.5px] font-semibold text-texto [overflow-wrap:anywhere]">{m.observacao || "Sem motivo escrito"}</p><p className="text-[13.5px] text-texto-suave [overflow-wrap:anywhere] @[760px]:hidden">{quandoCurto(m.criado_em)}{m.descricao ? `, ${m.descricao}` : ""}</p></div>
                <span className="text-[14.5px] text-texto-suave [overflow-wrap:anywhere] @max-[760px]:hidden">{m.descricao}</span>
                <div className="text-right"><span className="font-numero text-[15.5px] font-semibold text-texto">{moedaBR(Number(m.valor))}</span><p className="mt-1 @[760px]:hidden">{como}</p></div>
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}
