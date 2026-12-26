"use client";

// O painel de lançamento (Etapa 7, dez/2026): "+ Lançar" e "Editar" em Movimentações,
// e "Nova conta" em Contas a pagar. No computador fica ao lado da lista; em tela
// menor vira uma gaveta por cima. À vista só o que se usa todo dia; o resto em
// "Mais opções".
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { criarLancamento, editarLancamento, excluirLancamento } from "@/app/(painel)/financeiro/actions";
import { Combobox } from "@/components/combobox";
import { avisar, confirmar } from "@/components/dialogo";
import { TelaCheia } from "@/components/janela";
import { campoDinheiro, lerDinheiro } from "@/lib/dinheiro";
import { BANCOS, TIPOS_PAGAMENTO } from "@/lib/financeiro";
import { dataBR, moedaBR } from "@/lib/format";
import { repeticoes, rotuloMes, type Repeticao } from "@/lib/lancamento";

export type CategoriaDoPainel = { id: string; nome: string; grupo: string; tipo: string };
export type LancamentoEditavel = {
  id: string; data: string; descricao: string | null; valor: number; categoria_id: string | null; categoria_nome: string | null; tipo: string | null;
  vencimento: string | null; pago: boolean; pago_em: string | null; banco: string | null; forma_pagamento: string | null; emissao: string | null;
};

const LARGA = "(min-width: 1200px)";
const assinarLargura = (f: () => void) => { const m = window.matchMedia(LARGA); m.addEventListener("change", f); return () => m.removeEventListener("change", f); };
const SEM_INTERNET = "Confira a internet e toque de novo. Não vai lançar duas vezes.";

const Rotulo = ({ para, children }: { para?: string; children: React.ReactNode }) => {
  const cls = "mb-1.5 block text-sm font-semibold text-texto-suave";
  return para ? <label htmlFor={para} className={cls}>{children}</label> : <p className={cls}>{children}</p>;
};

/** Duas escolhas lado a lado (Saiu/Entrou, Já paguei/Vou pagar). */
function Dupla({ nome, opcoes, valor, mudar, forte, travada }: { nome: string; opcoes: [string, string][]; valor: string; mudar: (v: string) => void; forte?: boolean; travada?: boolean }) {
  return (
    <div role="group" aria-label={nome} className="grid grid-cols-2 gap-2">
      {opcoes.map(([v, rotulo]) => (
        <button key={v} type="button" aria-pressed={valor === v} disabled={travada && valor !== v} onClick={() => mudar(v)}
          className={`min-h-12 rounded-controle px-3 text-[15px] font-bold transition disabled:opacity-45 ${valor === v ? (forte ? "bg-texto text-fundo" : "bg-destaque text-texto-marca-pilula") : "bg-superficie-suave text-texto hover:bg-borda"}`}>
          {rotulo}
        </button>
      ))}
    </div>
  );
}

