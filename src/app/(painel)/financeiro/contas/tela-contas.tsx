"use client";

// Contas a pagar (Etapa 7, dez/2026): três números que filtram, uma lista só por dia,
// "Pagar" com a data ao lado e a baixa de várias na barra de baixo.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useRef, useState, useTransition } from "react";
import { juntarBoletoDasNotas, separarBoletoDasNotas } from "@/app/(painel)/notas/actions";
import { avisar, confirmar, perguntar } from "@/components/dialogo";
import { BotaoAcao, Enviar } from "@/components/enviar";
import { EscolhaComBusca } from "@/components/escolha-com-busca";
import { FormSalvar } from "@/components/form-salvar";
import { Icone } from "@/components/icone";
import { PagoEmDinheiro } from "@/components/pago-em-dinheiro";
import { PainelLancamento, type CategoriaDoPainel } from "@/components/painel-lancamento";
import { useSairSemSalvar } from "@/components/usar-sair-sem-salvar";
import { valorSugeridoDoBoleto } from "@/lib/boleto-junto";
import type { LinhaConta } from "@/lib/contas-agrupar";
import { FILTROS, buscarContas, dataDoBotao, enderecoContas, gruposAbertas, noRecorte, nomeDaConta, quandoVenceu, quantosFiltros, somaContas, type GrupoContas, type Ordem, type Recorte } from "@/lib/contas-tela";
import { dinheiroOuZero } from "@/lib/dinheiro";
import { BANCOS, TIPOS_PAGAMENTO } from "@/lib/financeiro";
import { dataBR, moedaBR } from "@/lib/format";
import { rotuloMes } from "@/lib/lancamento";
import { ajustarValorConta, alternarPago, desfazerBaixa, pagarVarias } from "../actions";

type Situacao = "aberto" | "pagas" | "todas";
type Aviso = { texto: string; desfazer?: { ids: string[]; data: string } };

const semMoeda = (n: number) => n.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const quantas = (n: number) => `${n} conta${n === 1 ? "" : "s"}`;
const idsDe = (c: LinhaConta) => c.ids ?? [c.id];
const SEM_INTERNET = "Confira a internet e tente de novo. Não vai pagar duas vezes.";
/** Falha de rede vira aviso; sessão vencida o Next resolve trocando de tela. */
async function tentar<T>(faz: () => Promise<T>): Promise<T | null> {
  try { return await faz(); } catch (e) {
    if (String((e as { digest?: unknown } | null)?.digest ?? "").startsWith("NEXT_")) throw e;
    void avisar("Não consegui falar com o sistema.", SEM_INTERNET);
    return null;
  }
}

/** Botão com a data por extenso ("hoje, 24/12"); tocar abre o calendário. */
function DataPagamento({ valor, hoje, mudar, rotulo, className = "" }: { valor: string; hoje: string; mudar: (d: string) => void; rotulo: string; className?: string }) {
  return (
    <label className={`relative flex h-11 min-w-[124px] items-center justify-center rounded-xl px-3 text-sm font-semibold focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-(--foco) ${className}`}>
      <span aria-hidden>{dataDoBotao(valor, hoje)}</span>
      <input type="date" aria-label={rotulo} value={valor} onChange={(e) => mudar(e.target.value || hoje)}
        onClick={(e) => { try { e.currentTarget.showPicker(); } catch { /* navegador antigo: digita */ } }}
        className="absolute inset-0 h-full w-full cursor-pointer opacity-0" />
    </label>
  );
}

function Numero({ rotulo, dado, fundo, ligado, className = "", aoTocar }: { rotulo: string; dado: { total: number; quantas: number }; fundo: string; ligado: boolean; className?: string; aoTocar: () => void }) {
  return (
    <button type="button" aria-pressed={ligado} onClick={aoTocar} className={`min-w-0 rounded-cartao px-4 py-4 text-left transition hover:opacity-90 sm:px-5 ${fundo} ${ligado ? "ring-2 ring-primaria" : ""} ${className}`}>
      <span className="block text-sm font-semibold">{rotulo}</span>
      <span className="numero-grande mt-1 block whitespace-nowrap text-[clamp(19px,5.4vw,30px)] md:text-[clamp(20px,2.2vw,30px)]">R$ {semMoeda(dado.total)}</span>
      <span className="mt-0.5 block text-[13.5px]">{quantas(dado.quantas)}</span>
    </button>
  );
}

