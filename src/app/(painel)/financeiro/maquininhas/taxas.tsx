"use client";

import { useState } from "react";
import { avisar } from "@/components/dialogo";
import { Enviar } from "@/components/enviar";
import { FormSalvar } from "@/components/form-salvar";
import { Icone } from "@/components/icone";
import { Cartao, EscolhaForm } from "@/components/painel-pecas";
import { useSairSemSalvar } from "@/components/usar-sair-sem-salvar";
import { rotuloTaxa, TAXAS_PADRAO, type Fixo, type Taxas } from "@/lib/maquininhas";
import { salvarTaxasMaquininhas } from "./actions";

const virgula = (n: number) => String(n).replace(".", ",");

export function EditorTaxas({ taxas, fixos }: { taxas: Taxas; fixos: Fixo[] }) {
  const [sujo, setSujo] = useState(false);
  const [linhas, setLinhas] = useState(() => fixos.map((f, i) => ({ uid: i, ...f })));
  const [proxima, setProxima] = useState(fixos.length);
  useSairSemSalvar(sujo, "as taxas");
  // As taxas por máquina, na ordem em que o sistema as conhece; as que só passam vale ficam juntas.
  const chaves = Object.keys(TAXAS_PADRAO), daMaquina = (m: string) => chaves.filter((k) => k.split("|")[0] === m);
  const maquinas = [...new Set(chaves.map((k) => k.split("|")[0]))];
  const soVale = maquinas.filter((m) => daMaquina(m).length === 1);
  const rotulo = (k: string) => { const t = rotuloTaxa(k).split(" · ").slice(1); return `${t[0].charAt(0).toUpperCase()}${t[0].slice(1)}${t[1] ? `, ${t[1]}` : k.endsWith("|*") && chaves.some((x) => x !== k && x.startsWith(k.slice(0, -1))) ? ", outras bandeiras" : ""}`; };
  const campo = (chave: string, nome: string, valor: number) => (
    <label key={chave} className="flex items-center justify-between gap-3 py-1 text-[15px] text-texto">
      <span className="min-w-0">{nome}</span>
      <span className="flex shrink-0 items-center gap-1.5"><input name={`taxa:${chave}`} defaultValue={virgula(valor)} inputMode="decimal" className="campo w-24 text-right font-numero" />%</span>
    </label>
  );
  return (
    <FormSalvar acao={salvarTaxasMaquininhas} onChange={() => setSujo(true)} aoSalvar={() => { setSujo(false); void avisar("Taxas salvas.", "Já valem na conferência e no DRE."); }}>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-3xl text-[15px] text-texto-suave">Negociou uma taxa nova? Troque aqui. Ela vale na conferência e no DRE dos meses sem a taxa real lançada.</p>
        <Enviar className="btn-principal">Salvar taxas</Enviar>
      </div>
      <div className="grid items-start gap-4 min-[820px]:grid-cols-2 min-[1400px]:grid-cols-3">
        {maquinas.filter((m) => !soVale.includes(m)).map((m) => (
          <Cartao key={m} titulo={m}>
            <div className="border-t border-borda px-5 py-3">
              {daMaquina(m).map((k) => campo(k, rotulo(k), taxas.pct[k]))}
              {m === "Sicredi" && campo("Sicredi|antecipacao", "Antecipação do crédito", taxas.antecipacao)}
            </div>
          </Cartao>
        ))}
        <Cartao titulo="Vales"><div className="border-t border-borda px-5 py-3">{soVale.map((m) => { const k = daMaquina(m)[0]; return campo(k, m, taxas.pct[k]); })}</div></Cartao>
        <Cartao titulo="Despesas fixas por mês" className="min-[820px]:col-span-2 min-[1400px]:col-span-3">
          <p className="border-t border-borda px-5 py-3 text-[14px] text-texto-suave">As que a máquina desconta direto do depósito: aluguel, conectividade, mensalidade.</p>
          <ul>
            {linhas.map((f, i) => (
              <li key={f.uid} className="flex flex-wrap items-center gap-2 border-t border-borda px-5 py-2.5">
                <input name={`fixo_nome_${i}`} defaultValue={f.nome} placeholder="Nome da despesa" aria-label={`Nome da despesa ${i + 1}`} className="campo min-w-0 flex-1 basis-52" />
                <input name={`fixo_valor_${i}`} defaultValue={f.valor ? virgula(f.valor) : ""} placeholder="0,00" inputMode="decimal" aria-label={`Valor por mês da despesa ${i + 1}`} className="campo w-28 text-right font-numero" />
                <EscolhaForm nome={`fixo_vale_${i}`} inicial={f.vale} aoMudar={() => setSujo(true)}>É de vale</EscolhaForm>
                <button type="button" aria-label={`Tirar a despesa ${f.nome || i + 1}`} onClick={() => { setLinhas((l) => l.filter((x) => x.uid !== f.uid)); setSujo(true); }} className="btn-icone"><Icone nome="fechar" tamanho={18} /></button>
              </li>
            ))}
          </ul>
          {linhas.length < 30 && <div className="border-t border-borda px-5 py-3"><button type="button" onClick={() => { setLinhas((l) => [...l, { uid: proxima, nome: "", valor: 0, vale: false }]); setProxima(proxima + 1); }} className="btn-mini"><Icone nome="novo" tamanho={16} />Mais uma despesa</button></div>}
        </Cartao>
      </div>
    </FormSalvar>
  );
}
