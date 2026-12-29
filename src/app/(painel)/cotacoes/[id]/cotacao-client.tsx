"use client";

// Passo 1 da cotação: o que comprar e quanto. Já vem com a sugestão (o que falta
// para o estoque ideal) e salva sozinho enquanto a pessoa digita.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { avisar, confirmar } from "@/components/dialogo";
import { BotaoAcao } from "@/components/enviar";
import { gravar } from "@/components/gravar";
import { Mais, type ItemMais } from "@/components/mais";
import { Filtro, Filtros } from "@/components/pecas";
import { semAcento } from "@/lib/ajudante/acoes/financeiro-core";
import { idealSugerido, sugestaoCompra } from "@/lib/cotacao-sugestao";
import { numConsumo, type Etapas } from "@/lib/cotacoes-tela";
import { campoDinheiro, lerDinheiro } from "@/lib/dinheiro";
import { fecharCotacao, gerarPedidosExclusivos, reverterCotacao, salvarCotacaoItens, salvarIdeaisNaCotacao } from "../actions";
import { JanelaPrazo } from "../janela-prazo";
import { Cabecalho, type CotacaoTopo } from "./cabecalho";

export type LinhaProduto = {
  id: string;
  nome: string;
  unidade: string;
  categoria: string;
  contado: number;
  /** Item "precisa comprar?" da contagem: true/false; undefined = contado em número. */
  precisaComprar?: boolean;
  ideal: number;
  sugestao: number;
  fardo: number; // unidades por fardo (0 = por unidade)
  /** Consumo médio por semana (últimas 8 semanas); null = sem contagens suficientes. */
  consumoSemana: number | null;
  qtd: number;
};

type FiltroItens = "todos" | "cotar" | "baixo";
const GRADE = "grid items-center gap-x-3.5 gap-y-1.5 grid-cols-[minmax(0,1fr)_92px_92px] @[820px]:grid-cols-[minmax(0,1.5fr)_92px_116px_104px_108px_112px]";
const SEMANAS = [1, 1.5, 2] as const, CHAVE_SEMANAS = "cotacao-ideal-semanas";
const num = (n: number) => n.toLocaleString("pt-BR", { maximumFractionDigits: 3 });
const texto = (n: number) => (n ? campoDinheiro(Math.round(n * 1000) / 1000) : "");
const sem = (n: number) => `${num(n)} semana${n > 1 ? "s" : ""}`;
/** O que está escrito no campo: vazio = 0; o que não é número = null (não grava). */
const ler = (t: string) => { if (!t.trim()) return 0; const n = lerDinheiro(t); return n !== null && n >= 0 ? n : null; };

