"use client";

// "Boleto com outro valor": as custas ou o desconto do banco, e o boleto que paga
// mais de uma nota (pedido do Rafael, 16/12/2026: pediu na segunda, complementou
// na terça, e veio tudo num boleto só).
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { confirmar } from "@/components/dialogo";
import { BotaoAcao } from "@/components/enviar";
import { gravar } from "@/components/gravar";
import { QuadroJanela } from "@/components/janela";
import { Campo } from "@/components/pecas";
import { custasDoBoleto, listaDeNotas, notasDoMesmoBoleto, type NotaIrma } from "@/lib/boleto-junto";
import { dataBR, moedaBR, numeroBR } from "@/lib/format";
import { definirValorBoleto, juntarBoletoDasNotas, separarBoletoDasNotas } from "../actions";

const situacaoDa = (n: NotaIrma) => (n.situacao !== "lancada" ? "ainda não lançada" : n.paga ? "já paga" : "em aberto");
/** "custas de R$ 1,80", "desconto de R$ 5,00" ou vazio. */
const textoCustas = (c: number) => (Math.abs(c) < 0.01 ? "" : `${c > 0 ? "custas" : "desconto"} de ${moedaBR(Math.abs(c))}`);
const emCampo = (v: number | null) => (v != null ? Number(v).toFixed(2).replace(".", ",") : "");

/** Pergunta antes de juntar: o que entra, quanto dá e o que muda. */
function perguntarJuntar(numero: string | null, valorNota: number, total: number, outras: NotaIrma[], aviso = "") {
  const dif = custasDoBoleto(total, [{ valor: valorNota }, ...outras]);
  const custas = textoCustas(dif), pagas = outras.filter((n) => n.paga);
  return confirmar(`Juntar ${listaDeNotas([numero, ...outras.map((n) => n.numero)])} num boleto só de ${moedaBR(total)}?`, {
    detalhe: [
      `Somam ${moedaBR(outras.reduce((s, n) => s + n.valor, valorNota))}${custas ? `, ${dif > 0 ? "mais" : "com"} ${custas}` : ""}. No Contas a pagar passa a ser uma conta só.`,
      pagas.length > 0 ? `${listaDeNotas(pagas.map((n) => n.numero))} já está paga, então o boleto inteiro fica como pago.` : "",
      aviso,
    ].filter(Boolean).join(" "),
    okTexto: "Juntar num boleto só",
  });
}

/** O valor do boleto inteiro: com notas juntas, a soma das partes. */
export const totalDoBoleto = (valorNota: number, valorBoleto: number | null, irmas: NotaIrma[]) =>
  irmas.filter((n) => n.junta).reduce((s, n) => s + (n.valorBoleto ?? n.valor), valorBoleto ?? valorNota);

/** "Boleto de R$ 512,00, custas de R$ 1,80, junto com NF 45." Vazio quando é o valor da nota. */
export function textoDoBoleto(valorNota: number, valorBoleto: number | null, irmas: NotaIrma[]): string {
  const juntas = irmas.filter((n) => n.junta);
  if (juntas.length === 0 && valorBoleto === null) return "";
  const total = totalDoBoleto(valorNota, valorBoleto, irmas), custas = textoCustas(custasDoBoleto(total, [{ valor: valorNota }, ...juntas]));
  return [`Boleto de ${moedaBR(total)}`, custas, juntas.length > 0 ? `junto com ${listaDeNotas(juntas.map((n) => n.numero))}` : ""].filter(Boolean).join(", ") + ".";
}

