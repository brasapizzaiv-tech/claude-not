"use client";

// Responder uma avaliação do iFood. O iFood só aceita de 10 a 300 letras e só
// deixa mudar a resposta nos 10 minutos seguintes: por isso a confirmação.
import { useState } from "react";
import { useRouter } from "next/navigation";
import { BotaoAcao } from "@/components/enviar";
import { avisar, confirmar } from "@/components/dialogo";
import { responderAvaliacaoIfood } from "../../ifood-actions";

const MIN = 10;
const MAX = 300;

export function ResponderAvaliacao({ lojaId, avaliacaoId, cliente }: { lojaId: string; avaliacaoId: string; cliente: string }) {
  const router = useRouter();
  const [aberto, setAberto] = useState(false);
  const [texto, setTexto] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const letras = texto.trim().length;

  async function enviar() {
    setErro(null);
    if (letras < MIN) { setErro(`Escreva pelo menos ${MIN} letras.`); return; }
    if (letras > MAX) { setErro(`A resposta passa de ${MAX} letras. Encurte o texto.`); return; }
    if (!(await confirmar(`Enviar esta resposta${cliente ? ` para ${cliente}` : ""}?`, { detalhe: "O cliente vê a resposta no app do iFood. Não escreva nome, telefone, endereço nem link: o iFood recusa.", okTexto: "Enviar resposta" }))) return;
    const r = await responderAvaliacaoIfood(lojaId, avaliacaoId, texto);
    if (!r.ok) { setErro(r.mensagem); return; }
    setAberto(false);
    setTexto("");
    void avisar("Resposta enviada ao cliente.", "O cliente tem 5 dias para ver e, se quiser, mudar a nota.");
    router.refresh();
  }

  if (!aberto) {
    return <button type="button" className="btn-mini" onClick={() => setAberto(true)}>Responder</button>;
  }

  return (
    <div className="w-full">
      <label htmlFor={`resposta-${avaliacaoId}`} className="rotulo mb-1 block">Sua resposta</label>
      <textarea
        id={`resposta-${avaliacaoId}`}
        value={texto}
        onChange={(e) => { setTexto(e.target.value); setErro(null); }}
        rows={3}
        maxLength={MAX}
        placeholder="Ex.: Obrigado por avisar. Já ajustamos o tempo de forno e a embalagem."
        className="campo w-full"
      />
      <div className="mt-1 flex flex-wrap items-center justify-between gap-2">
        <span className={`text-xs ${letras > 0 && letras < MIN ? "text-urgente-texto" : "text-texto-suave"}`}>
          <span className="font-numero">{letras}</span> de {MAX} letras (mínimo {MIN})
        </span>
        <span className="flex flex-wrap gap-2">
          <BotaoAcao aoClicar={enviar} className="btn-secundario">Enviar resposta</BotaoAcao>
          <button type="button" className="btn-mini" onClick={() => { setAberto(false); setErro(null); }}>Cancelar</button>
        </span>
      </div>
      {erro && <p role="alert" className="mt-2 text-sm text-urgente-texto">{erro}</p>}
    </div>
  );
}
