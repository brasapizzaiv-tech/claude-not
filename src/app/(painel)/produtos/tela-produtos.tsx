"use client";

// Produtos (Etapa 8, dez/2026): lista à esquerda, cadastro no painel ao lado. O que
// se faz com vários fica na barra de baixo, só quando há algo marcado.
import { useCallback, useMemo, useRef, useState } from "react";
import { Chave } from "@/components/chave";
import { avisar, confirmar } from "@/components/dialogo";
import { BotaoAcao } from "@/components/enviar";
import { Icone } from "@/components/icone";
import { useSairSemSalvar } from "@/components/usar-sair-sem-salvar";
import type { Categoria, Produto } from "@/lib/types";
import { campoQuantidade, filtrarProdutos, fornecedoresPorProduto, lerQuantidade, rotuloFornecedores, type SituacaoProdutos } from "@/lib/produtos-tela";
import { ativarProduto, marcarContagemSimNao, marcarExclusivo, marcarExclusivosEmLote, salvarIdealFardo, vincularProdutosAoFornecedor, vincularSemFornecedorNaFeira } from "./actions";
import { JanelaContagem, JanelaFornecedores, JanelaLigarVarios, JanelaMesclar } from "./janelas";
import { PainelProduto } from "./painel-produto";

export type Fornecedor = { id: string; nome: string; ativo: boolean };
type Aviso = { texto: string; erro?: boolean };

const SEM_INTERNET = { ok: false as const, mensagem: "Confira a internet e tente de novo." };
const preco = (v: number | null) => (v == null ? "—" : Number(v).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
const plural = (n: number) => `${n} produto${n === 1 ? "" : "s"}`;

/** Ideal ou fardo direto na linha: grava ao sair do campo ou no Enter. */
function CampoNaLinha({ p, campo, rotulo, aoErrar }: { p: Produto; campo: "estoque_ideal" | "fardo"; rotulo: string; aoErrar: (m: string | null) => void }) {
  const gravado = Number(p[campo]) || 0;
  const [visto, setVisto] = useState(gravado);
  const [txt, setTxt] = useState(campoQuantidade(gravado));
  const [estado, setEstado] = useState<"" | "salvando" | "ok" | "erro">("");
  // Mudou por outro caminho (painel, outra pessoa): acompanha.
  if (gravado !== visto) { setVisto(gravado); setTxt(campoQuantidade(gravado)); }

  async function salvar() {
    const lido = lerQuantidade(txt, campo === "fardo" ? "un" : p.unidade);
    if (!lido.ok) { setEstado("erro"); aoErrar(`${rotulo} de ${p.nome} não mudou. ${lido.mensagem}`); return; }
    if (lido.valor === gravado) { setTxt(campoQuantidade(gravado)); if (estado === "erro") { setEstado(""); aoErrar(null); } return; }
    setEstado("salvando");
    const r = await salvarIdealFardo(p.id, campo, lido.valor).catch(() => SEM_INTERNET);
    if (!r.ok) { setEstado("erro"); aoErrar(`${rotulo} de ${p.nome} não mudou. ${r.mensagem}`); return; }
    aoErrar(null);
    setTxt(campoQuantidade(lido.valor));
    setEstado("ok");
    setTimeout(() => setEstado((e) => (e === "ok" ? "" : e)), 1500);
  }
  return (
    <span className="relative block">
      <input value={txt} onChange={(e) => setTxt(e.target.value)} onBlur={salvar} onFocus={(e) => e.target.select()}
        onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); if (e.key === "Escape") setTxt(campoQuantidade(gravado)); }}
        inputMode="decimal" placeholder="—" aria-label={`${rotulo} de ${p.nome}`} aria-invalid={estado === "erro" || undefined}
        className={`campo w-full text-center font-numero text-base font-bold ${estado === "erro" ? "!border-urgente-texto" : estado === "ok" ? "!border-ok-texto" : ""}`} />
      <span role="status" className="absolute -right-1 -top-1.5">
        {estado === "ok" && <span className="flex size-5 items-center justify-center rounded-full bg-ok-fundo text-xs font-bold text-ok-texto" aria-label="Salvo">✓</span>}
        {estado === "salvando" && <Icone nome="esperando" tamanho={14} className="animate-spin text-texto-suave" titulo="Salvando" />}
      </span>
    </span>
  );
}

