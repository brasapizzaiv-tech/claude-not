"use client";

// Peças que se repetem nas telas de "lista de um lado, detalhe do outro" (dez/2026):
// cabeçalho e blocos do painel, a faixa de números do topo, os botões de escolha e o
// "abrir outro item" que pergunta antes de perder o que foi digitado.
import { useState } from "react";
import { confirmar } from "@/components/dialogo";
import { Icone } from "@/components/icone";
import { QuadroJanela } from "@/components/janela";
import { useSairSemSalvar } from "@/components/usar-sair-sem-salvar";

export const BLOCO = "border-t border-borda px-5 py-4";
/** A linha da lista cujo painel está aberto. */
export const linhaDaLista = (aberta: boolean) => aberta ? "rounded-controle bg-destaque shadow-[inset_0_0_0_1.5px_var(--marca-primaria)]" : "border-t border-borda first:border-t-0";
/** O botão que abre a linha inteira: os outros botões da linha levam `relative`. */
export const NOME_DA_LINHA = "block w-full text-left text-[15.5px] font-semibold text-texto [overflow-wrap:anywhere] after:absolute after:inset-0 after:rounded-controle after:content-['']";
/** Etiqueta pêssego some na linha pêssego: na linha aberta ela fica laranja. */
export const pilulaNaLinha = (aberta: boolean) => aberta ? "!bg-primaria !text-marca-sobre-primaria" : "";

export function CabecaPainel({ id, titulo, sobre, aoFechar }: { id: string; titulo: string; sobre?: React.ReactNode; aoFechar: () => void }) {
  return (
    <div className="flex items-start gap-3 px-5 pb-3 pt-4">
      <div className="min-w-0 flex-1">
        <h2 id={id} className="font-numero text-xl font-bold text-texto [overflow-wrap:anywhere]">{titulo}</h2>
        {sobre && <p className="text-[13.5px] text-texto-suave">{sobre}</p>}
      </div>
      <button type="button" aria-label="Fechar" onClick={aoFechar} className="btn-icone -mr-1"><Icone nome="fechar" tamanho={18} /></button>
    </div>
  );
}

export function Bloco({ titulo, className = "", children }: { titulo?: string; className?: string; children: React.ReactNode }) {
  return <section aria-label={titulo} className={`${BLOCO} ${className}`}>{titulo && <h3 className="mb-2 text-[13.5px] font-semibold text-texto-suave">{titulo}</h3>}{children}</section>;
}

/** Nome à esquerda, valor à direita. */
export function Dado({ nome, grande, children }: { nome: React.ReactNode; grande?: boolean; children: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-1 text-[15px]">
      <span className={grande ? "font-semibold text-texto" : "text-texto-suave"}>{nome}</span>
      <span className={`min-w-0 text-right font-semibold text-texto [overflow-wrap:anywhere] ${grande ? "numero-grande whitespace-nowrap text-[26px]" : "font-numero"}`}>{children}</span>
    </div>
  );
}

/** Cartão com título em cima e, se tiver, os botões no pé. */
export function Cartao({ titulo, direita, pe, className = "", children }: { titulo: string; direita?: React.ReactNode; pe?: React.ReactNode; className?: string; children: React.ReactNode }) {
  return (
    <section aria-label={titulo} className={`cartao @container ${className}`}>
      <div className="flex min-h-[54px] flex-wrap items-center justify-between gap-x-4 gap-y-1 px-5 py-3"><h2 className="font-numero text-lg font-bold text-texto">{titulo}</h2>{direita}</div>
      {children}
      {pe && <div className="flex flex-wrap items-center justify-end gap-3 border-t border-borda px-5 py-3.5">{pe}</div>}
    </section>
  );
}

export type NumeroDoTopo = { nome: string; valor: string; sobre?: string; destaque?: boolean };
/** A faixa de números do topo da tela: um cartão só, o mais importante em pêssego. */
export function Numeros({ itens, className = "mb-4" }: { itens: NumeroDoTopo[]; className?: string }) {
  return (
    <dl className={`cartao grid grid-cols-2 gap-1 p-2 sm:grid-cols-[repeat(auto-fit,minmax(150px,1fr))] ${className}`}>
      {itens.map((n) => (
        <div key={n.nome} className={`min-w-0 rounded-controle px-3.5 py-3 ${n.destaque ? "bg-destaque" : ""}`}>
          <dt className="text-[13.5px] text-texto-suave">{n.nome}</dt>
          <dd className="font-numero text-[22px] font-bold leading-tight text-texto max-sm:text-lg">{n.valor}</dd>
          {n.sobre && <dd className="text-[13.5px] text-texto-suave">{n.sobre}</dd>}
        </div>
      ))}
    </dl>
  );
}

/** Botão de escolha: grafite quando está escolhido. */
export function Escolha({ ligado, aoTocar, title, "aria-label": rotulo, children }: { ligado: boolean; aoTocar: () => void; title?: string; "aria-label"?: string; children: React.ReactNode }) {
  return <button type="button" aria-pressed={ligado} aria-label={rotulo} title={title} onClick={aoTocar} className={ligado ? "btn-grafite min-w-11 border border-transparent !px-3" : "btn-mini min-w-11"}>{children}</button>;
}

/** O botão de escolha dentro de um formulário: escolhido, manda `nome=valor`. */
export function EscolhaForm({ nome, valor = "on", inicial, aoMudar, "aria-label": rotulo, children }: { nome: string; valor?: string; inicial: boolean; aoMudar?: (novo: boolean) => void; "aria-label"?: string; children: React.ReactNode }) {
  const [on, setOn] = useState(inicial);
  return <>{on && <input type="hidden" name={nome} value={valor} />}<Escolha ligado={on} aria-label={rotulo} aoTocar={() => { setOn(!on); aoMudar?.(!on); }}>{children}</Escolha></>;
}

/** Botão que abre uma explicação (o texto que antes ficava escrito na tela). */
export function Explicacao({ botao, titulo = botao, className = "btn-secundario", children }: { botao: string; titulo?: string; className?: string; children: React.ReactNode }) {
  const [aberta, setAberta] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setAberta(true)} className={className}>{botao}</button>
      {aberta && <QuadroJanela titulo={titulo} fundoFecha onFechar={() => setAberta(false)}><div className="space-y-3 text-[15px] leading-relaxed text-texto">{children}</div></QuadroJanela>}
    </>
  );
}

/** Qual item da lista está aberto. Trocar ou fechar com algo digitado pergunta antes. */
export function usePainelAberto(nome: string) {
  const [aberto, setAberto] = useState<string | null>(null);
  const [sujo, setSujo] = useState(false);
  useSairSemSalvar(sujo, nome);
  async function abrir(id: string | null) {
    if (sujo && !(await confirmar("Sair sem salvar?", { detalhe: `O que você mudou em ${nome} se perde.`, okTexto: "Sair sem salvar" }))) return;
    setSujo(false);
    setAberto(id);
  }
  /** Fecha sem perguntar: o que estava no painel já foi gravado. */
  const fechar = () => { setSujo(false); setAberto(null); };
  return { aberto, abrir, fechar, sujo, setSujo };
}
