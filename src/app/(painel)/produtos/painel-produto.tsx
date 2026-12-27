"use client";

// Cadastro do produto no painel ao lado da lista (Etapa 8, dez/2026). As três abas
// são o mesmo formulário: Salvar grava tudo, de qualquer aba.
import { useEffect, useRef, useState } from "react";
import { BotaoAcao } from "@/components/enviar";
import { ChaveForm } from "@/components/chave";
import { confirmar } from "@/components/dialogo";
import { PainelAoLado, painelCabeAoLado } from "@/components/painel-ao-lado";
import type { Categoria, Produto } from "@/lib/types";
import { camposDoProduto, conferirProduto, mudouAlgo, rotuloFornecedores, type AbaProduto, type CamposProduto, type LigadosDoProduto } from "@/lib/produtos-tela";
import { salvarProduto } from "./actions";

const UNIDADES = ["un", "kg", "g", "L", "ml", "cx", "pct", "fardo", "dz", "saco", "bandeja"];
const ABAS: [AbaProduto, string][] = [["basico", "Básico"], ["contagem", "Contagem"], ["fiscal", "Fiscal"]];

function Campo({ rotulo, dica, children, para }: { rotulo: string; dica?: React.ReactNode; para: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <label htmlFor={para} className="mb-1.5 block text-sm font-semibold text-texto-suave">{rotulo}</label>
      {children}
      {dica && <p className="mt-1.5 text-sm text-texto-suave">{dica}</p>}
    </div>
  );
}

