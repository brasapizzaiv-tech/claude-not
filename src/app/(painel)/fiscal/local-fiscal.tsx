"use client";

// UF e município da empresa, escolhidos da lista oficial da Receita. O código
// do IBGE vai junto sozinho: antes era digitado à mão.

import { useState, useTransition } from "react";
import { municipiosDaUf } from "./actions";
import type { Oficial } from "@/lib/fiscal/reforma";

const UFS = ["AC", "AL", "AM", "AP", "BA", "CE", "DF", "ES", "GO", "MA", "MG", "MS", "MT", "PA", "PB", "PE", "PI", "PR", "RJ", "RN", "RO", "RR", "RS", "SC", "SE", "SP", "TO"];

export function LocalFiscal({ uf: ufInicial, municipio, codigo, lista: listaInicial }: { uf: string; municipio: string; codigo: string; lista: Oficial[] }) {
  const [uf, setUf] = useState(ufInicial);
  const [lista, setLista] = useState(listaInicial);
  const [cod, setCod] = useState(codigo);
  const [erro, setErro] = useState(false);
  const [buscando, start] = useTransition();

  // O que está salvo continua aparecendo mesmo se a lista não carregar.
  const salvoForaDaLista = !!(municipio || codigo) && uf === ufInicial && !lista.some((m) => m.codigo === codigo);
  const nome = lista.find((m) => m.codigo === cod)?.descricao ?? (cod === codigo ? municipio : "");

  function trocarUf(nova: string) {
    setUf(nova);
    setErro(false);
    setLista([]);
    setCod(nova === ufInicial ? codigo : "");
    if (!nova) return;
    start(async () => {
      try {
        const r = await municipiosDaUf(nova);
        setLista(r);
        if (!r.length) setErro(true);
      } catch {
        setErro(true);
      }
    });
  }

  return (
    <>
      <div>
        <label htmlFor="fiscal-uf" className="mb-1 block text-xs text-texto-suave">UF</label>
        <select id="fiscal-uf" name="uf" value={uf} onChange={(e) => trocarUf(e.target.value)} className="campo w-full">
          <option value="">Escolha</option>
          {UFS.map((u) => <option key={u} value={u}>{u}</option>)}
        </select>
      </div>
      <div className="sm:col-span-2">
        <label htmlFor="fiscal-municipio" className="mb-1 block text-xs text-texto-suave">Município</label>
        <select id="fiscal-municipio" value={cod} onChange={(e) => setCod(e.target.value)} disabled={buscando || !uf} className="campo w-full">
          <option value="">{buscando ? "Buscando…" : uf ? "Escolha" : "Escolha a UF primeiro"}</option>
          {salvoForaDaLista && codigo && <option value={codigo}>{municipio}</option>}
          {lista.map((m) => <option key={m.codigo} value={m.codigo}>{m.descricao}</option>)}
        </select>
        <p className="mt-1 text-mini text-texto-fraco">
          {erro ? "Não consegui buscar os municípios. Confira a internet e escolha a UF de novo." : cod ? `Código do IBGE: ${cod}` : "O código do IBGE vai junto sozinho."}
        </p>
        <input type="hidden" name="municipio" value={nome} />
        <input type="hidden" name="cod_municipio" value={cod} />
      </div>
    </>
  );
}
