"use client";

// Desligar com motivo (obrigatório) e data.
import { useState } from "react";
import { BotaoAcao } from "@/components/enviar";
import { QuadroJanela } from "@/components/janela";
import { Campo } from "@/components/pecas";
import type { Row } from "@/lib/colaboradores-tela";
import { desligarColaborador } from "./actions";

export function JanelaDesligar({ c, motivos, onFechar, aoDesligar }: { c: Row; motivos: { id: string; nome: string }[]; onFechar: () => void; aoDesligar: () => void }) {
  const [motivo, setMotivo] = useState("");
  const [motivoId, setMotivoId] = useState("");
  const [data, setData] = useState(() => new Date(Date.now() - 3 * 3600 * 1000).toISOString().slice(0, 10));
  const [erro, setErro] = useState<string | null>(null);
  const falta = !motivoId && motivo.trim().length < 3;

  async function desligar() {
    setErro(null);
    const nome = motivos.find((m) => m.id === motivoId)?.nome ?? "";
    const r = await desligarColaborador(c.id, [nome, motivo.trim()].filter(Boolean).join(" — "), data, motivoId || undefined)
      .catch(() => ({ ok: false as const, mensagem: "Não desligou. Confira a internet e tente de novo." }));
    if (!r.ok) { setErro(r.mensagem); return; }
    aoDesligar();
  }

  return (
    <QuadroJanela titulo={`Desligar ${c.nome}`} onFechar={onFechar} camada="z-[60]"
      rodape={<>
        <button type="button" onClick={onFechar} className="btn-secundario">Voltar</button>
        <BotaoAcao aoClicar={desligar} disabled={falta} className="btn-principal btn-perigo">Desligar</BotaoAcao>
      </>}>
      <p className="text-[15px] text-texto-suave">
        A pessoa sai das listas e perde o acesso ao app na hora (o link e o PIN são apagados). O histórico de pagamentos, folgas e compras fica guardado. Dá para reativar depois.
      </p>
      <div className="mt-4 grid gap-3">
        <Campo rotulo="Último dia trabalhado" dica="Depois dele o ponto não conta falta.">
          <input type="date" value={data} onChange={(e) => setData(e.target.value)} className="campo w-full" />
        </Campo>
        {motivos.length > 0 && (
          <Campo rotulo="Motivo">
            <select value={motivoId} onChange={(e) => setMotivoId(e.target.value)} className="campo w-full">
              <option value="">Escolha…</option>
              {motivos.map((m) => <option key={m.id} value={m.id}>{m.nome}</option>)}
            </select>
          </Campo>
        )}
        <Campo rotulo={motivos.length ? "Observação" : "Motivo"}>
          <textarea value={motivo} onChange={(e) => setMotivo(e.target.value)} rows={3} placeholder={motivos.length ? "Opcional, se escolheu o motivo" : "Ex.: pediu demissão, parou de vir…"} className="campo w-full" />
        </Campo>
      </div>
      {erro && <p role="alert" className="mt-3 text-[15px] font-semibold text-urgente-texto">{erro}</p>}
    </QuadroJanela>
  );
}
