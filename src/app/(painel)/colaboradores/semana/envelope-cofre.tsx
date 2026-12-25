"use client";

import { useState } from "react";
import { ContagemNotas } from "@/components/contagem-notas";
import { QuadroJanela } from "@/components/janela";
import { Botao } from "@/components/pecas";
import { valorDe, type Quantidades } from "@/lib/cofre";

const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

// Janela pra conferir/ajustar as notas que saem do cofre pra uma pessoa (acerto
// da semana ou adiantamento). O sistema sugere; aqui a pessoa troca as notas.
// Só deixa salvar quando fecha o valor (ou um valor da faixa alvo..ate, de 5 em 5 centavos).
export function EnvelopeCofre({
  titulo,
  alvo,
  ate,
  inicial,
  saldo,
  aoSalvar,
  aoFechar,
}: {
  titulo: string;
  /** Valor que o envelope tem que fechar, em reais. */
  alvo: number;
  /** Maior valor aceito (arredondado até o real). Sem ele, tem que ser o alvo exato. */
  ate?: number;
  inicial: Quantidades | null;
  /** O que tem no cofre (pra mostrar e não deixar passar do saldo). */
  saldo: Quantidades;
  aoSalvar: (q: Quantidades) => void;
  aoFechar: () => void;
}) {
  const [q, setQ] = useState<Quantidades>(inicial ?? {});
  const [erroDigitado, setErroDigitado] = useState(false);
  const total = valorDe(q);
  const maximo = ate != null && ate > alvo ? ate : alvo;
  const cent = Math.round(total * 100);
  const fecha = cent >= Math.round(alvo * 100) && cent <= Math.round(maximo * 100) && (maximo === alvo || cent % 5 === 0);
  const passa = Object.entries(q).some(([k, v]) => v > (saldo[k] ?? 0));

  return (
    <QuadroJanela
      sobre="Envelope do cofre"
      titulo={titulo}
      largura="g"
      fundoFecha
      onFechar={aoFechar}
      rodape={
        <>
          <Botao onClick={aoFechar}>Voltar</Botao>
          <Botao tipo="principal" disabled={!fecha || passa || erroDigitado} onClick={() => aoSalvar(q)}>Usar estas notas</Botao>
        </>
      }
    >
        <p className="text-sm text-texto-suave">
          Tem que fechar <b className="font-numero text-texto">{brl(alvo)}</b>{maximo > alvo ? <> (ou até <b className="font-numero text-texto">{brl(maximo)}</b>, se faltar moeda)</> : null}. Agora: <b className={`font-numero ${fecha ? "text-ok-texto" : "text-urgente-texto"}`}>{brl(total)}</b>
          {!fecha && ` (${total > maximo ? `passa ${brl(total - maximo)}` : total < alvo ? `falta ${brl(alvo - total)}` : "use moedas de 5 centavos pra cima"})`}
        </p>
        <div className="mt-4">
          <ContagemNotas valor={q} onChange={setQ} saldo={saldo} mostrarSaldo lado focoInicial aoMudarErro={setErroDigitado} />
        </div>
        {passa && <p role="alert" className="mt-2 text-sm text-urgente-texto">Tem nota a mais do que o cofre tem.</p>}
    </QuadroJanela>
  );
}