export function PainelProduto({ produto, categorias, ligados, aoSujar, aoFechar, aoSalvar, aoDesativar, aoVerFornecedores }: {
  /** Sem ele, é um produto novo. Troque a `key` ao trocar de produto. */
  produto?: Produto;
  categorias: Categoria[];
  ligados?: LigadosDoProduto;
  /** Tem mudança não gravada? (a tela pergunta antes de trocar de produto) */
  aoSujar: (sujo: boolean) => void;
  aoFechar: () => void;
  aoSalvar: (id: string | null, nome: string, aviso?: string) => void;
  aoDesativar: (p: Produto) => Promise<void>;
  aoVerFornecedores: (p: Produto) => void;
}) {
  const [aba, setAba] = useState<AbaProduto>("basico");
  const [codigo] = useState(() => crypto.randomUUID());
  // Só o que a pessoa mexeu; o resto segue o que está gravado (o ideal pode mudar
  // na lista com o painel aberto).
  const [mexido, setMexido] = useState<Partial<CamposProduto>>({});
  // Entre gravar e a lista chegar atualizada, o "gravado" é o que acabou de ir.
  const [enviado, setEnviado] = useState<{ sobre: Produto | undefined; campos: CamposProduto } | null>(null);
  const [falta, setFalta] = useState<string | null>(null);
  const [recado, setRecado] = useState<string | null>(null);
  const [gravando, setGravando] = useState(false);
  const campoNome = useRef<HTMLInputElement>(null);

  const base = enviado && enviado.sobre === produto ? enviado.campos : camposDoProduto(produto);
  const c: CamposProduto = { ...base, ...mexido };
  const sujo = mudouAlgo(base, c);
  useEffect(() => { aoSujar(sujo); }, [sujo, aoSujar]);
  useEffect(() => () => aoSujar(false), [aoSujar]);
  // Produto novo no computador já começa no nome. No celular, sem abrir o teclado.
  const novo = !produto;
  useEffect(() => { if (novo && painelCabeAoLado()) campoNome.current?.focus({ preventScroll: true }); }, [novo]);

  const mudar = (k: keyof CamposProduto, v: string | boolean) => { setMexido((m) => ({ ...m, [k]: v })); setRecado(null); setFalta(null); };
  const texto = (k: Exclude<keyof CamposProduto, "contagem_sim_nao" | "tem_st">, mais?: React.ComponentProps<"input">) => (
    <input id={`prod-${k}`} autoComplete="off" value={c[k]} onChange={(e) => mudar(k, e.target.value)} className="campo w-full" {...mais} />
  );

  async function fechar() {
    if (gravando) return;
    if (sujo && !(await confirmar("Fechar sem salvar?", { detalhe: "O que você mudou se perde.", okTexto: "Fechar sem salvar" }))) return;
    aoFechar();
  }

  async function salvar() {
    if (gravando) return;
    setRecado(null);
    const erro = conferirProduto(c);
    if (erro) { setFalta(erro.mensagem); setAba(erro.aba); return; }
    setFalta(null);
    setGravando(true);
    const fd = new FormData();
    if (produto) fd.set("id", produto.id);
    else fd.set("codigo_novo", codigo);
    // Não aparece na tela, mas segue guardado.
    fd.set("estoque_minimo", String(produto?.estoque_minimo ?? 0));
    for (const [k, v] of Object.entries(c)) if (v !== false) fd.set(k, v === true ? "on" : v);
    try {
      const r = await salvarProduto(fd);
      if (!r.ok) { setFalta(`Não salvei. ${r.mensagem}`); return; }
      setEnviado({ sobre: produto, campos: c });
      setMexido({});
      setRecado("Salvo.");
      aoSalvar(r.id, c.nome.trim(), r.aviso);
    } catch (e) {
      // Sem permissão ou sessão vencida: o Next troca de tela por conta própria.
      if (String((e as { digest?: unknown } | null)?.digest ?? "").startsWith("NEXT_")) throw e;
      setFalta("Não salvei. Confira a internet e toque em Salvar de novo.");
    } finally {
      setGravando(false);
    }
  }

  const forn = rotuloFornecedores(ligados);
  return (
    <PainelAoLado rotuladoPor="titulo-produto" aoFechar={fechar}>
      <form noValidate onSubmit={(e) => { e.preventDefault(); void salvar(); }} className="flex min-h-0 flex-1 flex-col">
        <div className="flex shrink-0 items-start justify-between gap-3 px-5 pb-3 pt-5">
          <h2 id="titulo-produto" className="min-w-0 self-center font-numero text-xl font-bold tracking-apertada text-texto [overflow-wrap:anywhere]">{produto?.nome ?? "Novo produto"}</h2>
          <button type="button" data-fechar onClick={fechar} className="btn-mini shrink-0">Fechar</button>
        </div>
        <div role="group" aria-label="Partes do cadastro" className="flex shrink-0 gap-1.5 px-5 pb-3">
          {ABAS.map(([v, nome]) => <button key={v} type="button" aria-pressed={aba === v} onClick={() => setAba(v)} className="filtro">{nome}</button>)}
        </div>

        <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-5 pb-4 pt-1 *:shrink-0 [&>label]:border-t-0">
          {aba === "basico" && (
            <>
              <Campo rotulo="Nome" para="prod-nome">{texto("nome", { ref: campoNome, maxLength: 120 })}</Campo>
              <Campo rotulo="Categoria" para="prod-categoria_id">
                <select id="prod-categoria_id" value={c.categoria_id} onChange={(e) => mudar("categoria_id", e.target.value)} className="campo w-full">
                  <option value="">Sem categoria</option>
                  {categorias.map((x) => <option key={x.id} value={x.id}>{x.nome}</option>)}
                </select>
              </Campo>
              <div className="grid grid-cols-2 gap-2.5">
                <Campo rotulo="Unidade" para="prod-unidade">
                  <select id="prod-unidade" value={c.unidade} onChange={(e) => mudar("unidade", e.target.value)} className="campo w-full">
                    {(UNIDADES.includes(c.unidade) ? UNIDADES : [c.unidade, ...UNIDADES]).map((u) => <option key={u} value={u}>{u}</option>)}
                  </select>
                </Campo>
                <Campo rotulo="Estoque ideal" para="prod-estoque_ideal">{texto("estoque_ideal", { inputMode: "decimal", placeholder: "0" })}</Campo>
              </div>
              <p className="-mt-2 text-sm text-texto-suave">Quanto você quer ter sempre. A cotação sugere o ideal menos o que foi contado.</p>
              <div>
                <p className="mb-1.5 text-sm font-semibold text-texto-suave">Fornecedores</p>
                {produto ? (
                  <>
                    <button type="button" onClick={() => aoVerFornecedores(produto)} className={`btn-mini w-full justify-start ${forn.falta ? "btn-perigo" : ""}`} style={{ minHeight: 48 }}>
                      {forn.texto}{produto.exclusivo ? ", exclusivo" : ""}: {forn.falta ? "escolher" : "trocar"}
                    </button>
                    <p className="mt-1.5 text-sm text-texto-suave">{forn.falta ? "Assim ele não vai para ninguém na cotação." : "Aqui também se marca o exclusivo. Grava na hora."}</p>
                  </>
                ) : <p className="text-sm text-texto-suave">Os que atendem a categoria entram sozinhos. Depois de salvar dá para trocar.</p>}
              </div>
              <Campo rotulo="Observação" para="prod-observacoes">
                <textarea id="prod-observacoes" rows={2} placeholder="Opcional" value={c.observacoes} onChange={(e) => mudar("observacoes", e.target.value)} className="campo w-full" />
              </Campo>
            </>
          )}

          {aba === "contagem" && (
            <>
              <ChaveForm rotulo="Só perguntar se precisa comprar" detalhe="Para item difícil de contar. Quem conta responde “precisa comprar” ou “tem o suficiente”." ligado={c.contagem_sim_nao} aoMudar={(v) => mudar("contagem_sim_nao", v)} />
              <Campo rotulo="Unidades por fardo" para="prod-fardo" dica="A sugestão de compra fecha fardos inteiros. Vazio: compra por unidade.">{texto("fardo", { inputMode: "numeric", placeholder: "Por exemplo 12" })}</Campo>
              <Campo rotulo="Tamanhos da embalagem" para="prod-tamanhos" dica="Só se vem em vários. Na contagem cada caixa diz o tamanho e aparece quanto dá: 3 de 1 kg e 2 de 1,7 kg são 6,4 kg.">
                <div className="flex gap-2">
                  {texto("tamanhos", { placeholder: "1; 1,04; 1,7" })}
                  <select value={c.medida} onChange={(e) => mudar("medida", e.target.value)} aria-label="Medida dos tamanhos" className="campo w-20 shrink-0"><option value="kg">kg</option><option value="L">L</option></select>
                </div>
              </Campo>
              <fieldset>
                <legend className="mb-1.5 text-sm font-semibold text-texto-suave">Validade depois de aberto, em dias</legend>
                <div className="grid grid-cols-3 gap-2">
                  {([["validade_congelado", "Congelado"], ["validade_resfriado", "Resfriado"], ["validade_ambiente", "Ambiente"]] as const).map(([k, nome]) => (
                    <div key={k}>{texto(k, { inputMode: "numeric" })}<label htmlFor={`prod-${k}`} className="mt-1 block text-center text-sm text-texto-suave">{nome}</label></div>
                  ))}
                </div>
                <p className="mt-1.5 text-sm text-texto-suave">Usada nas etiquetas.</p>
              </fieldset>
            </>
          )}

          {aba === "fiscal" && (
            <>
              <ChaveForm rotulo="Tem ICMS-ST" detalhe="Na cotação, o fornecedor diz se a ST já está no preço e qual a %." ligado={c.tem_st} aoMudar={(v) => mudar("tem_st", v)} />
              {c.tem_st && <Campo rotulo="% de ST padrão" para="prod-st_pct_padrao" dica="Opcional. Já vem preenchida para o fornecedor.">{texto("st_pct_padrao", { inputMode: "decimal", placeholder: "Por exemplo 17" })}</Campo>}
              <div className="grid grid-cols-2 gap-2.5">
                <Campo rotulo="NCM" para="prod-ncm">{texto("ncm", { placeholder: "21069090" })}</Campo>
                <Campo rotulo="CFOP" para="prod-cfop">{texto("cfop", { placeholder: "5102" })}</Campo>
                <Campo rotulo="CSOSN" para="prod-csosn">{texto("csosn", { placeholder: "102" })}</Campo>
                <Campo rotulo="CEST, se tiver ST" para="prod-cest">{texto("cest")}</Campo>
                <Campo rotulo="Origem" para="prod-origem">{texto("origem", { placeholder: "0" })}</Campo>
              </div>
              <p className="text-sm text-texto-suave">Quem informa é o contador. Usado na nota fiscal; pode ficar em branco por enquanto.</p>
            </>
          )}
        </div>

        <div className="flex shrink-0 flex-col gap-2.5 border-t border-borda px-5 pb-5 pt-3.5">
          {recado && !sujo && <p role="status" className="rounded-controle bg-ok-fundo px-3 py-2.5 text-sm font-semibold text-ok-texto">{recado}</p>}
          {falta && <p role="alert" className="rounded-controle bg-urgente-fundo px-3 py-2.5 text-sm font-semibold text-urgente-texto">{falta}</p>}
          <div className="flex items-center gap-2.5">
            {produto && <BotaoAcao aoClicar={() => aoDesativar(produto)} disabled={gravando} className="btn-mini min-h-[54px] shrink-0">Desativar</BotaoAcao>}
            <button type="submit" disabled={gravando} className="btn-principal min-w-0 flex-1 text-[17px]" style={{ height: 54 }}>{gravando ? "Salvando…" : "Salvar"}</button>
          </div>
        </div>
      </form>
    </PainelAoLado>
  );
}
