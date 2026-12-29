"use client";

// Marcar (ou mudar) uma contagem que nasce sozinha. Usada na tela Agendamentos e
// no cartão da lista de Contagens.
import { useState } from "react";
import { useRouter } from "next/navigation";
import { confirmar } from "@/components/dialogo";
import { BotaoAcao } from "@/components/enviar";
import { gravar } from "@/components/gravar";
import { JanelaForm } from "@/components/janela-form";
import { Campo } from "@/components/pecas";
import { DIAS, type Agendamento } from "@/lib/contagens-tela";
import { excluirAgendamento, salvarAgendamento } from "./actions";

const MODOS = [["repetir_ultima", "Igual à última vez", "Usa a divisão da contagem anterior."], ["todos", "Entre todos, em rodízio", "O sistema reparte as seções entre a equipe."], ["personalizado", "Eu escolho", "Diga quem conta cada seção."]] as const;

/** Pergunta e exclui. Devolve se excluiu. */
export async function perguntarExcluir(a: Agendamento): Promise<boolean> {
  if (!(await confirmar(`Excluir “${a.nome}”?`, { detalhe: "Ela não nasce mais sozinha. As contagens já feitas continuam. Para parar só por um tempo, desligue.", okTexto: "Excluir", perigo: true }))) return false;
  return !!(await gravar(() => excluirAgendamento(a.id)));
}

export function JanelaAgendamento({ editar, categorias, pessoas, onFechar }: { editar: Agendamento | null; categorias: { id: string; nome: string }[]; pessoas: { id: string; nome: string }[]; onFechar: () => void }) {
  const router = useRouter();
  const [freq, setFreq] = useState(editar?.frequencia ?? "semanal"), [modo, setModo] = useState(editar?.modo ?? "repetir_ultima");
  const [divisao, setDivisao] = useState<Record<string, string>>(() => Object.fromEntries((editar?.divisao ?? []).map((d) => [d.categoria_id, d.colaborador_id])));
  const dois = (n: number) => String(n).padStart(2, "0"), fechar = () => { onFechar(); router.refresh(); };
  return (
    <JanelaForm titulo={editar ? "Contagem marcada" : "Marcar contagem"} salvar="Salvar" acao={(fd) => salvarAgendamento(fd)} aoSalvar={fechar} onFechar={onFechar}>
      {editar && <input type="hidden" name="id" value={editar.id} />}
      <input type="hidden" name="divisao" value={JSON.stringify(Object.entries(divisao).filter(([, p]) => p).map(([categoria_id, colaborador_id]) => ({ categoria_id, colaborador_id })))} />
      <div className="grid gap-3 sm:grid-cols-2">
        <Campo rotulo="Nome" className="sm:col-span-2"><input name="nome" required defaultValue={editar?.nome ?? ""} placeholder="Ex.: Contagem da salada" className="campo w-full" /></Campo>
        <Campo rotulo="De quanto em quanto tempo"><select name="frequencia" value={freq} onChange={(e) => setFreq(e.target.value)} className="campo w-full"><option value="diario">Todo dia</option><option value="semanal">Toda semana</option><option value="quinzenal">A cada 15 dias</option></select></Campo>
        {freq !== "diario" && <Campo rotulo="Dia"><select name="dia_semana" defaultValue={String(editar?.dia_semana ?? 1)} className="campo w-full">{DIAS.map((d, i) => <option key={d} value={i}>{d}</option>)}</select></Campo>}
        {/* CRN-04: a rotina roda de 15 em 15 min; depois das 23:45 não tem mais rodada no dia. */}
        <Campo rotulo="Hora" dica="De 15 em 15 minutos, até 23:45."><input type="time" name="horario" defaultValue={editar ? `${dois(editar.hora)}:${dois(editar.minuto)}` : "08:00"} step={900} max="23:45" className="campo w-full" /></Campo>
      </div>
      <fieldset className="mt-4">
        <legend className="mb-1.5 text-sm font-semibold text-texto">Quem conta</legend>
        <div className="grid gap-2">
          {MODOS.map(([v, nome, dica]) => (
            <label key={v} className={`block cursor-pointer rounded-controle border px-3.5 py-2.5 has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-[var(--foco)] ${modo === v ? "border-primaria bg-destaque" : "border-borda-forte hover:bg-superficie-suave"}`}>
              <input type="radio" name="modo" value={v} checked={modo === v} onChange={() => setModo(v)} className="sr-only" />
              <span className="block text-[15px] font-semibold text-texto">{nome}</span><span className="block text-[13.5px] text-texto-suave">{dica}</span>
            </label>
          ))}
        </div>
      </fieldset>
      {modo === "personalizado" && (
        <div className="mt-3 grid gap-2">
          {categorias.map((c) => (
            <label key={c.id} className="flex items-center gap-3 text-[15px] text-texto"><span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{c.nome}</span>
              <select value={divisao[c.id] ?? ""} onChange={(e) => setDivisao((d) => ({ ...d, [c.id]: e.target.value }))} className="campo w-44"><option value="">Não contar</option>{pessoas.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}</select>
            </label>
          ))}
        </div>
      )}
      {editar && <BotaoAcao aoClicar={async () => { if (await perguntarExcluir(editar)) fechar(); }} className="btn-mini btn-perigo mt-5">Excluir</BotaoAcao>}
    </JanelaForm>
  );
}
