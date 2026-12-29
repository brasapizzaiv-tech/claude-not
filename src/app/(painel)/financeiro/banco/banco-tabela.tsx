"use client";

// Conciliação (dez/2026): o que passou no banco de um lado, o que está lançado do
// outro, na mesma linha. Tocar na linha abre o painel com as outras saídas.
import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Combobox } from "@/components/combobox";
import { avisar, confirmar } from "@/components/dialogo";
import { Foco } from "@/components/financeiro-pecas";
import { Icone } from "@/components/icone";
import { PainelAoLado } from "@/components/painel-ao-lado";
import { Bloco, CabecaPainel, Escolha, linhaDaLista, NOME_DA_LINHA, usePainelAberto } from "@/components/painel-pecas";
import { Campo, Filtro, Filtros } from "@/components/pecas";
import { dinheiroOuZero, lerDinheiro } from "@/lib/dinheiro";
import { comSinal, mesCurto } from "@/lib/financeiro-tela";
import { dataBR, moedaBR } from "@/lib/format";
import {
  conciliar, conciliarVarias, desconciliar, excluirTransacao, gerarLancamentoDaTransacao,
  gerarVariasDaCategoria, lancamentoGeradoDoExtrato, lancarNotaEConciliar,
} from "./actions";

type TransRow = {
  id: string; data: string; valor: number; descricao: string | null; banco: string | null;
  lancamento_id: string | null; lancamento: string | null;
  sugestaoId: string | null; sugestao: { nome: string; sobre: string } | null;
  /** Distância em dias entre a conta e o extrato. */
  sugestaoDias: number | null;
  notaSugeridaId: string | null; notaSugerida: string | null;
  /** Como a mesma transação foi lançada das outras vezes (Tarifa Pix → Tarifas). */
  aprendida: { categoriaId: string; nome: string; vezes: number; direto: boolean } | null;
};
type Cat = { id: string; nome: string; tipo: string; grupo: string };
type LancOpt = { id: string; label: string; tipo: string };
type Parte = { uid: number; categoriaId: string; valor: string; descricao: string };
type Rodar = (id: string, fn: () => Promise<unknown>) => void;
type Ver = "falta" | "feitos" | "tudo";

