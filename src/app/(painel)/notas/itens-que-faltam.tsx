"use client";

// Nota que a SEFAZ mandou só com o valor: aqui se pedem os itens dela
// (a "Ciência da Operação"), de todas ou só das escolhidas.
import { useState } from "react";
import { useRouter } from "next/navigation";
import { avisar, confirmar } from "@/components/dialogo";
import { BotaoAcao } from "@/components/enviar";
import { QuadroJanela } from "@/components/janela";
import { moedaBR } from "@/lib/format";
import { nomeDaNota, type NotaLinha } from "@/lib/notas-tela";
import { completarItensAgora } from "./sefaz-actions";

/** A pergunta antes de pedir os itens: fica registrado na SEFAZ. */
export const perguntarPedido = (quantas: number) =>
  confirmar(quantas === 1 ? "Pedir os itens desta nota à SEFAZ?" : `Pedir os itens de ${quantas} notas à SEFAZ?`, {
    detalhe: "Fica registrado na Receita que a empresa sabe da compra (“Ciência da Operação”). Os itens chegam sozinhos em alguns minutos.",
    okTexto: "Pedir os itens",
  });

export function ItensQueFaltam({ notas, hoje, aoPedir }: { notas: NotaLinha[]; hoje: string; aoPedir: (ids: string[]) => Promise<unknown> }) {
  const router = useRouter();
  const [aberta, setAberta] = useState(false);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const pedir = notas.filter((n) => !n.itensPedidos && (n.modelo ?? "55") === "55");
  const caminho = notas.filter((n) => n.itensPedidos).length;

  async function buscarAgora() {
    const r = await completarItensAgora().catch(() => null);
    router.refresh();
    if (!r) return avisar("Não deu para buscar.", "Confira a internet e tente de novo.");
    if (r.erro) return avisar("A SEFAZ não respondeu com notas.", r.erro);
    const n = ("importadas" in r && r.importadas) || 0;
    return avisar(n === 0 ? "Nenhum item novo por enquanto." : n === 1 ? "Uma nota veio com os itens." : `${n} notas vieram com os itens.`, "Se ainda faltar alguma, a SEFAZ não liberou. Tente de novo em alguns minutos.");
  }
  const marcar = (id: string) => setSel((s) => { const n = new Set(s); if (!n.delete(id)) n.add(id); return n; });

  return (
    <section aria-labelledby="titulo-sem-itens" className="cartao px-5 py-4">
      <h2 id="titulo-sem-itens" className="font-numero text-lg font-bold text-texto">Notas sem os itens</h2>
      <p className="mt-1 text-[15px] text-texto-suave">
        {pedir.length > 0 && <>{pedir.length === 1 ? "Uma nota veio" : `${pedir.length} notas vieram`} só com o valor. Peça os itens à SEFAZ para poder conferir e lançar. </>}
        {caminho > 0 && <>{caminho === 1 ? "Uma já foi pedida e chega sozinha." : `${caminho} já foram pedidas e chegam sozinhas.`}</>}
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        {pedir.length > 0 && <BotaoAcao aoClicar={() => aoPedir(pedir.map((n) => n.id))} className="btn-grafite">{pedir.length === 1 ? "Pedir os itens" : `Pedir os itens das ${pedir.length}`}</BotaoAcao>}
        {pedir.length > 1 && <button type="button" onClick={() => { setSel(new Set()); setAberta(true); }} className="btn-mini">Escolher quais</button>}
        {caminho > 0 && <BotaoAcao aoClicar={buscarAgora} className="btn-mini">Buscar itens agora</BotaoAcao>}
      </div>

      {aberta && (
        <QuadroJanela titulo="De quais notas pedir os itens" onFechar={() => setAberta(false)} rodape={<>
          <button type="button" onClick={() => setAberta(false)} className="btn-secundario">Voltar</button>
          <BotaoAcao disabled={sel.size === 0} className="btn-principal" aoClicar={async () => { await aoPedir([...sel]); setAberta(false); }}>{sel.size === 0 ? "Pedir os itens" : `Pedir os itens de ${sel.size}`}</BotaoAcao>
        </>}>
          <label className="flex min-h-12 cursor-pointer items-center gap-3 border-b border-borda text-[15px] font-semibold text-texto">
            <input type="checkbox" checked={sel.size === pedir.length} onChange={() => setSel(sel.size === pedir.length ? new Set() : new Set(pedir.map((n) => n.id)))} className="size-5 accent-[var(--marca-primaria)]" />Todas
          </label>
          {pedir.map((n) => (
            <label key={n.id} className="flex min-h-14 cursor-pointer items-center gap-3 border-b border-borda py-2 last:border-b-0">
              <input type="checkbox" checked={sel.has(n.id)} onChange={() => marcar(n.id)} className="size-5 shrink-0 accent-[var(--marca-primaria)]" />
              <span className="min-w-0 flex-1"><span className="block text-[15px] font-semibold text-texto [overflow-wrap:anywhere]">{n.fornecedor ?? "Sem fornecedor"}</span><span className="block text-[13.5px] text-texto-suave">{nomeDaNota(n, hoje)}</span></span>
              <span className="font-numero text-[15px] font-semibold text-texto">{moedaBR(n.valor)}</span>
            </label>
          ))}
        </QuadroJanela>
      )}
    </section>
  );
}
