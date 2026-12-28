"use client";

// As duas janelas de Folgas: lançar uma folga já aprovada e os limites padrão.
import { useState } from "react";
import { confirmar } from "@/components/dialogo";
import { BotaoAcao } from "@/components/enviar";
import { gravar } from "@/components/gravar";
import { QuadroJanela } from "@/components/janela";
import { Campo, Filtro, Filtros } from "@/components/pecas";
import { contar, DIAS, GRUPOS, GRUPO_KEYS, gruposDe, limiteDe, TURNO, type Limites } from "@/lib/folgas";
import { ROTULO, type Base } from "@/lib/folgas-tela";
import { lancarFolga, salvarLimites } from "./actions";
import { Bolinha } from "./gestao-folgas";

const semSalvar = () => confirmar("Fechar sem salvar?", { detalhe: "O que você mudou aqui se perde.", okTexto: "Fechar sem salvar" });

export function JanelaLancar({ b, dataInicial, onFechar }: { b: Base; dataInicial: string; onFechar: () => void }) {
  const [pessoa, setPessoa] = useState("");
  const [data, setData] = useState(dataInicial);
  const [turno, setTurno] = useState("");
  const [motivo, setMotivo] = useState("");
  const f = pessoa ? b.byId.get(Number(pessoa)) : undefined;
  const grupos = f ? gruposDe(f) : [];

  async function lancar() {
    if (await gravar(() => lancarFolga(Number(pessoa), data, motivo, turno || undefined))) onFechar();
  }
  async function fechar() {
    if ((!pessoa && !motivo.trim()) || (await semSalvar())) onFechar();
  }

  return (
    <QuadroJanela titulo="Lançar folga" onFechar={fechar} rodape={<>
      <button type="button" onClick={fechar} className="btn-secundario">Voltar</button>
      <BotaoAcao disabled={!pessoa || !data} aoClicar={lancar} className="btn-principal">Lançar folga aprovada</BotaoAcao>
    </>}>
      <p className="mb-4 text-[15px] text-texto-suave">Para quem pediu pessoalmente ou no WhatsApp. Entra já aprovada.</p>
      <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_170px]">
        <Campo rotulo="Pessoa">
          <select value={pessoa} onChange={(e) => { setPessoa(e.target.value); setTurno(""); }} className="campo w-full">
            <option value="">Escolha a pessoa</option>
            {GRUPO_KEYS.map((g) => (
              <optgroup key={g} label={GRUPOS[g].nome}>
                {b.equipe.filter((e) => e.grupo === g && e.ativo).map((e) => <option key={e.id} value={e.id}>{e.nome}</option>)}
              </optgroup>
            ))}
          </select>
        </Campo>
        <Campo rotulo="Dia"><input type="date" value={data} onChange={(e) => setData(e.target.value)} className="campo w-full" /></Campo>
      </div>
      {grupos.length > 1 && (
        <Filtros rotulo="Turno" className="mt-4">
          <Filtro ativo={turno === ""} aoClicar={() => setTurno("")}>Dia inteiro</Filtro>
          {grupos.map((g) => <Filtro key={g} ativo={turno === g} aoClicar={() => setTurno(g)}>{ROTULO[g]} ({TURNO[g].toLowerCase()})</Filtro>)}
        </Filtros>
      )}
      <Campo rotulo="Motivo ou observação (opcional)" className="mt-4"><input value={motivo} onChange={(e) => setMotivo(e.target.value)} className="campo w-full" /></Campo>
      {f && data && (
        <ul className="mt-4 space-y-1 text-[15px] text-texto">
          {b.bloqueios[data] && <li>Data travada: {b.bloqueios[data]}. Você ainda pode lançar.</li>}
          {grupos.map((g) => {
            const l = limiteDe(data, g, b.limites, b.ajustes);
            const n = contar(b.pedidos, data, g, true, b.byId);
            const cheio = l !== null && l !== undefined && n >= l;
            return <li key={g} className={`flex items-center gap-2 ${cheio ? "text-urgente-texto" : ""}`}><Bolinha grupo={g} />{ROTULO[g]}: {l === null || l === undefined ? "não trabalha nesse dia" : `${n} de ${l} ${l === 1 ? "vaga usada" : "vagas usadas"}`}</li>;
          })}
        </ul>
      )}
    </QuadroJanela>
  );
}

export function JanelaLimites({ limites, onFechar }: { limites: Limites; onFechar: () => void }) {
  const [vals, setVals] = useState<Record<string, string>>(() => Object.fromEntries(GRUPO_KEYS.flatMap((g) => DIAS.map((_, d) => [`${g}|${d}`, String(limites[g]?.[d] ?? "")]))));
  const [mudou, setMudou] = useState(false);

  async function salvar() {
    const rows = GRUPO_KEYS.flatMap((g) => DIAS.map((_, d) => { const v = vals[`${g}|${d}`]; return { grupo: g as string, dia_semana: d, limite: v === "" ? null : Number(v) }; }));
    if (await gravar(() => salvarLimites(rows))) onFechar();
  }
  async function fechar() { if (!mudou || (await semSalvar())) onFechar(); }

  return (
    <QuadroJanela titulo="Limites de folga" largura="g" onFechar={fechar} rodape={<>
      <button type="button" onClick={fechar} className="btn-secundario">Voltar</button>
      <BotaoAcao aoClicar={salvar} className="btn-principal">Salvar limites</BotaoAcao>
    </>}>
      <p className="mb-4 text-[15px] text-texto-suave">Quantas pessoas de cada grupo podem folgar em cada dia da semana. Para mudar só um dia, toque nele no calendário.</p>
      <div className="grid grid-cols-7 items-center gap-1.5 sm:grid-cols-[180px_repeat(7,minmax(0,1fr))]">
        <span aria-hidden className="max-sm:hidden" />
        {DIAS.map((d) => <span key={d} aria-hidden className="text-center text-[13.5px] font-semibold text-texto-suave">{d}</span>)}
        {GRUPO_KEYS.map((g) => (
          <div key={g} role="group" aria-label={ROTULO[g]} className="contents">
            <span className="flex items-center gap-2 text-[15px] font-semibold text-texto max-sm:col-span-7 max-sm:mt-2"><Bolinha grupo={g} />{ROTULO[g]}</span>
            {DIAS.map((dia, d) => (
              <input key={dia} aria-label={`${ROTULO[g]}, ${dia}`} inputMode="numeric" maxLength={2} placeholder="–" value={vals[`${g}|${d}`]}
                onFocus={(e) => e.target.select()}
                onChange={(e) => { const v = e.target.value.replace(/\D/g, ""); setMudou(true); setVals((o) => ({ ...o, [`${g}|${d}`]: v })); }}
                className="campo w-full !px-0 text-center font-numero !text-[15px] font-semibold" />
            ))}
          </div>
        ))}
      </div>
      <p className="mt-4 text-[13.5px] text-texto-suave"><b className="text-texto">Em branco:</b> o grupo não trabalha nesse dia e ele nem aparece no app. <b className="text-texto">Zero:</b> trabalha, mas sem vaga de folga; a pessoa vê “Sem vaga” e ainda pode pedir.</p>
    </QuadroJanela>
  );
}
