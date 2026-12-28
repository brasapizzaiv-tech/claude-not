"use client";

// Notas de entrada (dez/2026): o que falta lançar primeiro, a SEFAZ e as notas
// que vieram sem os itens do lado.
import { useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { avisar } from "@/components/dialogo";
import { BotaoAcao } from "@/components/enviar";
import { Icone } from "@/components/icone";
import { QuadroJanela } from "@/components/janela";
import { Mais } from "@/components/mais";
import { Etiqueta, Filtro, Filtros } from "@/components/pecas";
import { moedaBR } from "@/lib/format";
import { DIAS_NA_LISTA, diaCurto, filtrarNotas, nomeDaNota, resumoParaLancar, vencimentoDaNota, type FiltroNotas, type NotaLinha, type SituacaoSefaz } from "@/lib/notas-tela";
import { importarNota } from "./actions";
import { ItensQueFaltam, perguntarPedido } from "./itens-que-faltam";
import { LerCupom } from "./ler-cupom";
import { buscarNotasSefaz, manifestarVarias } from "./sefaz-actions";

const GRADE = "grid items-center gap-x-3.5 gap-y-1 grid-cols-[minmax(0,1fr)_auto] @[760px]:grid-cols-[minmax(0,1.5fr)_158px_116px_112px_108px]";
const VAZIO: Record<FiltroNotas, string> = {
  lancar: "Nenhuma nota esperando. Toque em Buscar na SEFAZ ou importe o XML.",
  lancadas: "Nenhuma nota lançada neste período.",
  canceladas: "Nenhuma nota cancelada neste período.",
  todas: "Nenhuma nota neste período. Toque em Buscar na SEFAZ ou importe o XML.",
};

type Importada = { nome: string; ok: boolean; texto: string };

export function NotasClient({ notas, hoje, antigas, velhasSemLancar, buscaInicial, fornecedor, sefaz }: {
  notas: NotaLinha[];
  hoje: string;
  antigas: boolean;
  velhasSemLancar: number;
  buscaInicial: string;
  fornecedor: { id: string; nome: string } | null;
  sefaz: SituacaoSefaz;
}) {
  const router = useRouter();
  const [filtro, setFiltro] = useState<FiltroNotas>(fornecedor || buscaInicial ? "todas" : "lancar");
  const [busca, setBusca] = useState(buscaInicial);
  const [cupom, setCupom] = useState(false);
  const [importadas, setImportadas] = useState<Importada[] | null>(null);
  const [lendo, setLendo] = useState(false);
  const arquivo = useRef<HTMLInputElement>(null);

  const lista = filtrarNotas(notas, filtro, busca);
  const resumo = resumoParaLancar(notas, hoje);
  const semItens = notas.filter((n) => n.semItens);
  const FILTROS: [FiltroNotas, string][] = [["lancar", "Para lançar"], ["lancadas", "Lançadas"], ["canceladas", "Canceladas"], ["todas", "Todas"]];

  async function buscar() {
    const r = await buscarNotasSefaz().catch(() => null);
    if (!r) return avisar("Não deu para buscar.", "Confira a internet e tente de novo.");
    if (r.erro) return avisar("A SEFAZ não respondeu com notas.", r.erro);
    const cheias = r.importadas ?? 0, resumos = r.resumos ?? 0;
    router.refresh();
    return avisar(cheias + resumos === 0 ? "Nenhuma nota nova na SEFAZ." : `Chegaram ${cheias + resumos} ${cheias + resumos === 1 ? "nota" : "notas"}.`, resumos > 0 ? `${resumos} ${resumos === 1 ? "veio só com o valor. Peça os itens dela" : "vieram só com o valor. Peça os itens delas"} no quadro ao lado da lista.` : undefined);
  }

  async function importar(files: FileList | null) {
    if (!files?.length) return;
    setLendo(true);
    const feitas: Importada[] = [];
    for (const f of Array.from(files)) {
      const r = await f.text().then(importarNota).catch(() => null);
      feitas.push({
        nome: f.name,
        // Nota que já estava no sistema e só ganhou o arquivo XML (0365): deu certo.
        ok: !!r?.ok || /ficou guardado/.test(r?.erro ?? ""),
        texto: r?.ok ? (r.fornecedorCasado ? "Entrou, com o fornecedor reconhecido." : "Entrou. O fornecedor ainda não está no cadastro: escolha ao abrir a nota.") : (r?.erro ?? "Não entrou. Confira a internet e tente de novo."),
      });
    }
    setLendo(false);
    setImportadas(feitas);
    router.refresh();
  }

  async function pedirItens(ids: string[]) {
    if (!(await perguntarPedido(ids.length))) return;
    const r = await manifestarVarias(ids).catch(() => null);
    router.refresh();
    if (!r) return avisar("A resposta não chegou.", "Parte dos pedidos pode ter ido. Confira na lista as que ficaram “Itens a caminho” e peça as outras de novo.");
    if (r.manifestadas === 0) return avisar("A SEFAZ não aceitou o pedido.", r.erro || "Tente de novo daqui a pouco.");
    return avisar(r.manifestadas === 1 ? "Itens pedidos." : `Itens pedidos de ${r.manifestadas} notas.`, `${r.importadas ? `${r.importadas} já ${r.importadas === 1 ? "veio" : "vieram"} com os itens. ` : ""}A SEFAZ libera aos poucos: o resto entra sozinho.${r.erros ? ` ${r.erros} ${r.erros === 1 ? "não foi aceita" : "não foram aceitas"}: ${r.erro}` : ""}`);
  }

  return (
    <div className="pagina">
      <div className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-3">
        <h1 className="titulo-pagina mr-auto">Notas de entrada</h1>
        <div className="flex flex-wrap gap-2 max-sm:w-full">
          <Mais className="order-last sm:hidden" itens={[
            { nome: "Ler cupom", icone: "cupom", dica: "QR code do cupom de mercado", fazer: () => setCupom(true) },
            { nome: "Importar XML", icone: "enviar", dica: "O arquivo que o fornecedor mandou", fazer: () => arquivo.current?.click() },
          ]} />
          <button type="button" onClick={() => setCupom(true)} className="btn-secundario max-sm:hidden">Ler cupom</button>
          <button type="button" onClick={() => arquivo.current?.click()} disabled={lendo} aria-busy={lendo || undefined} className="btn-secundario max-sm:hidden">{lendo ? "Importando…" : "Importar XML"}</button>
          <BotaoAcao aoClicar={buscar} className="btn-principal max-sm:flex-1">Buscar na SEFAZ</BotaoAcao>
          <input ref={arquivo} type="file" aria-label="Arquivos XML das notas" tabIndex={-1} accept=".xml,text/xml,application/xml" multiple className="sr-only" disabled={lendo} onChange={(e) => { void importar(e.target.files); e.target.value = ""; }} />
        </div>
      </div>

      {fornecedor && (
        <p className="mb-3 flex flex-wrap items-center gap-3 text-[15px] text-texto">Só as notas de <b>{fornecedor.nome}</b> <Link href="/notas" className="btn-mini">Ver de todos</Link></p>
      )}
      <div className="mb-3.5 flex flex-wrap items-center gap-2">
        <Filtros rotulo="Quais notas" rola className="max-w-full">
          {FILTROS.map(([v, nome]) => <Filtro key={v} ativo={filtro === v} contador={v === "todas" ? undefined : filtrarNotas(notas, v, "").length} aoClicar={() => setFiltro(v)}>{nome}</Filtro>)}
        </Filtros>
        <input type="search" aria-label="Buscar por fornecedor ou número da nota" placeholder="Fornecedor ou número" value={busca} onChange={(e) => setBusca(e.target.value)} className="campo min-w-0 max-sm:w-full sm:w-80" />
      </div>

      <div className="grid items-start gap-4 min-[1200px]:grid-cols-[minmax(0,1fr)_392px]">
        <div className="@container cartao min-w-0 p-2">
          {lista.length === 0 ? (
            <p className="p-8 text-center text-texto-suave">{busca.trim() ? `Nenhuma nota com “${busca.trim()}” ${filtro === "todas" ? "" : "neste filtro "}${antigas || fornecedor ? "" : `nos últimos ${DIAS_NA_LISTA} dias`}.` : VAZIO[filtro]}</p>
          ) : (
            <>
              <div aria-hidden className={`${GRADE} rotulo hidden px-3 pb-2 pt-2 @[760px]:grid`}><span>Nota</span><span>Vencimento</span><span>Pedido</span><span className="text-right">Valor</span><span /></div>
              <ul>{lista.map((n) => <Linha key={n.id} n={n} hoje={hoje} aoPedir={() => pedirItens([n.id])} />)}</ul>
            </>
          )}
          {!fornecedor && (
            <div className="flex flex-wrap items-center gap-3 border-t border-borda px-3 pb-2 pt-3 text-sm text-texto-suave">
              <span>{antigas ? "Mostrando todas as notas." : `Mostrando as dos últimos ${DIAS_NA_LISTA} dias.`}</span>
              {antigas ? <Link href="/notas" className="btn-mini">Só as recentes</Link>
                : <Link href={`/notas?antigas=1${busca.trim() ? `&q=${encodeURIComponent(busca.trim())}` : ""}`} className="btn-mini">{busca.trim() ? "Procurar em todas" : velhasSemLancar > 0 ? `Ver as antigas sem lançar (${velhasSemLancar.toLocaleString("pt-BR")})` : "Ver as mais antigas"}</Link>}
            </div>
          )}
        </div>

        <div className="grid min-w-0 gap-4">
          <section aria-label="Para lançar" className="cartao-foco p-5">
            <p className="text-[15px] font-semibold text-painel-foco-rotulo">Para lançar</p>
            <p className="numero-grande mt-1 text-[32px]">{moedaBR(resumo.total)}</p>
            <p className="text-[15px] opacity-80">{resumo.texto}</p>
          </section>
          <section aria-labelledby="titulo-sefaz" className="cartao">
            <div className="flex items-center justify-between gap-3 px-5 pb-3 pt-4"><h2 id="titulo-sefaz" className="font-numero text-lg font-bold text-texto">SEFAZ</h2><Etiqueta tom={sefaz.tom}>{sefaz.nome}</Etiqueta></div>
            <dl className="border-t border-borda px-5 py-3 text-[15px]">
              {([["Última busca", sefaz.ultima], ["Próxima liberada", sefaz.proxima], ...(sefaz.certificado ? [["Certificado", sefaz.certificado]] : [])] as [string, string][]).map(([a, b]) => (
                <div key={a} className="flex justify-between gap-4 py-1"><dt className="text-texto-suave">{a}</dt><dd className={`text-right font-semibold ${a === "Certificado" && sefaz.certificadoUrgente ? "text-urgente-texto" : "text-texto"}`}>{b}</dd></div>
              ))}
              <p className="pt-1.5 text-[13.5px] text-texto-suave">O sistema também busca sozinho.</p>
            </dl>
          </section>
          {semItens.some((n) => n.itensPedidos || (n.modelo ?? "55") === "55") && <ItensQueFaltam notas={semItens} hoje={hoje} aoPedir={pedirItens} />}
        </div>
      </div>

      {cupom && <LerCupom onFechar={() => setCupom(false)} />}
      {importadas && (
        <QuadroJanela titulo={importadas.length === 1 ? "Nota importada" : `${importadas.length} arquivos lidos`} onFechar={() => setImportadas(null)} fundoFecha rodape={<button type="button" onClick={() => setImportadas(null)} className="btn-principal">Pronto</button>}>
          <ul>
            {importadas.map((m, i) => (
              <li key={i} className="flex items-start gap-3 border-t border-borda py-3 first:border-t-0">
                <Icone nome={m.ok ? "certo" : "errado"} tamanho={20} className={`mt-0.5 shrink-0 ${m.ok ? "text-ok-texto" : "text-urgente-texto"}`} titulo={m.ok ? "Deu certo" : "Não entrou"} />
                <span className="min-w-0 text-[15px] text-texto [overflow-wrap:anywhere]"><b className="block font-semibold">{m.nome}</b>{m.texto}</span>
              </li>
            ))}
          </ul>
        </QuadroJanela>
      )}
    </div>
  );
}

function Linha({ n, hoje, aoPedir }: { n: NotaLinha; hoje: string; aoPedir: () => Promise<unknown> }) {
  const v = vencimentoDaNota(n, hoje), nome = n.fornecedor ?? "Sem fornecedor", espera = n.situacao === "pendente";
  const pede = espera && n.semItens && !n.itensPedidos && (n.modelo ?? "55") === "55";
  return (
    <li className={`${GRADE} relative min-h-[60px] border-t border-borda px-3 py-2.5 first:border-t-0 hover:bg-superficie-suave`}>
      <span className="col-start-1 row-start-1 min-w-0 @[760px]:col-start-auto @[760px]:row-start-auto">
        {/* O nome vale pela linha toda; o botão da direita fica por cima. */}
        <Link href={`/notas/${n.id}`} className="block text-[15.5px] font-semibold text-texto [overflow-wrap:anywhere] after:absolute after:inset-0 after:rounded-controle after:content-['']">{nome}</Link>
        <span className="block text-[13.5px] text-texto-suave">{nomeDaNota(n, hoje)}</span>
      </span>
      <span className="col-start-1 row-start-2 text-[14.5px] @[760px]:col-start-auto @[760px]:row-start-auto">
        <span className={v.urgente ? "font-semibold text-urgente-texto" : "text-texto"}>{v.texto}</span>
        {n.lancadaEm && <span className="block text-[13.5px] text-texto-suave">Lançada em {diaCurto(n.lancadaEm, hoje)}</span>}
      </span>
      <span className="col-start-1 row-start-3 text-sm text-texto-suave @[760px]:col-start-auto @[760px]:row-start-auto">
        {n.situacao === "cancelada" ? <Etiqueta tom="neutra">Cancelada</Etiqueta> : n.itensPedidos ? <Etiqueta tom="info">Itens a caminho</Etiqueta> : n.semItens ? <Etiqueta>Sem itens</Etiqueta> : n.ligada ? <Etiqueta tom="ok">Ligado</Etiqueta> : n.servico ? "Serviço" : "Sem pedido"}
      </span>
      <span className="col-start-2 row-start-1 text-right font-numero text-base font-semibold text-texto @[760px]:col-start-auto @[760px]:row-start-auto">{moedaBR(n.valor)}</span>
      <span className="relative col-start-2 row-span-2 row-start-2 @[760px]:col-start-auto @[760px]:row-span-1 @[760px]:row-start-auto">
        {pede ? <BotaoAcao aoClicar={aoPedir} aria-label={`Pedir os itens da nota de ${nome}`} className="btn-mini w-full">Pedir itens</BotaoAcao>
          : <Link href={`/notas/${n.id}`} aria-label={`${espera ? "Lançar" : "Abrir"} a nota ${n.numero ?? ""} de ${nome}`} className={`${espera ? "btn-grafite" : "btn-mini"} w-full`}>{espera ? "Lançar" : "Abrir"}</Link>}
      </span>
    </li>
  );
}