export function CotacaoClient({ cotacao, etapas, temContagem, primeiraVez, padraoHoras, linhas }: {
  cotacao: CotacaoTopo;
  etapas: Etapas;
  temContagem: boolean;
  /** Ainda não tem nada gravado: as quantidades na tela são só a sugestão. */
  primeiraVez: boolean;
  padraoHoras: number | null;
  linhas: LinhaProduto[];
}) {
  const router = useRouter(), { fechada } = cotacao;
  const [qtds, setQtds] = useState<Record<string, string>>(() => Object.fromEntries(linhas.map((l) => [l.id, texto(l.qtd)])));
  const [ideais, setIdeais] = useState<Record<string, number>>(() => Object.fromEntries(linhas.map((l) => [l.id, l.ideal])));
  const [semanas, setSemanas] = useState<number>(1.5);
  useEffect(() => {
    const v = Number(localStorage.getItem(CHAVE_SEMANAS));
    if ((SEMANAS as readonly number[]).includes(v)) setSemanas(v); // eslint-disable-line react-hooks/set-state-in-effect
  }, []);
  const [busca, setBusca] = useState("");
  const [categoria, setCategoria] = useState("");
  // O filtro guarda quem estava nele na hora do toque: a linha não some enquanto se digita nela.
  const [filtro, setFiltro] = useState<{ qual: FiltroItens; ids: Set<string> | null }>({ qual: "todos", ids: null });
  const [prazo, setPrazo] = useState(false);

  const idealDe = (l: LinhaProduto) => ideais[l.id] ?? l.ideal;
  const sugestaoDe = (l: LinhaProduto, ideal = idealDe(l)) => sugestaoCompra({ ideal, contado: l.contado, fardo: l.fardo, precisaComprar: l.precisaComprar });
  const sugeridoDe = (l: LinhaProduto) => idealSugerido({ ideal: idealDe(l), consumoSemana: l.consumoSemana, semanas, fardo: l.fardo });
  const qtdDe = (l: LinhaProduto) => ler(qtds[l.id] ?? "");
  const cotados = linhas.filter((l) => (qtdDe(l) ?? 0) > 0), baixos = linhas.filter((l) => sugeridoDe(l) != null);
  const categorias = useMemo(() => [...new Set(linhas.map((l) => l.categoria))].sort((a, b) => a.localeCompare(b, "pt-BR")), [linhas]);
  const escolher = (qual: FiltroItens) => setFiltro({ qual, ids: qual === "todos" ? null : new Set((qual === "cotar" ? cotados : baixos).map((l) => l.id)) });
  const q = semAcento(busca), visiveis = linhas.filter((l) => (!categoria || l.categoria === categoria) && (!q || semAcento(l.nome).includes(q)) && (!filtro.ids || filtro.ids.has(l.id)));

  // ---------- Salvar sozinho ----------
  // Uma gravação de cada vez, na ordem. O primeiro salvamento da visita guarda a
  // cópia do "Desfazer". `pendente` começa ligado quando a tela só tem a sugestão.
  const [estado, setEstado] = useState<"" | "salvando" | "salvo" | "erro">("");
  const pendente = useRef(primeiraVez && !fechada && linhas.some((l) => l.qtd > 0));
  const digitou = useRef(false), copiaFeita = useRef(false), timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const fila = useRef<Promise<boolean>>(Promise.resolve(true)), agora = useRef(qtds);
  const salvarJa = useCallback((novaCopia = false): Promise<boolean> => {
    if (timer.current) { clearTimeout(timer.current); timer.current = null; }
    if (!pendente.current) return fila.current;
    pendente.current = false;
    const itens = Object.entries(agora.current).map(([produto_id, t]) => ({ produto_id, qtd: ler(t) })).filter((i): i is { produto_id: string; qtd: number } => i.qtd !== null);
    fila.current = fila.current.then(async () => {
      setEstado("salvando");
      try {
        const r = await salvarCotacaoItens(cotacao.id, itens, copiaFeita.current && !novaCopia);
        if (!r.ok) throw new Error(r.erro);
        copiaFeita.current = true;
        setEstado("salvo");
        return true;
      } catch {
        pendente.current = true;
        setEstado("erro");
        return false;
      }
    });
    return fila.current;
  }, [cotacao.id]);
  const trocar = useCallback((novas: Record<string, string>, espera = 1500) => {
    agora.current = { ...agora.current, ...novas };
    setQtds(agora.current);
    pendente.current = true;
    digitou.current = true;
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void salvarJa(), espera);
  }, [salvarJa]);
  // Saiu da tela antes do segundo e meio: grava o que faltava.
  useEffect(() => () => { if (timer.current) void salvarJa(); }, [salvarJa]);

  async function irPara(href: string) {
    if (!fechada && !(await salvarJa())) return avisar("Não deu para salvar as quantidades.", "Confira a internet e tente de novo.");
    router.push(href);
  }

  async function usarSugestao() {
    const novas = Object.fromEntries(linhas.map((l) => [l.id, texto(sugestaoDe(l))]));
    const mudam = linhas.filter((l) => (qtdDe(l) ?? -1) > 0 && qtdDe(l) !== sugestaoDe(l)).length;
    if (mudam && !(await confirmar("Preencher com a sugestão?", { detalhe: `${mudam === 1 ? "Uma quantidade digitada vai mudar" : `${mudam} quantidades digitadas vão mudar`} para a sugestão. Em Mais, Desfazer volta como estava.`, okTexto: "Preencher" }))) return;
    await salvarJa();
    agora.current = novas;
    setQtds(novas);
    pendente.current = true;
    digitou.current = true;
    await salvarJa(true);
  }

  // Ideal mudado: grava no produto e, se o "A cotar" ainda era a sugestão antiga
  // (não foi mexido à mão), troca pela sugestão nova.
  async function mudarIdeais(mudancas: { l: LinhaProduto; ideal: number }[]) {
    const ok = await gravar(async () => { const r = await salvarIdeaisNaCotacao(mudancas.map((m) => ({ produtoId: m.l.id, ideal: m.ideal }))); return r.ok ? r : { ok: false as const, mensagem: r.mensagem ?? "Não deu para gravar o estoque ideal." }; });
    if (!ok) return false;
    const novas: Record<string, string> = {};
    if (!fechada) for (const { l, ideal } of mudancas) if (qtdDe(l) === sugestaoDe(l) && sugestaoDe(l, ideal) !== sugestaoDe(l)) novas[l.id] = texto(sugestaoDe(l, ideal));
    setIdeais((m) => ({ ...m, ...Object.fromEntries(mudancas.map(({ l, ideal }) => [l.id, ideal])) }));
    if (Object.keys(novas).length) trocar(novas);
    return true;
  }
  async function aumentarBaixos() {
    const lista = baixos.map((l) => ({ l, ideal: sugeridoDe(l)! })), n = lista.length;
    if (!n || !(await confirmar(`Aumentar o estoque ideal de ${n} produto${n === 1 ? "" : "s"}?`, { detalhe: `Vai para o que se gasta em ${sem(semanas)}. Muda o cadastro ${n === 1 ? "do produto" : "dos produtos"} e refaz a quantidade a cotar que ainda era a sugestão.`, okTexto: "Aumentar" }))) return;
    await mudarIdeais(lista);
  }

  async function pedidosDeUmSo() {
    if (!(await salvarJa())) return avisar("Não deu para salvar as quantidades.", "Confira a internet e tente de novo.");
    const r = await gerarPedidosExclusivos(cotacao.id).catch(() => null);
    if (!r) return avisar("Não deu para gerar os pedidos.", "Confira a internet e tente de novo.");
    // "travada": os pedidos desta cotação já foram gerados uma vez.
    if (!r.ok && "erro" in r) return avisar("Não deu para gerar os pedidos.", r.erro);
    if (!r.ok) return avisar("Os pedidos desta cotação já foram gerados.", "Para refazer, exclua os pedidos no passo Pedidos e reabra a cotação.");
    const falta = r.semFornecedor.length ? ` Sem fornecedor ativo (ligue um em Produtos): ${r.semFornecedor.join(", ")}.` : "";
    router.refresh();
    if (!r.gerados) return avisar("Nenhum item de um fornecedor só.", `Aqui entram os produtos com quantidade a cotar que só um fornecedor vende.${falta}`);
    if (await confirmar(r.gerados === 1 ? "Um pedido pronto para mandar." : `${r.gerados} pedidos prontos para mandar.`, { detalhe: `São os itens que só um fornecedor vende.${falta}`, okTexto: "Ver os pedidos" })) router.push(`/cotacoes/${cotacao.id}/pedidos`);
  }

  async function desfazer() {
    if (!(await confirmar("Desfazer as últimas mudanças?", { detalhe: digitou.current ? "As quantidades voltam como estavam quando você abriu esta tela." : "As quantidades voltam como estavam antes do último salvamento.", okTexto: "Desfazer" }))) return;
    await salvarJa();
    const r = await reverterCotacao(cotacao.id).catch(() => null);
    if (r?.ok) window.location.reload();
    else if (r && "vazio" in r) await avisar("Não tem nada para desfazer.");
    else await avisar("Não deu para desfazer.", r?.erro ?? "Confira a internet e tente de novo.");
  }
  async function fechar() {
    if (!(await confirmar("Fechar a cotação?", { detalhe: "O link dos fornecedores para de aceitar preço. Dá para reabrir depois.", okTexto: "Fechar a cotação" }))) return;
    await salvarJa();
    const fd = new FormData();
    fd.set("id", cotacao.id);
    if (await gravar(() => fecharCotacao(fd))) router.refresh();
  }

  const mais: ItemMais[] = [
    ...(fechada ? [] : [
      { nome: "Desfazer", icone: "desfazer" as const, dica: "Volta as quantidades como estavam.", fazer: () => void desfazer() },
      { nome: "Pedidos de um fornecedor só", icone: "rapido" as const, dica: "Faz já o pedido do que só um vende.", fazer: () => void pedidosDeUmSo() },
    ]),
    { nome: "Quanto o ideal deve durar", icone: "ampulheta", dica: `Agora: ${sem(semanas)}.`, fazer: () => escolher("baixo") },
    { nome: fechada ? "Reabrir a cotação" : "Mudar o prazo", icone: "relogio", dica: fechada ? "Os fornecedores voltam a poder responder." : "Até quando os fornecedores respondem.", fazer: () => setPrazo(true) },
    ...(fechada ? [] : [{ nome: "Fechar a cotação", icone: "cadeado" as const, dica: "O link para de aceitar preço.", fazer: () => void fechar() }]),
  ];
  const grupos = categorias.map((c) => [c, visiveis.filter((l) => l.categoria === c)] as const).filter(([, l]) => l.length);

  return (
    <div className="pagina">
      {/* Os passos são links: antes de sair, grava o que ainda não foi. */}
      <div onClickCapture={(e) => {
        const href = (e.target as HTMLElement).closest("a")?.getAttribute("href");
        if (!href || !pendente.current || fechada || e.ctrlKey || e.metaKey || e.shiftKey) return;
        e.preventDefault();
        void irPara(href);
      }}>
        <Cabecalho cotacao={cotacao} passo={0} etapas={{ ...etapas, itens: cotados.length }}>
          <Mais itens={mais} className="max-sm:order-last" />
          {!fechada && <BotaoAcao aoClicar={usarSugestao} className="btn-secundario max-sm:flex-1">Preencher com a sugestão</BotaoAcao>}
          <BotaoAcao aoClicar={() => irPara(`/cotacoes/${cotacao.id}/fornecedores`)} className="btn-principal max-sm:order-first max-sm:w-full">Escolher fornecedores</BotaoAcao>
        </Cabecalho>
      </div>
      {fechada && (
        <p className="mb-3.5 flex flex-wrap items-center gap-3 rounded-controle bg-superficie-suave px-4 py-3 text-[15px] text-texto"><span className="mr-auto">Esta cotação está fechada: as quantidades não mudam mais.</span><button type="button" onClick={() => setPrazo(true)} className="btn-mini">Reabrir</button></p>
      )}

      <div className="mb-3.5 flex flex-wrap items-center gap-2">
        <Filtros rotulo="Quais produtos" rola className="max-w-full">
          <Filtro ativo={filtro.qual === "todos"} contador={linhas.length} aoClicar={() => escolher("todos")}>Todos</Filtro>
          <Filtro ativo={filtro.qual === "cotar"} contador={cotados.length} aoClicar={() => escolher("cotar")}>A cotar</Filtro>
          <Filtro ativo={filtro.qual === "baixo"} contador={baixos.length} aoClicar={() => escolher("baixo")}>Ideal baixo</Filtro>
        </Filtros>
        <input type="search" aria-label="Buscar produto" placeholder="Buscar produto" value={busca} onChange={(e) => setBusca(e.target.value)} className="campo min-w-0 max-sm:w-full sm:w-64" />
        <select aria-label="Categoria" value={categoria} onChange={(e) => setCategoria(e.target.value)} className="campo min-w-0 max-sm:w-full">
          <option value="">Todas as categorias</option>
          {categorias.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
      </div>
      {filtro.qual === "baixo" && (
        <div className="cartao mb-3.5 flex flex-wrap items-center gap-2 px-4 py-3 text-[15px] text-texto">
          <span>O estoque ideal deve durar</span>
          {SEMANAS.map((n) => <Filtro key={n} ativo={semanas === n} aoClicar={() => { setSemanas(n); localStorage.setItem(CHAVE_SEMANAS, String(n)); setFiltro({ qual: "baixo", ids: new Set(linhas.filter((l) => idealSugerido({ ideal: idealDe(l), consumoSemana: l.consumoSemana, semanas: n, fardo: l.fardo }) != null).map((l) => l.id)) }); }}>{sem(n)}</Filtro>)}
          {baixos.length > 0 && <BotaoAcao aoClicar={aumentarBaixos} className="btn-secundario ml-auto">{baixos.length === 1 ? "Aumentar o ideal baixo" : `Aumentar os ${baixos.length} ideais baixos`}</BotaoAcao>}
        </div>
      )}

      <div className="@container cartao overflow-hidden">
        {grupos.length === 0 ? (
          <p className="p-8 text-center text-texto-suave">{linhas.length === 0 ? "Nenhum produto ativo no cadastro. Cadastre em Produtos." : filtro.qual === "baixo" && !q && !categoria ? `Todo estoque ideal dá para ${sem(semanas)}.` : filtro.qual === "cotar" && !q && !categoria ? "Nada a cotar ainda. Digite as quantidades ou use Preencher com a sugestão." : "Nenhum produto com esse filtro."}</p>
        ) : (
          <>
            <div aria-hidden className={`${GRADE} rotulo hidden px-5 pb-2.5 pt-4 @[820px]:grid`}><span>Produto</span><span className="text-right">Contado</span><span className="text-right">Gasta por semana</span><span className="text-right">Ideal</span><span className="text-right">Sugestão</span><span className="text-right">A cotar</span></div>
            {grupos.map(([cat, itens]) => (
              <section key={cat} aria-label={cat}>
                <h2 className="bg-superficie-suave px-5 py-2.5 text-[14.5px] font-semibold text-texto">{cat} <span className="ml-1.5 font-normal text-texto-suave">{itens.length === 1 ? "1 produto" : `${itens.length} produtos`}</span></h2>
                <ul>
                  {itens.map((l) => (
                    <Linha key={l.id} l={l} temContagem={temContagem} fechada={fechada} ideal={idealDe(l)} sugestao={sugestaoDe(l)} sugerido={sugeridoDe(l)} qtd={qtds[l.id] ?? ""} ruim={qtdDe(l) === null}
                      aoDigitar={(t) => trocar({ [l.id]: t })} aoMudarIdeal={(n) => mudarIdeais([{ l, ideal: n }])} />
                  ))}
                </ul>
              </section>
            ))}
          </>
        )}
      </div>
      {!fechada && (
        <p role="status" className={`mt-3 px-1 text-sm ${estado === "erro" ? "font-semibold text-urgente-texto" : "text-texto-suave"}`}>
          {estado === "erro" ? <>Não salvou. Confira a internet. <button type="button" onClick={() => void salvarJa()} className="btn-mini ml-2">Tentar de novo</button></> : estado === "salvando" ? "Salvando…" : estado === "salvo" ? "Salvo." : "Salva sozinho enquanto você digita."}
        </p>
      )}
      {prazo && <JanelaPrazo cotacao={cotacao} padraoHoras={padraoHoras} onFechar={() => setPrazo(false)} />}
    </div>
  );
}

