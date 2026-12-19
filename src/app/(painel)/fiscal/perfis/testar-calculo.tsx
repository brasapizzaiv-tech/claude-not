"use client";

// "Testar cálculo": manda um item deste perfil para a calculadora da Receita,
// com uma alíquota de TESTE. Não salva nada no perfil e não mexe em nota.

import { useState } from "react";
import { BotaoAcao } from "@/components/enviar";
import { Janela } from "@/components/janela";
import { ALIQUOTA_TESTE } from "@/lib/fiscal/calculadora/simples";
import { pct } from "@/lib/fiscal/reforma";
import { testarCalculoPerfil, type ResultadoTeste } from "../actions";
import type { Oficiais, Perfil } from "./perfis-client";

const reais = (v: number | null) => (v === null ? "—" : v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" }));

export function TestarCalculo({ perfil, oficiais, onFechar }: { perfil: Perfil; oficiais: Oficiais; onFechar: () => void }) {
  const [classe, setClasse] = useState(perfil.ibs_cbs_classificacao ?? "");
  const [valor, setValor] = useState("100,00");
  const [r, setR] = useState<ResultadoTeste | null>(null);

  async function testar() {
    setR(null);
    try {
      setR(await testarCalculoPerfil({ perfilId: perfil.id, classe, valor }));
    } catch {
      setR({ ok: false, mensagem: "Não deu para testar. Confira a internet e tente de novo." });
    }
  }

  return (
    <Janela onFechar={onFechar} rotulo={`Testar cálculo: ${perfil.nome}`}>
      <div className="cartao w-full max-w-lg space-y-4 p-5">
        <div>
          <h3 className="text-lg font-semibold text-texto">Testar cálculo: {perfil.nome}</h3>
          <p className="mt-1 text-sm text-texto-suave">É só um teste. Nada é salvo no perfil e nenhuma nota muda.</p>
        </div>
        <div className="rounded-controle bg-destaque p-3 text-sm text-texto">
          <span className="pilula pilula-urgente-solido mr-2">TESTE</span>
          CBS {pct(ALIQUOTA_TESTE.cbs)} e IBS {pct(ALIQUOTA_TESTE.ibs)}. São as alíquotas de exemplo do manual da Receita, não as da empresa.
        </div>
        <div>
          <label htmlFor="tc-classe" className="mb-1 block text-xs text-texto-suave">Classificação para o teste (cClassTrib)</label>
          <select id="tc-classe" value={classe} onChange={(e) => { setClasse(e.target.value); setR(null); }} className="campo w-full">
            <option value="">Escolha uma classificação</option>
            {oficiais.classes.map((c) => <option key={c.codigo} value={c.codigo}>{c.codigo} — {c.descricao.replace(/\.$/, "")}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="tc-valor" className="mb-1 block text-xs text-texto-suave">Valor do produto (R$)</label>
          <input id="tc-valor" value={valor} onChange={(e) => { setValor(e.target.value); setR(null); }} inputMode="decimal" className="campo w-40 font-numero" />
        </div>
        <div role="status">
          {r && !r.ok && <p className="rounded-controle bg-superficie-suave p-3 text-sm text-erro">{r.mensagem}</p>}
          {r?.ok && (
            <div className="rounded-controle bg-superficie-suave p-3 text-sm text-texto">
              <p className="rotulo mb-2">Resultado do teste</p>
              <dl className="grid grid-cols-2 gap-3">
                <div><dt className="text-texto-suave">CBS</dt><dd className="numero-grande text-xl">{reais(r.cbs)}</dd></div>
                <div><dt className="text-texto-suave">IBS</dt><dd className="numero-grande text-xl">{reais(r.ibs)}</dd></div>
              </dl>
              <p className="mt-2 text-mini text-texto-suave">Calculadora {r.versaoApp ?? "sem versão"}, base {r.versaoBase ?? "sem versão"}. Data do teste: 01/01/2027.</p>
            </div>
          )}
        </div>
        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" onClick={onFechar} className="btn-mini">Fechar</button>
          <BotaoAcao aoClicar={testar} disabled={!classe} className="btn-principal px-4">Testar</BotaoAcao>
        </div>
      </div>
    </Janela>
  );
}
