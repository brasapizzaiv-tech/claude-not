"use client";

import { useState } from "react";
import { avisar } from "@/components/dialogo";
import { BotaoArquivo } from "@/components/financeiro-pecas";
import { gravar } from "@/components/gravar";
import { BANCOS } from "@/lib/financeiro";
import { importarOfx } from "./actions";

// Os bancos brasileiros mandam o OFX em Latin-1 (ISO-8859-1 / Windows-1252),
// não em UTF-8. Lido como UTF-8, todo acento vira "�" e fica assim pra sempre
// no extrato. O arquivo diz a codificação no cabeçalho (CHARSET), mas nem todo
// banco preenche direito: tenta UTF-8 e, se aparecer o caractere de "não
// entendi" (\uFFFD), lê de novo como Latin-1.
async function lerArquivoOfx(file: File): Promise<string> {
  const bytes = await file.arrayBuffer();
  const utf8 = new TextDecoder("utf-8").decode(bytes);
  if (!utf8.includes("\uFFFD")) return utf8;
  try {
    return new TextDecoder("windows-1252").decode(bytes);
  } catch {
    return utf8; // navegador sem esse decodificador: melhor o texto torto do que nada
  }
}

export function UploadOfx() {
  const [banco, setBanco] = useState(BANCOS[0] ?? "");
  async function enviar(f: File) {
    const texto = await lerArquivoOfx(f);
    const r = await gravar(() => importarOfx(texto, banco));
    if (!r) return;
    const sobre = [
      r.falhas ? `${r.falhas === 1 ? "1 não entrou" : `${r.falhas} não entraram`}. Importe o mesmo arquivo de novo: os que já entraram não repetem.` : "",
      r.repetidas ? `${r.repetidas} já ${r.repetidas === 1 ? "estava importado" : "estavam importados"}.` : "",
    ].filter(Boolean).join(" ");
    await avisar(`${banco}: ${r.novas} ${r.novas === 1 ? "movimento novo" : "movimentos novos"} de ${r.total}.`, sobre || undefined);
  }
  return (
    <>
      <select aria-label="Banco do extrato" value={banco} onChange={(e) => setBanco(e.target.value)} className="campo">{BANCOS.map((b) => <option key={b}>{b}</option>)}</select>
      <BotaoArquivo rotulo="Importar extrato" aceita=".ofx,.qfx,text/plain" enviar={enviar} className="btn-principal" />
    </>
  );
}
