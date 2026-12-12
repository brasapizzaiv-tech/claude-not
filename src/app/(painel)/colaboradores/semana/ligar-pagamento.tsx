"use client";

import { useMemo, useState } from "react";
import { Janela } from "@/components/janela";
import { BotaoAcao } from "@/components/enviar";
import { confirmar } from "@/components/dialogo";
import { brl, rotuloSemana } from "@/lib/equipe";

// "Já foi pago": a pessoa recebeu pelo caixa (sangria) ou pelo cofre (Pagar
// conta) em vez de pelo acerto desta tela. Aqui se escolhe esse pagamento e a
// semana fica ligada a ele: nada é lançado de novo no financeiro.

/** Pagamento já feito pelo caixa ou pelo cofre, ainda sem ligação com acerto. */
export type PagoFora = { id: string; data: string; descricao: string; valor: number; origem: "caixa" | "cofre"; categoria: string | null };
/** Quem ainda tem o que acertar nesta semana (falta = o que não está lançado). */
export type QuemFalta = { id: string; nome: string; falta: number };

const semAcento = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** O primeiro nome da pessoa aparece, como palavra inteira, no que foi escrito no pagamento? */
export function pagamentoCita(nome: string, descricao: string) {
  const primeiro = semAcento(nome).trim().split(/\s+/)[0] ?? "";
  if (primeiro.length < 3) return false;
  return semAcento(descricao).split(/[^a-z0-9]+/).includes(primeiro);
}

/** O pagamento sem ligação que mais parece ser da pessoa: cita o nome, tem o valor
 *  mais perto do que falta e, no empate, é o mais antigo (o mais perto desta semana:
 *  a lista começa na segunda dela e pode pegar o pagamento da semana seguinte). */
export function sugestaoPara(nome: string, falta: number, pagos: PagoFora[]) {
  const citam = pagos.filter((l) => pagamentoCita(nome, l.descricao));
  if (!citam.length) return null;
  return [...citam].sort((a, b) => Math.abs(a.valor - falta) - Math.abs(b.valor - falta) || a.data.localeCompare(b.data))[0];
}

const diaMes = (ymd: string) => `${ymd.slice(8, 10)}/${ymd.slice(5, 7)}`;
export const deOnde = (o: "caixa" | "cofre") => (o === "cofre" ? "pelo cofre" : "pelo caixa");

