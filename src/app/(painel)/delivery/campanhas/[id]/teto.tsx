"use client";

import { useState } from "react";
import { JanelaForm } from "@/components/janela-form";
import { Campo } from "@/components/pecas";
import { plural } from "@/lib/campanhas-tela";
import { mudarTetoCampanha } from "../actions";

/** O limite da campanha ("parar depois de N mensagens"). Em branco, vai para a lista toda. */
export function TetoCampanha({ id, teto, saiu, guardadas, botao }: { id: string; teto: number | null; saiu: number; guardadas: number; botao: string }) {
  const [aberta, setAberta] = useState(false), [valor, setValor] = useState(teto != null ? String(teto) : "");
  const novo = valor.trim() === "" ? null : Number(valor);
  const oQueAcontece = novo === 0 ? "Digite um número maior que zero, ou deixe em branco para mandar a todos."
    : novo == null ? (guardadas > 0 ? `${plural(guardadas, "pessoa que ficou fora volta", "pessoas que ficaram fora voltam")} para a fila e a campanha vai até o fim da lista.` : "A campanha vai até o fim da lista.")
    : novo <= saiu ? `Já saíram ${saiu}: a campanha termina agora e quem está na fila fica de fora.`
    : `Saem mais ${plural(novo - saiu, "mensagem", "mensagens")} e a campanha termina.`;
  return (
    <>
      <button type="button" onClick={() => { setValor(teto != null ? String(teto) : ""); setAberta(true); }} className="btn-mini">{botao}</button>
      {aberta && (
        <JanelaForm titulo="Limite de mensagens" sobre={`Já saíram ${saiu.toLocaleString("pt-BR")}, contando as que não chegaram`} acao={() => mudarTetoCampanha(id, novo)} onFechar={() => setAberta(false)}>
          <Campo rotulo="Parar depois de quantas mensagens" dica={oQueAcontece}><input name="teto" value={valor} onChange={(e) => setValor(e.target.value.replace(/\D/g, ""))} inputMode="numeric" placeholder="Sem limite" autoComplete="off" className="campo w-full text-right font-numero" /></Campo>
        </JanelaForm>
      )}
    </>
  );
}
