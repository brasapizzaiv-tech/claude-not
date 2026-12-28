"use client";

// Cupom de supermercado (NFC-e): o leitor do caixa, a câmera ou o endereço do QR
// colado. A nota entra em Para lançar com os itens que a SEFAZ devolve; daí para
// frente é igual às notas de XML.
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Icone } from "@/components/icone";
import { QuadroJanela } from "@/components/janela";
import { LeitorQr } from "@/components/leitor-qr";
import { Campo } from "@/components/pecas";
import { moedaBR } from "@/lib/format";
import { importarCupomNfce } from "./actions";

type Resultado =
  | { ok: true; notaId?: string; fornecedor: string; valor: number; itens: number; pagamentos: { forma: string; valor: number }[] }
  | { ok: false; erro: string };

export function LerCupom({ onFechar }: { onFechar: () => void }) {
  const router = useRouter();
  const [camera, setCamera] = useState(false);
  const [lendo, setLendo] = useState(false);
  const [texto, setTexto] = useState("");
  const [res, setRes] = useState<Resultado | null>(null);

  async function importar(conteudo: string) {
    if (lendo || !conteudo.trim()) return;
    setLendo(true);
    setRes(null);
    try {
      const r = (await importarCupomNfce(conteudo)) as Resultado;
      setRes(r);
      setTexto("");
      if (r.ok) { setCamera(false); router.refresh(); }
    } catch {
      setRes({ ok: false, erro: "Não consegui falar com o sistema. Confira a internet e tente de novo." });
    } finally {
      setLendo(false);
    }
  }

  if (camera) {
    return <LeitorQr titulo="Ler o QR code do cupom" aoLer={(t) => void importar(t)} fechar={() => setCamera(false)} aviso={lendo ? "Buscando o cupom na SEFAZ…" : res && !res.ok ? res.erro : null} />;
  }
  return (
    <QuadroJanela titulo="Ler cupom" onFechar={onFechar} rodape={res?.ok ? <>
      <button type="button" onClick={() => setRes(null)} className="btn-secundario">Ler outro</button>
      {res.notaId ? <Link href={`/notas/${res.notaId}`} className="btn-principal">Abrir para lançar</Link> : <button type="button" onClick={onFechar} className="btn-principal">Pronto</button>}
    </> : undefined}>
      {res?.ok ? (
        <div role="status" className="rounded-controle bg-superficie-suave p-4 text-[15px] text-texto">
          <p className="font-semibold [overflow-wrap:anywhere]">{res.fornecedor}</p>
          <p className="numero-grande mt-1 text-2xl">{moedaBR(res.valor)}</p>
          <p className="mt-1 text-texto-suave">{res.itens} {res.itens === 1 ? "item" : "itens"}{res.pagamentos.length > 0 && `. Pago em ${res.pagamentos.map((p) => p.forma).join(", ")}`}.</p>
        </div>
      ) : (
        <form onSubmit={(e) => { e.preventDefault(); void importar(texto); }}>
          <p className="mb-3 text-[15px] text-texto-suave">Passe o QR code do cupom no leitor do caixa, use a câmera ou cole o endereço do QR.</p>
          <Campo rotulo="QR code do cupom"><input autoFocus autoComplete="off" value={texto} onChange={(e) => setTexto(e.target.value)} disabled={lendo} className="campo w-full" /></Campo>
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" onClick={() => { setRes(null); setCamera(true); }} disabled={lendo} className="btn-secundario"><Icone nome="camera" tamanho={17} /> Usar a câmera</button>
            <button type="submit" disabled={lendo || !texto.trim()} aria-busy={lendo || undefined} className="btn-principal flex-1">{lendo ? "Buscando o cupom…" : "Importar o cupom"}</button>
          </div>
          {res && <p role="alert" className="mt-3 rounded-controle bg-urgente-fundo px-3 py-2.5 text-[15px] text-urgente-texto">{res.erro}</p>}
        </form>
      )}
    </QuadroJanela>
  );
}