function Detalhes({ c, podeLancar, aoFechar, aoReabrir }: { c: LinhaConta; podeLancar: boolean; aoFechar: () => void; aoReabrir: () => Promise<void> }) {
  const [parte, setParte] = useState<null | "valor" | "dinheiro">(null);
  const datas = [
    c.vencimento && `vencimento ${dataBR(c.vencimento)}`,
    c.pago && c.pago_em && `paga em ${dataBR(c.pago_em)}`,
    c.data && `competência ${rotuloMes(c.data.slice(0, 7))}`,
    c.emissao && `emitida ${dataBR(c.emissao)}`,
    c.lancamento_em && `lançada ${dataBR(c.lancamento_em)}`,
    c.forma_pagamento, c.banco,
  ].filter(Boolean).join(" · ");
  async function separar() {
    if (!c.notas?.[0] || !(await confirmar("Separar as notas deste boleto?", { detalhe: "Cada nota volta a ser uma conta, com o valor dela. O que já foi pago continua pago.", okTexto: "Separar as notas" }))) return;
    const r = await tentar(() => separarBoletoDasNotas(c.notas![0]));
    if (r && !r.ok) void avisar("Não separei as notas", r.erro);
  }
  return (
    <div className="basis-full rounded-controle bg-superficie-suave p-3 md:mb-2">
      <p className="text-[13.5px] text-texto-suave first-letter:uppercase">{datas}</p>
      {parte === "valor" ? (
        <FormSalvar acao={ajustarValorConta} aoSalvar={aoFechar} className="mt-2 flex flex-wrap items-center gap-2">
          <input type="hidden" name="ids" value={idsDe(c).join(",")} />
          <label className="flex items-center gap-2 text-sm font-semibold text-texto">Valor cobrado
            <input name="valor" autoFocus inputMode="decimal" defaultValue={Number(c.valor).toFixed(2).replace(".", ",")} className="campo w-32 text-right font-numero" />
          </label>
          <Enviar className="btn-principal">Salvar valor</Enviar>
          <button type="button" onClick={() => setParte(null)} className="btn-mini">Cancelar</button>
          <p className="basis-full text-[13.5px] text-texto-suave">{c.origem === "nota" ? "A diferença para a nota entra como custas (ou desconto) do boleto. A mercadoria não muda." : "Troca o valor desta conta."}</p>
        </FormSalvar>
      ) : parte === "dinheiro" && c.pedido_id ? (
        <div className="mt-2"><PagoEmDinheiro pedidoId={c.pedido_id} aoFechar={() => setParte(null)} aoMudar={aoFechar} /></div>
      ) : (
        <div className="mt-2 flex flex-wrap gap-2">
          {podeLancar && <button type="button" onClick={() => setParte("valor")} className="btn-mini">Ajustar valor</button>}
          {(c.notas?.length ?? 0) > 1 && <BotaoAcao aoClicar={separar} className="btn-mini">Separar as notas</BotaoAcao>}
          {!c.pago && c.origem === "pedido" && c.pedido_id && <button type="button" onClick={() => setParte("dinheiro")} className="btn-mini">Já foi pago em dinheiro</button>}
          {c.pago && <BotaoAcao aoClicar={aoReabrir} className="btn-mini">Reabrir</BotaoAcao>}
        </div>
      )}
    </div>
  );
}

