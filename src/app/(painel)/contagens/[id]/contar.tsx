"use client";

// A contagem aberta (dez/2026): começa pelo que falta e salva sozinha enquanto
// a pessoa digita. Só o que ela mexeu aqui é gravado; o que a equipe conta pelo
// link no mesmo momento não é tocado (EST-01) e aparece na tela a cada gravação.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { confirmar } from "@/components/dialogo";
import { BotaoAcao } from "@/components/enviar";
import { gravar } from "@/components/gravar";
import { Icone } from "@/components/icone";
import { QuadroJanela } from "@/components/janela";
import { Mais, type ItemMais } from "@/components/mais";
import { Filtro, Filtros } from "@/components/pecas";
import { semAcento } from "@/lib/ajudante/acoes/financeiro-core";
import { lerParcelas, somaParcelas } from "@/lib/contagem-parcelas";
import { mapaReferencia, suspeito, type Referencia } from "@/lib/contagem-referencia";
import { basePosSalvar, lerContado, mudancasDaContagem, ondeEsta, temMudanca, type LinhaSalva, type Resposta } from "@/lib/contagens-tela";
import { excluirContagem, finalizarContagem, reabrirContagem, salvarContagemItens } from "../actions";
import { GRADE_CONTAR, LinhaContar } from "./linha";

export type ProdutoContado = { id: string; nome: string; unidade: string; categoria: string; simNao: boolean };
export type ItemSalvo = { produto_id: string; qtd_estoque: number; parcelas: unknown; precisa_comprar: boolean | null };
type Qual = "faltam" | "conferir" | "todos";

const escrito = (n: number) => String(Math.round(n * 1000) / 1000).replace(".", ",");

