"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { BotaoAcao } from "@/components/enviar";
import { confirmar } from "@/components/dialogo";
import { Icone } from "@/components/icone";
import { dataBR, moedaBR } from "@/lib/format";
import { custasDoBoleto, listaDeNotas, notasDoMesmoBoleto, type NotaIrma } from "@/lib/boleto-junto";
import { juntarBoletoDasNotas, separarBoletoDasNotas } from "../actions";

const situacaoDa = (n: NotaIrma) => (n.situacao !== "lancada" ? "ainda não lançada" : n.paga ? "já paga" : "em aberto");

/** "custas de R$ 1,80", "desconto de R$ 5,00" ou vazio. */
const textoCustas = (c: number) => (Math.abs(c) < 0.01 ? "" : `${c > 0 ? "custas" : "desconto"} de ${moedaBR(Math.abs(c))}`);

/** Pergunta antes de juntar: o que entra, quanto dá e o que muda. */
export async function perguntarJuntar(numero: string | null, valorNota: number, total: number, outras: NotaIrma[], aviso = "") {
  const dif = custasDoBoleto(total, [{ valor: valorNota }, ...outras]);
  const custas = textoCustas(dif);
  const pagas = outras.filter((n) => n.paga);
  return confirmar(`Juntar ${listaDeNotas([numero, ...outras.map((n) => n.numero)])} num boleto só de ${moedaBR(total)}?`, {
    detalhe: [
      `Somam ${moedaBR(outras.reduce((s, n) => s + n.valor, valorNota))}${custas ? `, ${dif > 0 ? "mais" : "com"} ${custas}` : ""}. No Contas a pagar passa a ser uma conta só.`,
      pagas.length > 0 ? `${listaDeNotas(pagas.map((n) => n.numero))} já está paga, então o boleto inteiro fica como pago.` : "",
      aviso,
    ].filter(Boolean).join(" "),
    okTexto: "Juntar num boleto só",
  });
}

