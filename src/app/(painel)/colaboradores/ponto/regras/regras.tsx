"use client";

// Edição dos tipos de justificativa e das regras de inconsistência (migration 0258).
import { useState } from "react";
import { BotaoAcao } from "@/components/enviar";
import { avisar } from "@/components/dialogo";
import { Chave, ChaveForm } from "@/components/chave";
import { gravar } from "@/components/gravar";
import type { TipoJustificativa } from "@/lib/ponto-dados";
import type { RegraInconsistencia } from "@/lib/ponto-relatorio-core";
import { salvarInconsistencias, salvarTipoJustificativa } from "../actions";

const CAMPO = "campo px-2";
const EFEITOS: Record<string, string> = {
  dia: "Abona o dia inteiro",
  horas: "Abona horas de falta",
  ajuste: "Soma ou tira horas",
};

export function TiposJustificativa({ tipos }: { tipos: TipoJustificativa[] }) {
  const [novo, setNovo] = useState({ nome: "", efeito: "dia", tira_premio: false });
  return (
    <section className="cartao px-[18px] py-4">
      <h2 className="mb-1 font-numero text-lg font-bold text-texto">Tipos de justificativa</h2>
      <p className="mb-3 text-[13.5px] text-texto-suave">Aparecem em “Justificar o dia”, no Ponto. “Tira o prêmio”: a pessoa perde o prêmio assiduidade do mês.</p>
      <ul className="divide-y divide-borda text-[15px]">
        {tipos.map((t) => (
          <li key={t.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
            <span className="min-w-0 flex-1 basis-48">
              <span className={`block font-semibold ${t.ativo ? "text-texto" : "text-texto-suave"}`}>{t.nome}</span>
              <span className="block text-[13.5px] text-texto-suave">{EFEITOS[t.efeito]}{t.ativo ? "" : ", desativado"}</span>
            </span>
            <span className="flex items-center gap-1">
              <Chave ligado={t.tira_premio} rotulo="Tira o prêmio" aoMudar={(v) => salvarTipoJustificativa({ ...t, tira_premio: v })} />
              <BotaoAcao aoClicar={() => gravar(() => salvarTipoJustificativa({ ...t, ativo: !t.ativo }))} className="btn-mini">{t.ativo ? "Desativar" : "Ativar"}</BotaoAcao>
            </span>
          </li>
        ))}
      </ul>
      <div className="mt-3 grid gap-2 border-t border-borda pt-3 sm:grid-cols-[1fr_auto]">
        <input value={novo.nome} onChange={(e) => setNovo((n) => ({ ...n, nome: e.target.value }))} placeholder="Novo tipo (ex.: Doação de sangue)" aria-label="Nome do novo tipo" className={CAMPO} />
        <select value={novo.efeito} onChange={(e) => setNovo((n) => ({ ...n, efeito: e.target.value }))} aria-label="O que faz" className={CAMPO}>
          {Object.entries(EFEITOS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <div className="[&>label]:min-h-11 [&>label]:border-t-0"><ChaveForm rotulo="Tira o prêmio" ligado={novo.tira_premio} aoMudar={(v) => setNovo((n) => ({ ...n, tira_premio: v }))} /></div>
        <BotaoAcao aoClicar={async () => { if (await gravar(() => salvarTipoJustificativa({ ...novo, ativo: true }))) setNovo({ nome: "", efeito: "dia", tira_premio: false }); }} disabled={!novo.nome.trim()} className="btn-grafite">Adicionar</BotaoAcao>
      </div>
    </section>
  );
}

const CAMPOS: Record<RegraInconsistencia["campo"], string> = {
  falta: "Dia sem batida (falta)",
  atraso: "Falta e atraso do dia (min)",
  extra: "Extra do dia (min)",
  incompleto: "Batida faltando",
};

export function RegrasInconsistencia({ regras }: { regras: RegraInconsistencia[] }) {
  const [lista, setLista] = useState(regras);
  const muda = (i: number, o: Partial<RegraInconsistencia>) => setLista((l) => l.map((r, j) => (j === i ? { ...r, ...o } : r)));
  async function salvar() {
    if (await gravar(() => salvarInconsistencias(lista))) void avisar("Regras salvas.");
  }
  return (
    <section className="cartao px-[18px] py-4">
      <h2 className="mb-1 font-numero text-lg font-bold text-texto">O que conta como problema</h2>
      <p className="mb-3 text-[13.5px] text-texto-suave">O dia que cair numa destas regras aparece em “Com problema” e “Só problemas”, no Ponto.</p>
      <ul className="divide-y divide-borda text-[15px]">
        {lista.map((r, i) => (
          <li key={i} className="grid gap-2 py-2 sm:grid-cols-[1fr_auto_auto] sm:items-center">
            <span>
              <input value={r.nome} onChange={(e) => muda(i, { nome: e.target.value })} aria-label="Nome" className={`${CAMPO} w-full font-semibold`} />
              <span className="mt-0.5 block text-[13.5px] text-texto-suave">{CAMPOS[r.campo]}</span>
            </span>
            {(r.campo === "atraso" || r.campo === "extra") ? (
              <label className="flex items-center gap-1 text-[13.5px] text-texto-suave">a partir de
                <input type="number" min={1} max={600} value={r.a_partir} onChange={(e) => muda(i, { a_partir: Number(e.target.value) })} aria-label="A partir de (min)" className={`${CAMPO} w-20 text-right`} /> min
              </label>
            ) : <span />}
            <div className="[&>label]:min-h-11 [&>label]:gap-2 [&>label]:border-t-0"><ChaveForm rotulo="Ativa" ligado={r.ativo} aoMudar={(v) => muda(i, { ativo: v })} /></div>
          </li>
        ))}
      </ul>
      <BotaoAcao aoClicar={salvar} className="btn-principal mt-3">Salvar regras</BotaoAcao>
    </section>
  );
}