export function JanelaBoleto({ notaId, numero, valorNota, valorBoleto, irmas, vencimento, onFechar }: {
  notaId: string;
  numero: string | null;
  valorNota: number;
  valorBoleto: number | null;
  irmas: NotaIrma[];
  vencimento: string | null;
  onFechar: () => void;
}) {
  const router = useRouter();
  const juntas = irmas.filter((n) => n.junta), livres = irmas.filter((n) => !n.junta);
  const [txt, setTxt] = useState(juntas.length > 0 || valorBoleto !== null ? emCampo(totalDoBoleto(valorNota, valorBoleto, irmas)) : "");
  const [marcadas, setMarcadas] = useState<Set<string>>(new Set());
  const soma = juntas.reduce((s, n) => s + n.valor, valorNota);
  const total = numeroBR(txt), dif = total > 0 ? custasDoBoleto(total, [{ valor: soma }]) : 0;
  const parecem = juntas.length === 0 ? notasDoMesmoBoleto(total, { valor: valorNota }, livres) : [];
  const escolhidas = livres.filter((n) => marcadas.has(n.id));
  const pronto = () => { onFechar(); router.refresh(); };

  async function juntar(outras: NotaIrma[], aviso = "") {
    if (!(await perguntarJuntar(numero, valorNota, total, outras, aviso))) return false;
    if (await gravar(() => juntarBoletoDasNotas([notaId, ...outras.map((n) => n.id)], total, vencimento))) pronto();
    return true;
  }
  async function salvar() {
    // O valor fecha com a soma de duas notas: é o mesmo boleto? (sem isso ele
    // entrava inteiro em cada nota e a conta aparecia duas vezes)
    if (escolhidas.length > 0) { await juntar(escolhidas); return; }
    if (parecem.length > 0 && (await juntar(parecem, "Se não for o mesmo boleto, toque em Voltar: o valor fica só nesta nota."))) return;
    if (await gravar(() => definirValorBoleto(notaId, total > 0 ? total : null))) pronto();
  }
  async function separar() {
    if (!(await confirmar("Separar as notas deste boleto?", { detalhe: "Cada nota volta a ser uma conta no Contas a pagar, com o valor dela. O que já foi pago continua pago.", okTexto: "Separar as notas" }))) return;
    if (await gravar(() => separarBoletoDasNotas(notaId))) pronto();
  }

  return (
    <QuadroJanela titulo="Boleto com outro valor" onFechar={onFechar} rodape={<>
      <button type="button" onClick={onFechar} className="btn-secundario">Voltar</button>
      <BotaoAcao aoClicar={salvar} disabled={escolhidas.length > 0 && !(total > 0)} className="btn-principal">{escolhidas.length > 0 ? "Juntar num boleto só" : "Salvar"}</BotaoAcao>
    </>}>
      <div className="flex flex-wrap items-end gap-2">
        <Campo rotulo="Valor do boleto" className="min-w-0 flex-1"><input inputMode="decimal" value={txt} placeholder={emCampo(soma)} onFocus={(e) => e.target.select()} onChange={(e) => setTxt(e.target.value)} className="campo w-full text-right" /></Campo>
        {txt && <button type="button" onClick={() => setTxt("")} className="btn-mini">{juntas.length > 0 ? "Usar a soma das notas" : "Usar o valor da nota"}</button>}
      </div>
      <p className="mt-2 text-[14.5px] text-texto-suave">
        {juntas.length > 0 ? `As ${juntas.length + 1} notas somam` : "A nota é de"} {moedaBR(soma)}.{" "}
        {parecem.length === 0 && escolhidas.length === 0 && Math.abs(dif) >= 0.01 && <>{dif > 0 ? "Custas" : "Desconto"} de <b className="text-texto">{moedaBR(Math.abs(dif))}</b>: vai para Despesas Bancárias, sem mexer no CMV.</>}
      </p>

      {juntas.length > 0 && (
        <section aria-labelledby="titulo-juntas" className="mt-4 rounded-controle bg-destaque p-4 text-[15px] text-texto">
          <h3 id="titulo-juntas" className="font-semibold">Este boleto paga {juntas.length + 1} notas</h3>
          <ul className="mt-1">
            <li className="flex min-h-11 items-center justify-between gap-3"><span>Nota {numero ?? "sem número"} (esta)</span><span className="font-numero font-semibold">{moedaBR(valorNota)}</span></li>
            {juntas.map((n) => <li key={n.id} className="flex min-h-11 items-center justify-between gap-3"><Link href={`/notas/${n.id}`} className="btn-mini">Nota {n.numero ?? "sem número"}</Link><span className="font-numero font-semibold">{moedaBR(n.valor)}</span></li>)}
          </ul>
          {juntas.some((n) => n.situacao !== "lancada") && <p className="mt-1 text-[13.5px] text-texto-suave">Falta lançar {listaDeNotas(juntas.filter((n) => n.situacao !== "lancada").map((n) => n.numero))}: o boleto só aparece inteiro no Contas a pagar depois.</p>}
          <BotaoAcao aoClicar={separar} className="btn-mini mt-2">Separar as notas</BotaoAcao>
        </section>
      )}

      {juntas.length === 0 && livres.length > 0 && (
        <fieldset className="mt-4 border-t border-borda pt-4">
          <legend className="sr-only">Outras notas deste boleto</legend>
          <p aria-hidden className="text-[15.5px] font-semibold text-texto">Este boleto paga mais de uma nota?</p>
          {parecem.length > 0
            ? <p className="mt-1 rounded-controle bg-destaque px-3 py-2.5 text-[14.5px] text-texto">Parece juntar {listaDeNotas([numero, ...parecem.map((n) => n.numero)])}: as notas somam {moedaBR(parecem.reduce((s, n) => s + n.valor, valorNota))}. Ao salvar, o sistema pergunta.</p>
            : <p className="mt-0.5 text-[13.5px] text-texto-suave">Escreva em cima o valor do boleto inteiro e marque as outras notas que ele paga.</p>}
          <ul className="mt-1">
            {livres.map((n) => (
              <li key={n.id}>
                <label className="flex min-h-14 cursor-pointer items-center gap-3 border-b border-borda py-1.5 text-[15px] text-texto last:border-b-0">
                  <input type="checkbox" className="size-5 shrink-0 accent-[var(--marca-primaria)]" checked={marcadas.has(n.id)} onChange={() => setMarcadas((s) => { const x = new Set(s); if (!x.delete(n.id)) x.add(n.id); return x; })} />
                  <span className="min-w-0 flex-1"><span className="block font-semibold">Nota {n.numero ?? "sem número"}</span><span className="block text-[13.5px] text-texto-suave">{[n.emissao ? `De ${dataBR(n.emissao)}` : "", n.vencimento ? `vence ${dataBR(n.vencimento)}` : "", situacaoDa(n)].filter(Boolean).join(", ")}</span></span>
                  <span className="font-numero font-semibold">{moedaBR(n.valor)}</span>
                </label>
              </li>
            ))}
          </ul>
        </fieldset>
      )}
    </QuadroJanela>
  );
}