export function PainelLancamento({ titulo, mes, hoje, categorias, editar, comecaEmAberto = false, aoFechar, aoGravar, aoSujar }: {
  titulo?: string;
  /** Mês (AAAA-MM) que está na tela: o do lançamento novo. */
  mes: string;
  hoje: string;
  categorias: CategoriaDoPainel[];
  /** Lançamento a corrigir; sem ele, é um novo. Troque a `key` ao trocar de lançamento. */
  editar?: LancamentoEditavel;
  /** Contas a pagar abre em "Vou pagar". */
  comecaEmAberto?: boolean;
  aoFechar: () => void;
  /** Gravou. `mes` é o mês em que o lançamento ficou. */
  aoGravar: (recado: string, mes: string, fechar: boolean) => void;
  /** Tem coisa digitada e não gravada? (para a tela perguntar antes de trocar) */
  aoSujar?: (sujo: boolean) => void;
}) {
  const larga = useSyncExternalStore(assinarLargura, () => window.matchMedia(LARGA).matches, () => true);
  const [codigo, setCodigo] = useState(() => crypto.randomUUID());
  const [entrada, setEntrada] = useState(editar?.tipo === "receita");
  const [valor, setValor] = useState(editar ? campoDinheiro(Number(editar.valor).toFixed(2)) : "");
  const [categoria, setCategoria] = useState(editar?.categoria_id ?? "");
  const [descricao, setDescricao] = useState(editar?.descricao ?? "");
  const [pago, setPago] = useState(editar ? editar.pago : !comecaEmAberto);
  const [pagoEm, setPagoEm] = useState(editar?.pago_em?.slice(0, 10) ?? "");
  const [vencimento, setVencimento] = useState(editar?.vencimento ?? "");
  const [mais, setMais] = useState(false);
  const [competencia, setCompetencia] = useState(editar?.data.slice(0, 7) ?? mes);
  const [emissao, setEmissao] = useState(editar?.emissao ?? "");
  const [lancadoEm, setLancadoEm] = useState(hoje);
  const [banco, setBanco] = useState(editar?.banco ?? "");
  const [forma, setForma] = useState(editar?.forma_pagamento ?? "");
  const [repeticao, setRepeticao] = useState<Repeticao>("nenhuma");
  const [vezes, setVezes] = useState("2");
  const [frequencia, setFrequencia] = useState("mensal");
  const [dias, setDias] = useState("30");
  const [falta, setFalta] = useState<string | null>(null);
  const [recado, setRecado] = useState<string | null>(null);
  // Só enquanto o servidor grava: a lista recarregando atrás não trava o painel.
  const [gravando, setGravando] = useState(false);
  const comecar = (faz: () => Promise<void>) => { setGravando(true); void faz().finally(() => setGravando(false)); };
  const campoValor = useRef<HTMLInputElement>(null);
  const lateral = useRef<HTMLElement>(null);

  // Repetido entra sempre em aberto: cada parcela tem a sua baixa.
  const repete = !editar && repeticao !== "nenhuma";
  const jaPago = pago && !repete;
  const quando = jaPago ? pagoEm || (editar ? "" : hoje) : vencimento;

  const sujo = editar
    ? valor !== campoDinheiro(Number(editar.valor).toFixed(2)) || categoria !== (editar.categoria_id ?? "") || descricao !== (editar.descricao ?? "")
      || pago !== editar.pago || pagoEm !== (editar.pago_em?.slice(0, 10) ?? "") || vencimento !== (editar.vencimento ?? "")
      || competencia !== editar.data.slice(0, 7) || emissao !== (editar.emissao ?? "") || banco !== (editar.banco ?? "") || forma !== (editar.forma_pagamento ?? "")
    : !!(valor.trim() || descricao.trim() || categoria);
  useEffect(() => { aoSujar?.(sujo); }, [sujo, aoSujar]);
  useEffect(() => () => aoSujar?.(false), [aoSujar]);
  useEffect(() => { if (window.matchMedia(LARGA).matches) campoValor.current?.focus({ preventScroll: true }); }, []);

  // Ao lado da lista: o painel vai de onde está até o pé da janela, para o botão de
  // gravar estar sempre à vista (no alto da página sobra menos altura).
  useEffect(() => {
    if (!larga) return;
    const mede = () => {
      const e = lateral.current;
      if (e) e.style.maxHeight = `${Math.max(320, window.innerHeight - Math.max(16, e.parentElement!.getBoundingClientRect().top) - 16)}px`;
    };
    mede();
    window.addEventListener("scroll", mede, { passive: true });
    window.addEventListener("resize", mede);
    return () => { window.removeEventListener("scroll", mede); window.removeEventListener("resize", mede); };
  }, [larga]);

  // Categoria desativada depois do lançamento: continua na lista para não sumir ao editar.
  const minha = editar?.categoria_id && !categorias.some((c) => c.id === editar.categoria_id)
    ? [{ id: editar.categoria_id, nome: editar.categoria_nome ?? "Categoria desativada", grupo: "desativada", tipo: editar.tipo ?? "" }] : [];
  const daVez = [...minha, ...categorias].filter((c) => (c.tipo === "receita") === entrada);

  const nValor = lerDinheiro(valor);
  const nVezes = Math.max(1, Math.min(60, Math.trunc(Number(vezes)) || 1));
  const previa = repete && nValor && nValor > 0 && nVezes > 1
    ? repeticoes({ valor: nValor, descricao: null, base: vencimento || `${competencia}-01`, repeticao, vezes: nVezes, frequencia, dias: Math.max(1, Number(dias) || 30) }) : null;

  const [verboPago, verboAberto] = entrada ? ["Já recebi", "Vou receber"] : ["Já paguei", "Vou pagar"];

  async function fechar() {
    if (gravando) return;
    if (sujo && !(await confirmar(editar ? "Fechar sem salvar?" : "Fechar sem lançar?", { detalhe: "O que você digitou se perde.", okTexto: "Fechar" }))) return;
    aoFechar();
  }

  function trocarLado(v: string) {
    const nova = v === "entrou";
    if (nova === entrada) return;
    setEntrada(nova);
    setCategoria(""); // as categorias são outras
  }

  function gravar() {
    setRecado(null);
    if (!nValor || nValor <= 0) { setFalta("Digite o valor, por exemplo 380,00."); campoValor.current?.focus(); return; }
    if (!categoria) { setFalta("Escolha a categoria."); return; }
    if (!/^\d{4}-\d{2}$/.test(competencia)) { setFalta("Escolha o mês da despesa em Mais opções."); setMais(true); return; }
    if (jaPago && !quando) { setFalta("Escolha a data do pagamento."); return; }
    if (repete && nVezes < 2) { setFalta("Diga em quantas vezes (2 ou mais)."); return; }
    setFalta(null);
    comecar(async () => {
      if (editar) {
        const r = await editarLancamento(editar.id, {
          // O dia da competência só muda se o mês mudar.
          data: competencia === editar.data.slice(0, 7) ? editar.data : `${competencia}-01`,
          categoria_id: categoria, valor: nValor, descricao, vencimento: vencimento || null, pago, pago_em: pago ? quando : null,
          banco: banco || null, forma_pagamento: forma || null, emissao: emissao || null,
        }).catch(() => ({ ok: false as const, erro: "Confira a internet e tente de novo." }));
        if (!r.ok) { setFalta(`Não salvei. ${r.erro}`); return; }
        aoGravar("Lançamento salvo.", competencia, true);
        return;
      }
      const fd = new FormData();
      const campos: Record<string, string> = {
        lancamento_id: codigo, competencia, categoria_id: categoria, valor, descricao, emissao, vencimento, lancamento_em: lancadoEm, banco, forma_pagamento: forma,
        ...(repete ? { repeticao, vezes: String(nVezes), frequencia, dias } : jaPago ? { pago: "on", pago_em: quando } : {}),
      };
      for (const [k, v] of Object.entries(campos)) fd.set(k, v);
      const r = await criarLancamento(fd).catch(() => ({ ok: false as const, mensagem: SEM_INTERNET }));
      if (!r.ok) { setFalta(`Não lancei. ${r.mensagem}`); return; }
      const nome = descricao.trim() || categorias.find((c) => c.id === categoria)?.nome || "Lançamento";
      const texto = `Lançado: ${nome}, ${moedaBR(nValor)}${repete ? (repeticao === "parcelado" ? ` em ${nVezes} vezes` : ` por mês, ${nVezes} vezes`) : ""}.`;
      // Pronto para o próximo: some o que é só deste; a data e o "já paguei" ficam.
      setCodigo(crypto.randomUUID());
      setValor(""); setCategoria(""); setDescricao(""); setEmissao(""); setRepeticao("nenhuma");
      if (!jaPago) setVencimento("");
      setRecado(texto);
      aoGravar(texto, competencia, false);
      if (window.matchMedia(LARGA).matches) campoValor.current?.focus({ preventScroll: true });
    });
  }

  function excluir() {
    if (!editar) return;
    comecar(async () => {
      if (!(await confirmar("Excluir este lançamento?", { detalhe: "Ele some do financeiro de vez.", perigo: true, okTexto: "Excluir" }))) return;
      const fd = new FormData();
      fd.set("id", editar.id);
      const r = await excluirLancamento(fd).catch(() => ({ ok: false as const, mensagem: "Confira a internet e tente de novo." }));
      if (!r.ok) { void avisar("Não excluí o lançamento", r.mensagem); return; }
      aoGravar("Lançamento excluído.", editar.data.slice(0, 7), true);
    });
  }

  const conteudo = (
    <form noValidate onSubmit={(e) => { e.preventDefault(); if (!gravando) gravar(); }} className="flex min-h-0 flex-1 flex-col">
      <div className="flex shrink-0 items-center justify-between gap-3 px-5 pb-3 pt-5">
        <h2 id="titulo-lancamento" className="font-numero text-xl font-bold tracking-apertada text-texto">{titulo ?? (editar ? "Editar lançamento" : "Novo lançamento")}</h2>
        <button type="button" data-fechar onClick={fechar} className="btn-mini">Fechar</button>
      </div>
      <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-5 pb-4 pt-1">
        <Dupla nome="Saiu ou entrou" forte valor={entrada ? "entrou" : "saiu"} mudar={trocarLado} opcoes={[["saiu", "Saiu"], ["entrou", "Entrou"]]} />
        {entrada && !editar && <p className="-mt-2 text-sm text-texto-suave">O faturamento do caixa já entra sozinho. Lance aqui só outras receitas.</p>}

        <div>
          <Rotulo para="lanc-valor">Valor</Rotulo>
          <input ref={campoValor} id="lanc-valor" inputMode="decimal" autoComplete="off" placeholder="0,00" value={valor} onChange={(e) => { setValor(e.target.value); setRecado(null); }}
            className="campo w-full font-numero font-bold" style={{ height: 64, fontSize: 30 }} />
        </div>
        <div>
          <Rotulo para="lanc-categoria">Categoria</Rotulo>
          <Combobox id="lanc-categoria" className="campo w-full" value={categoria} onChange={setCategoria} placeholder="Busque pelo nome"
            options={daVez.map((c) => ({ value: c.id, label: `${c.nome} — ${c.grupo}` }))} />
        </div>
        <div>
          <Rotulo para="lanc-descricao">Descrição</Rotulo>
          <input id="lanc-descricao" value={descricao} onChange={(e) => setDescricao(e.target.value)} placeholder="Opcional" className="campo w-full" />
        </div>
        <div>
          <Rotulo>{entrada ? "Recebimento" : "Pagamento"}</Rotulo>
          <Dupla nome={entrada ? "Recebimento" : "Pagamento"} valor={jaPago ? "pago" : "aberto"} travada={repete} opcoes={[["pago", verboPago], ["aberto", verboAberto]]}
            mudar={(v) => {
              setPago(v === "pago");
              // Editando, marcar como pago sugere a data do boleto; a que já existia fica.
              if (v === "pago" && editar && !pagoEm) setPagoEm(vencimento || editar.data);
            }} />
          {repete && <p className="mt-1.5 text-sm text-texto-suave">Repetido entra em aberto. Dê baixa em cada um em Contas a pagar.</p>}
        </div>
        <div>
          <Rotulo para="lanc-quando">{jaPago ? (entrada ? "Recebido em" : "Pago em") : repete ? "Vence a primeira em" : "Vence em"}</Rotulo>
          <input id="lanc-quando" type="date" value={quando} onChange={(e) => (jaPago ? setPagoEm(e.target.value) : setVencimento(e.target.value))} className="campo w-full" />
          {!jaPago && !vencimento && <p className="mt-1 text-sm text-texto-suave">{repete ? `Sem data, conta a partir de ${dataBR(`${competencia}-01`)}.` : "Sem data, fica em “Sem vencimento”."}</p>}
        </div>

        <button type="button" aria-expanded={mais} aria-controls="lanc-mais" onClick={() => setMais((m) => !m)}
          className="min-h-12 rounded-controle bg-superficie-suave px-4 text-left text-sm font-semibold text-texto transition hover:bg-borda">
          {mais ? "Menos opções" : `Mais opções: mês, banco${editar ? "" : ", repetir"}`}
        </button>
        {mais && (
          <div id="lanc-mais" className="grid grid-cols-2 gap-x-3 gap-y-4">
            <div>
              <Rotulo para="lanc-mes">{entrada ? "Mês da receita" : "Mês da despesa"}</Rotulo>
              <input id="lanc-mes" type="month" value={competencia} onChange={(e) => setCompetencia(e.target.value)} className="campo w-full" />
            </div>
            <div>
              <Rotulo para="lanc-emissao">Emissão da nota</Rotulo>
              <input id="lanc-emissao" type="date" value={emissao} onChange={(e) => setEmissao(e.target.value)} className="campo w-full" />
            </div>
            {jaPago && (
              <div>
                <Rotulo para="lanc-vencimento">Vencimento</Rotulo>
                <input id="lanc-vencimento" type="date" value={vencimento} onChange={(e) => setVencimento(e.target.value)} className="campo w-full" />
              </div>
            )}
            {!editar && (
              <div>
                <Rotulo para="lanc-cadastro">Lançado em</Rotulo>
                <input id="lanc-cadastro" type="date" value={lancadoEm} onChange={(e) => setLancadoEm(e.target.value)} className="campo w-full" />
              </div>
            )}
            <div>
              <Rotulo para="lanc-banco">Banco</Rotulo>
              <select id="lanc-banco" value={banco} onChange={(e) => setBanco(e.target.value)} className="campo w-full">
                <option value="">Não informar</option>
                {[...new Set([...BANCOS, ...(banco ? [banco] : [])])].map((b) => <option key={b}>{b}</option>)}
              </select>
            </div>
            <div>
              <Rotulo para="lanc-forma">Tipo de pagamento</Rotulo>
              <select id="lanc-forma" value={forma} onChange={(e) => setForma(e.target.value)} className="campo w-full">
                <option value="">Não informar</option>
                {[...new Set([...TIPOS_PAGAMENTO, ...(forma ? [forma] : [])])].map((t) => <option key={t}>{t}</option>)}
              </select>
            </div>
            {!editar && (
              <div className="col-span-2">
                <Rotulo para="lanc-repetir">Repetir</Rotulo>
                <select id="lanc-repetir" value={repeticao} onChange={(e) => setRepeticao(e.target.value as Repeticao)} className="campo w-full">
                  <option value="nenhuma">Não</option>
                  <option value="parcelado">Parcelado (divide o valor)</option>
                  <option value="fixo">Mensal fixo (repete o valor)</option>
                </select>
              </div>
            )}
            {repete && (
              <>
                <div>
                  <Rotulo para="lanc-vezes">Vezes</Rotulo>
                  <input id="lanc-vezes" type="number" min="2" max="60" value={vezes} onChange={(e) => setVezes(e.target.value)} className="campo w-full" />
                </div>
                <div>
                  <Rotulo para="lanc-frequencia">Frequência</Rotulo>
                  <select id="lanc-frequencia" value={frequencia} onChange={(e) => setFrequencia(e.target.value)} className="campo w-full">
                    <option value="semanal">Semanal</option>
                    <option value="quinzenal">Quinzenal</option>
                    <option value="mensal">Mensal</option>
                    <option value="dias">A cada X dias</option>
                  </select>
                </div>
                {frequencia === "dias" && (
                  <div className="col-span-2">
                    <Rotulo para="lanc-dias">De quantos em quantos dias</Rotulo>
                    <input id="lanc-dias" type="number" min="1" value={dias} onChange={(e) => setDias(e.target.value)} className="campo w-full" />
                  </div>
                )}
              </>
            )}
          </div>
        )}

      </div>
      <div className="flex shrink-0 flex-col gap-2.5 border-t border-borda px-5 pb-5 pt-3.5">
        {previa && (
          <p className="rounded-controle bg-superficie-suave px-3 py-2.5 text-sm text-texto">
            {previa.length} contas de {moedaBR(previa[0].valor)}{previa.at(-1)!.valor !== previa[0].valor ? ` (a última, ${moedaBR(previa.at(-1)!.valor)})` : ""}, de {dataBR(previa[0].vencimento)} a {dataBR(previa.at(-1)!.vencimento)}.
          </p>
        )}
        {competencia !== mes && /^\d{4}-\d{2}$/.test(competencia) && <p className="text-sm text-texto-suave">Entra no DRE de {rotuloMes(competencia)}.</p>}
        {recado && <p role="status" className="rounded-controle bg-ok-fundo px-3 py-2.5 text-sm font-semibold text-ok-texto">{recado}</p>}
        {falta && <p role="alert" className="rounded-controle bg-urgente-fundo px-3 py-2.5 text-sm font-semibold text-urgente-texto">{falta}</p>}
        <div className="flex items-center gap-2.5">
          {editar && <button type="button" onClick={excluir} disabled={gravando} className="btn-mini btn-perigo shrink-0" style={{ height: 58 }}>Excluir</button>}
          <button type="submit" disabled={gravando} className="btn-principal min-w-0 flex-1 text-[17px]" style={{ height: 58 }}>
            {gravando ? "Gravando…" : editar ? "Salvar" : "Lançar"}
          </button>
        </div>
      </div>
    </form>
  );

  if (larga)
    return (
      <aside ref={lateral} aria-labelledby="titulo-lancamento" className="painel-ao-lado cartao sticky top-4 flex w-[392px] shrink-0 flex-col self-start overflow-hidden">
        {conteudo}
      </aside>
    );
  return (
    <TelaCheia onFechar={fechar} rotuladaPor="titulo-lancamento" className="z-50 flex justify-end bg-black/50">
      <div className="area-segura flex h-full w-full flex-col bg-painel-cartao sm:max-w-[440px]">{conteudo}</div>
    </TelaCheia>
  );
}
