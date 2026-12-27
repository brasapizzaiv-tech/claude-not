"use client";

// As janelas da tela de Produtos: fornecedores de um produto, fornecedor para vários
// de uma vez, tipo de contagem e mesclar.
import { useState } from "react";
import { ChaveForm } from "@/components/chave";
import { BotaoAcao } from "@/components/enviar";
import { Icone } from "@/components/icone";
import { QuadroJanela } from "@/components/janela";
import { bate } from "@/lib/busca-cardapio";
import { rotuloFornecedores, type LigadosDoProduto } from "@/lib/produtos-tela";
import type { Produto } from "@/lib/types";
import { definirFornecedoresDoProduto, mesclarProdutos } from "./actions";
import type { Fornecedor } from "./tela-produtos";

const SEM_INTERNET = "Confira a internet e tente de novo.";
const Erro = ({ children }: { children: React.ReactNode }) => <p role="alert" className="mt-3 rounded-controle bg-urgente-fundo px-3 py-2.5 text-sm font-semibold text-urgente-texto">{children}</p>;

/** Lista de fornecedores com busca. `um`: escolhe só um. */
function ListaFornecedores({ fornecedores, marcados, um, aoTocar }: { fornecedores: Fornecedor[]; marcados: Set<string>; um: boolean; aoTocar: (id: string) => void }) {
  const [busca, setBusca] = useState("");
  const lista = fornecedores.filter((f) => !busca.trim() || bate(f.nome, busca));
  return (
    <>
      <input type="search" aria-label="Buscar fornecedor" placeholder="Buscar fornecedor" value={busca} onChange={(e) => setBusca(e.target.value)} className="campo w-full" />
      <ul className="mt-2 h-[min(46dvh,420px)] overflow-y-auto">
        {lista.map((f) => {
          const on = marcados.has(f.id);
          return (
            <li key={f.id}>
              <button type="button" role={um ? "radio" : "checkbox"} aria-checked={on} onClick={() => aoTocar(f.id)} className={`flex min-h-12 w-full items-center gap-3 rounded-controle px-3 py-2 text-left text-[15px] font-medium ${on ? "bg-destaque text-texto-marca-pilula" : "text-texto hover:bg-superficie-suave"}`}>
                <span aria-hidden className={`flex size-6 shrink-0 items-center justify-center border text-sm ${um ? "rounded-full" : "rounded-md"} ${on ? "border-primaria bg-primaria text-marca-sobre-primaria" : "border-borda-forte"}`}>{on ? "✓" : ""}</span>
                <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{f.nome}</span>
                {!f.ativo && <span className="pilula pilula-neutra">desativado</span>}
              </button>
            </li>
          );
        })}
        {lista.length === 0 && <li className="p-6 text-center text-sm text-texto-suave">Nenhum fornecedor com esse nome.</li>}
      </ul>
    </>
  );
}

export function JanelaFornecedores({ produto, fornecedores, ligados, forcarExclusivo, onFechar, aoSalvar }: {
  produto: Produto;
  fornecedores: Fornecedor[];
  ligados?: LigadosDoProduto;
  /** Pediu exclusivo tendo dois ou mais: começa sem nenhum marcado, para escolher quem fica. */
  forcarExclusivo: boolean;
  onFechar: () => void;
  aoSalvar: (recado: string) => void;
}) {
  const [atuais] = useState(() => [...(ligados?.ativos ?? []), ...(ligados?.parados ?? [])]);
  const [sel, setSel] = useState(() => new Set(forcarExclusivo && atuais.length > 1 ? [] : atuais));
  const [exclusivo, setExclusivo] = useState(forcarExclusivo || produto.exclusivo);
  const [erro, setErro] = useState<string | null>(null);
  // O desativado só aparece se está ligado a este produto: dá para ver e tirar.
  const lista = fornecedores.filter((f) => f.ativo || atuais.includes(f.id));

  function tocar(id: string) {
    setErro(null);
    setSel((s) => {
      if (exclusivo) return s.has(id) ? new Set() : new Set([id]);
      const n = new Set(s);
      if (!n.delete(id)) n.add(id);
      return n;
    });
  }
  function mudarExclusivo(v: boolean) {
    setErro(null);
    setExclusivo(v);
    // Tinha mais de um: a pessoa escolhe quem fica, o sistema não adivinha.
    if (v && sel.size > 1) setSel(new Set());
  }
  async function salvar() {
    if (exclusivo && sel.size === 0 && atuais.length > 0) { setErro("Escolha o fornecedor que fica."); return; }
    const r = await definirFornecedoresDoProduto(produto.id, [...sel], exclusivo).catch(() => ({ ok: false as const, mensagem: SEM_INTERNET }));
    if (!r.ok) { setErro(`Não salvei. ${r.mensagem}`); return; }
    aoSalvar(`Fornecedores de ${produto.nome} salvos.`);
  }

  return (
    <QuadroJanela titulo={produto.nome} sobre="Fornecedores" onFechar={onFechar} camada="z-[60]"
      rodape={<><button type="button" onClick={onFechar} className="btn-secundario">Cancelar</button><BotaoAcao aoClicar={salvar} className="btn-principal">Salvar</BotaoAcao></>}>
      <div className="mb-3"><ChaveForm rotulo="Fornecedor exclusivo" detalhe="Só um. O produto vai direto no pedido dele." ligado={exclusivo} aoMudar={mudarExclusivo} /></div>
      <ListaFornecedores fornecedores={lista} marcados={sel} um={exclusivo} aoTocar={tocar} />
      <p className="mt-2 text-sm text-texto-suave">{sel.size === 0 ? (exclusivo ? "Escolha um." : "Nenhum marcado: não vai para ninguém na cotação.") : `${sel.size} marcado${sel.size > 1 ? "s" : ""}`}</p>
      {erro && <Erro>{erro}</Erro>}
    </QuadroJanela>
  );
}

