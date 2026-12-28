"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { confirmar } from "@/components/dialogo";
import { BotaoAcao } from "@/components/enviar";
import { gravar } from "@/components/gravar";
import { Icone } from "@/components/icone";
import { QuadroJanela } from "@/components/janela";
import { campoDinheiro, dinheiroOuZero } from "@/lib/dinheiro";
import { hojeSP } from "@/lib/etiqueta-vencimentos";
import { moedaBR } from "@/lib/format";
import { dividirEmParcelas, somarMeses, type Parcela } from "@/lib/nota-parcelas";
import { salvarParcelasNota } from "../actions";

type Linha = { vencimento: string; valor: string };

export function JanelaParcelas({ notaId, valorNota, vencimento, parcelas, lancada, onFechar }: {
  notaId: string;
  valorNota: number;
  vencimento: string | null;
  parcelas: Parcela[];
  lancada: boolean;
  onFechar: () => void;
}) {
  const router = useRouter();
  const [linhas, setLinhas] = useState<Linha[]>(() => parcelas.length > 1 ? parcelas.map((p) => ({ vencimento: p.vencimento ?? "", valor: campoDinheiro(p.valor) })) : dividirEmParcelas(valorNota, 2, vencimento || hojeSP()).map((p) => ({ vencimento: p.vencimento ?? "", valor: campoDinheiro(p.valor) })));
  const [vezes, setVezes] = useState(String(parcelas.length > 1 ? parcelas.length : 2));
  const total = linhas.reduce((s, l) => s + dinheiroOuZero(l.valor), 0), dif = Math.round((total - valorNota) * 100) / 100;
  const mudar = (i: number, d: Partial<Linha>) => setLinhas((s) => s.map((l, k) => (k === i ? { ...l, ...d } : l)));

  function dividir() {
    const n = Math.max(2, Math.min(36, Math.round(Number(vezes) || 2)));
    setVezes(String(n));
    setLinhas(dividirEmParcelas(valorNota, n, linhas[0]?.vencimento || vencimento || hojeSP()).map((p) => ({ vencimento: p.vencimento ?? "", valor: campoDinheiro(p.valor) })));
  }
  async function salvar(novas: Linha[]) {
    if (novas.length > 0 && Math.abs(dif) >= 0.01 && !(await confirmar("As parcelas não fecham com a nota. Salvar assim mesmo?", { detalhe: `Elas somam ${moedaBR(total)} e a nota é de ${moedaBR(valorNota)}.`, okTexto: "Salvar assim" }))) return;
    if (await gravar(() => salvarParcelasNota(notaId, novas.map((l) => ({ vencimento: l.vencimento || null, valor: dinheiroOuZero(l.valor) }))))) { onFechar(); router.refresh(); }
  }

  return (
    <QuadroJanela titulo="Parcelas da nota" onFechar={onFechar} rodape={<>
      {parcelas.length > 1 && <BotaoAcao aoClicar={() => salvar([])} className="btn-secundario mr-auto">Pagar de uma vez</BotaoAcao>}
      <button type="button" onClick={onFechar} className="btn-secundario">Voltar</button>
      <BotaoAcao aoClicar={() => salvar(linhas)} disabled={linhas.filter((l) => dinheiroOuZero(l.valor) > 0).length < 2} className="btn-principal">Salvar</BotaoAcao>
    </>}>
      {lancada && <p className="mb-4 rounded-controle bg-destaque px-3 py-2.5 text-[14.5px] text-texto">Esta nota já está lançada. Para as parcelas novas valerem, salve aqui, depois estorne e lance de novo.</p>}
      <div className="mb-4 flex flex-wrap items-center gap-2 text-[15px] text-texto">
        <label htmlFor="vezes">Dividir {moedaBR(valorNota)} em</label>
        <input id="vezes" inputMode="numeric" value={vezes} onChange={(e) => setVezes(e.target.value)} className="campo w-16 text-center" /> vezes, uma por mês
        <button type="button" onClick={dividir} className="btn-mini">Dividir</button>
      </div>
      <ul className="grid gap-2">
        {linhas.map((l, i) => (
          <li key={i} className="flex items-center gap-2">
            <span aria-hidden className="w-6 text-sm text-texto-suave">{i + 1}ª</span>
            <input type="date" aria-label={`Vencimento da ${i + 1}ª parcela`} value={l.vencimento} onChange={(e) => mudar(i, { vencimento: e.target.value })} className="campo min-w-0 flex-1" />
            <input inputMode="decimal" aria-label={`Valor da ${i + 1}ª parcela`} value={l.valor} placeholder="0,00" onChange={(e) => mudar(i, { valor: e.target.value })} className="campo w-28 min-w-0 text-right" />
            <button type="button" aria-label={`Tirar a ${i + 1}ª parcela`} title="Tirar a parcela" onClick={() => setLinhas((s) => s.filter((_, k) => k !== i))} className="btn-icone"><Icone nome="fechar" tamanho={17} /></button>
          </li>
        ))}
      </ul>
      <button type="button" onClick={() => setLinhas((s) => [...s, { vencimento: s.at(-1)?.vencimento ? somarMeses(s.at(-1)!.vencimento, 1) : "", valor: "" }])} className="btn-mini mt-3">Mais uma parcela</button>
      <p className={`mt-4 text-[15px] ${Math.abs(dif) < 0.01 ? "text-texto-suave" : "font-semibold text-urgente-texto"}`}>Somam {moedaBR(total)}{Math.abs(dif) >= 0.01 && `, ${moedaBR(Math.abs(dif))} ${dif > 0 ? "acima" : "abaixo"} da nota`}.</p>
    </QuadroJanela>
  );
}
