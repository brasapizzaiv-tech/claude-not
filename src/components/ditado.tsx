"use client";

// Falar em vez de digitar: usa o reconhecimento de voz do próprio navegador
// (Chrome, Edge e Safari têm; onde não tem, o botão nem aparece). A fala vira
// texto e quem usa a peça decide onde colocar. Nada é gravado nem guardado: o
// navegador manda o som para o serviço de voz dele e devolve o texto.
import { useEffect, useRef, useState } from "react";
import { Icone } from "@/components/icone";
import { avisar } from "@/components/dialogo";

type Resultado = { isFinal: boolean; 0: { transcript: string } };
type EventoFala = { resultIndex: number; results: ArrayLike<Resultado> };
type Reconhecedor = {
  lang: string; continuous: boolean; interimResults: boolean;
  start(): void; stop(): void; abort(): void;
  onresult: ((e: EventoFala) => void) | null;
  onerror: ((e: { error?: string }) => void) | null;
  onend: (() => void) | null;
};
type Fabrica = new () => Reconhecedor;

const fabrica = (): Fabrica | null => {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: Fabrica; webkitSpeechRecognition?: Fabrica };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
};

const ERROS: Record<string, string> = {
  "not-allowed": "O navegador não deixou usar o microfone. Libere o microfone para este site (no cadeado ao lado do endereço) e tente de novo.",
  "service-not-allowed": "O navegador não deixou usar o microfone. Libere o microfone para este site (no cadeado ao lado do endereço) e tente de novo.",
  "audio-capture": "Não achei um microfone neste aparelho. Confira se ele está ligado e tente de novo.",
  network: "O navegador não conseguiu transformar a fala em texto. Confira a internet e tente de novo.",
};

export function Ditado({ aoFalar, className = "btn-mini" }: {
  /** Cada trecho que o navegador terminou de entender. */
  aoFalar: (texto: string) => void;
  className?: string;
}) {
  const [tem, setTem] = useState(false);
  const [ouvindo, setOuvindo] = useState(false);
  const [parcial, setParcial] = useState("");
  const rec = useRef<Reconhecedor | null>(null);
  const entrega = useRef(aoFalar);
  useEffect(() => { entrega.current = aoFalar; }, [aoFalar]);

  // Só depois de montar: no servidor não dá pra saber se o navegador tem voz.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { setTem(fabrica() !== null); return () => { rec.current?.abort(); rec.current = null; }; }, []);

  function parar() { rec.current?.stop(); }

  function comecar() {
    const F = fabrica();
    if (!F) return;
    const r = new F();
    r.lang = "pt-BR";
    r.continuous = true;
    r.interimResults = true;
    r.onresult = (e) => {
      let meio = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const t = e.results[i][0].transcript;
        if (e.results[i].isFinal) { if (t.trim()) entrega.current(t.trim()); } else meio += t;
      }
      setParcial(meio.trim());
    };
    r.onerror = (e) => {
      const msg = ERROS[e.error ?? ""];
      if (msg) void avisar("Não deu pra ouvir.", msg);
    };
    r.onend = () => { setOuvindo(false); setParcial(""); rec.current = null; };
    rec.current = r;
    try { r.start(); setOuvindo(true); } catch { rec.current = null; void avisar("Não deu pra ouvir.", "Tente de novo em alguns segundos."); }
  }

  if (!tem) return null;
  return (
    <span className="inline-flex min-w-0 flex-wrap items-center gap-2">
      <button type="button" className={className} aria-pressed={ouvindo} onClick={ouvindo ? parar : comecar}>
        <Icone nome="microfone" tamanho={16} />
        {ouvindo ? "Parar de ouvir" : "Falar"}
      </button>
      {ouvindo && <span className="pilula pilula-urgente" role="status">ouvindo…</span>}
      {ouvindo && parcial && <span className="min-w-0 break-words text-xs text-texto-suave">{parcial}</span>}
    </span>
  );
}
