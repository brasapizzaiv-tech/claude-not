"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { BotaoAcao } from "@/components/enviar";
import { avisar } from "@/components/dialogo";
import { marcarPedidoEnviado, desmarcarPedidoEnviado } from "../../actions";

// "Enviado em 30/11 às 15:40" (horário de Brasília).
function quando(iso: string) {
  const d = new Date(iso);
  const dia = d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", timeZone: "America/Sao_Paulo" });
  const hora = d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });
  return `${dia} às ${hora}`;
}

export function PedidoAcoes({
  pedidoId,
  texto,
  whatsapp,
  enviadoEm,
  enviadoPor,
}: {
  pedidoId: string;
  texto: string;
  whatsapp: string | null;
  enviadoEm: string | null;
  enviadoPor: string | null;
}) {
  const router = useRouter();
  const [copiado, setCopiado] = useState(false);
  const zap = (whatsapp ?? "").replace(/\D/g, "");
  const waHref = zap
    ? `https://web.whatsapp.com/send?phone=55${zap}&text=${encodeURIComponent(texto)}`
    : `https://web.whatsapp.com/`;

  // Abrir o WhatsApp marca o pedido como enviado (migration 0334). O link
  // abre na hora; a marca grava em seguida, sem segurar a aba.
  async function marcar() {
    const r = await marcarPedidoEnviado(pedidoId);
    if (!r.ok) void avisar(r.erro);
    router.refresh();
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <button
        type="button"
        onClick={() => {
          navigator.clipboard?.writeText(texto).then(() => {
            setCopiado(true);
            setTimeout(() => setCopiado(false), 2500);
          }).catch(() => {});
        }}
        className="btn-mini"
      >
        {copiado ? "Copiado" : "Copiar"}
      </button>
      <a
        href={waHref}
        target="_blank"
        rel="noopener noreferrer"
        onClick={() => { void marcar(); }}
        className="btn-principal"
      >
        {enviadoEm ? "Enviar de novo no WhatsApp" : "Enviar no WhatsApp"}
      </a>
      {enviadoEm ? (
        <>
          <span className="pilula pilula-ok">
            ✓ Enviado em {quando(enviadoEm)}{enviadoPor ? ` · ${enviadoPor}` : ""}
          </span>
          <BotaoAcao
            className="btn-mini"
            title="Use se abriu o WhatsApp mas não mandou a mensagem"
            aoClicar={async () => {
              const r = await desmarcarPedidoEnviado(pedidoId);
              if (!r.ok) void avisar(r.erro);
              router.refresh();
            }}
          >
            Não enviei
          </BotaoAcao>
        </>
      ) : (
        <span className="pilula pilula-urgente">Ainda não enviado</span>
      )}
    </div>
  );
}