function Linha({ c, situacao, hoje, podeLancar, marcada, aoMarcar, aberta, aoAbrir, aoPagar, aoReabrir }: {
  c: LinhaConta; situacao: Situacao; hoje: string; podeLancar: boolean;
  marcada: boolean; aoMarcar?: () => void;
  aberta: boolean; aoAbrir: () => void;
  aoPagar: (data: string) => Promise<void>; aoReabrir: () => Promise<void>;
}) {
  const [data, setData] = useState(hoje);
  const nome = nomeDaConta(c);
  const vencida = !c.pago && !!c.vencimento && c.vencimento < hoje;
  const custas = Number(c.custas ?? 0);
  const info = [
    c.dre_categorias?.nome,
    situacao === "pagas" && c.vencimento && `vencimento ${dataBR(c.vencimento).slice(0, 5)}`,
    c.forma_pagamento, c.banco,
    (c.notas?.length ?? 0) > 1 && `boleto de ${c.notas!.length} notas`,
    Math.abs(custas) >= 0.01 && `${moedaBR(Math.abs(custas))} de ${custas > 0 ? "custas" : "desconto"}`,
  ].filter(Boolean).join(" · ");
  return (
    <li className={`flex flex-wrap items-center gap-x-3 gap-y-3 rounded-[18px] px-4 py-3.5 shadow-cartao md:min-h-[60px] md:gap-y-1 md:px-3 md:py-1.5 md:shadow-none ${aoMarcar ? "" : "md:pl-4"} ${marcada ? "bg-destaque md:rounded-controle" : "bg-painel-cartao md:rounded-none md:border-t md:border-borda md:bg-transparent"}`}>
      {aoMarcar && (
        <button type="button" role="checkbox" aria-checked={marcada} aria-label={`Marcar ${nome}`} onClick={aoMarcar} className="-ml-2.5 flex h-11 w-11 shrink-0 items-center justify-center md:ml-0">
          <span aria-hidden className={`flex h-[26px] w-[26px] items-center justify-center rounded-[7px] text-sm font-bold ${marcada ? "bg-primaria text-marca-sobre-primaria" : "border-2 border-borda-forte bg-painel-cartao"}`}>{marcada ? "✓" : ""}</span>
        </button>
      )}
      <div className="min-w-0 flex-1 basis-0">
        <p className="text-base font-semibold text-texto [overflow-wrap:anywhere] md:text-[15.5px]">{nome}</p>
        <p className="text-sm text-texto-suave md:text-[13.5px]">
          {info}
          {vencida && <>{info && " · "}<span className="font-semibold text-urgente-texto">{quandoVenceu(c.vencimento!, hoje)}</span></>}
        </p>
      </div>
      {situacao === "todas" && <span className={`pilula ${c.pago ? "pilula-ok" : vencida ? "pilula-urgente" : ""}`}>{c.pago ? "Paga" : vencida ? "Vencida" : "Em aberto"}</span>}
      <span className="shrink-0 text-right font-numero text-xl font-bold text-texto md:w-[120px] md:text-[17px]">{semMoeda(Number(c.valor))}</span>
      <div className={`flex items-center gap-2 ${c.pago ? "" : "basis-full md:basis-auto"}`}>
        {!c.pago && (
          <>
            <DataPagamento valor={data} hoje={hoje} mudar={setData} rotulo={`Data do pagamento de ${nome}`} className="bg-superficie-suave text-texto max-md:h-[50px]" />
            <BotaoAcao aoClicar={() => aoPagar(data)} aria-label={`Pagar ${nome}`} className="btn-grafite text-[15px]! max-md:min-h-[50px]! max-md:flex-1 md:w-24">Pagar</BotaoAcao>
          </>
        )}
        <button type="button" onClick={aoAbrir} aria-expanded={aberta} aria-label={`Mais opções de ${nome}`} title="Mais opções" className="btn-icone max-md:h-[50px]!">⋯</button>
      </div>
      {aberta && <Detalhes c={c} podeLancar={podeLancar} aoFechar={aoAbrir} aoReabrir={aoReabrir} />}
    </li>
  );
}

