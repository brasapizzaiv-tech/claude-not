import Link from "next/link";
import { Setas, Topo } from "@/components/financeiro-pecas";
import { Explicacao } from "@/components/painel-pecas";
import { Filtro, Filtros } from "@/components/pecas";
import { hojeSP } from "@/lib/etiqueta-vencimentos";
import { mesPorExtenso, mesValido, outroMes } from "@/lib/financeiro-tela";
import { fimDoMes, relatorioDoMes, somarDiasISO, taxaDoMes } from "@/lib/maquininhas";
import { buscarConferencia } from "@/lib/maquininhas-busca";
import { createClient } from "@/lib/supabase/server";
import { Conferencia } from "./conferencia";
import { RelatorioMes } from "./relatorio";
import { EditorTaxas } from "./taxas";

export const metadata = { title: "Maquininhas" };

// Conferência das maquininhas (src/lib/maquininhas.ts): o que passou na máquina
// × o que caiu na conta, dia a dia, e a taxa que cada uma cobrou de verdade.

const PRIMEIRO_MES = "2026-10"; // pinpad desde 07/10/2026
const dm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
const ABAS = { conferencia: "Conferência", relatorio: "Relatório do mês", taxas: "Taxas combinadas" };
type Aba = keyof typeof ABAS;

export default async function MaquininhasPage({ searchParams }: { searchParams: Promise<{ mes?: string; aba?: string }> }) {
  const sp = await searchParams;
  const hoje = hojeSP(), mesAtual = hoje.slice(0, 7);
  const mes = mesValido(sp.mes) && sp.mes >= PRIMEIRO_MES && sp.mes <= mesAtual ? sp.mes : mesAtual;
  const aba: Aba = sp.aba === "relatorio" || sp.aba === "taxas" ? sp.aba : "conferencia";
  const link = (m: string, a: Aba = aba) => `/financeiro/maquininhas?mes=${m}${a === "conferencia" ? "" : `&aba=${a}`}`;

  const { grupos, taxas, fixos, extratoAte } = await buscarConferencia(await createClient(), mes);

  // Banco cujo extrato não chega até o fim do mês (ou até ontem, no mês corrente).
  const precisaAte = mes === mesAtual ? somarDiasISO(hoje, -1) : fimDoMes(mes);
  const falta = ["Sicredi", "Banrisul"].filter((b) => !extratoAte[b] || extratoAte[b]! < precisaAte)
    .map((b) => `${b} ${extratoAte[b] ? `só até ${dm(extratoAte[b]!)}` : "nunca importado"}`);

  return (
    <div className="pagina">
      <Topo titulo="Maquininhas" sobre="O que passou na máquina contra o que caiu na conta">
        <Explicacao botao="Como é feita a conta" className="btn-mini">
          <p><b>O dia certo:</b> cada venda tem o dia em que deveria cair. O débito, no dia útil seguinte; o crédito do Sicredi, que é antecipado, na segunda-feira.</p>
          <p><b>Taxa cobrada:</b> a diferença entre o vendido e o que caiu, nos dias que fecharam. A combinada é a da aba Taxas combinadas; no crédito do Sicredi soma a antecipação.</p>
          <p><b>Vales e outras bandeiras</b> pagam cada um no seu ciclo, e a venda não diz se o cartão é PAT. Por isso ali só dá para comparar o total do mês.</p>
          <p><b>No DRE:</b> a taxa do mês entra sozinha enquanto a taxa real não for lançada.</p>
        </Explicacao>
        <Setas anterior={mes > PRIMEIRO_MES ? link(outroMes(mes, -1)) : null} proximo={mes < mesAtual ? link(outroMes(mes, 1)) : null}>{mesPorExtenso(mes)}</Setas>
      </Topo>
      <Filtros rotulo="Ver" className="mb-4">{(Object.keys(ABAS) as Aba[]).map((a) => <Filtro key={a} ativo={aba === a} href={link(mes, a)}>{ABAS[a]}</Filtro>)}</Filtros>

      {aba === "conferencia" && (
        <>
          {falta.length > 0 && <div className="cartao mb-4 flex flex-wrap items-center justify-between gap-3 px-5 py-3.5"><p className="text-[15px] text-texto"><span className="pilula pilula-urgente mr-2">Falta extrato</span>{falta.join(" e ")}. Sem ele não dá para saber o que caiu.</p><Link href="/financeiro/banco" className="btn-mini">Importar extrato</Link></div>}
          {mes <= "2026-11" && <p className="cartao mb-4 px-5 py-3.5 text-[14.5px] text-texto-suave">Até 26/11 o delivery rodava no Suitable com as mesmas máquinas. Essas vendas não estão aqui, então nesses dias os depósitos aparecem a mais. O pinpad começou em 07/10; antes disso valem os cartões lançados no caixa.</p>}
          <Conferencia key={mes} grupos={grupos} taxa={taxaDoMes(grupos, fixos)} fixos={fixos.reduce((s, f) => s + f.valor, 0)} emCurso={mes === mesAtual} />
        </>
      )}
      {aba === "relatorio" && <RelatorioMes r={relatorioDoMes(grupos, taxas, fixos)} />}
      {aba === "taxas" && <EditorTaxas key={JSON.stringify([taxas, fixos])} taxas={taxas} fixos={fixos} />}
    </div>
  );
}