function Linha({ l, temContagem, fechada, ideal, sugestao, sugerido, qtd, ruim, aoDigitar, aoMudarIdeal }: {
  l: LinhaProduto; temContagem: boolean; fechada: boolean; ideal: number; sugestao: number; sugerido: number | null; qtd: string; ruim: boolean;
  aoDigitar: (t: string) => void; aoMudarIdeal: (n: number) => Promise<boolean>;
}) {
  const gasta = l.consumoSemana != null && l.consumoSemana >= 0.05 ? l.consumoSemana : null;
  const contado = !temContagem ? null : l.precisaComprar === true ? "precisa" : l.precisaComprar === false ? "tem" : num(l.contado);
  const emNumero = contado !== null && l.precisaComprar === undefined;
  const dura = gasta && emNumero ? (l.contado > 0 ? `dá ${numConsumo(l.contado / gasta)} sem.` : "acabou") : null;
  const fardos = l.fardo > 1 && sugestao > 0 ? `${num(sugestao / l.fardo)} fardo${sugestao / l.fardo === 1 ? "" : "s"} de ${l.fardo}` : null;
  const resumo = [contado && (emNumero ? `Tem ${contado} ${l.unidade}` : contado === "tem" ? "Tem" : "Precisa"), gasta && `gasta ${numConsumo(gasta)} por semana`, sugestao > 0 && `sugestão ${num(sugestao)}`].filter(Boolean).join(", ");
  return (
    <li className={`${GRADE} min-h-[60px] border-t border-borda px-5 py-2 max-sm:px-3.5`}>
      <span className="min-w-0 @max-[820px]:col-span-3">
        <span className="block text-[15.5px] font-semibold text-texto [overflow-wrap:anywhere]">{l.nome}</span>
        {sugerido != null && (
          <span className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1">
            <span className="text-[13.5px] font-semibold text-urgente-texto">{ideal > 0 && gasta ? `O ideal só dura ${numConsumo(ideal / gasta)} semana${ideal / gasta >= 1.95 ? "s" : ""}` : "Sem estoque ideal"}</span>
            <BotaoAcao aoClicar={async () => { await aoMudarIdeal(sugerido); }} className="btn-mini">{ideal > 0 ? "Subir" : "Pôr"} para {num(sugerido)}</BotaoAcao>
          </span>
        )}
      </span>
      <span className="text-[13.5px] text-texto-suave @[820px]:hidden">{resumo || l.unidade}{dura && dura === "acabou" && <b className="block text-urgente-texto">Acabou</b>}</span>
      <Valor v={contado ?? "–"} s={emNumero ? l.unidade : ""} cor={contado === "precisa" ? "text-urgente-texto" : contado === "tem" ? "text-ok-texto" : ""} />
      <Valor v={gasta ? numConsumo(gasta) : "–"} s={gasta ? dura ?? l.unidade : ""} corS={dura === "acabou" ? "font-semibold text-urgente-texto" : ""} />
      <CampoIdeal key={ideal} valor={ideal} rotulo={`Estoque ideal de ${l.nome}`} aoSalvar={aoMudarIdeal} />
      <Valor v={sugestao > 0 ? num(sugestao) : "–"} s={fardos ?? (sugestao > 0 ? l.unidade : "")} />
      <label className="block"><span className="mb-0.5 block text-right text-[12.5px] text-texto-suave @[820px]:hidden">A cotar</span>
        <input value={qtd} onChange={(e) => aoDigitar(e.target.value)} onFocus={(e) => e.target.select()} inputMode="decimal" disabled={fechada} aria-label={`Quantidade a cotar de ${l.nome}`} aria-invalid={ruim || undefined}
          className={`campo w-full text-right font-numero font-semibold disabled:opacity-60 ${ruim ? "!border-urgente-texto" : ""} ${qtd.trim() ? "!bg-destaque" : ""}`} />
      </label>
      {ruim && <span role="alert" className="col-span-full text-right text-[13.5px] font-semibold text-urgente-texto">Digite só o número. Assim não salva.</span>}
    </li>
  );
}

