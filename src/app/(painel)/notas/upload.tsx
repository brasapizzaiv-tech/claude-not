"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { importarNota } from "./actions";

export function UploadNota() {
  const router = useRouter();
  const [processando, start] = useTransition();
  const [msgs, setMsgs] = useState<{ nome: string; ok: boolean; texto: string }[]>(
    [],
  );

  function aoEscolher(files: FileList | null) {
    if (!files || files.length === 0) return;
    const lista = Array.from(files);
    start(async () => {
      const resultados: { nome: string; ok: boolean; texto: string }[] = [];
      for (const f of lista) {
        const xml = await f.text();
        const r = await importarNota(xml);
        resultados.push({
          nome: f.name,
          // Nota que já estava no sistema e só ganhou o arquivo XML (0365): deu certo.
          ok: !!r?.ok || /ficou guardado/.test(r?.erro ?? ""),
          texto: r?.ok
            ? r.fornecedorCasado
              ? "importada e fornecedor reconhecido"
              : "importada (fornecedor não encontrado no cadastro)"
            : (r?.erro ?? "erro"),
        });
      }
      setMsgs(resultados);
      router.refresh();
    });
  }

  return (
    <div>
      <label className="btn-principal min-h-11 cursor-pointer gap-2 px-4 text-sm">
        {processando ? "Importando..." : "+ Importar XML"}
        <input
          type="file"
          accept=".xml,text/xml,application/xml"
          multiple
          className="hidden"
          disabled={processando}
          onChange={(e) => aoEscolher(e.target.files)}
        />
      </label>
      {msgs.length > 0 && (
        <div className="mt-3 space-y-1">
          {msgs.map((m, i) => (
            <p
              key={i}
              className={`text-xs ${m.ok ? "text-ok-texto" : "text-urgente-texto"}`}
            >
              {m.ok ? "✓" : "✗"} {m.nome}: {m.texto}
            </p>
          ))}
        </div>
      )}
    </div>
  );
}
