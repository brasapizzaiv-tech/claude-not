"use client";

import { useState } from "react";
import { numeroBR } from "@/lib/format";
import { lerDinheiro } from "@/lib/dinheiro";
import { useRouter } from "next/navigation";
import { Combobox, type ComboOpt } from "@/components/combobox";
import { BotaoAcao } from "@/components/enviar";
import { Icone } from "@/components/icone";
import { avisar, confirmar } from "@/components/dialogo";
import { Campo, Etiqueta } from "@/components/pecas";
import { moedaBR } from "@/lib/format";
import { linhaFecha, UNIDADES_RASCUNHO, type LinhaRascunho } from "@/lib/rascunho";
import { lerRascunhoFoto, salvarRascunho } from "../actions";

// Cada célula guarda o texto digitado (com vírgula); a conta é feita na hora.
type Linha = {
  id: number;
  escrito: string;
  descricao: string;
  produto: string | null;
  qtd: string;
  unidade: string;
  valor_unit: string;
  valor_total: string;
  duvida: string | null;
};

const hojeSP = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
const somarDias = (iso: string, n: number) => {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
/** Segunda-feira da semana do dia (semana do CMV: segunda → domingo). */
const segundaDe = (iso: string) => somarDias(iso, -((new Date(`${iso}T12:00:00Z`).getUTCDay() + 6) % 7));
const ddmm = (iso: string) => iso.split("-").reverse().slice(0, 2).join("/");
const paraTexto = (n: number, casas: number) =>
  n ? n.toLocaleString("pt-BR", { minimumFractionDigits: casas === 3 ? 0 : 2, maximumFractionDigits: casas }) : "";
// Valor da folha: vazio é zero, o que não dá pra entender é NaN (a linha fica marcada).
const paraDinheiro = (s: string) => (s.trim() ? lerDinheiro(s) ?? NaN : 0);
// Quantidade: aqui "1.250" é 1,25 kg, não mil duzentos e cinquenta.
const paraQtd = (s: string) => (!s.trim() ? 0 : /^[\d\s.,]+$/.test(s) ? numeroBR(s) : NaN);

const MAX_FOLHAS = 4;
// A server action aceita até 1 MB por envio: as folhas dividem esse espaço.
const LIMITE_ENVIO = 950_000;

/** Foto do celular é grande: reduz pra caber no envio (JPG; diminui até caber). */
async function reduzir(arquivo: File, maxBytes: number): Promise<Blob> {
  const img = await createImageBitmap(arquivo);
  try {
    for (const lado of [1800, 1500, 1250]) {
      const escala = Math.min(1, lado / Math.max(img.width, img.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(img.width * escala);
      canvas.height = Math.round(img.height * escala);
      canvas.getContext("2d")!.drawImage(img, 0, 0, canvas.width, canvas.height);
      for (const q of [0.85, 0.75, 0.65]) {
        const blob = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, "image/jpeg", q));
        if (blob && blob.size < maxBytes) return blob;
      }
    }
  } finally {
    img.close();
  }
  throw new Error("grande");
}

let proximoId = 1;

export function LerRascunho({ fornecedores }: { fornecedores: { id: string; nome: string }[] }) {
  const router = useRouter();
  const opcoes: ComboOpt[] = fornecedores.map((f) => ({ value: f.id, label: f.nome }));
  const [fornecedor, setFornecedor] = useState(() => opcoes.find((o) => /horti|frut/i.test(o.label) && !/inativo/.test(o.label))?.value ?? "");
  // O rascunho chega no fim de semana: até terça, o padrão é a semana passada.
  const [semana, setSemana] = useState(() => segundaDe(somarDias(hojeSP(), -2)));
  const semanas = Array.from({ length: 8 }, (_, i) => somarDias(segundaDe(hojeSP()), -7 * i));
  const [folhas, setFolhas] = useState<{ id: number; arquivo: File; url: string }[]>([]);
  const [linhas, setLinhas] = useState<Linha[]>([]);
  const [totalEscrito, setTotalEscrito] = useState<number | null>(null);
  const [observacao, setObservacao] = useState<string | null>(null);
  const [lendo, setLendo] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  function juntarFolhas(arquivos: FileList | null) {
    if (!arquivos) return;
    setErro(null);
    const novas = [...arquivos].map((arquivo) => ({ id: proximoId++, arquivo, url: URL.createObjectURL(arquivo) }));
    setFolhas((v) => {
      const todas = [...v, ...novas];
      if (todas.length > MAX_FOLHAS) setErro(`No máximo ${MAX_FOLHAS} folhas por rascunho.`);
      for (const f of todas.slice(MAX_FOLHAS)) URL.revokeObjectURL(f.url);
      return todas.slice(0, MAX_FOLHAS);
    });
  }

  function tirarFolha(id: number) {
    setFolhas((v) => {
      const f = v.find((x) => x.id === id);
      if (f) URL.revokeObjectURL(f.url);
      return v.filter((x) => x.id !== id);
    });
  }

  /** Todas as folhas vão juntas numa leitura só (o total da última vale pelo rascunho). */
  async function lerFolhas() {
    if (folhas.length === 0) return;
    if (linhas.length && !(await confirmar("Ler de novo? As linhas lidas e corrigidas até agora serão trocadas.", { okTexto: "Ler de novo" }))) return;
    setErro(null);
    setLendo(true);
    try {
      const fd = new FormData();
      for (const f of folhas) fd.append("foto", await reduzir(f.arquivo, Math.floor(LIMITE_ENVIO / folhas.length)), "folha.jpg");
      const r = await lerRascunhoFoto(fd);
      if (!r.ok) { setErro(r.erro); return; }
      setLinhas(r.leitura.linhas.map((l) => ({
        id: proximoId++,
        escrito: l.escrito,
        descricao: l.descricao,
        produto: l.produto,
        qtd: paraTexto(l.qtd, 3),
        unidade: l.unidade,
        valor_unit: paraTexto(l.valor_unit, 2),
        valor_total: paraTexto(l.valor_total, 2),
        duvida: l.duvida,
      })));
      setTotalEscrito(r.leitura.totalEscrito);
      setObservacao(r.leitura.observacao);
      if (r.leitura.data && r.leitura.data <= hojeSP()) setSemana(segundaDe(r.leitura.data));
    } catch {
      setErro("Não consegui abrir as fotos. Tire de novo (JPG ou PNG) e tente outra vez.");
    } finally {
      setLendo(false);
    }
  }

  const mudar = (id: number, campo: keyof Linha, valor: string) =>
    setLinhas((v) => v.map((l) => (l.id === id ? { ...l, [campo]: valor, ...(campo === "descricao" ? { produto: null } : {}) } : l)));

  const contas = linhas.map((l) => {
    const qtd = paraQtd(l.qtd);
    const unit = paraDinheiro(l.valor_unit);
    const total = paraDinheiro(l.valor_total);
    const ok = qtd > 0 && total > 0 && unit >= 0 && linhaFecha({ qtd, valor_unit: unit, valor_total: total });
    return { qtd, unit, total, ok, conta: Math.round(qtd * unit * 100) / 100 };
  });
  const soma = Math.round(contas.reduce((s, c) => s + (Number.isFinite(c.total) ? c.total : 0), 0) * 100) / 100;
  const difTotal = totalEscrito != null ? Math.round((soma - totalEscrito) * 100) / 100 : null;
  const problemas = contas.filter((c) => !c.ok).length;

  async function salvar() {
    if (!fornecedor) return avisar("Escolha o fornecedor.");
    if (problemas > 0) return avisar(problemas === 1 ? "Uma linha está com a conta que não fecha." : `${problemas} linhas estão com a conta que não fecha.`, "Corrija a quantidade, o preço ou o total (o que estiver errado na foto) antes de salvar.");
    if (difTotal != null && Math.abs(difTotal) > 0.05) {
      const seguir = await confirmar(
        `A soma das linhas dá ${moedaBR(soma)}, mas a folha diz ${moedaBR(totalEscrito!)}.`,
        { detalhe: "Pode ser erro de conta de quem escreveu, ou alguma linha lida errado. Salvar assim mesmo?", okTexto: "Salvar assim" },
      );
      if (!seguir) return;
    }
    const r = await salvarRascunho({
      fornecedorId: fornecedor,
      semana,
      linhas: linhas.map((l, i): LinhaRascunho => ({
        escrito: l.escrito,
        descricao: l.descricao,
        produto: l.produto,
        qtd: contas[i].qtd,
        unidade: l.unidade,
        valor_unit: contas[i].unit,
        valor_total: contas[i].total,
        duvida: null,
      })),
    });
    if (!r.ok) return avisar(r.erro);
    router.push(`/notas/${r.notaId}`);
  }

  return (
    <div className="grid gap-4">
      <div className="cartao grid gap-4 p-5 md:grid-cols-2">
        <div>
          <p className="mb-1 text-xs font-medium text-texto-suave"><label htmlFor="fornecedor-rascunho">Fornecedor</label></p>
          <Combobox id="fornecedor-rascunho" options={opcoes} value={fornecedor} onChange={setFornecedor} placeholder="Escolher o fornecedor" className="campo w-full" />
        </div>
        <Campo rotulo="Semana da compra" dica="Entra no CMV dessa semana, de segunda a domingo.">
          <select value={semana} onChange={(e) => setSemana(e.target.value)} className="campo w-full">
            {semanas.map((s, i) => <option key={s} value={s}>{ddmm(s)} a {ddmm(somarDias(s, 6))}{i === 0 ? " (esta semana)" : i === 1 ? " (semana passada)" : ""}</option>)}
          </select>
        </Campo>

        <section aria-labelledby="titulo-folhas" className="md:col-span-2">
          <h2 id="titulo-folhas" className="text-[15.5px] font-semibold text-texto">Folhas</h2>
          <p className="mb-3 mt-0.5 text-[13.5px] text-texto-suave">Uma foto por folha, de cima, com luz e a folha inteira. Todas são lidas juntas, até {MAX_FOLHAS}.</p>
          <div className="flex flex-wrap items-start gap-3">
            {folhas.map((f, i) => (
              <figure key={f.id} className="relative w-28">
                {/* eslint-disable-next-line @next/next/no-img-element -- prévia local da foto escolhida */}
                <img src={f.url} alt={`Folha ${i + 1}`} className="h-36 w-28 rounded-controle object-cover" />
                <figcaption className="mt-1 text-center text-[13.5px] text-texto-suave">Folha {i + 1}</figcaption>
                <button type="button" aria-label={`Tirar a folha ${i + 1}`} onClick={() => tirarFolha(f.id)} disabled={lendo} className="btn-icone absolute right-1 top-1"><Icone nome="fechar" tamanho={17} /></button>
              </figure>
            ))}
            {folhas.length < MAX_FOLHAS && (
              <label className={`flex h-36 w-28 cursor-pointer flex-col items-center justify-center gap-2 rounded-controle border border-dashed border-borda-forte px-2 text-center text-sm font-semibold text-texto hover:bg-superficie-suave has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 ${lendo ? "pointer-events-none opacity-60" : ""}`}>
                <Icone nome="camera" tamanho={22} />
                {folhas.length ? "Mais uma folha" : "Tirar ou escolher a foto"}
                <input type="file" accept="image/*" multiple className="sr-only" disabled={lendo} onChange={(e) => { juntarFolhas(e.target.files); e.target.value = ""; }} />
              </label>
            )}
          </div>
          {folhas.length > 0 && (
            <button type="button" onClick={() => void lerFolhas()} disabled={lendo} aria-busy={lendo || undefined} className={`${linhas.length > 0 ? "btn-secundario" : "btn-principal"} mt-4`}>
              {lendo && <Icone nome="esperando" tamanho={17} className="animate-spin" />}
              {lendo ? "Lendo, até 1 minuto…" : linhas.length > 0 ? "Ler de novo" : folhas.length > 1 ? `Ler as ${folhas.length} folhas` : "Ler a folha"}
            </button>
          )}
        </section>
      </div>

      {erro && <p role="alert" className="rounded-controle bg-urgente-fundo px-4 py-3 text-[15px] text-urgente-texto">{erro}</p>}
      {observacao && <p className="rounded-controle bg-info-fundo px-4 py-3 text-[15px] text-info-texto">{observacao}</p>}

      {linhas.length > 0 && (
        <section aria-labelledby="titulo-lido" className="@container cartao">
          <div className="flex flex-wrap items-center justify-between gap-3 px-5 pb-3 pt-4">
            <h2 id="titulo-lido" className="font-numero text-lg font-bold text-texto">O que o sistema leu</h2>
            {problemas > 0 && <Etiqueta tom="urgente">{problemas === 1 ? "Uma linha não fecha" : `${problemas} linhas não fecham`}</Etiqueta>}
          </div>
          <ul>
            {linhas.map((l, i) => {
              const c = contas[i];
              return (
                <li key={l.id} className={`grid grid-cols-[repeat(3,minmax(0,1fr))_44px] items-start gap-x-2.5 gap-y-2 border-t border-borda px-5 py-3 @[860px]:grid-cols-[minmax(0,1fr)_100px_88px_110px_120px_44px] ${c.ok ? "" : "bg-destaque"}`}>
                  <Campo rotulo="Produto" className="col-span-3 @[860px]:col-span-1"><input value={l.descricao} aria-label={`Produto da linha ${i + 1}`} onChange={(e) => mudar(l.id, "descricao", e.target.value)} className="campo w-full" /></Campo>
                  <button type="button" aria-label={`Tirar a linha ${i + 1}`} onClick={() => setLinhas((v) => v.filter((x) => x.id !== l.id))} className="btn-icone mt-5 @[860px]:order-last"><Icone nome="fechar" tamanho={17} /></button>
                  <Campo rotulo="Quantidade"><input inputMode="decimal" value={l.qtd} aria-label={`Quantidade da linha ${i + 1}`} onChange={(e) => mudar(l.id, "qtd", e.target.value)} className="campo w-full text-right font-numero" /></Campo>
                  <Campo rotulo="Unidade"><select value={l.unidade} aria-label={`Unidade da linha ${i + 1}`} onChange={(e) => mudar(l.id, "unidade", e.target.value)} className="campo w-full">{UNIDADES_RASCUNHO.map((u) => <option key={u} value={u}>{u}</option>)}</select></Campo>
                  <Campo rotulo="Preço"><input inputMode="decimal" value={l.valor_unit} aria-label={`Preço da linha ${i + 1}`} onChange={(e) => mudar(l.id, "valor_unit", e.target.value)} className="campo w-full text-right font-numero" /></Campo>
                  <Campo rotulo="Total" className="col-span-3 @[860px]:col-span-1"><input inputMode="decimal" value={l.valor_total} aria-label={`Total da linha ${i + 1}`} onChange={(e) => mudar(l.id, "valor_total", e.target.value)} className="campo w-full text-right font-numero" /></Campo>
                  <div className="col-span-full flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[13.5px] text-texto-suave">
                    <span>Na folha: “{l.escrito}”</span>
                    {l.produto && <span>No cadastro: {l.produto}</span>}
                    {l.duvida && <span className="text-texto"><Icone nome="duvida" tamanho={14} className="mr-1" />{l.duvida}</span>}
                    {!c.ok && Number.isFinite(c.conta) && c.conta > 0 && <button type="button" className="btn-mini" onClick={() => mudar(l.id, "valor_total", paraTexto(c.conta, 2))}>A conta dá {moedaBR(c.conta)}: usar</button>}
                  </div>
                </li>
              );
            })}
          </ul>
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-borda px-5 py-4">
            <button type="button" className="btn-mini" onClick={() => setLinhas((v) => [...v, { id: proximoId++, escrito: "(digitado)", descricao: "", produto: null, qtd: "", unidade: "KG", valor_unit: "", valor_total: "", duvida: null }])}>Mais uma linha</button>
            <div className="flex flex-wrap items-center gap-3 text-[15px]">
              {totalEscrito != null && (Math.abs(difTotal ?? 0) <= 0.05 ? <Etiqueta tom="ok">Bate com a folha</Etiqueta> : <Etiqueta tom="urgente">A folha diz {moedaBR(totalEscrito)}</Etiqueta>)}
              <span className="text-texto-suave">{linhas.length} {linhas.length === 1 ? "item" : "itens"}</span>
              <span className="numero-grande text-2xl">{moedaBR(soma)}</span>
            </div>
          </div>
        </section>
      )}

      {linhas.length > 0 && (
        <div className="flex flex-wrap justify-end gap-2.5">
          <button type="button" className="btn-secundario" onClick={async () => { if (await confirmar("Tirar todas as linhas lidas?", { okTexto: "Começar de novo" })) { setLinhas([]); setTotalEscrito(null); setObservacao(null); } }}>Começar de novo</button>
          <BotaoAcao className="btn-principal" aoClicar={salvar}>Salvar em Notas</BotaoAcao>
        </div>
      )}
    </div>
  );
}
