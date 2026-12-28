"use client";

import { useRef } from "react";
import { ChaveForm } from "@/components/chave";
import { JanelaForm } from "@/components/janela-form";
import { Campo } from "@/components/pecas";
import type { Fornecedor } from "@/lib/types";
import { salvarFornecedor } from "./actions";

export type CategoriaDre = { id: string; grupo: string; nome: string };

export function JanelaFornecedor({ f, categorias, categoriasProduto, onFechar, aoSalvar }: {
  f: Fornecedor | null;
  categorias: CategoriaDre[];
  categoriasProduto: { id: string; nome: string }[];
  onFechar: () => void;
  aoSalvar: (id: string) => void;
}) {
  const salvo = useRef("");
  const grupos = [...new Set(categorias.map((c) => c.grupo))];
  return (
    <JanelaForm titulo={f ? "Editar fornecedor" : "Novo fornecedor"} largura="g" onFechar={onFechar} aoSalvar={() => aoSalvar(salvo.current)}
      acao={async (fd) => { const r = await salvarFornecedor(fd); if (r.ok) salvo.current = r.id; return r; }}>
      {f && <input type="hidden" name="id" value={f.id} />}
      <div className="grid gap-3 sm:grid-cols-2">
        <Campo rotulo="Nome" className="sm:col-span-2"><input name="nome" required maxLength={120} defaultValue={f?.nome ?? ""} className="campo w-full" /></Campo>
        <Campo rotulo="CNPJ"><input name="cnpj" inputMode="numeric" defaultValue={f?.cnpj ?? ""} className="campo w-full" /></Campo>
        <Campo rotulo="Contato"><input name="contato" defaultValue={f?.contato ?? ""} className="campo w-full" /></Campo>
        <Campo rotulo="WhatsApp"><input name="whatsapp" type="tel" inputMode="tel" defaultValue={f?.whatsapp ?? ""} className="campo w-full" /></Campo>
        <Campo rotulo="Telefone"><input name="telefone" type="tel" inputMode="tel" defaultValue={f?.telefone ?? ""} className="campo w-full" /></Campo>
        <Campo rotulo="E-mail" className="sm:col-span-2"><input name="email" type="email" defaultValue={f?.email ?? ""} className="campo w-full" /></Campo>
        <Campo rotulo="Observações" className="sm:col-span-2"><textarea name="observacoes" rows={2} defaultValue={f?.observacoes ?? ""} className="campo w-full" /></Campo>
      </div>

      <fieldset className="mt-5">
        <legend className="text-[15.5px] font-semibold text-texto">O que ele vende</legend>
        <p className="mb-2.5 mt-0.5 text-[13.5px] text-texto-suave">Ele fica ligado a todos os produtos das categorias marcadas, e a cotação já manda os itens para ele. Produto novo na categoria entra sozinho.</p>
        {categoriasProduto.length === 0 ? <p className="text-sm text-texto-suave">Nenhuma categoria de produto ainda. Crie em Compras, Categorias.</p> : (
          <div className="flex flex-wrap gap-2">
            {categoriasProduto.map((c) => (
              <label key={c.id} className="flex min-h-11 cursor-pointer items-center gap-2 rounded-controle border border-borda-forte px-3 text-sm text-texto has-[:checked]:border-primaria has-[:checked]:bg-destaque has-[:checked]:font-semibold">
                <input type="checkbox" name="categoria_ids" value={c.id} defaultChecked={(f?.categoria_ids ?? []).includes(c.id)} className="size-5 accent-[var(--marca-primaria)]" />
                {c.nome}
              </label>
            ))}
          </div>
        )}
      </fieldset>
      <div className="mt-4"><ChaveForm nome="cotacao_padrao" inicial={!!f?.cotacao_padrao} rotulo="Sempre convidar" detalhe="Entra sozinho em toda cotação nova que tenha item dele" /></div>

      <fieldset className="border-t border-borda pt-4">
        <legend className="sr-only">Notas deste fornecedor</legend>
        <p aria-hidden className="text-[15.5px] font-semibold text-texto">Notas deste fornecedor</p>
        <p className="mb-2.5 mt-0.5 text-[13.5px] text-texto-suave">Já vem preenchido em cada nota dele. Ex.: conta de luz, serviço, energia elétrica. Na nota dá para trocar.</p>
        <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_200px]">
          <Campo rotulo="Despesa (DRE)">
            <select name="dre_categoria_id" defaultValue={f?.dre_categoria_id ?? ""} className="campo w-full">
              <option value="">Escolher em cada nota</option>
              {grupos.map((g) => <optgroup key={g} label={g}>{categorias.filter((c) => c.grupo === g).map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}</optgroup>)}
            </select>
          </Campo>
          <Campo rotulo="Tipo">
            <select name="tipo_nota" defaultValue={f?.tipo_nota ?? ""} className="campo w-full">
              <option value="">Como vier</option>
              <option value="mercadoria">Mercadoria</option>
              <option value="servico">Serviço</option>
            </select>
          </Campo>
        </div>
      </fieldset>
    </JanelaForm>
  );
}
