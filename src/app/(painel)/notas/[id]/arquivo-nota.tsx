"use client";

import { useState } from "react";
import Link from "next/link";
import { Icone } from "@/components/icone";
import { chaveEmGrupos } from "@/lib/nfe-espelho";

// O arquivo da nota (pedido do Rafael, 16/12/2026): a chave de acesso para
// copiar, "Baixar XML" e "Ver e imprimir a nota". Nota que entrou antes de o
// sistema guardar o arquivo (0365) mostra como trazer.
export function ArquivoNota({ notaId, chave, temXml, cupom }: { notaId: string; chave: string; temXml: boolean; cupom: boolean }) {
  const [copiado, setCopiado] = useState(false);
  const [falhou, setFalhou] = useState(false);

  return (
    <div className="mt-3 rounded-controle bg-superficie-suave px-3 py-2">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <div className="min-w-0 flex-1 basis-64">
          <span className="rotulo block">Chave de acesso</span>
          <span className="block break-words font-numero text-sm text-texto">{chaveEmGrupos(chave)}</span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            className="btn-mini"
            onClick={() =>
              navigator.clipboard.writeText(chave).then(
                () => { setFalhou(false); setCopiado(true); setTimeout(() => setCopiado(false), 2000); },
                () => setFalhou(true),
              )
            }
          >
            <Icone nome={copiado ? "ok" : "copiar"} tamanho={14} /> {copiado ? "Chave copiada" : "Copiar chave"}
          </button>
          {temXml && (
            <>
              <a href={`/notas/${notaId}/xml`} download className="btn-mini">
                <Icone nome="baixar" tamanho={14} /> Baixar XML
              </a>
              <Link href={`/notas/${notaId}/ver`} className="btn-mini">
                <Icone nome="imprimir" tamanho={14} /> Ver e imprimir a nota
              </Link>
            </>
          )}
        </div>
      </div>
      {falhou && (
        <p className="mt-2 text-xs text-urgente-texto">Não consegui copiar sozinho. Selecione os números acima e copie.</p>
      )}
      {!temXml && (
        <p className="mt-2 text-xs text-texto-suave">
          {cupom
            ? "Cupom lido pelo QR não tem arquivo XML para baixar."
            : "O arquivo XML desta nota não está guardado: o sistema passou a guardar em dezembro de 2026. Para trazer, envie o XML dela em Notas, no botão “+ Importar XML”. Se a nota tem menos de 90 dias, o dono também pode usar “Desde o início (~90 dias)” no SEFAZ automático."}
        </p>
      )}
    </div>
  );
}
