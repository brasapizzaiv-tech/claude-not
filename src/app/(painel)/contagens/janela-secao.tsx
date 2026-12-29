"use client";

// Contagem de uma seção (a antiga "avulsa"): escolhe as seções e a pessoa, e já
// sai com o link para mandar.
import { useState } from "react";
import { useRouter } from "next/navigation";
import { avisar } from "@/components/dialogo";
import { BotaoAcao } from "@/components/enviar";
import { gravar } from "@/components/gravar";
import { Icone } from "@/components/icone";
import { QuadroJanela } from "@/components/janela";
import { Campo } from "@/components/pecas";
import { linkWhatsWeb } from "@/lib/conferencia-cobranca";
import { siteUrl } from "@/lib/site-url";
import { criarContagemAvulsa } from "./actions";
import type { Pessoa } from "./client";

export const copiarLink = (url: string) => navigator.clipboard.writeText(url).then(() => avisar("Link copiado."), () => avisar("Não deu para copiar.", url));

export function JanelaSecao({ categorias, pessoas, onFechar }: { categorias: { id: string; nome: string }[]; pessoas: Pessoa[]; onFechar: () => void }) {
  const router = useRouter();
  const [cats, setCats] = useState<string[]>([]), [quem, setQuem] = useState(""), [link, setLink] = useState<string | null>(null);
  const pessoa = pessoas.find((p) => p.id === quem);
  async function criar() {
    if (!cats.length) return avisar("Marque pelo menos uma seção.");
    if (!quem) return avisar("Escolha quem vai contar.");
    const r = await gravar(() => criarContagemAvulsa(cats, quem));
    if (r) { setLink(`${siteUrl()}/contar/${r.token}`); router.refresh(); }
  }
  if (link)
    return (
      <QuadroJanela titulo="Contagem criada" onFechar={onFechar} rodape={<><button type="button" onClick={onFechar} className="btn-secundario max-sm:flex-1">Fechar</button><a href={linkWhatsWeb(pessoa?.whatsapp, `Olá ${pessoa?.nome ?? ""}! Segue o link para você fazer a contagem de estoque: ${link}`)} target="_blank" rel="noopener noreferrer" className="btn-principal gap-2 max-sm:flex-1"><Icone nome="zap" tamanho={17} /> Mandar o link</a></>}>
        <p className="text-[15px] text-texto">Mande o link para <b>{pessoa?.nome}</b> contar pelo celular. A contagem também já aparece no app da equipe.</p>
        <div className="mt-3 flex gap-2"><input readOnly value={link} aria-label="Link da contagem" onFocus={(e) => e.currentTarget.select()} className="campo min-w-0 flex-1" /><button type="button" onClick={() => void copiarLink(link)} className="btn-mini">Copiar</button></div>
        <button type="button" onClick={() => { setLink(null); setCats([]); setQuem(""); }} className="btn-mini mt-3">Fazer outra</button>
      </QuadroJanela>
    );
  return (
    <QuadroJanela titulo="Contagem de uma seção" onFechar={onFechar} rodape={<><button type="button" onClick={onFechar} className="btn-secundario max-sm:flex-1">Voltar</button><BotaoAcao aoClicar={criar} className="btn-principal max-sm:flex-1">Criar a contagem</BotaoAcao></>}>
      <fieldset>
        <legend className="mb-1.5 text-sm font-semibold text-texto">O que contar</legend>
        <div className="grid gap-x-4 sm:grid-cols-2">
          {categorias.map((c) => (
            <label key={c.id} className="flex min-h-11 cursor-pointer items-center gap-2.5 text-[15px] text-texto"><input type="checkbox" checked={cats.includes(c.id)} onChange={() => setCats((l) => (l.includes(c.id) ? l.filter((x) => x !== c.id) : [...l, c.id]))} className="size-5 shrink-0 accent-[var(--marca-primaria)]" /><span className="min-w-0 [overflow-wrap:anywhere]">{c.nome}</span></label>
          ))}
        </div>
      </fieldset>
      <Campo rotulo="Quem conta" className="mt-4"><select value={quem} onChange={(e) => setQuem(e.target.value)} className="campo w-full"><option value="">Escolha a pessoa</option>{pessoas.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}</select></Campo>
    </QuadroJanela>
  );
}
