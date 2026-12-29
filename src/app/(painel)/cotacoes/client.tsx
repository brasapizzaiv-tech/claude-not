"use client";

// Cotações (dez/2026): as que estão andando primeiro, cada uma no passo em que
// parou; ao lado, a que está esperando resposta e como funciona.
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { confirmar } from "@/components/dialogo";
import { gravar } from "@/components/gravar";
import { Mais } from "@/components/mais";
import { Etiqueta, Filtro, Filtros } from "@/components/pecas";
import { caminhoDaFase, destaqueDaLista, faseDaCotacao, filtrarCotacoes, PASSOS, respostasDaLista, SELO_FASE, type CotacaoLinha, type FiltroCotacoes } from "@/lib/cotacoes-tela";
import { excluirCotacao } from "./actions";
import { JanelaNova } from "./janela-nova";

export type ContagemOpcao = { id: string; nome: string; data: string; produtos: number };

const GRADE = "grid items-center gap-x-3.5 gap-y-1.5 grid-cols-[minmax(0,1fr)_auto] @[760px]:grid-cols-[minmax(0,1.5fr)_60px_158px_minmax(0,1.2fr)_140px]";
const FILTROS: [FiltroCotacoes, string][] = [["andamento", "Em andamento"], ["feitas", "Pedidos feitos"], ["todas", "Todas"]];
const VAZIO: Record<FiltroCotacoes, string> = {
  andamento: "Nenhuma cotação em andamento. Toque em Nova cotação para começar.",
  feitas: "Nenhuma cotação com pedidos ainda.",
  todas: "Nenhuma cotação ainda. Toque em Nova cotação para começar.",
};
const COMO = ["Escolha os itens, já sugeridos pela contagem", "Mande o link para os fornecedores", "Compare e escolha os preços", "Mande os pedidos"];

export function CotacoesClient({ cotacoes, contagens, padraoHoras, hoje, nova }: { cotacoes: CotacaoLinha[]; contagens: ContagemOpcao[]; padraoHoras: number | null; hoje: string; nova: string | null }) {
  const [filtro, setFiltro] = useState<FiltroCotacoes>("andamento");
  const [busca, setBusca] = useState("");
  const [janela, setJanela] = useState(!!nova);
  const lista = filtrarCotacoes(cotacoes, filtro, busca, hoje), destaque = destaqueDaLista(cotacoes, hoje);
  // Sem nada andando, as últimas feitas aparecem embaixo: é o que mais se procura.
  const ultimas = filtro === "andamento" && !busca.trim() ? filtrarCotacoes(cotacoes, "feitas", "", hoje).slice(0, 5) : [];

  return (
    <div className="pagina">
      <div className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-3">
        <h1 className="titulo-pagina mr-auto">Cotações</h1>
        <button type="button" onClick={() => setJanela(true)} className="btn-principal max-sm:w-full">Nova cotação</button>
      </div>
      <div className="mb-3.5 flex flex-wrap items-center gap-2">
        <Filtros rotulo="Quais cotações" rola className="max-w-full">
          {FILTROS.map(([v, nome]) => <Filtro key={v} ativo={filtro === v} contador={v === "todas" ? undefined : filtrarCotacoes(cotacoes, v, "", hoje).length} aoClicar={() => setFiltro(v)}>{nome}</Filtro>)}
        </Filtros>
        <input type="search" aria-label="Buscar cotação" placeholder="Buscar cotação" value={busca} onChange={(e) => setBusca(e.target.value)} className="campo min-w-0 max-sm:w-full sm:w-80" />
      </div>

      <div className="grid items-start gap-4 min-[1200px]:grid-cols-[minmax(0,1fr)_392px]">
        <div className="@container cartao min-w-0 p-2">
          {lista.length === 0 && <p className="p-8 text-center text-texto-suave">{busca.trim() ? `Nenhuma cotação com “${busca.trim()}”${filtro === "todas" ? "" : " neste filtro"}.` : VAZIO[filtro]}</p>}
          {lista.length + ultimas.length > 0 && <div aria-hidden className={`${GRADE} rotulo hidden px-3 pb-2 pt-2 @[760px]:grid`}><span>Cotação</span><span className="text-right">Itens</span><span>Onde está</span><span>Respostas</span><span /></div>}
          <ul>{lista.map((c) => <Linha key={c.id} c={c} hoje={hoje} />)}</ul>
          {ultimas.length > 0 && (
            <>
              <h2 className="flex flex-wrap items-center gap-x-3 rounded-controle bg-superficie-suave px-3 py-1.5 text-[14.5px] font-semibold text-texto">Pedidos feitos <button type="button" onClick={() => setFiltro("feitas")} className="btn-mini ml-auto">Ver todos</button></h2>
              <ul>{ultimas.map((c) => <Linha key={c.id} c={c} hoje={hoje} />)}</ul>
            </>
          )}
        </div>

        <div className="grid min-w-0 gap-4">
          {destaque && (
            <section aria-label={destaque.rotulo} className="cartao-foco p-5">
              <p className="text-[15px] font-semibold text-painel-foco-rotulo">{destaque.rotulo}</p>
              <p className="numero-grande mt-1 text-[32px]">{destaque.valor}</p>
              <p className="text-[15px] opacity-80">{destaque.frase}</p>
              <Link href={destaque.href} className="btn-foco mt-4 w-full">{destaque.botao}</Link>
            </section>
          )}
          <section aria-labelledby="titulo-como" className="cartao px-5 pb-5 pt-4">
            <h2 id="titulo-como" className="mb-3 font-numero text-lg font-bold text-texto">Como funciona</h2>
            <ol className="grid gap-2.5 text-[15px] text-texto">
              {COMO.map((t, i) => <li key={PASSOS[i][0]} className="flex items-center gap-2.5"><span className="grid size-7 shrink-0 place-items-center rounded-full bg-superficie-suave font-numero font-bold">{i + 1}</span>{t}</li>)}
            </ol>
          </section>
        </div>
      </div>
      {janela && <JanelaNova contagens={contagens} padraoHoras={padraoHoras} hoje={hoje} inicial={nova} onFechar={() => setJanela(false)} />}
    </div>
  );
}

