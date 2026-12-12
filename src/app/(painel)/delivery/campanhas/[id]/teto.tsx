"use client";

import { useState } from "react";
import { BotaoAcao } from "@/components/enviar";
import { mudarTetoCampanha } from "../actions";

// "Parar depois de N mensagens" na tela da campanha: mostra o teto, quanto já
// saiu e quantos ficaram guardados; Mudar abre o campo (vazio = todos).
export function TetoCampanha({ id, teto, saiu, guardadas, podeMudar }: {
  id: string; teto: number | null; saiu: number; guardadas: number; podeMudar: boolean;
}) {
  const [editando, setEditando] = useState(false);
  const [valor, setValor] = useState(teto != null ? String(teto) : "");
  const [erro, setErro] = useState<string | null>(null);

  async function salvar() {
    setErro(null);
    const n = valor.trim() === "" ? null : Number(valor);
    const r = await mudarTetoCampanha(id, n);
    if (!r.ok) { setErro(r.mensagem); return; }
    setEditando(false);
  }

  const novo = valor.trim() === "" ? null : Number(valor);
  const aviso = novo == null
    ? (guardadas > 0 ? `As ${guardadas} pessoas guardadas voltam pra fila e a campanha vai até o fim da lista.` : "A campanha vai até o fim da lista.")
    : novo <= saiu
      ? `Já saíram ${saiu}: a campanha encerra agora e quem está na fila fica guardado.`
      : `Saem mais ${novo - saiu} mensagens e a campanha encerra; quem passar disso fica guardado.`;

  return (
    <div className="sm:col-span-2">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-texto-suave">Parar depois de: </span>
        {teto != null ? (
          <span><b className="font-numero">{teto}</b> mensagens · já saíram <span className="font-numero">{saiu}</span>{saiu < teto ? <>, faltam <span className="font-numero">{teto - saiu}</span></> : ""}</span>
        ) : <span>sem teto (manda pra todos)</span>}
        {guardadas > 0 && <span className="pilula pilula-neutra">{guardadas} guardadas</span>}
        {podeMudar && !editando && <button type="button" onClick={() => setEditando(true)} className="btn-mini">Mudar</button>}
      </div>
      {editando && (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <input value={valor} onChange={(e) => setValor(e.target.value.replace(/\D/g, ""))} inputMode="numeric" placeholder="todos" aria-label="Parar depois de quantas mensagens" className="campo w-28 text-right" autoFocus />
          <span>mensagens</span>
          <BotaoAcao aoClicar={salvar} className="btn-principal" disabled={novo === 0}>Salvar</BotaoAcao>
          <button type="button" onClick={() => { setEditando(false); setValor(teto != null ? String(teto) : ""); setErro(null); }} className="btn-mini">Cancelar</button>
          <p className="w-full text-xs text-texto-suave">{novo === 0 ? "Digite um número maior que zero, ou deixe vazio pra mandar a todos." : aviso}</p>
        </div>
      )}
      {erro && <p role="alert" className="mt-1 text-xs text-urgente-texto">{erro}</p>}
    </div>
  );
}