// Até 10 dias de diferença a sugestão é confiável; acima disso é chute por
// valor (fornecedor com boleto fixo todo mês) e precisa de conferência.
const DIAS_CONFIAVEL = 10;
const forte = (t: TransRow) => !!t.sugestaoId && (t.sugestaoDias ?? 999) <= DIAS_CONFIAVEL;
/** Dá para conciliar sem olhar: par próximo ou categoria de sempre. */
const certa = (t: TransRow) => !t.lancamento_id && (forte(t) || !!t.aprendida?.direto);
const semAcento = (t: string) => (t || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
const GRADE = "grid items-center gap-x-4 gap-y-2 grid-cols-[minmax(0,1fr)_auto] @[860px]:grid-cols-[28px_minmax(0,1.1fr)_126px_minmax(0,1fr)_152px]";

export function BancoTabela({ transacoes, categorias, lancamentos, meses, faltam, mes, hoje }: {
  transacoes: TransRow[]; categorias: Cat[]; lancamentos: LancOpt[];
  /** Meses que têm extrato (AAAA-MM, do mais novo pro mais velho) e quantos faltam em cada um. */
  meses: string[]; faltam: Record<string, number>;
  /** Mês na tela (vem do endereço ?mes=; o servidor só manda as dele). */
  mes: string; hoje: string;
}) {
  const router = useRouter();
  const [banco, setBanco] = useState("Todos"), [ver, setVer] = useState<Ver>("falta"), [busca, setBusca] = useState("");
  const [sel, setSel] = useState<Set<string>>(new Set());
  // Linhas que estão sendo gravadas agora: só elas esperam, o resto segue livre.
  const [gravando, setGravando] = useState<Set<string>>(new Set());
  const { aberto, abrir, fechar, setSujo } = usePainelAberto("o lançamento");
  const marcar = (ids: string[], sim: boolean) => setGravando((g) => { const n = new Set(g); ids.forEach((id) => (sim ? n.add(id) : n.delete(id))); return n; });
  const irPara = (m: string) => router.push(`/financeiro/banco?mes=${m}`);

  const bancos = useMemo(() => [...new Set(transacoes.map((t) => t.banco || "Sem banco"))].sort(), [transacoes]);
  const doBanco = transacoes.filter((t) => banco === "Todos" || (t.banco || "Sem banco") === banco);
  const falta = doBanco.filter((t) => !t.lancamento_id).length;
  const q = semAcento(busca.trim());
  const lista = doBanco.filter((t) => {
    if (ver !== "tudo" && !!t.lancamento_id === (ver === "falta")) return false;
    if (!q) return true;
    return semAcento(`${t.descricao ?? ""} ${t.lancamento ?? ""} ${t.sugestao?.nome ?? ""} ${t.sugestao?.sobre ?? ""} ${t.notaSugerida ?? ""}`).includes(q) || Math.abs(t.valor).toFixed(2).includes(q.replace(",", "."));
  });
  // "Marcar as certas" só pega as confiáveis da lista na tela; as da busca ou do banco que saíram não vão junto.
  const certas = lista.filter((t) => certa(t) && !gravando.has(t.id));
  const marcadas = certas.filter((t) => sel.has(t.id)), todas = certas.length > 0 && marcadas.length === certas.length;
  const certasNoMes = doBanco.filter(certa).length;
  const linha = transacoes.find((t) => t.id === aberto) ?? null;

  function conciliarMarcadas() {
    const pares = marcadas.filter(forte).map((t) => ({ transacaoId: t.id, lancamentoId: t.sugestaoId! }));
    const novas = marcadas.filter((t) => !forte(t)).map((t) => ({ transacaoId: t.id, categoriaId: t.aprendida!.categoriaId }));
    if (!pares.length && !novas.length) return;
    const ids = marcadas.map((t) => t.id);
    setSel(new Set());
    marcar(ids, true);
    // Em segundo plano: dá pra seguir nas outras linhas. A ação já devolve a tela atualizada.
    void (async () => {
      const erros: string[] = [];
      try {
        if (pares.length) { const r = await conciliarVarias(pares); if (r.erro) erros.push(r.erro); }
        if (novas.length) { const r = await gerarVariasDaCategoria(novas); if (r.erro) erros.push(r.erro); }
      } catch { erros.push("Não consegui gravar. Confira a internet e tente de novo."); router.refresh(); }
      marcar(ids, false);
      if (erros.length) void avisar(erros.join(" "));
    })();
  }
  /** Grava UMA linha em segundo plano e fecha o painel dela na hora. */
  const rodar: Rodar = (id, fn) => {
    if (gravando.has(id)) return;
    if (aberto === id) fechar();
    marcar([id], true);
    void (async () => {
      let erro: string | undefined;
      try {
        const r = await fn();
        if (r && typeof r === "object") { const x = r as { ok?: boolean; erro?: string }; erro = x.erro ?? (x.ok === false ? "Não consegui gravar. Atualize a tela e confira." : undefined); }
      } catch { erro = "Não consegui gravar. Confira a internet e tente de novo."; router.refresh(); }
      marcar([id], false);
      if (erro) void avisar(erro);
    })();
  };

  const mesesNaFaixa = meses.slice(0, 4);
  if (mes !== "todos" && !mesesNaFaixa.includes(mes)) mesesNaFaixa.push(mes);
  const antigos = meses.filter((m) => !mesesNaFaixa.includes(m));

  return (
    <>
      <div className="mb-3 flex flex-wrap items-center gap-x-5 gap-y-2.5">
        <Filtros rotulo="Mês">
          {mesesNaFaixa.map((m) => <Filtro key={m} ativo={mes === m} contador={faltam[m]} href={`/financeiro/banco?mes=${m}`}><span className="first-letter:uppercase">{mesCurto(m, hoje)}</span></Filtro>)}
          <Filtro ativo={mes === "todos"} href="/financeiro/banco?mes=todos">Todos</Filtro>
        </Filtros>
        {antigos.length > 0 && <select aria-label="Outros meses" value="" onChange={(e) => irPara(e.target.value)} className="campo"><option value="">Outros meses</option>{antigos.map((m) => <option key={m} value={m}>{mesCurto(m, hoje)}{faltam[m] ? `, faltam ${faltam[m]}` : ""}</option>)}</select>}
        {bancos.length > 1 && <div role="group" aria-label="Banco" className="flex flex-wrap gap-2">{["Todos", ...bancos].map((b) => <Escolha key={b} ligado={banco === b} aoTocar={() => setBanco(b)}>{b === "Todos" ? "Todos os bancos" : b}</Escolha>)}</div>}
      </div>
      <Filtros rotulo="Situação" className="mb-4">
        <Filtro ativo={ver === "falta"} contador={falta} aoClicar={() => setVer("falta")}>Falta conciliar</Filtro>
        <Filtro ativo={ver === "feitos"} contador={doBanco.length - falta} aoClicar={() => setVer("feitos")}>Conciliados</Filtro>
        <Filtro ativo={ver === "tudo"} aoClicar={() => setVer("tudo")}>Tudo</Filtro>
      </Filtros>

      <div className="flex gap-4 max-[1199px]:flex-col">
        <section aria-label="Movimentos do banco" className="cartao @container min-w-0 flex-1 self-start overflow-hidden max-[1199px]:w-full">
          <div className="flex flex-wrap items-center gap-3 p-4 pb-3">
            <input type="search" aria-label="Buscar descrição ou valor" placeholder="Descrição ou valor" value={busca} onChange={(e) => setBusca(e.target.value)} className="campo min-w-0 flex-1 basis-48" />
            {certas.length > 0 && <button type="button" onClick={() => setSel(todas ? new Set() : new Set(certas.map((t) => t.id)))} className="btn-mini">{todas ? "Desmarcar todas" : certas.length === 1 ? "Marcar a certa" : `Marcar as ${certas.length} certas`}</button>}
          </div>
          <div aria-hidden className={`${GRADE} rotulo hidden px-4 pb-2.5 @[860px]:grid`}><span /><span>No banco</span><span className="text-right">Valor</span><span>No sistema</span><span /></div>
          {lista.length === 0 && <p className="border-t border-borda px-5 py-10 text-center text-texto-suave">{q ? "Nada com esse texto ou valor." : ver === "falta" ? "Tudo conciliado aqui." : "Nenhum movimento."}</p>}
          <ul>
            {lista.map((t) => <Linha key={t.id} t={t} aberta={aberto === t.id} ocupada={gravando.has(t.id)} marcada={sel.has(t.id)} aoMarcar={() => setSel((s) => { const n = new Set(s); if (!n.delete(t.id)) n.add(t.id); return n; })} aoAbrir={() => abrir(aberto === t.id ? null : t.id)} rodar={rodar} />)}
          </ul>
        </section>
        {/* No computador o painel toma o lugar do resumo: sobra altura para o botão de gravar ficar à vista. */}
        <div className={`max-[1199px]:order-first min-[1200px]:sticky min-[1200px]:top-4 min-[1200px]:w-[392px] min-[1200px]:shrink-0 min-[1200px]:self-start ${linha ? "min-[1200px]:hidden" : ""}`}>
          <Foco nome={mes === "todos" ? "Falta conciliar" : `Falta conciliar em ${mesCurto(mes, hoje)}`} valor={falta || "Nada"} sobre={`De ${doBanco.length} ${doBanco.length === 1 ? "movimento" : "movimentos"}.${certasNoMes ? ` O sistema já achou o par certo de ${certasNoMes}.` : ""}`}>
            {marcadas.length > 0 && <button type="button" onClick={conciliarMarcadas} className="btn-foco">{marcadas.length === 1 ? "Conciliar a marcada" : `Conciliar as ${marcadas.length} marcadas`}</button>}
          </Foco>
        </div>
        {linha && <Painel key={linha.id} t={linha} categorias={categorias} lancamentos={lancamentos} ocupada={gravando.has(linha.id)} aoMudar={() => setSujo(true)} aoFechar={() => abrir(null)} rodar={rodar} />}
      </div>
    </>
  );
}

async function desfazer(t: TransRow, rodar: Rodar) {
  // Lançamento criado a partir deste extrato: pergunta se apaga junto (senão
  // fica órfão e gerar de novo duplica, FIN-03).
  let g: Awaited<ReturnType<typeof lancamentoGeradoDoExtrato>>;
  try { g = await lancamentoGeradoDoExtrato(t.id); } catch { void avisar("Não consegui conferir o lançamento.", "Confira a internet e tente de novo."); return; }
  if (g.gerado) {
    if (await confirmar("Desfazer a conciliação e excluir o lançamento?", {
      detalhe: `"${g.descricao.slice(0, 80)}" foi criado a partir deste extrato. Se ele ficasse no financeiro, lançar de novo duplicaria. Voltar mantém tudo como está.`, perigo: true, okTexto: "Desfazer e excluir",
    })) rodar(t.id, () => desconciliar(t.id, true));
    return;
  }
  if (await confirmar("Desfazer a conciliação?", { detalhe: "O lançamento continua no financeiro.", okTexto: "Desfazer" })) rodar(t.id, () => desconciliar(t.id));
}

function Linha({ t, aberta, ocupada, marcada, aoMarcar, aoAbrir, rodar }: { t: TransRow; aberta: boolean; ocupada: boolean; marcada: boolean; aoMarcar: () => void; aoAbrir: () => void; rodar: Rodar }) {
  const nome = t.descricao || "Sem descrição";
  // O que o sistema achou, do mais certo para o menos certo.
  const [titulo, sobre, atencao] = ocupada ? ["Gravando…", ""]
    : t.lancamento_id ? [t.lancamento ?? "Lançamento", "Conciliado"]
    : t.sugestao ? forte(t) ? [t.sugestao.nome, t.sugestao.sobre] : [t.sugestao.nome, `${t.sugestao.sobre}. ${t.sugestaoDias} dias de diferença: pode ser de outro mês`, true]
    : t.notaSugerida ? [t.notaSugerida, "Nota esperando lançamento"]
    : t.aprendida ? [t.aprendida.nome, `Lançado assim ${t.aprendida.vezes} vezes${t.aprendida.direto ? "" : ". É boleto: veja se não tem nota"}`]
    : ["", ""];
  const a = `, ${nome}, ${moedaBR(Math.abs(t.valor))}`;
  const botao = ocupada ? null
    : t.lancamento_id ? <button type="button" aria-label={`Desfazer${a}`} onClick={() => desfazer(t, rodar)} className="btn-mini">Desfazer</button>
    : forte(t) ? <button type="button" aria-label={`Conciliar${a}`} onClick={() => rodar(t.id, () => conciliar(t.id, t.sugestaoId!))} className="btn-grafite">Conciliar</button>
    : t.sugestaoId ? <button type="button" aria-label={`Conciliar assim mesmo${a}`} onClick={async () => { if (await confirmar(`Essa conta está a ${t.sugestaoDias} dias da data do extrato. Conciliar mesmo assim?`, { okTexto: "Conciliar" })) rodar(t.id, () => conciliar(t.id, t.sugestaoId!)); }} className="btn-mini text-left leading-tight">Conciliar assim mesmo</button>
    : t.notaSugeridaId ? <button type="button" aria-label={`Lançar a nota e conciliar${a}`} onClick={() => rodar(t.id, () => lancarNotaEConciliar(t.id, t.notaSugeridaId!))} className="btn-grafite">Lançar a nota</button>
    : t.aprendida?.direto ? <button type="button" aria-label={`Lançar em ${t.aprendida.nome}${a}`} onClick={() => rodar(t.id, () => gerarLancamentoDaTransacao(t.id, t.aprendida!.categoriaId))} className="btn-grafite">Lançar assim</button>
    : <button type="button" aria-label={`Lançar${a}`} onClick={aoAbrir} className="btn-mini">Lançar</button>;
  return (
    <li aria-busy={ocupada || undefined} className={`relative ${GRADE} min-h-[62px] px-4 py-2.5 ${linhaDaLista(aberta)} ${ocupada ? "opacity-60" : ""}`}>
      <span className="relative @max-[860px]:hidden">{certa(t) && !ocupada && <label className="-m-2 flex size-11 cursor-pointer items-center justify-center"><input type="checkbox" aria-label={`Marcar${a}`} checked={marcada} onChange={aoMarcar} className="size-5 accent-primaria" /></label>}</span>
      <span className="min-w-0"><button type="button" aria-expanded={aberta} disabled={ocupada} onClick={aoAbrir} className={NOME_DA_LINHA}>{nome}</button><span className="block text-[13.5px] text-texto-suave">{dataBR(t.data)}{t.banco ? `, ${t.banco}` : ""}</span></span>
      <b className={`whitespace-nowrap text-right font-numero text-[15.5px] font-semibold ${t.valor > 0 ? "text-ok-texto" : "text-texto"}`}>{comSinal(t.valor, true)}</b>
      <span className="min-w-0 @max-[860px]:col-span-2">{titulo ? <><b className="block text-[15px] font-semibold text-texto [overflow-wrap:anywhere]">{titulo}</b><span className={`block text-[13.5px] [overflow-wrap:anywhere] ${atencao ? "font-semibold text-aviso-texto" : "text-texto-suave"}`}>{sobre}</span></> : <span className="text-[14.5px] text-texto-suave">Nada parecido lançado</span>}</span>
      <span className="relative flex items-center gap-2 @[860px]:justify-end @max-[860px]:col-span-2">
        {botao}
        {certa(t) && !ocupada && <label className="ml-auto flex min-h-11 cursor-pointer items-center gap-2 text-[14.5px] text-texto-suave @[860px]:hidden"><input type="checkbox" aria-label={`Marcar${a}`} checked={marcada} onChange={aoMarcar} className="size-5 accent-primaria" />Marcar</label>}
      </span>
    </li>
  );
}

function Painel({ t, categorias, lancamentos, ocupada, aoMudar, aoFechar, rodar }: { t: TransRow; categorias: Cat[]; lancamentos: LancOpt[]; ocupada: boolean; aoMudar: () => void; aoFechar: () => void; rodar: Rodar }) {
  const entrada = t.valor > 0, total = Math.round(Math.abs(t.valor) * 100) / 100;
  const [modo, setModo] = useState<"novo" | "existe">("novo");
  const [cat, setCat] = useState(t.aprendida?.categoriaId ?? ""), [obs, setObs] = useState(""), [lanc, setLanc] = useState("");
  // Um pagamento só (fatura do cartão, compra no atacado) dividido em várias categorias.
  const [partes, setPartes] = useState<Parte[]>([]);
  const mudou = <T,>(set: (v: T) => void) => (v: T) => { set(v); aoMudar(); };
  const muda = (uid: number, p: Partial<Parte>) => { setPartes((l) => l.map((x) => (x.uid === uid ? { ...x, ...p } : x))); aoMudar(); };
  const nova = (categoriaId = ""): Parte => ({ uid: Date.now() + Math.random(), categoriaId, valor: "", descricao: "" });
  const cats = categorias.filter((c) => (c.tipo === "receita") === entrada).map((c) => ({ value: c.id, label: `${c.nome} (${c.grupo})` }));
  const lancs = lancamentos.filter((l) => (l.tipo === "receita") === entrada).map((l) => ({ value: l.id, label: l.label }));
  const falta = Math.round((total - partes.reduce((s, x) => s + dinheiroOuZero(x.valor), 0)) * 100) / 100;
  const pronto = partes.length ? partes.every((x) => x.categoriaId && (lerDinheiro(x.valor) ?? 0) > 0) && Math.abs(falta) < 0.005 : !!cat;
  const id = "titulo-movimento";

  async function excluir() {
    if (await confirmar("Excluir este movimento do extrato?", { detalhe: `${t.descricao || "Sem descrição"}, ${comSinal(t.valor)}, de ${dataBR(t.data)}. ${t.lancamento_id ? "O lançamento ligado a ele continua no financeiro. " : ""}Se importar o mesmo arquivo de novo, ele volta.`, perigo: true, okTexto: "Excluir" })) rodar(t.id, () => excluirTransacao(t.id));
  }
  const apagar = <button type="button" onClick={excluir} disabled={ocupada} className="btn-mini btn-perigo">Excluir do extrato</button>;

  return (
    <PainelAoLado rotuladoPor={id} aoFechar={aoFechar}>
      <CabecaPainel id={id} titulo={t.descricao || "Sem descrição"} sobre={<>{dataBR(t.data)}{t.banco ? `, ${t.banco}` : ""} <b className={`block font-numero text-[22px] ${entrada ? "text-ok-texto" : "text-texto"}`}>{comSinal(t.valor, true)}</b></>} aoFechar={aoFechar} />
      {t.lancamento_id ? (
        <>
          <Bloco titulo="Ligado a"><p className="text-[15.5px] font-semibold text-texto [overflow-wrap:anywhere]">{t.lancamento ?? "Lançamento"}</p></Bloco>
          <Bloco className="flex flex-wrap items-center justify-between gap-3">{apagar}<button type="button" onClick={() => desfazer(t, rodar)} disabled={ocupada} className="btn-mini">Desfazer</button></Bloco>
        </>
      ) : (
        <>
          <Bloco className="min-h-0 flex-1 space-y-3 overflow-y-auto">
            <div role="group" aria-label="O que fazer" className="flex flex-wrap gap-2"><Escolha ligado={modo === "novo"} aoTocar={() => setModo("novo")}>Lançar novo</Escolha><Escolha ligado={modo === "existe"} aoTocar={() => setModo("existe")}>Já está lançado</Escolha></div>
            {modo === "existe" ? (
              <div><label htmlFor="mov-lanc" className="mb-1 block text-[14px] text-texto-suave">Lançamento, por nome ou valor</label><Combobox id="mov-lanc" options={lancs} value={lanc} onChange={mudou(setLanc)} placeholder="Buscar lançamento" className="campo w-full" /></div>
            ) : (
              <>
                {!partes.length && <div><label htmlFor="mov-cat" className="mb-1 block text-[14px] text-texto-suave">Categoria {entrada ? "da receita" : "da despesa"}</label><Combobox id="mov-cat" options={cats} value={cat} onChange={mudou(setCat)} placeholder="Buscar categoria" className="campo w-full" /></div>}
                <Campo rotulo="Observação"><input value={obs} onChange={(e) => mudou(setObs)(e.target.value)} placeholder={t.descricao ?? "Se precisar"} className="campo w-full" /></Campo>
                {partes.map((x, i) => (
                  <fieldset key={x.uid} className="space-y-2 rounded-controle bg-superficie-suave p-3">
                    <legend className="sr-only">Parte {i + 1}</legend>
                    <Combobox options={cats} value={x.categoriaId} onChange={(v) => muda(x.uid, { categoriaId: v })} placeholder={`Categoria da parte ${i + 1}`} className="campo w-full" />
                    <div className="flex items-center gap-2">
                      <input aria-label={`O que é a parte ${i + 1}`} value={x.descricao} onChange={(e) => muda(x.uid, { descricao: e.target.value })} placeholder="O que é (opcional)" className="campo min-w-0 flex-1" />
                      <input inputMode="decimal" aria-label={`Valor da parte ${i + 1}`} value={x.valor} onChange={(e) => muda(x.uid, { valor: e.target.value })} placeholder="0,00" className="campo w-24 text-right font-numero" />
                      <button type="button" aria-label={`Tirar a parte ${i + 1}`} onClick={() => setPartes((l) => l.filter((y) => y.uid !== x.uid))} className="btn-icone"><Icone nome="fechar" tamanho={18} /></button>
                    </div>
                  </fieldset>
                ))}
                {partes.length > 0 && <p role="status" className={`text-[14.5px] font-semibold ${Math.abs(falta) < 0.005 ? "text-ok-texto" : "text-aviso-texto"}`}>{Math.abs(falta) < 0.005 ? "Fechou o valor" : falta > 0 ? `Falta ${moedaBR(falta)}` : `Passou ${moedaBR(-falta)}`}</p>}
                <div className="flex flex-wrap gap-2">
                  <button type="button" onClick={() => { aoMudar(); setPartes((l) => (l.length ? [...l, nova()] : [nova(cat), nova()])); }} className="btn-mini"><Icone nome="novo" tamanho={16} />{partes.length ? "Mais uma categoria" : "Dividir em mais categorias"}</button>
                  {partes.length > 0 && <button type="button" onClick={() => setPartes([])} className="btn-mini">Não dividir</button>}
                </div>
              </>
            )}
          </Bloco>
          <Bloco className="flex flex-wrap items-center justify-between gap-3">
            {apagar}
            {modo === "existe" ? <button type="button" disabled={ocupada || !lanc} onClick={() => rodar(t.id, () => conciliar(t.id, lanc))} className="btn-principal">Conciliar</button>
              : <button type="button" disabled={ocupada || !pronto} onClick={() => rodar(t.id, () => gerarLancamentoDaTransacao(t.id, cat, obs, partes.length ? partes.map((x) => ({ categoriaId: x.categoriaId, valor: dinheiroOuZero(x.valor), descricao: x.descricao })) : undefined))} className="btn-principal">Lançar {moedaBR(total)}</button>}
          </Bloco>
        </>
      )}
    </PainelAoLado>
  );
}
