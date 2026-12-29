"use client";

// A chave do topo e as regras do cashback. Só o dono muda (SEC-09; o banco também recusa).
import { useState } from "react";
import { Chave } from "@/components/chave";
import { Enviar } from "@/components/enviar";
import { FormSalvar } from "@/components/form-salvar";
import { Bloco, EscolhaForm } from "@/components/painel-pecas";
import { Campo } from "@/components/pecas";
import { useSairSemSalvar } from "@/components/usar-sair-sem-salvar";
import { campoDinheiro, lerDinheiro } from "@/lib/dinheiro";
import { moedaBR } from "@/lib/format";
import { ligarCashback, salvarCashback } from "../actions";

export type ConfigCashback = {
  ativo: boolean; percentual: number; max_resgate: number | null; validade_dias: number;
  canais: string[]; formas_excluidas: string[]; sem_combos: boolean; sem_promos: boolean;
};

export function ChaveCashback({ ligado, souDono }: { ligado: boolean; souDono: boolean }) {
  return <Chave ligado={ligado} disabled={!souDono} titulo={souDono ? undefined : "Só o dono muda"} rotulo={ligado ? "Cashback ligado" : "Cashback desligado"} aoMudar={ligarCashback} />;
}

export function RegrasCashback({ c, souDono, formas }: { c: ConfigCashback; souDono: boolean; formas: string[] }) {
  const [pct, setPct] = useState(campoDinheiro(c.percentual)), [sujo, setSujo] = useState(false), [salvo, setSalvo] = useState(false);
  useSairSemSalvar(sujo, "Cashback");
  const mexeu = () => { setSujo(true); setSalvo(false); }, n = lerDinheiro(pct);
  return (
    <section aria-label="Como funciona" className="cartao">
      <h2 className="px-5 py-3.5 font-numero text-lg font-bold text-texto">Como funciona</h2>
      <FormSalvar acao={salvarCashback} aoSalvar={() => { setSujo(false); setSalvo(true); }} onChange={mexeu}>
        <fieldset disabled={!souDono} className="min-w-0">
          <Bloco>
            <div className="grid grid-cols-2 gap-2.5">
              <Campo rotulo="O cliente ganha (%)"><input name="percentual" required value={pct} onChange={(e) => setPct(e.target.value)} inputMode="decimal" autoComplete="off" className="campo w-full text-right font-numero" /></Campo>
              <Campo rotulo="Vale por (dias)"><input name="validade_dias" required defaultValue={c.validade_dias} inputMode="numeric" autoComplete="off" className="campo w-full text-right font-numero" /></Campo>
            </div>
            <Campo rotulo="Pode usar por pedido, no máximo (R$)" className="mt-2.5"><input name="max_resgate" defaultValue={campoDinheiro(c.max_resgate)} inputMode="decimal" placeholder="Sem limite" autoComplete="off" className="campo w-full text-right font-numero" /></Campo>
            {n != null && n >= 0 && n <= 100 && <p aria-live="polite" className="mt-3 rounded-controle bg-superficie-suave px-3.5 py-3 text-[14.5px] text-texto">Um pedido de R$ 100,00 guarda {moedaBR(n)} para o cliente.</p>}
          </Bloco>
          <Bloco titulo="Onde o cliente ganha">
            <div className="flex flex-wrap gap-2">
              {([["app", "Cardápio online"], ["delivery", "Lançado no painel"], ["pdv", "Balcão"]] as const).map(([k, nome]) => <EscolhaForm key={k} nome={`canal_${k}`} inicial={c.canais.includes(k)} aoMudar={mexeu}>{nome}</EscolhaForm>)}
            </div>
            <p className="mt-2 text-[13.5px] text-texto-suave">No balcão, só com o cliente na venda. O saldo é usado no cardápio online e no balcão.</p>
          </Bloco>
          <Bloco titulo="Não ganha cashback em">
            <div className="flex flex-wrap gap-2">
              <EscolhaForm nome="sem_combos" inicial={c.sem_combos} aoMudar={mexeu}>Combos</EscolhaForm>
              <EscolhaForm nome="sem_promos" inicial={c.sem_promos} aoMudar={mexeu}>Promoções</EscolhaForm>
              {formas.map((f) => <EscolhaForm key={f} nome="formas_excluidas" valor={f} inicial={c.formas_excluidas.includes(f)} aoMudar={mexeu}>{f}</EscolhaForm>)}
            </div>
            <p className="mt-2 text-[13.5px] text-texto-suave">O escuro fica de fora da conta: itens em combo ou promoção, e pedidos pagos nessas formas.</p>
          </Bloco>
        </fieldset>
        <div className="flex min-h-[74px] flex-wrap items-center justify-end gap-3 border-t border-borda px-5 py-3.5">
          {souDono ? <>{salvo && <span role="status" className="text-sm font-semibold text-ok-texto">Salvo</span>}<Enviar className="btn-principal">Salvar regras</Enviar></> : <p className="mr-auto text-[14.5px] text-texto-suave">Só o dono muda o cashback.</p>}
        </div>
      </FormSalvar>
    </section>
  );
}