export function TelaProdutos({ ativos, desativados, categorias, fornecedores, vinculos, categoriaInicial }: {
  ativos: Produto[];
  desativados: Produto[];
  categorias: Categoria[];
  fornecedores: Fornecedor[];
  vinculos: { produto_id: string; fornecedor_id: string }[];
  categoriaInicial: string;
}) {
  const [situacao, setSituacao] = useState<SituacaoProdutos>("ativos");
  const [busca, setBusca] = useState("");
  const [categoria, setCategoria] = useState(categoriaInicial);
  const [marcados, setMarcados] = useState<Set<string>>(new Set());
  const [painel, setPainel] = useState<"novo" | string | null>(null);
  const [fornDe, setFornDe] = useState<{ id: string; forcar: boolean } | null>(null);
  const [janela, setJanela] = useState<"ligar" | "contagem" | "mesclar" | null>(null);
  const [aviso, setAviso] = useState<Aviso | null>(null);
  const [sujo, setSujo] = useState(false);
  const sujoAgora = useRef(false);
  const aoSujar = useCallback((s: boolean) => { sujoAgora.current = s; setSujo(s); }, []);

  const ligados = useMemo(() => fornecedoresPorProduto(vinculos, fornecedores), [vinculos, fornecedores]);
  const semFornecedor = useMemo(() => ativos.filter((p) => rotuloFornecedores(ligados.get(p.id)).falta), [ativos, ligados]);
  const semNenhum = semFornecedor.filter((p) => !ligados.has(p.id)).length;
  const daVez = situacao === "ativos" ? ativos : situacao === "desativados" ? desativados : semFornecedor;
  const filtrados = useMemo(() => filtrarProdutos(daVez, busca, categoria), [daVez, busca, categoria]);
  const filtrando = busca.trim() !== "" || categoria !== "";
  // Marcado que saiu da lista (desativado, mesclado) não conta mais.
  const escolhidos = useMemo(() => ativos.filter((p) => marcados.has(p.id)), [ativos, marcados]);
  const ids = escolhidos.map((p) => p.id);
  const todosMarcados = filtrados.length > 0 && filtrados.every((p) => marcados.has(p.id));

  const noPainel = painel && painel !== "novo" ? ativos.find((p) => p.id === painel) : undefined;
  useSairSemSalvar(sujo, noPainel?.nome ?? "produto novo");

  const limpar = () => { setBusca(""); setCategoria(""); };
  const errou = useCallback((m: string | null) => setAviso((a) => (m ? { texto: m, erro: true } : a?.erro ? null : a)), []);

  async function abrir(qual: "novo" | string) {
    if (qual === painel) return;
    if (painel && sujoAgora.current && !(await confirmar("Trocar de produto sem salvar?", { detalhe: `O que você mudou em ${noPainel?.nome ?? "produto novo"} se perde.`, okTexto: "Trocar sem salvar" }))) return;
    setAviso(null);
    setPainel(qual);
  }
  function marcar(id: string) {
    setAviso(null);
    setMarcados((s) => { const n = new Set(s); if (!n.delete(id)) n.add(id); return n; });
  }
  async function desativar(p: Produto) {
    if (!(await confirmar(`Desativar ${p.nome}?`, { detalhe: `Ele sai da contagem, das cotações e desta lista. Para voltar, use o filtro "Desativados".${sujoAgora.current ? " O que você mudou aqui e não salvou se perde." : ""}`, okTexto: "Desativar" }))) return;
    const r = await ativarProduto(p.id, false).catch(() => SEM_INTERNET);
    if (!r.ok) { void avisar("Não desativei.", r.mensagem); return; }
    setPainel(null);
    setAviso({ texto: `${p.nome} foi desativado.` });
  }
  async function ativarDeNovo(p: Produto) {
    const r = await ativarProduto(p.id, true).catch(() => SEM_INTERNET);
    setAviso(r.ok ? { texto: `${p.nome} voltou para a lista.` } : { texto: `Não ativei ${p.nome}. ${r.mensagem}`, erro: true });
  }
  async function exclusivo(p: Produto, novo: boolean) {
    const r = await marcarExclusivo(p.id, novo);
    // Tem dois ou mais: a pessoa escolhe quem fica.
    if (!r.ok && "precisaEscolher" in r) { setFornDe({ id: p.id, forcar: true }); return; }
    return r;
  }
  async function exclusivosMarcados() {
    const r = await marcarExclusivosEmLote(ids).catch(() => SEM_INTERNET);
    if (!r.ok) { setAviso({ texto: r.mensagem, erro: true }); return; }
    setMarcados(new Set());
    setAviso({ texto: `${plural(r.marcados.length)} exclusivo${r.marcados.length === 1 ? "" : "s"}.${r.pulados ? ` ${r.pulados} com 2 ou mais fornecedores ficou de fora: escolha um por um quem fica.` : ""}` });
  }
  async function feira() {
    if (!(await confirmar(`Ligar ${plural(semNenhum)} à Hortifrúti / Feira?`, { detalhe: "Vão os que não têm fornecedor nenhum. Os ligados só a fornecedor desativado ficam para você escolher.", okTexto: "Ligar à Feira" }))) return;
    const r = await vincularSemFornecedorNaFeira().catch(() => SEM_INTERNET);
    setAviso(r.ok ? { texto: `${plural(r.total)} ligado${r.total === 1 ? "" : "s"} à Hortifrúti / Feira.` } : { texto: r.mensagem, erro: true });
  }

  const FILTROS: [SituacaoProdutos, string, number][] = [["ativos", "Ativos", ativos.length], ["sem-fornecedor", "Sem fornecedor", semFornecedor.length], ["desativados", "Desativados", desativados.length]];
  const produtoDaJanela = fornDe && ativos.find((p) => p.id === fornDe.id);
  const naLista = situacao !== "desativados";

  return (
    <div className="pagina produtos-tela">
      <div className="mb-[18px] flex flex-wrap items-center gap-x-4 gap-y-3">
        <h1 className="titulo-pagina mr-auto">Produtos</h1>
        <button type="button" onClick={() => abrir("novo")} aria-expanded={painel === "novo"} className="btn-principal">+ Novo produto</button>
      </div>

      <div className="flex gap-4">
        <div className="@container flex min-w-0 flex-1 flex-col gap-3.5">
          <div className="flex flex-wrap items-center gap-2">
            <input type="search" aria-label="Buscar por nome ou marca" placeholder="Nome ou marca" value={busca} onChange={(e) => setBusca(e.target.value)} className="campo min-w-0 flex-1 basis-56" style={{ height: 48 }} />
            <select aria-label="Categoria" value={categoria} onChange={(e) => setCategoria(e.target.value)} className="campo min-w-0 max-sm:w-full sm:w-52" style={{ height: 48 }}>
              <option value="">Todas as categorias</option>
              {categorias.map((c) => <option key={c.id} value={c.nome}>{c.nome}</option>)}
            </select>
            <div role="group" aria-label="Situação" className="flex flex-wrap gap-2">
              {FILTROS.map(([v, rotulo, n]) => (
                <button key={v} type="button" aria-pressed={situacao === v} onClick={() => { setSituacao(v); setMarcados(new Set()); setAviso(null); }} className="filtro">
                  {rotulo} <span className={`filtro-contador ${v === "sem-fornecedor" && n > 0 ? "filtro-contador-urgente" : ""}`}>{n}</span>
                </button>
              ))}
            </div>
          </div>

          {filtrando && filtrados.length > 0 && (
            <p className="flex items-center gap-3 text-sm text-texto-suave"><span aria-live="polite">{filtrados.length} de {daVez.length}</span><button type="button" onClick={limpar} className="btn-mini">Limpar</button></p>
          )}
          {situacao === "sem-fornecedor" && semFornecedor.length > 0 && (
            <div className="flex flex-wrap items-center gap-3 rounded-controle bg-aviso-fundo px-4 py-2.5 text-sm text-aviso-texto">
              <p className="min-w-0 flex-1 basis-60">Estes não vão para ninguém na cotação. Toque em “sem fornecedor” ou “só desativado” para escolher quem vende.</p>
              {semNenhum > 0 && <BotaoAcao aoClicar={feira} className="btn-mini">Ligar {semNenhum} à Feira</BotaoAcao>}
            </div>
          )}

          {filtrados.length === 0 ? (
            <div className="cartao p-10 text-center text-texto-suave">
              {filtrando
                ? <><p>Nenhum produto encontrado{busca.trim() ? <> para <b className="text-texto">{busca.trim()}</b></> : null}.</p><button type="button" onClick={limpar} className="btn-mini mt-3">Limpar</button></>
                : <p>{situacao === "ativos" ? "Nenhum produto ainda. Toque em “+ Novo produto” para começar." : situacao === "desativados" ? "Nenhum produto desativado." : "Todos os produtos têm fornecedor."}</p>}
            </div>
          ) : !naLista ? (
            <ul className="cartao px-3 py-2 sm:px-5">
              {filtrados.map((p) => (
                <li key={p.id} className="flex min-h-[66px] items-center gap-3 border-t border-borda py-2 first:border-t-0">
                  <div className="min-w-0 flex-1"><p className="text-[15.5px] font-semibold text-texto [overflow-wrap:anywhere]">{p.nome}</p><p className="text-[13.5px] text-texto-suave">{p.categorias?.nome ?? "Sem categoria"} · {p.unidade}</p></div>
                  <BotaoAcao aoClicar={() => ativarDeNovo(p)} aria-label={`Ativar de novo ${p.nome}`} className="btn-mini shrink-0">Ativar de novo</BotaoAcao>
                </li>
              ))}
            </ul>
          ) : (
            <div className="cartao px-3 py-2">
              <div className="flex min-h-11 items-center gap-3.5 px-1 text-[13.5px] font-semibold text-texto-suave">
                <label className="flex min-h-11 flex-1 cursor-pointer items-center gap-3.5"><span className="flex w-9 shrink-0 justify-center"><input type="checkbox" checked={todosMarcados} onChange={() => { setAviso(null); setMarcados(todosMarcados ? new Set() : new Set(filtrados.map((p) => p.id))); }} aria-label={`Marcar todos os ${filtrados.length} da lista`} className="size-6 accent-primaria" /></span>Produto</label>
                <span className="hidden w-[88px] text-center @[640px]:block">Ideal</span>
                <span className="hidden w-[88px] text-center @[980px]:block">Fardo</span>
                <span className="hidden w-[136px] @[640px]:block">Compra de</span>
                <span className="hidden w-[100px] @[980px]:block">Exclusivo</span>
                <span className="hidden w-[84px] text-right @[720px]:block">Último preço</span>
                <span className="hidden w-[76px] @[640px]:block" />
              </div>
              <ul>
                {filtrados.map((p) => {
                  const forn = rotuloFornecedores(ligados.get(p.id));
                  return (
                    <li key={p.id} aria-current={painel === p.id || undefined}
                      className={`flex min-h-[68px] flex-wrap items-end gap-x-3.5 gap-y-1.5 border-t border-borda px-1 py-2 @[640px]:flex-nowrap @[640px]:items-center ${painel === p.id || marcados.has(p.id) ? "rounded-controle bg-destaque" : ""}`}>
                      <label className="flex min-h-11 min-w-0 flex-1 basis-full cursor-pointer items-center gap-3.5 @[640px]:basis-0">
                        <span className="flex w-9 shrink-0 justify-center"><input type="checkbox" checked={marcados.has(p.id)} onChange={() => marcar(p.id)} aria-label={`Marcar ${p.nome}`} className="size-6 accent-primaria" /></span>
                        <span className="min-w-0 flex-1">
                          <span className="block text-[15.5px] font-semibold text-texto [overflow-wrap:anywhere]">{p.nome}</span>
                          <span className="block text-[13.5px] text-texto-suave">{p.categorias?.nome ?? "Sem categoria"} · {p.unidade}{p.marca ? ` · ${p.marca}` : ""}{p.contagem_sim_nao ? " · só pergunta se precisa" : ""}</span>
                        </span>
                        <span className="shrink-0 text-right font-numero text-base font-bold text-texto @[720px]:hidden">{preco(p.preco_referencia)}</span>
                      </label>
                      <span className="ml-[50px] w-[88px] shrink-0 @[640px]:ml-0"><span aria-hidden className="mb-1 block text-center text-[13px] text-texto-suave @[640px]:hidden">Ideal</span><CampoNaLinha p={p} campo="estoque_ideal" rotulo="Ideal" aoErrar={errou} /></span>
                      <span className="hidden w-[88px] shrink-0 @[980px]:block"><CampoNaLinha p={p} campo="fardo" rotulo="Fardo" aoErrar={errou} /></span>
                      <button type="button" onClick={() => setFornDe({ id: p.id, forcar: false })} aria-label={`Fornecedores de ${p.nome}: ${forn.texto}`} className={`btn-mini min-w-0 flex-1 whitespace-nowrap px-2 @[640px]:w-[136px] @[640px]:flex-none ${forn.falta ? "btn-perigo" : ""}`}>{forn.texto}</button>
                      <span className="hidden w-[100px] shrink-0 @[980px]:block" title="Só um fornecedor: vai direto no pedido dele"><Chave ligado={p.exclusivo} rotulo={p.exclusivo ? "Sim" : "Não"} pergunta aoMudar={(v) => exclusivo(p, v)} /></span>
                      <span className="hidden w-[84px] shrink-0 text-right font-numero text-base font-bold text-texto @[720px]:block">{preco(p.preco_referencia)}</span>
                      <button type="button" onClick={() => abrir(p.id)} aria-label={`Editar ${p.nome}`} className="btn-mini w-[76px] shrink-0">Editar</button>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}

          {(aviso || escolhidos.length > 0) && (
            <div className="barra-de-baixo flex flex-col gap-2">
              {aviso && (
                <div role={aviso.erro ? "alert" : "status"} className="flex items-center gap-3 rounded-controle bg-painel-cartao px-4 py-2 text-[15px] font-semibold text-texto shadow-foco-cartao">
                  <Icone nome={aviso.erro ? "alerta" : "certo"} tamanho={20} className={`shrink-0 ${aviso.erro ? "text-urgente-texto" : "text-ok-texto"}`} />
                  <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{aviso.texto}</span>
                  <button type="button" aria-label="Fechar o aviso" onClick={() => setAviso(null)} className="btn-icone">✕</button>
                </div>
              )}
              {escolhidos.length > 0 && (
                <div role="group" aria-label="Produtos marcados" className="cartao-foco flex flex-wrap items-center gap-2 px-4 py-3">
                  <p className="mr-auto text-[15px] font-semibold max-md:w-[calc(100%-100px)]">{escolhidos.length} marcado{escolhidos.length === 1 ? "" : "s"}</p>
                  <button type="button" onClick={() => setMarcados(new Set())} className="btn-foco md:order-last">Limpar</button>
                  {escolhidos.length === 2 && <button type="button" onClick={() => setJanela("mesclar")} className="btn-foco max-md:flex-1">Mesclar os 2</button>}
                  <button type="button" onClick={() => setJanela("contagem")} className="btn-foco max-md:flex-1">Como contar</button>
                  <BotaoAcao aoClicar={exclusivosMarcados} title="Os que têm um fornecedor só" className="btn-foco whitespace-nowrap max-md:flex-1 max-md:px-2">Tornar exclusivos</BotaoAcao>
                  <button type="button" onClick={() => setJanela("ligar")} className="btn-principal max-md:w-full">Ligar a um fornecedor</button>
                </div>
              )}
            </div>
          )}
        </div>

        {(painel === "novo" || noPainel) && (
          <PainelProduto key={painel} produto={noPainel} categorias={categorias} ligados={noPainel && ligados.get(noPainel.id)} aoSujar={aoSujar}
            aoFechar={() => setPainel(null)} aoDesativar={desativar} aoVerFornecedores={(p) => setFornDe({ id: p.id, forcar: false })}
            aoSalvar={(id, nome, recado) => {
              if (recado) void avisar(recado);
              // Novo: abre o que acabou de nascer, para conferir os fornecedores.
              if (painel === "novo") { setPainel(id); setAviso({ texto: `${nome} foi cadastrado. Confira os fornecedores dele.` }); }
            }} />
        )}
      </div>

      {produtoDaJanela && (
        <JanelaFornecedores key={produtoDaJanela.id} produto={produtoDaJanela} fornecedores={fornecedores} ligados={ligados.get(produtoDaJanela.id)} forcarExclusivo={fornDe.forcar}
          onFechar={() => setFornDe(null)} aoSalvar={(texto) => { setFornDe(null); setAviso({ texto }); }} />
      )}
      {janela === "ligar" && (
        <JanelaLigarVarios quantos={ids.length} fornecedores={fornecedores} onFechar={() => setJanela(null)} aoLigar={async (f) => {
          const r = await vincularProdutosAoFornecedor(ids, f.id).catch(() => SEM_INTERNET);
          if (!r.ok) return r.mensagem;
          setJanela(null);
          setMarcados(new Set());
          setAviso({ texto: `${plural(r.total)} ligado${r.total === 1 ? "" : "s"} a ${f.nome}.${r.pulados ? ` ${r.pulados} exclusivo${r.pulados === 1 ? "" : "s"} de outro não mudou.` : ""}` });
          return null;
        }} />
      )}
      {janela === "contagem" && (
        <JanelaContagem quantos={ids.length} onFechar={() => setJanela(null)} aoEscolher={async (simNao) => {
          const r = await marcarContagemSimNao(ids, simNao).catch(() => SEM_INTERNET);
          if (!r.ok) return r.mensagem;
          setJanela(null);
          setMarcados(new Set());
          setAviso({ texto: `${plural(r.total)}: a contagem ${simNao ? "só pergunta se precisa comprar" : "pede a quantidade"}.` });
          return null;
        }} />
      )}
      {janela === "mesclar" && escolhidos.length === 2 && (
        <JanelaMesclar a={escolhidos[0]} b={escolhidos[1]} ligados={ligados} onFechar={() => setJanela(null)} aoMesclar={(texto, saiu) => {
          setJanela(null);
          setMarcados(new Set());
          if (painel === saiu) setPainel(null);
          setAviso({ texto });
        }} />
      )}
    </div>
  );
}