export function ContarClient({ contagem, produtos: todos, itens, referencia, abreCotacoes, pedirFinalizar }: { contagem: { id: string; nome: string; finalizada: boolean }; produtos: ProdutoContado[]; itens: ItemSalvo[]; referencia: Referencia[]; abreCotacoes: boolean; pedirFinalizar: boolean }) {
  const router = useRouter(), { finalizada } = contagem;
  const refs = useMemo(() => mapaReferencia(referencia), [referencia]);
  // O que está gravado, como o servidor mandou por último.
  const gravado = useMemo(() => new Map<string, LinhaSalva>(itens.map((i) => [i.produto_id, { qtd: Number(i.qtd_estoque) || 0, parcelas: lerParcelas(i.parcelas), precisa: i.precisa_comprar }])), [itens]);
  // O que foi mexido AQUI. O resto da tela segue o que está gravado.
  const [minhas, setMinhas] = useState<Record<string, Resposta>>({});
  // Finalizada mostra o que foi contado: produto criado depois não aparece como zero.
  const produtos = useMemo(() => (finalizada ? todos.filter((p) => gravado.has(p.id)) : todos), [finalizada, todos, gravado]);
  const [certos, setCertos] = useState<Set<string>>(new Set());
  const respostaDe = useCallback((id: string): Resposta | undefined => {
    if (minhas[id]) return minhas[id];
    const g = gravado.get(id);
    return g && { texto: escrito(g.qtd), precisa: g.precisa };
  }, [minhas, gravado]);
  const contado = useCallback((p: ProdutoContado) => { const r = respostaDe(p.id); return !!r && (p.simNao ? typeof r.precisa === "boolean" || (!minhas[p.id] && gravado.has(p.id)) : lerContado(r.texto, p.unidade) !== null); }, [respostaDe, minhas, gravado]);
  const duvidoso = useCallback((p: ProdutoContado) => !p.simNao && suspeito(lerContado(respostaDe(p.id)?.texto ?? "", p.unidade) ?? 0, refs.get(p.id)), [respostaDe, refs]);

  const faltam = produtos.filter((p) => !contado(p)), conferir = finalizada ? [] : produtos.filter((p) => duvidoso(p) && !certos.has(p.id));
  // O filtro guarda quem estava nele na hora do toque: a linha não some ao digitar.
  const [filtro, setFiltro] = useState<{ qual: Qual; ids: Set<string> | null }>(() => { const n = produtos.filter((p) => !gravado.has(p.id)); return !finalizada && n.length ? { qual: "faltam", ids: new Set(n.map((p) => p.id)) } : { qual: "todos", ids: null }; });
  const escolher = (qual: Qual) => setFiltro({ qual, ids: qual === "todos" ? null : new Set((qual === "faltam" ? faltam : conferir).map((p) => p.id)) });
  const [busca, setBusca] = useState(""), [categoria, setCategoria] = useState("");
  const q = semAcento(busca);
  const grupos = useMemo(() => {
    const m = new Map<string, ProdutoContado[]>();
    for (const p of produtos) m.set(p.categoria, [...(m.get(p.categoria) ?? []), p]);
    return [...m].sort((a, b) => a[0].localeCompare(b[0], "pt-BR"));
  }, [produtos]);
  const passa = (p: ProdutoContado) => (!q || semAcento(p.nome).includes(q)) && (!filtro.ids || filtro.ids.has(p.id));
  const visiveis = grupos.filter(([c]) => !categoria || c === categoria).map(([c, ps]) => ({ categoria: c, faltam: ps.filter((p) => !contado(p)).length, total: ps.length, mostra: ps.filter(passa) })).filter((g) => g.mostra.length);

  // ---------- Salvar sozinho ----------
  const [estado, setEstado] = useState<"" | "salvando" | "salvo">(""), [erro, setErro] = useState<string | null>(null);
  const agora = useRef(minhas), base = useRef(new Map<string, LinhaSalva>()), ultimo = useRef(gravado);
  useEffect(() => { ultimo.current = gravado; }, [gravado]);
  const pendente = useRef(false), timer = useRef<ReturnType<typeof setTimeout> | null>(null), fila = useRef<Promise<boolean>>(Promise.resolve(true));

  const mandar = useCallback((zerarFaltantes: boolean): Promise<boolean> => {
    if (timer.current) { clearTimeout(timer.current); timer.current = null; }
    if (!pendente.current && !zerarFaltantes) return fila.current;
    pendente.current = false;
    // Uma gravação de cada vez, na ordem. A conta do que mudou é feita na vez dela.
    fila.current = fila.current.then(async () => {
      const mexidos = produtos.filter((p) => agora.current[p.id]), m = mudancasDaContagem(mexidos, agora.current, base.current);
      if (zerarFaltantes) m.zerarSeFaltar = produtos.filter((p) => {
        const r = agora.current[p.id];
        return r ? (p.simNao ? typeof r.precisa !== "boolean" : lerContado(r.texto, p.unidade) === null) : !ultimo.current.has(p.id);
      }).map((p) => p.id);
      if (!temMudanca(m)) return true;
      setEstado("salvando");
      const r = await salvarContagemItens(contagem.id, m).catch(() => null);
      if (r?.ok) { base.current = basePosSalvar(base.current, m); setEstado("salvo"); setErro(null); return true; }
      pendente.current = true;
      setEstado("");
      setErro(r?.mensagem ?? "Não deu para salvar. Confira a internet e tente de novo.");
      return false;
    });
    return fila.current;
  }, [contagem.id, produtos]);

  const mexer = useCallback((id: string, r: Partial<Resposta>, espera = 1200) => {
    // Primeira vez que se mexe neste item: guarda como ele estava gravado.
    if (!agora.current[id]) { const g = ultimo.current.get(id); if (g) base.current.set(id, g); else base.current.delete(id); }
    const g = base.current.get(id);
    agora.current = { ...agora.current, [id]: { ...(agora.current[id] ?? { texto: g ? escrito(g.qtd) : "", precisa: g?.precisa ?? null }), ...r } };
    setMinhas(agora.current);
    setCertos((s) => { if (!s.has(id)) return s; const n = new Set(s); n.delete(id); return n; });
    pendente.current = true;
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void mandar(false), espera);
  }, [mandar]);
  const confirmarCerto = useCallback((id: string) => setCertos((s) => new Set(s).add(id)), []);

  // Saiu da tela ou guardou o celular antes da gravação: grava o que faltava.
  useEffect(() => {
    const guardou = () => { if (document.visibilityState === "hidden") void mandar(false); };
    const fechando = (e: BeforeUnloadEvent) => { if (pendente.current) e.preventDefault(); };
    document.addEventListener("visibilitychange", guardou);
    window.addEventListener("beforeunload", fechando);
    return () => { document.removeEventListener("visibilitychange", guardou); window.removeEventListener("beforeunload", fechando); };
  }, [mandar]);
  useEffect(() => () => { if (timer.current) void mandar(false); }, [mandar]);

  // ---------- Botões ----------
  const [finalizando, setFinalizando] = useState(pedirFinalizar);
  async function finalizar() {
    if (!(await mandar(true))) return setFinalizando(false);
    if (await gravar(() => finalizarContagem(contagem.id))) { setFinalizando(false); setFiltro({ qual: "todos", ids: null }); router.replace(`/contagens/${contagem.id}`); router.refresh(); }
  }
  async function dividir() { if (await mandar(false)) router.push(`/contagens/${contagem.id}/atribuir`); }
  async function reabrir() { if (await gravar(() => reabrirContagem(contagem.id))) router.refresh(); }
  async function excluir() {
    if (!(await confirmar(`Excluir a contagem “${contagem.nome}”?`, { detalhe: "Ela some de vez, com os itens contados e os links enviados.", perigo: true, okTexto: "Excluir a contagem" }))) return;
    if (timer.current) { clearTimeout(timer.current); timer.current = null; }
    pendente.current = false;
    if (await gravar(() => excluirContagem(contagem.id))) router.push("/contagens");
  }
  const mais: ItemMais[] = finalizada ? [{ nome: "Reabrir", icone: "desfazer", dica: "Para corrigir um número.", fazer: () => void reabrir() }] : [{ nome: "Excluir a contagem", icone: "lixeira", dica: "Some de vez.", perigo: true, fazer: () => void excluir() }];

  return (
    <div className="pagina">
      <Link href="/contagens" className="btn-mini mb-3"><Icone nome="voltar" tamanho={16} /> Contagens</Link>
      <div className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-3">
        <div className="mr-auto min-w-0">
          <h1 className="titulo-pagina [overflow-wrap:anywhere]">{contagem.nome}</h1>
          <p role="status" className="mt-0.5 text-[15px] text-texto-suave">
            {finalizada ? `Finalizada, com ${gravado.size} ${gravado.size === 1 ? "produto" : "produtos"}.` : <>{faltam.length ? `${faltam.length === 1 ? "Falta 1" : `Faltam ${faltam.length}`} de ${produtos.length} produtos.` : "Tudo contado."} {estado === "salvando" ? "Salvando…" : estado === "salvo" ? "Salvo." : "Salva sozinho enquanto você digita."}</>}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 max-sm:w-full">
          <Mais itens={mais} className="max-sm:order-last" />
          {finalizada ? abreCotacoes && <Link href={`/cotacoes?nova=${contagem.id}`} className="btn-principal max-sm:flex-1">Fazer cotação</Link> : (
            <>
              <BotaoAcao aoClicar={dividir} className="btn-secundario max-sm:flex-1">Dividir entre a equipe</BotaoAcao>
              <button type="button" onClick={() => { void mandar(false); setFinalizando(true); }} className="btn-principal max-sm:order-first max-sm:w-full">Finalizar</button>
            </>
          )}
        </div>
      </div>
      {erro && <div role="alert" className="mb-3.5 flex flex-wrap items-center gap-3 rounded-controle bg-urgente-fundo px-4 py-2.5 text-[15px] text-urgente-texto"><span className="min-w-0 flex-1">{erro}</span><BotaoAcao aoClicar={async () => { await mandar(false); }} className="btn-mini">Tentar de novo</BotaoAcao></div>}
      <div className="mb-3.5 flex flex-wrap items-center gap-2">
        {!finalizada && (
          <Filtros rotulo="Quais produtos" rola className="max-w-full">
            <Filtro ativo={filtro.qual === "faltam"} contador={faltam.length} aoClicar={() => escolher("faltam")}>Faltam</Filtro>
            {(conferir.length > 0 || filtro.qual === "conferir") && <Filtro ativo={filtro.qual === "conferir"} contador={conferir.length} urgente aoClicar={() => escolher("conferir")}>Conferir</Filtro>}
            <Filtro ativo={filtro.qual === "todos"} contador={produtos.length} aoClicar={() => escolher("todos")}>Todos</Filtro>
          </Filtros>
        )}
        <label className="relative min-w-[200px] max-w-[330px] flex-1 max-sm:max-w-none max-sm:basis-full"><span className="sr-only">Buscar produto</span><Icone nome="buscar" tamanho={18} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-texto-suave" /><input type="search" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar produto" className="campo w-full pl-10" /></label>
        {grupos.length > 1 && <select value={categoria} onChange={(e) => setCategoria(e.target.value)} aria-label="Categoria" className="campo max-sm:w-full"><option value="">Todas as categorias</option>{grupos.map(([c]) => <option key={c} value={c}>{c}</option>)}</select>}
      </div>
      <div className="@container cartao overflow-hidden py-2">
        <div aria-hidden className={`${GRADE_CONTAR} rotulo hidden px-5 pb-2 pt-2 @[760px]:grid`}><span>Produto</span><span className="text-right">Última contagem</span><span className="text-right">Gasta por semana</span><span className="text-right">{finalizada ? "Contado" : "Tem agora"}</span></div>
        {visiveis.length === 0 && <p className="p-8 text-center text-texto-suave">{!produtos.length ? "Nenhum produto nesta contagem. Veja quem conta o quê em Dividir entre a equipe." : filtro.qual === "faltam" && !busca && !categoria ? "Tudo contado. Toque em Finalizar." : filtro.qual === "conferir" && !busca && !categoria ? "Nada para conferir." : "Nenhum produto com essa busca."}</p>}
        {visiveis.map((g) => (
          <section key={g.categoria} aria-label={g.categoria}>
            <h2 className="border-t border-borda bg-superficie-suave px-5 py-2.5 text-[14.5px] font-bold text-texto">{g.categoria} {!finalizada && <span className="ml-1 text-[13.5px] font-normal text-texto-suave">{g.faltam ? `${g.faltam === 1 ? "falta 1" : `faltam ${g.faltam}`} de ${g.total}` : "tudo contado"}</span>}</h2>
            <ul>
              {g.mostra.map((p) => {
                const r = respostaDe(p.id), g2 = gravado.get(p.id), v = lerContado(r?.texto ?? "", p.unidade);
                const onde = g2?.parcelas.length && v !== null && Math.abs(somaParcelas(g2.parcelas) - v) < 0.0005 ? ondeEsta(g2.parcelas) : "";
                return <LinhaContar key={p.id} p={p} texto={r?.texto ?? ""} precisa={r?.precisa ?? null} contado={contado(p)} duvidoso={!finalizada && duvidoso(p)} certo={certos.has(p.id)} onde={onde} referencia={refs.get(p.id)} fixo={finalizada} mexer={mexer} certoSim={confirmarCerto} />;
              })}
            </ul>
          </section>
        ))}
      </div>

      {finalizando && !finalizada && (
        <QuadroJanela titulo="Finalizar a contagem?" sobre={contagem.nome} onFechar={() => setFinalizando(false)}
          rodape={<><button type="button" onClick={() => { setFinalizando(false); if (conferir.length || faltam.length) escolher(conferir.length ? "conferir" : "faltam"); }} className="btn-secundario max-sm:flex-1">{conferir.length ? "Voltar e conferir" : "Voltar"}</button><BotaoAcao aoClicar={finalizar} className="btn-principal max-sm:flex-1">{conferir.length ? "Está certo, finalizar" : "Finalizar"}</BotaoAcao></>}>
          {conferir.length > 0 && <Lista titulo={`${conferir.length} com mais do que podia ter`} nomes={conferir.map((p) => p.nome)}>Na última contagem tinha menos, e o que chegou depois não fecha com o número digitado. Pode ser erro de digitação ou uma nota que ainda não foi lançada. Conte de novo antes de finalizar.</Lista>}
          {faltam.length > 0 && <Lista titulo={`${faltam.length} em branco`} nomes={faltam.map((p) => p.nome)}>Vão ser gravados como 0 (estoque zerado) e entram na cotação. O que alguém contou pelo link agora há pouco continua valendo.</Lista>}
          <p className="text-[15px] text-texto-suave">{!conferir.length && !faltam.length ? "Tudo contado. " : ""}Finalizada, ela entra no CMV e pode virar cotação. Se precisar corrigir, dá para reabrir.</p>
        </QuadroJanela>
      )}
    </div>
  );
}

function Lista({ titulo, nomes, children }: { titulo: string; nomes: string[]; children: React.ReactNode }) {
  return (
    <section className="mb-4">
      <h3 className="text-[15.5px] font-bold text-texto">{titulo}</h3>
      <p className="mt-0.5 text-[15px] text-texto-suave">{children}</p>
      <ul tabIndex={0} aria-label={titulo} className="mt-2 max-h-44 overflow-y-auto rounded-controle bg-superficie-suave px-3.5 py-2 text-[15px] text-texto">{nomes.map((n, i) => <li key={`${n}${i}`} className="py-0.5">{n}</li>)}</ul>
    </section>
  );
}