const Valor = ({ v, s, cor = "", corS = "" }: { v: string; s: string; cor?: string; corS?: string }) => (
  <span className="hidden text-right @[820px]:block"><b className={`block font-numero text-base font-semibold ${cor || "text-texto"}`}>{v}</b>{s && <span className={`block text-[13.5px] ${corS || "text-texto-suave"}`}>{s}</span>}</span>
);

/** Estoque ideal do produto: grava no cadastro ao sair do campo ou no Enter. */
function CampoIdeal({ valor, rotulo, aoSalvar }: { valor: number; rotulo: string; aoSalvar: (n: number) => Promise<boolean> }) {
  const [t, setT] = useState(texto(valor)), [espera, setEspera] = useState(false);
  async function sair() {
    const n = ler(t);
    if (n === null || n === valor) return setT(texto(valor));
    setEspera(true);
    if (!(await aoSalvar(n))) setT(texto(valor));
    setEspera(false);
  }
  return (
    <label className="block"><span className="mb-0.5 block text-right text-[12.5px] text-texto-suave @[820px]:hidden">Ideal</span>
      <input value={t} readOnly={espera} onChange={(e) => setT(e.target.value)} onBlur={() => void sair()} onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }} onFocus={(e) => e.target.select()} inputMode="decimal" placeholder="–" aria-label={rotulo} title="Muda o cadastro do produto" className="campo w-full text-right font-numero font-semibold" />
    </label>
  );
}