export function JanelaLigarVarios({ quantos, fornecedores, onFechar, aoLigar }: {
  quantos: number;
  fornecedores: Fornecedor[];
  onFechar: () => void;
  /** Devolve o motivo se não deu. */
  aoLigar: (f: Fornecedor) => Promise<string | null>;
}) {
  const [qual, setQual] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const f = fornecedores.find((x) => x.id === qual);
  return (
    <QuadroJanela titulo="Ligar a um fornecedor" sobre={`${quantos} produto${quantos > 1 ? "s" : ""}`} onFechar={onFechar} camada="z-[60]"
      rodape={<><button type="button" onClick={onFechar} className="btn-secundario">Cancelar</button><BotaoAcao disabled={!f} aoClicar={async () => setErro(f ? await aoLigar(f) : null)} className="btn-principal">Ligar</BotaoAcao></>}>
      <ListaFornecedores fornecedores={fornecedores.filter((x) => x.ativo)} marcados={new Set(qual ? [qual] : [])} um aoTocar={(id) => { setQual(id); setErro(null); }} />
      <p className="mt-2 text-sm text-texto-suave">Os fornecedores que eles já têm continuam. Produto exclusivo não muda.</p>
      {erro && <Erro>{erro}</Erro>}
    </QuadroJanela>
  );
}

export function JanelaContagem({ quantos, onFechar, aoEscolher }: { quantos: number; onFechar: () => void; aoEscolher: (simNao: boolean) => Promise<string | null> }) {
  const [erro, setErro] = useState<string | null>(null);
  return (
    <QuadroJanela titulo="Como contar" sobre={`${quantos} produto${quantos > 1 ? "s" : ""}`} onFechar={onFechar} camada="z-[60]" largura="p">
      <div className="flex flex-col gap-2.5">
        <BotaoAcao aoClicar={async () => setErro(await aoEscolher(false))} className="btn-secundario w-full">Pedir a quantidade</BotaoAcao>
        <BotaoAcao aoClicar={async () => setErro(await aoEscolher(true))} className="btn-secundario w-full">Só perguntar se precisa comprar</BotaoAcao>
      </div>
      {erro && <Erro>{erro}</Erro>}
    </QuadroJanela>
  );
}

export function JanelaMesclar({ a, b, ligados, onFechar, aoMesclar }: { a: Produto; b: Produto; ligados: Map<string, LigadosDoProduto>; onFechar: () => void; aoMesclar: (recado: string, saiu: string) => void }) {
  const n = (p: Produto) => ligados.get(p.id)?.ativos.length ?? 0;
  // Sugere ficar o que tem mais fornecedores (o cadastro "principal").
  const [fica, setFica] = useState(n(b) > n(a) ? b.id : a.id);
  const [erro, setErro] = useState<string | null>(null);
  async function mesclar() {
    const sai = fica === a.id ? b.id : a.id;
    const r = await mesclarProdutos(sai, fica).catch(() => ({ ok: false as const, mensagem: SEM_INTERNET }));
    if (!r.ok) { setErro(`Não mesclei. ${r.mensagem}`); return; }
    aoMesclar(`${r.de} foi mesclado em ${r.para}. Contagens, cotações, pedidos, notas e fornecedores passaram para ele.`, sai);
  }
  return (
    <QuadroJanela titulo="Mesclar os 2" sobre="O mesmo produto cadastrado duas vezes" onFechar={onFechar} camada="z-[60]"
      rodape={<><button type="button" onClick={onFechar} className="btn-secundario">Cancelar</button><BotaoAcao aoClicar={mesclar} className="btn-principal">Mesclar</BotaoAcao></>}>
      <p className="text-sm text-texto-suave">Toque no nome que <b className="text-texto">fica</b>. Tudo do outro passa para ele, e o outro sai da lista. Não dá para desfazer.</p>
      <div role="radiogroup" aria-label="Qual fica" className="mt-3 flex flex-col gap-2">
        {[a, b].map((p) => (
          <button key={p.id} type="button" role="radio" aria-checked={fica === p.id} onClick={() => setFica(p.id)}
            className={`w-full rounded-controle border p-3 text-left ${fica === p.id ? "border-ok-texto bg-ok-fundo" : "border-borda-forte hover:bg-superficie-suave"}`}>
            <span className="flex items-center justify-between gap-2"><span className="font-semibold text-texto">{p.nome}</span><span className={`text-sm font-semibold ${fica === p.id ? "text-ok-texto" : "text-texto-suave"}`}>{fica === p.id ? "Fica" : "Sai"}</span></span>
            <span className="mt-0.5 block text-sm text-texto-suave">{p.categorias?.nome ?? "Sem categoria"}, {p.unidade}, {rotuloFornecedores(ligados.get(p.id)).texto}</span>
          </button>
        ))}
      </div>
      {a.unidade.trim().toLowerCase() !== b.unidade.trim().toLowerCase() && (
        <p className="mt-3 rounded-controle bg-aviso-fundo px-3 py-2 text-sm text-aviso-texto">
          <Icone nome="alerta" tamanho={14} className="mr-1" /> Unidades diferentes ({a.unidade} e {b.unidade}). As quantidades antigas do que sai passam como se fossem na unidade do que fica. Confira antes.
        </p>
      )}
      {erro && <Erro>{erro}</Erro>}
    </QuadroJanela>
  );
}
