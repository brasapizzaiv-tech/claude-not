"use client";

// Categorias (dez/2026): as seções dos produtos e da contagem, e a linha do DRE
// em que a compra de cada uma entra.
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { confirmar } from "@/components/dialogo";
import { BotaoAcao } from "@/components/enviar";
import { gravar } from "@/components/gravar";
import { Icone } from "@/components/icone";
import { JanelaForm } from "@/components/janela-form";
import { Campo } from "@/components/pecas";
import type { DreCategoria } from "@/lib/types";
import { excluirCategoria, mapearCategoriaDre, salvarCategoria } from "./actions";

export type CategoriaComContagem = { id: string; nome: string; qtdProdutos: number; dreCategoriaId: string | null };

const GRADE = "grid items-center gap-x-3.5 gap-y-2 grid-cols-[minmax(0,1fr)_auto] @[760px]:grid-cols-[minmax(0,1fr)_120px_minmax(0,320px)_96px]";

export function CategoriasClient({ categorias, dreCategorias }: { categorias: CategoriaComContagem[]; dreCategorias: DreCategoria[] }) {
  const router = useRouter();
  const [janela, setJanela] = useState<CategoriaComContagem | "nova" | null>(null);
  // Qual linha está indo pro servidor: a rodinha aparece só nela.
  const [salvando, setSalvando] = useState<string | null>(null);
  const grupos = [...new Set(dreCategorias.map((d) => d.grupo))];

  async function mapear(id: string, dre: string) {
    setSalvando(id);
    if (await gravar(() => mapearCategoriaDre(id, dre || null))) router.refresh();
    setSalvando(null);
  }
  async function excluir(c: CategoriaComContagem) {
    const ok = await confirmar(`Excluir a categoria ${c.nome}?`, {
      detalhe: c.qtdProdutos > 0 ? `Ela tem ${c.qtdProdutos} ${c.qtdProdutos === 1 ? "produto, que fica" : "produtos, que ficam"} sem categoria.` : "Ela está vazia.",
      perigo: true,
      okTexto: "Excluir a categoria",
    });
    if (ok && (await gravar(() => excluirCategoria(c.id)))) router.refresh();
  }

  return (
    <div className="pagina">
      <div className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-3">
        <div className="mr-auto">
          <h1 className="titulo-pagina">Categorias</h1>
          <p className="text-sm text-texto-suave">As seções da contagem e dos produtos, e em que linha do DRE a compra entra.</p>
        </div>
        <button type="button" onClick={() => setJanela("nova")} className="btn-principal">Nova categoria</button>
      </div>

      {categorias.length === 0 ? (
        <p className="cartao p-10 text-center text-texto-suave">Nenhuma categoria ainda. Toque em Nova categoria para começar.</p>
      ) : (
        <div className="cartao @container p-2">
          <div aria-hidden className={`${GRADE} rotulo hidden px-3 pb-2 pt-2 @[760px]:grid`}><span>Categoria</span><span>Produtos</span><span>Linha no DRE</span><span /></div>
          <ul>
            {categorias.map((c) => (
              <li key={c.id} className={`${GRADE} min-h-[60px] border-t border-borda px-3 py-2.5 first:border-t-0`}>
                <span className="min-w-0">
                  <span className="block text-[15.5px] font-semibold text-texto [overflow-wrap:anywhere]">{c.nome}</span>
                  {c.qtdProdutos === 0 && <span className="block text-[13.5px] text-texto-suave">Vazia</span>}
                </span>
                {c.qtdProdutos > 0
                  ? <Link href={`/produtos?categoria=${encodeURIComponent(c.nome)}`} aria-label={`Ver os ${c.qtdProdutos} produtos de ${c.nome}`} className="btn-mini justify-self-end @[760px]:justify-self-stretch">Ver {c.qtdProdutos}</Link>
                  : <span className="hidden text-sm text-texto-suave @[760px]:block">nenhum</span>}
                <span className="relative col-start-1 @[760px]:col-start-auto">
                  <select aria-label={`Linha no DRE de ${c.nome}`} value={c.dreCategoriaId ?? ""} onChange={(e) => mapear(c.id, e.target.value)} disabled={salvando === c.id} className="campo w-full @[760px]:max-w-[320px]">
                    <option value="">Não lançar</option>
                    {grupos.map((g) => (
                      <optgroup key={g} label={g}>{dreCategorias.filter((d) => d.grupo === g).map((d) => <option key={d.id} value={d.id}>{d.nome}</option>)}</optgroup>
                    ))}
                  </select>
                  {salvando === c.id && <Icone nome="esperando" tamanho={16} className="absolute right-9 top-3.5 animate-spin text-texto-suave" titulo="Salvando" />}
                </span>
                <span className="flex justify-end gap-2">
                  <button type="button" aria-label={`Mudar o nome de ${c.nome}`} title="Mudar o nome" onClick={() => setJanela(c)} className="btn-icone"><Icone nome="editar" tamanho={18} /></button>
                  <BotaoAcao aria-label={`Excluir a categoria ${c.nome}`} title="Excluir" aoClicar={() => excluir(c)} className="btn-icone btn-perigo"><Icone nome="lixeira" tamanho={18} /></BotaoAcao>
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {janela && (
        <JanelaForm titulo={janela === "nova" ? "Nova categoria" : "Mudar o nome da categoria"} acao={salvarCategoria}
          aoSalvar={() => { setJanela(null); router.refresh(); }} onFechar={() => setJanela(null)}>
          {janela !== "nova" && <input type="hidden" name="id" value={janela.id} />}
          <Campo rotulo="Nome"><input name="nome" required maxLength={60} defaultValue={janela === "nova" ? "" : janela.nome} className="campo w-full" /></Campo>
        </JanelaForm>
      )}
    </div>
  );
}
