"use client";

// Contagens (dez/2026): quanto cada uma já contou, as que nascem sozinhas toda
// semana e quem está contando agora.
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { confirmar } from "@/components/dialogo";
import { BotaoAcao } from "@/components/enviar";
import { gravar } from "@/components/gravar";
import { Icone } from "@/components/icone";
import { Mais, type ItemMais } from "@/components/mais";
import { Etiqueta } from "@/components/pecas";
import { detalheDaLinha, faseDaContagem, pctContado, quandoAgenda, SELO_CONTAGEM, type Agendamento, type ContagemLinha } from "@/lib/contagens-tela";
import { criarContagem, excluirContagem, reabrirContagem } from "./actions";
import { JanelaAgendamento } from "./agendamentos/janela";
import { JanelaSecao } from "./janela-secao";

export type Pessoa = { id: string; nome: string; whatsapp: string | null };
export type Contando = { id: string; nome: string; pessoas: { id: string; nome: string; secoes: string; contados: number; total: number }[] };

const GRADE = "grid items-center gap-x-3.5 gap-y-1.5 grid-cols-[minmax(0,1fr)_auto] @[720px]:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)_132px_188px]";
const CABEM = 15;

export function ContagensClient({ contagens, contando, agendamentos, categorias, pessoas, abreCotacoes }: { contagens: ContagemLinha[]; contando: Contando | null; agendamentos: Agendamento[]; categorias: { id: string; nome: string }[]; pessoas: Pessoa[]; abreCotacoes: boolean }) {
  const router = useRouter();
  const [secao, setSecao] = useState(false);
  const [agenda, setAgenda] = useState<Agendamento | "nova" | null>(null);
  const [todas, setTodas] = useState(false);
  const lista = todas ? contagens : contagens.slice(0, CABEM);

  async function nova() {
    const r = await gravar(criarContagem);
    if (r) router.push(`/contagens/${r.id}`);
  }
  async function excluir(c: ContagemLinha) {
    if (!(await confirmar(`Excluir a contagem “${c.nome}”?`, { detalhe: "Ela some de vez, com os itens contados e os links enviados.", perigo: true, okTexto: "Excluir a contagem" }))) return;
    if (await gravar(() => excluirContagem(c.id))) router.refresh();
  }
  async function reabrir(c: ContagemLinha) {
    if (!(await confirmar(`Reabrir a contagem “${c.nome}”?`, { detalhe: "Dá para corrigir os números. Depois é preciso finalizar de novo.", okTexto: "Reabrir" }))) return;
    if (await gravar(() => reabrirContagem(c.id))) router.push(`/contagens/${c.id}`);
  }

  return (
    <div className="pagina">
      <div className="mb-4 flex flex-wrap items-center gap-x-2 gap-y-3">
        <h1 className="titulo-pagina mr-auto max-sm:w-full">Contagens</h1>
        <button type="button" onClick={() => setSecao(true)} className="btn-secundario max-sm:order-last max-sm:w-full">Contagem de uma seção</button>
        <BotaoAcao aoClicar={nova} className="btn-principal max-sm:w-full">Nova contagem</BotaoAcao>
      </div>
      <div className="grid items-start gap-4 min-[1200px]:grid-cols-[minmax(0,1fr)_392px]">
        <div className="@container cartao min-w-0 p-2">
          {contagens.length === 0 ? <p className="p-8 text-center text-texto-suave">Nenhuma contagem ainda. Toque em Nova contagem para começar.</p> : (
            <>
              <div aria-hidden className={`${GRADE} rotulo hidden px-3 pb-2 pt-2 @[720px]:grid`}><span>Contagem</span><span>Quanto já contou</span><span>Situação</span><span /></div>
              <ul>
                {lista.map((c) => {
                  const fase = faseDaContagem(c), selo = SELO_CONTAGEM[fase], pct = pctContado(c), caminho = `/contagens/${c.id}`;
                  const itens: ItemMais[] = c.finalizada
                    ? [{ nome: "Ver a contagem", icone: "ver", fazer: () => router.push(caminho) }, { nome: "Reabrir", icone: "desfazer", dica: "Para corrigir um número.", fazer: () => void reabrir(c) }]
                    : [{ nome: "Dividir entre a equipe", icone: "equipe", dica: "Quem conta cada seção, e os links.", fazer: () => router.push(`${caminho}/atribuir`) }, { nome: "Excluir", icone: "lixeira", dica: "Some de vez.", perigo: true, fazer: () => void excluir(c) }];
                  return (
                    <li key={c.id} className={`${GRADE} relative min-h-[60px] border-t border-borda px-3 py-2.5 first:border-t-0 hover:bg-superficie-suave`}>
                      <span className="min-w-0">
                        <Link href={caminho} className="block text-[15.5px] font-semibold text-texto [overflow-wrap:anywhere] after:absolute after:inset-0 after:rounded-controle after:content-['']">{c.nome}</Link>
                        <span className="block text-[13.5px] text-texto-suave">{detalheDaLinha(c)}</span>
                      </span>
                      <span className="@max-[720px]:col-start-1 @max-[720px]:row-start-2">
                        {c.finalizada ? <span className="text-[14.5px] text-texto-suave">Tudo contado</span> : (
                          <span className="block max-w-[220px]"><b className="font-numero text-[15px] font-semibold text-texto">{pct}%</b>
                            <span role="progressbar" aria-label={`Contado de ${c.nome}`} aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} className="mt-1 block h-[7px] overflow-hidden rounded-full bg-superficie-suave"><span className="block h-full rounded-full bg-ok-texto" style={{ width: `${pct}%` }} /></span>
                          </span>
                        )}
                      </span>
                      <span className="@max-[720px]:justify-self-end"><Etiqueta tom={selo.tom}>{selo.texto}</Etiqueta></span>
                      <span className="relative flex justify-end gap-2 @max-[720px]:col-start-2 @max-[720px]:row-start-1">
                        {!c.finalizada ? <Link href={fase === "finalizar" ? `${caminho}?finalizar=1` : caminho} aria-label={`${fase === "finalizar" ? "Finalizar" : "Continuar"} ${c.nome}`} className="btn-grafite flex-1">{fase === "finalizar" ? "Finalizar" : fase === "nova" ? "Começar" : "Continuar"}</Link>
                          : abreCotacoes ? <Link href={`/cotacoes?nova=${c.id}`} aria-label={`Fazer cotação com ${c.nome}`} className="btn-mini flex-1">Fazer cotação</Link>
                          : <Link href={caminho} aria-label={`Abrir ${c.nome}`} className="btn-mini flex-1">Abrir</Link>}
                        <Mais sobre={c.nome} itens={itens} />
                      </span>
                    </li>
                  );
                })}
              </ul>
              {!todas && contagens.length > CABEM && <div className="border-t border-borda p-3 text-center"><button type="button" onClick={() => setTodas(true)} className="btn-mini">Ver as {contagens.length - CABEM} mais antigas</button></div>}
            </>
          )}
        </div>

        <div className="grid min-w-0 gap-4">
          <section aria-labelledby="titulo-sozinhas" className="cartao overflow-hidden">
            <h2 id="titulo-sozinhas" className="px-5 pb-3 pt-4 font-numero text-lg font-bold text-texto">Sozinhas, no dia marcado</h2>
            {agendamentos.length === 0 && <p className="px-5 pb-4 text-[15px] text-texto-suave">Marque o dia e a hora: a contagem nasce sozinha e aparece no app de quem conta.</p>}
            <ul>
              {agendamentos.map((a) => (
                <li key={a.id} className="flex min-h-[60px] items-center gap-3 border-t border-borda px-5 py-2.5">
                  <span className="min-w-0 flex-1"><span className="block text-[15px] font-semibold text-texto [overflow-wrap:anywhere]">{a.nome}</span><span className="block text-[13.5px] text-texto-suave">{quandoAgenda(a)}</span></span>
                  <Etiqueta tom={a.ativo ? "ok" : "neutra"}>{a.ativo ? "Ligada" : "Pausada"}</Etiqueta>
                  <button type="button" onClick={() => setAgenda(a)} aria-label={`Editar ${a.nome}`} className="btn-icone"><Icone nome="editar" tamanho={18} /></button>
                </li>
              ))}
            </ul>
            <div className="border-t border-borda px-5 py-3"><button type="button" onClick={() => setAgenda("nova")} className="btn-mini">{agendamentos.length ? "Marcar outra" : "Marcar uma"}</button></div>
          </section>
          {contando && (
            <section aria-labelledby="titulo-contando" className="cartao overflow-hidden">
              <h2 id="titulo-contando" className="px-5 pt-4 font-numero text-lg font-bold text-texto">Quem está contando agora</h2>
              <p className="px-5 pb-3 text-[13.5px] text-texto-suave [overflow-wrap:anywhere]">{contando.nome}</p>
              <ul>
                {contando.pessoas.map((p) => (
                  <li key={p.id} className="flex min-h-[60px] items-center gap-3 border-t border-borda px-5 py-2.5">
                    <span className="min-w-0 flex-1"><span className="block text-[15px] font-semibold text-texto [overflow-wrap:anywhere]">{p.nome}</span><span className="block text-[13.5px] text-texto-suave [overflow-wrap:anywhere]">{p.secoes}</span></span>
                    <b className={`shrink-0 font-numero text-[15px] font-semibold ${p.total && p.contados >= p.total ? "text-ok-texto" : "text-texto"}`}>{p.contados} de {p.total}</b>
                  </li>
                ))}
              </ul>
              <div className="flex flex-wrap gap-2 border-t border-borda px-5 py-3">
                <Link href={`/contagens/${contando.id}/atribuir#links`} className="btn-mini">Mandar os links</Link>
                <Link href={`/contagens/${contando.id}/atribuir`} className="btn-mini">Mudar quem conta</Link>
              </div>
            </section>
          )}
        </div>
      </div>
      {secao && <JanelaSecao categorias={categorias} pessoas={pessoas} onFechar={() => setSecao(false)} />}
      {agenda && <JanelaAgendamento editar={agenda === "nova" ? null : agenda} categorias={categorias} pessoas={pessoas} onFechar={() => setAgenda(null)} />}
    </div>
  );
}
