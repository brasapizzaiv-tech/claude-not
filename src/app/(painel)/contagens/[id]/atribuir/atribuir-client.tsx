"use client";

// Quem conta cada seção, e os links para mandar.
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { avisar, confirmar } from "@/components/dialogo";
import { BotaoAcao } from "@/components/enviar";
import { gravar } from "@/components/gravar";
import { Icone } from "@/components/icone";
import { linkWhatsWeb } from "@/lib/conferencia-cobranca";
import { siteUrl } from "@/lib/site-url";
import { atribuirTudo, salvarAtribuicao } from "../../actions";
import type { Pessoa } from "../../client";
import { copiarLink } from "../../janela-secao";

export type Secao = { id: string; nome: string; produtos: number; pessoa: string | null };

export function AtribuirClient({ contagem, secoes, pessoas, links }: { contagem: { id: string; nome: string }; secoes: Secao[]; pessoas: Pessoa[]; links: Record<string, string> }) {
  const router = useRouter();
  const [todos, setTodos] = useState("");
  // A seção que está sendo gravada e a escolha dela, até a tela voltar do servidor.
  const [indo, setIndo] = useState<{ id: string; pessoa: string } | null>(null);
  async function dar(secao: string, pessoa: string) {
    setIndo({ id: secao, pessoa });
    if (await gravar(() => salvarAtribuicao(contagem.id, secao, pessoa || null))) router.refresh();
    setIndo(null);
  }
  async function darTudo() {
    const p = pessoas.find((x) => x.id === todos);
    if (!p) return avisar("Escolha a pessoa.");
    if (!(await confirmar(`${p.nome} conta tudo?`, { detalhe: "Todas as seções passam para essa pessoa, e o link das outras deixa de valer.", okTexto: "Dar tudo" }))) return;
    if (await gravar(() => atribuirTudo(contagem.id, todos))) { setTodos(""); router.refresh(); }
  }
  const semDono = secoes.filter((s) => !s.pessoa).length;
  const comLink = [...new Set(secoes.map((s) => s.pessoa).filter((p): p is string => !!p))].map((id) => ({ id, pessoa: pessoas.find((p) => p.id === id), secoes: secoes.filter((s) => s.pessoa === id).map((s) => s.nome).join(", ") })).sort((a, b) => (a.pessoa?.nome ?? "").localeCompare(b.pessoa?.nome ?? "", "pt-BR"));

  return (
    <div className="pagina">
      <Link href={`/contagens/${contagem.id}`} className="btn-mini mb-3"><Icone nome="voltar" tamanho={16} /> Voltar para a contagem</Link>
      <h1 className="titulo-pagina">Quem conta o quê</h1>
      <p className="mb-4 mt-0.5 text-[15px] text-texto-suave [overflow-wrap:anywhere]">{contagem.nome}. Seção sem ninguém não entra na contagem, a não ser que nenhuma tenha dono.</p>
      {pessoas.length === 0 ? <p className="cartao p-8 text-center text-texto-suave">Ainda não tem ninguém na equipe. <Link href="/colaboradores" className="link">Cadastre em Colaboradores</Link> e volte aqui.</p> : (
        <div className="grid items-start gap-4 min-[1100px]:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          <section aria-labelledby="titulo-secoes" className="cartao min-w-0 overflow-hidden">
            <div className="flex flex-wrap items-center gap-2 px-5 py-4">
              <h2 id="titulo-secoes" className="mr-auto font-numero text-lg font-bold text-texto">Seções</h2>
              <select value={todos} onChange={(e) => setTodos(e.target.value)} aria-label="Dar a contagem inteira para" className="campo max-sm:min-w-0 max-sm:flex-1"><option value="">Dar tudo para…</option>{pessoas.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}</select>
              <BotaoAcao aoClicar={darTudo} disabled={!todos} className="btn-mini">Dar tudo</BotaoAcao>
            </div>
            <ul>
              {secoes.map((s) => {
                const vai = indo?.id === s.id;
                return (
                  <li key={s.id} className="flex min-h-[60px] items-center gap-3 border-t border-borda px-5 py-2">
                    <span className="min-w-0 flex-1"><span className="block text-[15.5px] font-semibold text-texto [overflow-wrap:anywhere]">{s.nome}</span><span className="block text-[13.5px] text-texto-suave">{s.produtos === 1 ? "1 produto" : `${s.produtos} produtos`}</span></span>
                    {vai && <Icone nome="esperando" tamanho={16} className="animate-spin text-texto-suave" titulo="Salvando" />}
                    <select value={vai ? indo.pessoa : s.pessoa ?? ""} disabled={vai} onChange={(e) => void dar(s.id, e.target.value)} aria-label={`Quem conta ${s.nome}`} className="campo w-[260px] max-sm:w-[164px]">
                      <option value="">Ninguém</option>
                      {s.pessoa && !pessoas.some((p) => p.id === s.pessoa) && <option value={s.pessoa}>Pessoa desativada</option>}
                      {pessoas.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
                    </select>
                  </li>
                );
              })}
            </ul>
            {semDono > 0 && semDono < secoes.length && <p className="border-t border-borda px-5 py-3 text-sm text-texto-suave">{semDono === 1 ? "1 seção sem ninguém." : `${semDono} seções sem ninguém.`}</p>}
          </section>
          <section id="links" aria-labelledby="titulo-links" className="cartao min-w-0 scroll-mt-24 overflow-hidden">
            <h2 id="titulo-links" className="px-5 pt-4 font-numero text-lg font-bold text-texto">Links para mandar</h2>
            <p className="px-5 pb-4 text-[15px] text-texto-suave">{comLink.length ? "Cada pessoa conta pelo celular, só as seções dela. A contagem também aparece no app da equipe." : "Escolha quem conta uma seção e o link aparece aqui."}</p>
            <ul>
              {comLink.map(({ id, pessoa, secoes: dela }) => {
                const url = links[id] ? `${siteUrl()}/contar/${links[id]}` : null;
                return (
                  <li key={id} className="flex min-h-[60px] flex-wrap items-center gap-x-3 gap-y-2 border-t border-borda px-5 py-2.5">
                    <span className="min-w-0 flex-1 basis-40"><span className="block text-[15.5px] font-semibold text-texto [overflow-wrap:anywhere]">{pessoa?.nome ?? "Pessoa desativada"}</span><span className="block text-[13.5px] text-texto-suave [overflow-wrap:anywhere]">{dela}</span></span>
                    {url ? (
                      <span className="flex gap-2"><button type="button" onClick={() => void copiarLink(url)} aria-label={`Copiar o link de ${pessoa?.nome ?? ""}`} className="btn-mini">Copiar</button>
                        <a href={linkWhatsWeb(pessoa?.whatsapp, `Olá ${pessoa?.nome ?? ""}! Segue o link para você fazer a contagem de estoque das categorias: ${dela}. ${url}`)} target="_blank" rel="noopener noreferrer" aria-label={`Mandar o link para ${pessoa?.nome ?? ""}`} className="btn-grafite"><Icone nome="zap" tamanho={16} /> Mandar</a></span>
                    ) : <span className="text-sm text-texto-suave">Sem link. Escolha a pessoa de novo.</span>}
                  </li>
                );
              })}
            </ul>
          </section>
        </div>
      )}
    </div>
  );
}
