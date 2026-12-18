"use client";

import { useState } from "react";
import { BotaoAcao } from "@/components/enviar";

type Resultado = { tom: "ok" | "neutro" | "erro"; texto: string };

/** Os botões do pedido preparado pelo Claude: a mesma rota do cartão do Ajudante. */
export function ConfirmarAcao({ id, venceEm }: { id: string; venceEm: string }) {
  const [resultado, setResultado] = useState<Resultado | null>(null);

  async function decidir(decisao: "confirmar" | "cancelar") {
    try {
      const res = await fetch("/api/ajudante/acao", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, decisao }),
      });
      const j = (await res.json().catch(() => null)) as { ok?: boolean; mensagem?: string; situacao?: string } | null;
      if (j?.situacao === "feita") setResultado({ tom: "ok", texto: j.mensagem ?? "Feito." });
      else if (j?.situacao === "cancelada" || j?.situacao === "vencida") setResultado({ tom: "neutro", texto: j.mensagem ?? "Nada foi feito." });
      else setResultado({ tom: "erro", texto: j?.mensagem ?? "Não consegui agora. Confira a internet e tente de novo." });
    } catch {
      setResultado({ tom: "erro", texto: "A conexão caiu. Atualize a página para ver se foi feito antes de tentar de novo." });
    }
  }

  if (resultado && resultado.tom !== "erro") {
    return <p className={`pilula ${resultado.tom === "ok" ? "pilula-ok" : "pilula-neutra"}`}>{resultado.texto}</p>;
  }

  const hora = new Date(venceEm).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });
  return (
    <div className="space-y-3">
      {resultado && (
        <p role="alert" className="pilula pilula-urgente">
          {resultado.texto}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <BotaoAcao aoClicar={() => decidir("confirmar")} className="btn-principal">
          Confirmar
        </BotaoAcao>
        <BotaoAcao aoClicar={() => decidir("cancelar")} className="btn-mini">
          Cancelar
        </BotaoAcao>
      </div>
      <p className="text-xs text-texto-fraco">Vale até as {hora}. Depois disso, peça de novo ao Claude.</p>
    </div>
  );
}