const Campo = ({ rotulo, children }: { rotulo: string; children: React.ReactNode }) => (
  <label className="block min-w-0 text-sm font-semibold text-texto-suave"><span className="mb-1.5 block">{rotulo}</span>{children}</label>
);
const DeAte = ({ rotulo, de, ate, filtros }: { rotulo: string; de: string; ate: string; filtros: Record<string, string> }) => (
  <fieldset className="min-w-0">
    <legend className="mb-1.5 text-sm font-semibold text-texto-suave">{rotulo}</legend>
    <div className="flex items-center gap-2">
      <input type="date" name={de} aria-label={`${rotulo} de`} defaultValue={filtros[de]} className="campo min-w-0 flex-1" />
      <span className="text-sm text-texto-suave">até</span>
      <input type="date" name={ate} aria-label={`${rotulo} até`} defaultValue={filtros[ate]} className="campo min-w-0 flex-1" />
    </div>
  </fieldset>
);

export function TelaContas({ situacao, filtros, verInicial, ordem, buscaInicial, hoje, numeros, abertas, parte, categorias, podeLancar }: {
  situacao: Situacao;
  filtros: Record<string, string>;
  verInicial: Recorte | null;
  ordem: Ordem;
  buscaInicial: string;
  hoje: string;
  /** De TODAS as abertas, nunca da lista filtrada. */
  numeros: Record<Recorte, { total: number; quantas: number }>;
  /** Em aberto: a lista inteira (busca na hora). */
  abertas: LinhaConta[];
  /** Pagas e Todas: já buscado e cortado no servidor. */
  parte: { grupos: GrupoContas[]; faltam: number; quantas: number; total: number; numero: number } | null;
  categorias: CategoriaDoPainel[];
  podeLancar: boolean;
}) {
  const router = useRouter();
  const [carregando, carregar] = useTransition();
  const [busca, setBusca] = useState(buscaInicial);
  const [ver, setVer] = useState(verInicial);
  const [filtrosAbertos, setFiltrosAbertos] = useState(false);
  const [marcadas, setMarcadas] = useState<Set<string>>(new Set());
  const [dataLote, setDataLote] = useState(hoje);
  const [aviso, setAviso] = useState<Aviso | null>(null);
  const [aberta, setAberta] = useState<string | null>(null);
  const [novaConta, setNovaConta] = useState(false);
  const [sujo, setSujo] = useState(false);
  useSairSemSalvar(sujo, "conta nova", { trocaZera: true });
  const pausa = useRef<ReturnType<typeof setTimeout>>(undefined);

  // Paga some da lista na hora; quando a lista nova chega, vale ela.
  const [pagasAgora, setPagasAgora] = useState<Set<string>>(new Set());
  const [listaVista, setListaVista] = useState(abertas);
  if (listaVista !== abertas) { setListaVista(abertas); setPagasAgora(new Set()); }

  const emAberto = situacao === "aberto";
  const todas = useMemo(() => abertas.filter((c) => !pagasAgora.has(c.id)), [abertas, pagasAgora]);
  const filtradas = useMemo(() => buscarContas(ver ? todas.filter((c) => noRecorte(c, ver, hoje)) : todas, busca), [todas, ver, hoje, busca]);
  const grupos = parte ? parte.grupos : gruposAbertas(filtradas, hoje, ordem);
  const total = parte ? parte.total : somaContas(filtradas);
  const achadas = parte ? parte.quantas : filtradas.length;
  const ligados = quantosFiltros(filtros, ordem);
  const temBusca = busca.trim() !== "";

  const selecionadas = todas.filter((c) => marcadas.has(c.id));
  const totalSel = somaContas(selecionadas);
  // Duas ou mais notas do mesmo fornecedor marcadas podem ser um boleto só.
  const podeJuntar = selecionadas.length > 1 && selecionadas.every((c) => c.origem === "nota" && (c.notas?.length ?? 0) > 0) && new Set(selecionadas.map((c) => c.fornecedores?.nome ?? "")).size === 1;

  const ir = (p: { ordem?: Ordem; filtros?: Record<string, string>; q?: string; partes?: number; situacao?: Situacao }) =>
    enderecoContas({ situacao, filtros, ordem, q: busca, ver, ...p });
  function buscar(texto: string) {
    setBusca(texto);
    if (emAberto) return;
    clearTimeout(pausa.current);
    pausa.current = setTimeout(() => carregar(() => router.replace(ir({ q: texto }), { scroll: false })), 350);
  }
  /** Trocar a lista recomeça a tela: com uma conta nova pela metade, pergunta antes. */
  async function largarNova() {
    if (sujo && !(await confirmar("Trocar a lista sem lançar a conta nova?", { detalhe: "O que você digitou nela se perde.", okTexto: "Trocar" }))) return false;
    if (sujo) setNovaConta(false);
    return true;
  }
  async function tocarNumero(r: Recorte) {
    // O número é de todas as abertas: a lista dele também não leva outro filtro.
    if (!emAberto || ligados > (ordem ? 1 : 0)) { if (await largarNova()) carregar(() => router.push(enderecoContas({ situacao: "aberto", ver: r, ordem }))); return; }
    setVer(ver === r ? null : r);
  }
  async function limparTudo() {
    const troca = ligados || !emAberto || buscaInicial || verInicial;
    if (troca && !(await largarNova())) return;
    clearTimeout(pausa.current);
    setBusca(""); setVer(null);
    if (troca) carregar(() => router.push(enderecoContas({ situacao })));
  }

  async function pagar(contas: LinhaConta[], data: string) {
    const r = await tentar(() => pagarVarias(contas.flatMap(idsDe), data));
    if (!r) return;
    if (!r.ok) { void avisar("Não dei baixa", r.mensagem); return; }
    router.refresh();
    if (!r.quantidade) { void avisar("Já estava paga", "Outra pessoa deu baixa antes. A lista foi atualizada."); return; }
    const pagas = new Set(contas.map((c) => c.id));
    setPagasAgora((s) => new Set([...s, ...pagas]));
    setMarcadas((s) => new Set([...s].filter((id) => !pagas.has(id))));
    setAberta(null);
    const quando = data === hoje ? "" : ` em ${dataBR(data).slice(0, 5)}`;
    setAviso({ texto: contas.length === 1 ? `${nomeDaConta(contas[0])} paga${quando}: ${moedaBR(Number(contas[0].valor))}` : `${contas.length} contas pagas${quando}: ${moedaBR(somaContas(contas))}`, desfazer: { ids: r.ids, data } });
  }
  async function pagarMarcadas() {
    if (!(await confirmar(`Dar baixa em ${quantas(selecionadas.length)}, ${moedaBR(totalSel)}?`, { detalhe: `Com pagamento em ${dataBR(dataLote)}.`, okTexto: "Dar baixa" }))) return;
    await pagar(selecionadas, dataLote);
  }
  async function desfazer() {
    if (!aviso?.desfazer) return;
    const r = await tentar(() => desfazerBaixa(aviso.desfazer!.ids, aviso.desfazer!.data));
    if (!r) return;
    router.refresh();
    if (!r.ok) { setAviso(null); void avisar("Não desfiz a baixa", r.mensagem); return; }
    setPagasAgora(new Set());
    setAviso({ texto: "Baixa desfeita. A conta voltou para Em aberto." });
  }
  async function reabrir(c: LinhaConta) {
    if (!(await confirmar(`Voltar ${nomeDaConta(c)} para em aberto?`, { detalhe: `São ${moedaBR(Number(c.valor))}. A data do pagamento é apagada e a conta volta para a lista do que falta pagar.`, okTexto: "Reabrir" }))) return;
    const fd = new FormData();
    fd.set("ids", idsDe(c).join(","));
    fd.set("pago", "false");
    const r = await tentar(() => alternarPago(fd));
    if (!r) return;
    if (!r.ok) { void avisar("Não reabri a conta", r.mensagem); return; }
    setAberta(null);
    setAviso({ texto: `${nomeDaConta(c)} voltou para Em aberto.` });
    router.refresh();
  }
  async function juntar() {
    const texto = await perguntar(`Qual é o valor do boleto que paga estas ${selecionadas.length} contas?`, valorSugeridoDoBoleto(selecionadas.map((c) => Number(c.valor))).toFixed(2).replace(".", ","), {
      detalhe: "Elas viram uma conta só. O que passar da soma das notas entra como custas do boleto.", obrigatorio: true, okTexto: "Juntar num boleto só",
    });
    if (texto == null) return;
    const vencimentos = selecionadas.map((c) => c.vencimento).filter((v): v is string => !!v).sort();
    const r = await tentar(() => juntarBoletoDasNotas(selecionadas.flatMap((c) => c.notas ?? []), dinheiroOuZero(texto), vencimentos[0] ?? null));
    if (!r) return;
    if (!r.ok) { void avisar("Não juntei as contas", r.erro); return; }
    setMarcadas(new Set());
    setAviso({ texto: "Agora é um boleto só." });
    router.refresh();
  }

  const alternar = (id: string) => setMarcadas((s) => { const n = new Set(s); if (!n.delete(id)) n.add(id); return n; });
  const nomeRecorte = ver && { vencidas: "vencidas", hoje: "que vencem hoje", semana: "desta semana, com hoje" }[ver];
  const excel = new URLSearchParams({ status: situacao, ...filtros }).toString();

  return (
    <div className="pagina contas-a-pagar">
      <div className="mb-[18px] flex flex-wrap items-center gap-3">
        <h1 className="titulo-pagina mr-auto max-sm:w-full">Contas a pagar</h1>
        <a href={`/financeiro/contas/export?${excel}`} download className="btn-secundario max-sm:flex-1"><Icone nome="baixar" tamanho={18} />Baixar Excel</a>
        {podeLancar && <button type="button" aria-expanded={novaConta} onClick={() => setNovaConta(true)} className="btn-principal max-sm:flex-1">Nova conta</button>}
      </div>

      <div className="flex gap-4">
        <div className="flex min-w-0 flex-1 flex-col gap-4">
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3 md:gap-4">
            <Numero rotulo="Vencidas" dado={numeros.vencidas} fundo="bg-urgente-fundo text-urgente-texto" ligado={ver === "vencidas"} aoTocar={() => tocarNumero("vencidas")} />
            <Numero rotulo="Vencem hoje" dado={numeros.hoje} fundo="bg-destaque text-texto" ligado={ver === "hoje"} aoTocar={() => tocarNumero("hoje")} />
            <Numero rotulo="Esta semana, com hoje" dado={numeros.semana} fundo="bg-painel-cartao text-texto" ligado={ver === "semana"} aoTocar={() => tocarNumero("semana")} className="max-md:col-span-2" />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <nav aria-label="Situação" className="flex gap-2 max-md:w-full">
              {([["aberto", "Em aberto"], ["pagas", "Pagas"], ["todas", "Todas"]] as const).map(([v, r]) => (
                <Link key={v} href={enderecoContas({ situacao: v, filtros, ordem, q: busca })} aria-current={situacao === v ? "page" : undefined} className="filtro max-md:flex-1 max-md:justify-center">{r}</Link>
              ))}
            </nav>
            <input type="search" aria-label="Buscar por fornecedor, categoria ou valor" value={busca} onChange={(e) => buscar(e.target.value)} placeholder="Fornecedor, categoria ou valor" className="campo min-w-0 flex-1 md:max-w-[420px]" style={{ height: 48 }} />
            <button type="button" aria-expanded={filtrosAbertos} onClick={() => setFiltrosAbertos(!filtrosAbertos)} className="btn-secundario md:ml-auto" style={{ minHeight: 48 }}>
              Filtros{ligados > 0 && <span className="filtro-contador" aria-label={`${ligados} ligados`}>{ligados}</span>}
            </button>
          </div>

          {filtrosAbertos && (
            <form aria-label="Filtros" className="cartao grid grid-cols-[repeat(auto-fit,minmax(min(100%,330px),1fr))] gap-4 p-4 sm:p-5"
              onSubmit={async (e) => {
                e.preventDefault();
                const fd = new FormData(e.currentTarget);
                if (!(await largarNova())) return;
                const novos = Object.fromEntries(FILTROS.flatMap((k) => { const v = String(fd.get(k) ?? ""); return v ? [[k, v]] : []; }));
                setFiltrosAbertos(false);
                // Dia de pagamento só existe em conta paga.
                carregar(() => router.push(enderecoContas({ situacao: emAberto && (novos.pde || novos.pate) ? "pagas" : situacao, filtros: novos, ordem: String(fd.get("ordem")) as Ordem, q: busca })));
              }}>
              <DeAte rotulo="Vencimento" de="vde" ate="vate" filtros={filtros} />
              <DeAte rotulo="Pagamento" de="pde" ate="pate" filtros={filtros} />
              <DeAte rotulo="Lançamento" de="lde" ate="late" filtros={filtros} />
              <Campo rotulo="Competência"><input type="month" name="comp" defaultValue={filtros.comp} className="campo w-full" /></Campo>
              <div className="min-w-0"><p className="mb-1.5 text-sm font-semibold text-texto-suave">Categoria</p>
                <EscolhaComBusca name="cat" inicial={filtros.cat ?? ""} opcoes={categorias.filter((c) => c.tipo !== "receita").map((c) => ({ value: c.id, label: c.nome })).sort((a, b) => a.label.localeCompare(b.label, "pt-BR"))} /></div>
              <Campo rotulo="De onde sai (banco)"><select name="banco" defaultValue={filtros.banco ?? ""} className="campo w-full"><option value="">Todos</option>{BANCOS.map((b) => <option key={b}>{b}</option>)}</select></Campo>
              <Campo rotulo="Tipo de pagamento"><select name="forma" defaultValue={filtros.forma ?? ""} className="campo w-full"><option value="">Todos</option>{TIPOS_PAGAMENTO.map((t) => <option key={t}>{t}</option>)}</select></Campo>
              <Campo rotulo="Ordem dentro do dia"><select name="ordem" defaultValue={ordem} className="campo w-full">
                <option value="">Como foi lançada</option><option value="nome">Nome, de A a Z</option><option value="nome-desc">Nome, de Z a A</option><option value="valor-desc">Maior valor primeiro</option><option value="valor">Menor valor primeiro</option>
              </select></Campo>
              <div className="flex flex-wrap items-end gap-2">
                <button className="btn-principal">Aplicar</button>
                <button type="button" onClick={() => { setFiltrosAbertos(false); limparTudo(); }} className="btn-secundario">Limpar filtros</button>
              </div>
            </form>
          )}

          <div className="flex min-h-11 flex-wrap items-center gap-x-3 gap-y-2 text-sm text-texto-suave" aria-live="polite">
            <span>{quantas(achadas)} {nomeRecorte ?? { aberto: "em aberto", pagas: achadas === 1 ? "paga" : "pagas", todas: "no total" }[situacao]}</span>
            <span className="font-numero text-base font-bold text-texto">{moedaBR(total)}</span>
            {carregando && <span>procurando…</span>}
            {(temBusca || ver || ligados > 0) && <button type="button" onClick={limparTudo} className="btn-mini">{ver && !temBusca && !ligados ? "Ver todas em aberto" : "Limpar"}</button>}
            {temBusca && situacao !== "todas" && <Link href={enderecoContas({ situacao: "todas", filtros, ordem, q: busca })} className="btn-mini">Procurar em todas, abertas e pagas</Link>}
          </div>

          {grupos.length === 0 ? (
            <div className="cartao p-10 text-center text-texto-suave">
              {temBusca ? <>Nada encontrado para <b className="text-texto">{busca.trim()}</b>.</>
                : ligados ? "Nenhuma conta com esses filtros."
                : ver ? `Nenhuma conta ${nomeRecorte}.`
                : emAberto ? <>Nenhuma conta em aberto.{podeLancar && " Toque em “Nova conta” para lançar uma."}</> : "Nenhuma conta aqui ainda."}
            </div>
          ) : (
            <div className="md:rounded-cartao md:bg-painel-cartao md:px-2 md:py-1.5 md:shadow-cartao">
              {grupos.map((g) => (
                <section key={g.id} aria-label={g.titulo} className="max-md:mb-4">
                  {g.semana && <p className="flex justify-between gap-3 rounded-mesa bg-superficie-suave px-4 py-2 text-[13.5px] font-semibold text-texto-suave md:mt-1.5"><span>{g.semana.texto}</span><span className="font-numero">{semMoeda(g.semana.total)}</span></p>}
                  <h2 className={`flex min-h-[42px] items-center justify-between gap-3 px-4 text-[15px] font-bold max-md:px-1 ${g.urgente ? "text-urgente-texto" : "text-texto"}`}><span>{g.titulo}</span><span className="font-numero">{semMoeda(g.total)}</span></h2>
                  <ul className="flex flex-col gap-2.5 md:gap-0">
                    {g.contas.map((c) => (
                      <Linha key={c.id} c={c} situacao={situacao} hoje={hoje} podeLancar={podeLancar}
                        marcada={marcadas.has(c.id)} aoMarcar={emAberto ? () => alternar(c.id) : undefined}
                        aberta={aberta === c.id} aoAbrir={() => setAberta(aberta === c.id ? null : c.id)}
                        aoPagar={(d) => pagar([c], d)} aoReabrir={() => reabrir(c)} />
                    ))}
                  </ul>
                </section>
              ))}
            </div>
          )}

          {parte && parte.faltam > 0 && (
            <button type="button" disabled={carregando} onClick={() => carregar(() => router.replace(ir({ partes: parte.numero + 1 }), { scroll: false }))} className="btn-secundario self-center">
              {carregando ? "Carregando…" : `Mostrar mais (faltam ${parte.faltam})`}
            </button>
          )}

          {(aviso || selecionadas.length > 0) && (
            <div className="barra-de-baixo flex flex-col gap-2">
              {aviso && (
                <div role="status" className="flex flex-wrap items-center gap-3 rounded-controle bg-painel-cartao px-4 py-2 text-[15px] font-semibold text-texto shadow-foco-cartao">
                  <Icone nome="certo" tamanho={20} className="shrink-0 text-ok-texto" />
                  <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{aviso.texto}</span>
                  {aviso.desfazer && <BotaoAcao aoClicar={desfazer} className="btn-mini">Desfazer</BotaoAcao>}
                  <button type="button" aria-label="Fechar o aviso" onClick={() => setAviso(null)} className="btn-icone">✕</button>
                </div>
              )}
              {selecionadas.length > 0 && (
                <div role="group" aria-label="Contas marcadas" className="cartao-foco flex flex-wrap items-center gap-2 px-4 py-3">
                  <p className="mr-auto flex items-baseline gap-3 text-[15px] max-md:-order-2"><span>{selecionadas.length} marcada{selecionadas.length === 1 ? "" : "s"}</span><span className="font-numero text-[22px] font-bold">{moedaBR(totalSel)}</span></p>
                  {filtradas.some((c) => !marcadas.has(c.id)) && <button type="button" onClick={() => setMarcadas(new Set([...marcadas, ...filtradas.map((c) => c.id)]))} className="btn-foco">Marcar as {filtradas.length} da lista</button>}
                  {podeJuntar && <BotaoAcao aoClicar={juntar} className="btn-foco">Juntar num boleto só</BotaoAcao>}
                  <button type="button" onClick={() => setMarcadas(new Set())} className="btn-foco max-md:-order-1">Limpar</button>
                  <DataPagamento valor={dataLote} hoje={hoje} mudar={setDataLote} rotulo="Data do pagamento das marcadas" className="border border-painel-foco-linha max-md:flex-1" />
                  <BotaoAcao aoClicar={pagarMarcadas} className="btn-principal max-md:w-full">Dar baixa com pagamento {dataLote === hoje ? "hoje" : `em ${dataBR(dataLote).slice(0, 5)}`}</BotaoAcao>
                </div>
              )}
            </div>
          )}
        </div>

        {novaConta && podeLancar && (
          <PainelLancamento titulo="Nova conta" mes={hoje.slice(0, 7)} hoje={hoje} categorias={categorias} comecaEmAberto aoSujar={setSujo}
            aoFechar={() => setNovaConta(false)}
            aoGravar={(texto, _mes, fechar) => { setAviso({ texto }); if (fechar) setNovaConta(false); router.refresh(); }} />
        )}
      </div>
    </div>
  );
}