// Um boleto que paga mais de uma nota (pedido do Rafael, 16/12/2026): pediu na
// segunda, complementou na terça, e o fornecedor entregou tudo com duas notas e
// um boleto só.
export function BoletoJunto({
  notaId, numero, valorNota, irmas, total, vencimento, aoMudar,
}: {
  notaId: string;
  numero: string | null;
  valorNota: number;
  irmas: NotaIrma[];
  /** Valor escrito no campo "Valor do boleto". */
  total: number;
  vencimento: string | null;
  /** Avisa a tela: mensagem e o valor que o campo deve mostrar. */
  aoMudar: (mensagem: string, valorCampo: number | null) => void;
}) {
  const router = useRouter();
  const [marcadas, setMarcadas] = useState<Set<string>>(new Set());
  const [erro, setErro] = useState<string | null>(null);
  const juntas = irmas.filter((n) => n.junta);
  const livres = irmas.filter((n) => !n.junta);

  async function juntar(outras: NotaIrma[]) {
    setErro(null);
    if (!(total > 0)) { setErro("Escreva o valor do boleto no campo acima e tente de novo."); return; }
    if (!(await perguntarJuntar(numero, valorNota, total, outras))) return;
    const r = await juntarBoletoDasNotas([notaId, ...outras.map((n) => n.id)], total, vencimento);
    if (!r.ok) { setErro(r.erro ?? "Não consegui juntar as notas. Tente de novo."); return; }
    setMarcadas(new Set());
    aoMudar(`✓ Boleto de ${moedaBR(total)} juntando ${listaDeNotas([numero, ...outras.map((n) => n.numero)])}.`, total);
    router.refresh();
  }

  async function separar() {
    setErro(null);
    if (!(await confirmar("Separar as notas deste boleto?", {
      detalhe: "Cada nota volta a ser uma conta no Contas a pagar, com o valor dela. O que já foi pago continua pago.",
      okTexto: "Separar as notas",
    }))) return;
    const r = await separarBoletoDasNotas(notaId);
    if (!r.ok) { setErro(r.erro ?? "Não consegui separar as notas. Tente de novo."); return; }
    aoMudar("✓ Notas separadas: cada uma voltou a ser uma conta.", null);
    router.refresh();
  }

  if (juntas.length > 0) {
    const todas = [{ id: notaId, numero, valor: valorNota }, ...juntas];
    const custas = custasDoBoleto(total, todas);
    const faltam = juntas.filter((n) => n.situacao !== "lancada");
    return (
      <div className="mt-3 rounded-controle bg-destaque p-3 text-sm text-texto">
        <p className="font-semibold">Este boleto paga {todas.length} notas</p>
        <ul className="mt-1">
          {todas.map((n) => (
            <li key={n.id} className="flex min-h-11 items-center justify-between gap-3">
              {n.id === notaId ? <span>NF {n.numero ?? "—"} (esta)</span> : <Link href={`/notas/${n.id}`} className="btn-mini">NF {n.numero ?? "—"}</Link>}
              <span className="font-numero">{moedaBR(n.valor)}</span>
            </li>
          ))}
          {Math.abs(custas) >= 0.01 && total > 0 && (
            <li className="flex items-center justify-between gap-3 py-1">
              <span>{custas > 0 ? "Custas do boleto" : "Desconto no boleto"}</span>
              <span className="font-numero">{moedaBR(Math.abs(custas))}</span>
            </li>
          )}
        </ul>
        {faltam.length > 0 && (
          <p className="mt-1 text-mini text-texto-suave">
            Falta lançar {listaDeNotas(faltam.map((n) => n.numero))}: o boleto só aparece inteiro no Contas a pagar depois.
          </p>
        )}
        <BotaoAcao aoClicar={separar} className="btn-mini mt-2">Separar as notas</BotaoAcao>
        {erro && <p role="alert" className="mt-1 text-mini text-urgente-texto">{erro}</p>}
      </div>
    );
  }

  if (livres.length === 0) return null;
  const parecem = notasDoMesmoBoleto(total, { valor: valorNota }, livres);
  const escolhidas = livres.filter((n) => marcadas.has(n.id));

  return (
    <div className="mt-3">
      {parecem.length > 0 && (
        <div className="mb-2 rounded-controle bg-destaque p-3 text-sm text-texto">
          <p className="font-semibold">
            <Icone nome="alerta" tamanho={15} className="mr-1.5" /> Este boleto parece juntar {listaDeNotas([numero, ...parecem.map((n) => n.numero)])}
          </p>
          <p className="mt-1 text-texto-suave">
            As notas somam {moedaBR(parecem.reduce((s, n) => s + n.valor, valorNota))} e o boleto é de {moedaBR(total)}. Se for o mesmo
            boleto, junte: senão ele aparece uma vez para cada nota no Contas a pagar.
          </p>
          <BotaoAcao aoClicar={() => juntar(parecem)} className="btn-principal mt-2 px-4 text-sm">Juntar num boleto só</BotaoAcao>
        </div>
      )}
      <details>
        <summary className="btn-mini w-fit cursor-pointer">Este boleto paga mais de uma nota?</summary>
        <div className="mt-2 rounded-controle bg-painel-cartao p-3">
          <p className="text-mini text-texto-suave">
            Escreva o valor do boleto inteiro no campo acima e marque as outras notas que ele paga.
          </p>
          <ul className="mt-1">
            {livres.map((n) => (
              <li key={n.id}>
                <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm text-texto">
                  <input
                    type="checkbox"
                    className="h-5 w-5 shrink-0 accent-[var(--marca-primaria)]"
                    checked={marcadas.has(n.id)}
                    onChange={() => setMarcadas((s) => { const x = new Set(s); if (x.has(n.id)) x.delete(n.id); else x.add(n.id); return x; })}
                  />
                  <span className="min-w-0 flex-1">
                    NF {n.numero ?? "—"}
                    <span className="block text-mini text-texto-suave">
                      {[n.emissao ? `emitida ${dataBR(n.emissao)}` : "", n.vencimento ? `vence ${dataBR(n.vencimento)}` : "", situacaoDa(n)].filter(Boolean).join(" · ")}
                    </span>
                  </span>
                  <span className="font-numero">{moedaBR(n.valor)}</span>
                </label>
              </li>
            ))}
          </ul>
          <BotaoAcao aoClicar={() => juntar(escolhidas)} disabled={escolhidas.length === 0} className="btn-secundario mt-2 px-4 text-sm">
            Juntar num boleto só
          </BotaoAcao>
        </div>
      </details>
      {erro && <p role="alert" className="mt-1 text-mini text-urgente-texto">{erro}</p>}
    </div>
  );
}