function Linha({ c, hoje }: { c: CotacaoLinha; hoje: string }) {
  const router = useRouter();
  const fase = faseDaCotacao(c, hoje), selo = SELO_FASE[fase], r = respostasDaLista(c, hoje), andando = fase !== "feitos" && fase !== "parada", caminho = caminhoDaFase(c.id, fase);
  async function excluir() {
    if (!(await confirmar(`Excluir a ${c.nome}?`, { detalhe: "Ela some de vez, junto com as respostas dos fornecedores.", okTexto: "Excluir a cotação", perigo: true }))) return;
    const fd = new FormData();
    fd.set("id", c.id);
    if (await gravar(async () => { await excluirCotacao(fd); return { ok: true as const }; })) router.refresh();
  }
  return (
    <li className={`${GRADE} relative min-h-[60px] border-t border-borda px-3 py-2.5 first:border-t-0 hover:bg-superficie-suave`}>
      <span className="min-w-0">
        <Link href={caminho} className="block text-[15.5px] font-semibold text-texto [overflow-wrap:anywhere] after:absolute after:inset-0 after:rounded-controle after:content-['']">{c.nome}</Link>
        <span className="block text-[13.5px] text-texto-suave [overflow-wrap:anywhere]">{c.contagem ? `Pela ${c.contagem[0].toLowerCase()}${c.contagem.slice(1)}` : "Sem contagem"}</span>
      </span>
      <span className="text-right"><b className="font-numero text-base font-semibold text-texto">{c.itens}</b><span className="ml-1 text-[13.5px] text-texto-suave @[760px]:hidden">{c.itens === 1 ? "item" : "itens"}</span></span>
      <span className="@max-[760px]:col-start-1 @max-[760px]:row-start-2"><Etiqueta tom={selo.tom}>{selo.texto}</Etiqueta></span>
      <span className="text-[13.5px] text-texto-suave @max-[760px]:col-span-2 @max-[760px]:row-start-3">{r.conta && <b className="mr-1.5 font-numero text-[15px] text-texto @[760px]:mr-0 @[760px]:block">{r.conta}</b>}{r.detalhe}</span>
      <span className="relative flex justify-end gap-2 @max-[760px]:col-start-2 @max-[760px]:row-start-2">
        <Link href={caminho} aria-label={`Abrir a ${c.nome}`} className={`${andando ? "btn-grafite" : "btn-mini"} flex-1`}>Abrir</Link>
        <Mais sobre={c.nome} itens={[{ nome: "Excluir", icone: "lixeira", dica: "Some de vez, com as respostas.", perigo: true, fazer: () => void excluir() }]} />
      </span>
    </li>
  );
}