export function LigarPagamento({
  segunda, pessoas, inicial, pagos, aoLigar, aoFechar,
}: {
  segunda: string;
  pessoas: QuemFalta[];
  /** Pessoa já escolhida (quando abre pela linha dela). */
  inicial: string | null;
  pagos: PagoFora[];
  /** Liga a semana da pessoa ao pagamento. Devolve o erro, ou null se deu certo. */
  aoLigar: (pessoaId: string, pagamento: PagoFora) => Promise<string | null>;
  aoFechar: () => void;
}) {
  const [quem, setQuem] = useState(inicial ?? "");
  const [busca, setBusca] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const pessoa = pessoas.find((p) => p.id === quem) ?? null;

  const lista = useMemo(() => {
    const termo = semAcento(busca.trim());
    return pagos
      .filter((l) => !termo || semAcento(`${l.descricao} ${l.categoria ?? ""}`).includes(termo))
      .map((l) => ({ ...l, parece: !!pessoa && pagamentoCita(pessoa.nome, l.descricao) }))
      // Os que citam a pessoa primeiro, na ordem da sugestão (valor mais perto, depois o mais antigo); o resto do mais novo pro mais velho.
      .sort((a, b) => Number(b.parece) - Number(a.parece)
        || (a.parece && pessoa ? Math.abs(a.valor - pessoa.falta) - Math.abs(b.valor - pessoa.falta) || a.data.localeCompare(b.data) : b.data.localeCompare(a.data)));
  }, [pagos, busca, pessoa]);

  async function ligar(l: PagoFora) {
    if (!pessoa) return;
    setErro(null);
    const dif = Math.round((l.valor - pessoa.falta) * 100) / 100;
    if (Math.abs(dif) > 0.005) {
      const ok = await confirmar(
        `Esse pagamento é de ${brl(l.valor)} e ${pessoa.nome} tem ${brl(pessoa.falta)} a acertar nesta semana. Ligar mesmo assim?`,
        { detalhe: dif < 0 ? `Vão ficar faltando ${brl(-dif)}: depois aparece "Lançar diferença" na linha da pessoa.` : `O pagamento passa ${brl(dif)} do valor da semana. Fica marcado o que foi pago.`, okTexto: "Ligar" },
      );
      if (!ok) return;
    }
    const r = await aoLigar(pessoa.id, l);
    if (r) setErro(r);
  }

  return (
    <Janela onFechar={aoFechar} rotulo="Já foi pago">
      <div className="cartao w-full max-w-2xl p-5">
        <p className="rotulo">Já foi pago</p>
        <h2 className="mt-1 font-numero text-xl font-bold text-texto">Ligar a semana a um pagamento do caixa ou do cofre</h2>
        <p className="mt-1 text-sm text-texto-suave">
          Para quando a pessoa já recebeu por uma saída do caixa ou pelo &quot;Pagar conta&quot; do cofre. A semana de {rotuloSemana(segunda)} fica
          marcada como paga e ligada a esse pagamento. Nada é lançado de novo no financeiro.
        </p>

        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <label className="block text-sm">
            <span className="rotulo">Quem recebeu</span>
            <select value={quem} onChange={(e) => { setQuem(e.target.value); setErro(null); }} className="campo mt-1 w-full">
              <option value="">Escolha a pessoa…</option>
              {pessoas.map((p) => <option key={p.id} value={p.id}>{p.nome} · falta {brl(p.falta)}</option>)}
            </select>
          </label>
          <label className="block text-sm">
            <span className="rotulo">Procurar no que foi escrito</span>
            <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="nome, motivo…" className="campo mt-1 w-full" />
          </label>
        </div>

        {erro && <p role="alert" className="mt-3 text-sm text-urgente-texto">{erro}</p>}

        <div className="mt-4 max-h-[50vh] overflow-y-auto rounded-controle border border-borda">
          {lista.length === 0 ? (
            <p className="p-4 text-sm text-texto-suave">
              {pagos.length === 0
                ? `Nenhum pagamento do caixa ou do cofre sem ligação desde ${diaMes(segunda)}. Se a pessoa ainda não recebeu, feche e use "Lançar" no fim do resumo.`
                : "Nenhum pagamento com esse texto."}
            </p>
          ) : (
            <ul className="divide-y divide-borda">
              {lista.map((l) => (
                <li key={l.id} className={`flex items-center gap-3 px-3 py-2 ${l.parece ? "bg-destaque" : ""}`}>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <span className="font-numero text-sm font-semibold text-texto">{diaMes(l.data)}</span>
                      <span className={`pilula ${l.origem === "cofre" ? "pilula-info" : "pilula-neutra"}`}>{l.origem === "cofre" ? "Cofre" : "Caixa"}</span>
                      {l.parece && <span className="pilula">cita {pessoa?.nome.split(" ")[0]}</span>}
                    </div>
                    <div className="mt-0.5 break-words text-sm text-texto">{l.descricao || "(sem descrição)"}</div>
                    {l.categoria && <div className="text-xs text-texto-fraco">{l.categoria}</div>}
                  </div>
                  <span className="font-numero text-sm font-semibold whitespace-nowrap text-texto">{brl(l.valor)}</span>
                  <BotaoAcao aoClicar={() => ligar(l)} disabled={!pessoa} title={pessoa ? `Ligar a semana de ${pessoa.nome} a este pagamento` : "Escolha primeiro a pessoa"} className="btn-mini">
                    Ligar
                  </BotaoAcao>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="mt-5 flex justify-end">
          <button type="button" onClick={aoFechar} className="btn-secundario text-sm">Fechar</button>
        </div>
      </div>
    </Janela>
  );
}
