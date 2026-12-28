"use client";

import { useEffect, useState } from "react";
import { avisar } from "@/components/dialogo";
import { BotaoAcao } from "@/components/enviar";
import { gravar } from "@/components/gravar";
import { QuadroJanela } from "@/components/janela";
import { Campo } from "@/components/pecas";
import { categoriasDeEstoque, criarProdutoDoItem } from "../actions";

// Mesma lista do cadastro de produtos.
export const UNIDADES = ["un", "kg", "g", "L", "ml", "cx", "pct", "fardo", "dz", "saco", "bandeja"];

/** Unidade da nota → unidade em que o produto costuma ser contado. */
function unidadeSugerida(un: string) {
  const u = un.trim().toUpperCase();
  if (["KG", "KGS", "KILO"].includes(u)) return "kg";
  if (["L", "LT", "LTS", "LITRO"].includes(u)) return "L";
  if (["G", "GR"].includes(u)) return "g";
  if (["DZ"].includes(u)) return "dz";
  if (["BDJ", "BANDEJA"].includes(u)) return "bandeja";
  return "un";
}

/** "PIMENTAO COLORIDO KG" → "Pimentao colorido kg" (só pra começar; a pessoa ajusta). */
function nomeSugerido(descricao: string) {
  const t = descricao.trim().replace(/\s+/g, " ");
  if (t !== t.toUpperCase()) return t;
  const m = t.toLowerCase();
  return m.charAt(0).toUpperCase() + m.slice(1);
}

export function ProdutoNovo({ itemId, descricao, unidade, onFechar, onFeito }: { itemId: string; descricao: string; unidade: string; onFechar: () => void; onFeito: () => void }) {
  const [nome, setNome] = useState(() => nomeSugerido(descricao));
  const [un, setUn] = useState(() => unidadeSugerida(unidade));
  const [categoria, setCategoria] = useState("");
  const [categorias, setCategorias] = useState<{ id: string; nome: string }[] | null>(null);
  useEffect(() => {
    let vivo = true;
    categoriasDeEstoque().then((c) => { if (vivo) setCategorias(c); }).catch(() => { if (vivo) { setCategorias([]); void avisar("Não consegui trazer as categorias.", "Confira a internet, feche esta janela e abra de novo."); } });
    return () => { vivo = false; };
  }, []);

  return (
    <QuadroJanela titulo="Cadastrar produto novo" sobre={`Na nota: ${descricao}`} onFechar={onFechar} rodape={<>
      <button type="button" onClick={onFechar} className="btn-secundario">Voltar</button>
      <BotaoAcao className="btn-principal" aoClicar={async () => { if (await gravar(() => criarProdutoDoItem(itemId, { nome, categoriaId: categoria, unidade: un }))) onFeito(); }}>Cadastrar e ligar</BotaoAcao>
    </>}>
      <p className="mb-4 text-[15px] text-texto-suave">O produto entra no cadastro e o item já fica ligado a ele. Estoque ideal, fardo e validade ficam para a tela Produtos.</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <Campo rotulo="Nome, como aparece na contagem" className="sm:col-span-2"><input value={nome} onChange={(e) => setNome(e.target.value)} maxLength={80} className="campo w-full" /></Campo>
        <Campo rotulo="Categoria do estoque">
          <select value={categoria} onChange={(e) => setCategoria(e.target.value)} disabled={!categorias} className="campo w-full">
            <option value="">{categorias ? "Escolher" : "Carregando…"}</option>
            {(categorias ?? []).map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
          </select>
        </Campo>
        <Campo rotulo="Contado em"><select value={un} onChange={(e) => setUn(e.target.value)} className="campo w-full">{UNIDADES.map((u) => <option key={u} value={u}>{u}</option>)}</select></Campo>
      </div>
    </QuadroJanela>
  );
}
