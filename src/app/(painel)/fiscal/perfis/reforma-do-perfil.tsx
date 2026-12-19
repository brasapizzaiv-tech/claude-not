"use client";

// Bloco da reforma tributária dentro do perfil: CST, cClassTrib e atividade do
// Simples, escolhidos da lista oficial da Receita. Só cadastro: a nota ainda
// não leva nada disso.

import { useState } from "react";
import type { Oficial } from "@/lib/fiscal/reforma";
import type { Oficiais } from "./perfis-client";

type Campos = { ibs_cbs_cst: string | null; ibs_cbs_classificacao: string | null; c_ativ_sn: string; is_cst: string | null; is_classificacao: string | null };

const opcao = (o: Oficial) => `${o.codigo} — ${o.descricao.replace(/\.$/, "")}`;

export function ReformaDoPerfil({ perfil, oficiais }: { perfil: Campos; oficiais: Oficiais }) {
  const { classes, csts, atividades } = oficiais;
  const [cst, setCst] = useState(perfil.ibs_cbs_cst ?? "");
  const [classe, setClasse] = useState(perfil.ibs_cbs_classificacao ?? "");
  const escolhida = classes.find((c) => c.codigo === classe);

  function trocarCst(novo: string) {
    setCst(novo);
    if (novo && escolhida && escolhida.grupo !== novo) setClasse("");
  }
  function trocarClasse(nova: string) {
    setClasse(nova);
    const c = classes.find((x) => x.codigo === nova);
    if (c?.grupo) setCst(c.grupo);
  }

  return (
    <details className="rounded-controle border border-borda p-3">
      <summary className="flex min-h-11 cursor-pointer items-center text-sm font-semibold text-texto-suave">Reforma tributária (IBS e CBS)</summary>
      <div className="mt-2 space-y-3">
        <p className="text-mini text-texto-suave">
          Só cadastro: a nota ainda não leva nada disto. Quem diz a classificação certa é o contador; sem a resposta dele, deixe como está.
        </p>
        <div>
          <label htmlFor="pf-cst" className="mb-1 block text-xs text-texto-suave">Situação tributária (CST)</label>
          <select id="pf-cst" name="ibs_cbs_cst" value={cst} onChange={(e) => trocarCst(e.target.value)} className="campo w-full">
            <option value="">Esperando o contador</option>
            {cst && !csts.some((c) => c.codigo === cst) && <option value={cst}>{cst} — fora da lista oficial</option>}
            {csts.map((c) => <option key={c.codigo} value={c.codigo}>{opcao(c)}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="pf-classe" className="mb-1 block text-xs text-texto-suave">Classificação tributária (cClassTrib)</label>
          <select id="pf-classe" name="ibs_cbs_classificacao" value={classe} onChange={(e) => trocarClasse(e.target.value)} className="campo w-full">
            <option value="">Esperando o contador</option>
            {classe && !escolhida && <option value={classe}>{classe} — fora da lista oficial</option>}
            {classes.filter((c) => !cst || c.grupo === cst).map((c) => <option key={c.codigo} value={c.codigo}>{opcao(c)}</option>)}
          </select>
          {escolhida && (
            <p className="mt-1 text-mini text-texto-suave">{escolhida.descricao} <span className="pilula pilula-neutra ml-1">Vale para NFC-e</span></p>
          )}
        </div>
        <div>
          <label htmlFor="pf-ativ" className="mb-1 block text-xs text-texto-suave">Atividade no Simples</label>
          <select id="pf-ativ" name="c_ativ_sn" defaultValue={perfil.c_ativ_sn || "01"} className="campo w-full">
            {atividades.map((a) => <option key={a.codigo} value={a.codigo}>{opcao(a)}</option>)}
          </select>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="pf-is-cst" className="mb-1 block text-xs text-texto-suave">CST do Imposto Seletivo</label>
            <input id="pf-is-cst" name="is_cst" defaultValue={perfil.is_cst ?? ""} placeholder="000" inputMode="numeric" className="campo w-full font-mono" />
          </div>
          <div>
            <label htmlFor="pf-is-classe" className="mb-1 block text-xs text-texto-suave">Classificação do Seletivo</label>
            <input id="pf-is-classe" name="is_classificacao" defaultValue={perfil.is_classificacao ?? ""} placeholder="000001" inputMode="numeric" className="campo w-full font-mono" />
          </div>
        </div>
      </div>
    </details>
  );
}
