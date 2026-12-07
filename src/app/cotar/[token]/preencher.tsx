"use client";

import { Icone } from "@/components/icone";
import { confirmar, avisar } from "@/components/dialogo";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { createClient } from "@/lib/supabase/client";
import { dataBR } from "@/lib/format";
import { salvarPrecosPublico, removerItemPublico, urlParaFoto, type DadosCotacao } from "./actions";
import { textoFalta, textoPrazo, venceu } from "@/lib/cotacao-prazo";
import { compararComCompra, type Comprado } from "@/lib/cotacao-compra";
import { custoComSt } from "@/lib/st";

export type LinhaPreco = {
  produto_id: string;
  nome: string;
  unidade: string;
  marca: string | null;
  qtd: number;
  preco_unit: number | null;
  disponivel: boolean;
  foto_url: string | null;
  embalagem: string | null;
  tamanho_embalagem: string | null;
  observacao: string | null;
  tem_st: boolean;
  st_pct_padrao: number | null;
  st_inclusa: boolean | null;
  st_pct: number | null;
  extras?: {
    id: string;
    marca: string | null;
    preco_unit: number | null;
    embalagem: string | null;
    tamanho_embalagem: string | null;
    observacao: string | null;
    st_inclusa: boolean | null;
    st_pct: number | null;
  }[];
  /** O que ESTE fornecedor mandou na última cotação (migration 0337). */
  anterior?: Anterior | null;
  /** Por quanto compramos o item de OUTRO fornecedor na última vez (migration 0346). */
  comprado?: Comprado | null;
};

type Anterior = {
  data: string;
  preco_unit: number;
  embalagem: string | null;
  tamanho_embalagem: string | null;
  st_inclusa: boolean | null;
  st_pct: number | null;
  observacao?: string | null;
  foto_url?: string | null;
  extras: {
    marca: string | null;
    preco_unit: number | null;
    embalagem: string | null;
    tamanho_embalagem: string | null;
    observacao: string | null;
    st_inclusa: boolean | null;
    st_pct: number | null;
  }[];
};

// Preço como o fornecedor digitaria: 89.9 → "89,90"; 12.345 → "12,345".
const precoTexto = (v: number) =>
  v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 4, useGrouping: false });
const igualTexto = (a: string | null | undefined, b: string | null | undefined) =>
  (a ?? "").trim().toLowerCase() === (b ?? "").trim().toLowerCase();

// Oferta extra (outra marca) editável no formulário.
type ExtraLinha = {
  marca: string;
  preco: string;
  embalagem: string;
  tamanho: string;
  obs: string;
  st_inclusa: boolean;
  st_pct: string;
};

type Meta = {
  prazo_entrega: string;
  pedido_minimo: string;
  condicao_pagamento: string;
  observacao: string;
  promocao_texto: string;
  promocao_foto: string;
};

const EMBALAGENS = ["Unidade", "Fardo", "Caixa", "Pacote", "Kg", "Dúzia", "Saco", "Bandeja", "Litro"];

const campo =
  "rounded-controle border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 focus:border-orange-500 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100";

export function CotarPreencher({
  token,
  descricao,
  fornecedor,
  prazo,
  fechada: fechadaInicial,
  respostasAte = null,
  produtos,
  outros,
  meta,
  jaEnviadoEm,
}: {
  token: string;
  descricao: string;
  fornecedor: string;
  prazo: string | null;
  fechada: boolean;
  /** Prazo pra responder (migration 0247). */
  respostasAte?: string | null;
  produtos: LinhaPreco[];
  outros: LinhaPreco[];
  meta: Meta;
  jaEnviadoEm?: string | null;
}) {
  // Itens que ele já fornece + os "outros" da cotação (que ele pode incluir).
  const todos = [...produtos, ...outros];
  // Item ainda sem resposta nesta cotação: embalagem, tamanho e ST já vêm da
  // última vez (0337). O PREÇO não: ele toca em "Mesmo preço" ou digita.
  const ultima = (p: LinhaPreco) => (p.preco_unit == null ? p.anterior ?? null : null);
  const formRef = useRef<HTMLFormElement>(null);
  const [enviando, startSend] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  // Fecha na tela quando o prazo passa com a página aberta (migration 0247).
  const [fechada, setFechada] = useState(fechadaInicial);
  useEffect(() => {
    if (fechada || !respostasAte) return;
    const ms = new Date(respostasAte).getTime() - Date.now();
    if (ms > 2147483647) return;
    const t = setTimeout(() => setFechada(true), Math.max(0, ms));
    return () => clearTimeout(t);
  }, [fechada, respostasAte]);
  const [salvo, setSalvo] = useState<"idle" | "salvando" | "ok">("idle");
  const [indisp, setIndisp] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(todos.map((p) => [p.produto_id, !p.disponivel])),
  );
  const [removidos, setRemovidos] = useState<Set<string>>(new Set());
  const [dados, setDados] = useState<Meta>(meta);
  const [emb, setEmb] = useState<Record<string, string>>(() =>
    Object.fromEntries(todos.map((p) => [p.produto_id, p.embalagem ?? ultima(p)?.embalagem ?? ""])),
  );
  // Preço por item — controlado por estado (não lê do DOM, evita "falta" falso).
  const [precos, setPrecos] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      todos.map((p) => [p.produto_id, p.preco_unit != null ? String(p.preco_unit) : ""]),
    ),
  );
  const [obs, setObs] = useState<Record<string, string>>(() =>
    Object.fromEntries(todos.map((p) => [p.produto_id, p.observacao ?? ultima(p)?.observacao ?? ""])),
  );
  // ST por item: "inclusa" (o preço já inclui a ST?) e a % informada.
  const [stInc, setStInc] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(todos.map((p) => [p.produto_id, p.st_inclusa ?? ultima(p)?.st_inclusa ?? false])),
  );
  const [stPct, setStPct] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      todos.map((p) => {
        const v = p.st_pct ?? ultima(p)?.st_pct ?? p.st_pct_padrao;
        return [p.produto_id, v != null ? String(v) : ""];
      }),
    ),
  );
  const [fotos, setFotos] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      todos
        .filter((p) => p.foto_url || ultima(p)?.foto_url)
        .map((p) => [p.produto_id, (p.foto_url || ultima(p)?.foto_url)!]),
    ),
  );
  // "Outros" itens que o fornecedor decidiu incluir/cotar. Já vêm incluídos os
  // que ele tiver preço salvo de um rascunho anterior.
  const [incluidos, setIncluidos] = useState<Set<string>>(
    () => new Set(outros.filter((o) => o.preco_unit != null).map((o) => o.produto_id)),
  );
  const [buscaOutros, setBuscaOutros] = useState("");
  // Tamanho da embalagem por item (ex.: "fardo 12", "5kg") — separa preços que
  // só diferem pelo tamanho.
  const [tam, setTam] = useState<Record<string, string>>(() =>
    Object.fromEntries(todos.map((p) => [p.produto_id, p.tamanho_embalagem ?? ultima(p)?.tamanho_embalagem ?? ""])),
  );
  // Ofertas extras (outras marcas) por item.
  const [extras, setExtras] = useState<Record<string, ExtraLinha[]>>(() =>
    Object.fromEntries(
      todos.map((p) => [
        p.produto_id,
        (p.extras ?? []).map((e) => ({
          marca: e.marca ?? "",
          preco: e.preco_unit != null ? String(e.preco_unit) : "",
          embalagem: e.embalagem ?? "",
          tamanho: e.tamanho_embalagem ?? "",
          obs: e.observacao ?? "",
          st_inclusa: e.st_inclusa ?? false,
          st_pct: e.st_pct != null ? String(e.st_pct) : "",
        })),
      ]),
    ),
  );
  const [subindo, setSubindo] = useState<Record<string, boolean>>({});
  const [subindoPromo, setSubindoPromo] = useState(false);
  const supabase = useMemo(() => createClient(), []);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Normaliza número em formato brasileiro: "2,99" → "2.99", "1.234,56" →
  // "1234.56", "R$ 3,90" → "3.90". Se não der pra entender, devolve "".
  const normNum = (raw: string) => {
    let s = (raw || "").replace(/[^\d.,-]/g, "").trim();
    if (!s) return "";
    if (s.includes(",")) s = s.replace(/\./g, "").replace(/,/g, ".");
    const n = Number(s);
    return Number.isFinite(n) ? String(n) : "";
  };

  // Preço do item, normalizado.
  const precoDe = (produtoId: string) => normNum(precos[produtoId] ?? "");

  // Itens ativos = os que ele fornece (menos removidos) + os "outros" incluídos.
  const ativos = [
    ...produtos.filter((p) => !removidos.has(p.produto_id)),
    ...outros.filter((o) => incluidos.has(o.produto_id)),
  ];
  const outrosDisponiveis = outros.filter(
    (o) => !incluidos.has(o.produto_id) && !removidos.has(o.produto_id),
  );

  function montarPrecos() {
    return ativos
      .map((p) => ({
        produto_id: p.produto_id,
        preco_unit: indisp[p.produto_id] ? "" : precoDe(p.produto_id),
        disponivel: !indisp[p.produto_id],
        foto_url: fotos[p.produto_id] ?? "",
        embalagem: emb[p.produto_id] ?? "",
        tamanho_embalagem: tam[p.produto_id] ?? "",
        observacao: obs[p.produto_id] ?? "",
        st_inclusa: p.tem_st ? String(!!stInc[p.produto_id]) : "",
        st_pct: p.tem_st ? normNum(stPct[p.produto_id] ?? "") : "",
        extras: (extras[p.produto_id] ?? [])
          .filter((x) => x.preco.trim() || x.marca.trim())
          .map((x) => ({
            marca: x.marca.trim(),
            preco_unit: normNum(x.preco),
            embalagem: x.embalagem,
            tamanho_embalagem: x.tamanho,
            observacao: x.obs,
            st_inclusa: p.tem_st ? String(!!x.st_inclusa) : "",
            st_pct: p.tem_st ? normNum(x.st_pct) : "",
          })),
      }));
  }

  // Payload do rascunho, sempre com o estado MAIS RECENTE (ref atualizado a cada
  // render). Assim o auto-save agendado não grava valores antigos por closure.
  const payloadRef = useRef<() => DadosCotacao>(() => ({ precos: [], prazo_entrega: "", pedido_minimo: "", condicao_pagamento: "", observacao: "" }));
  useEffect(() => {
    payloadRef.current = () => ({
      precos: montarPrecos(),
      ...dados,
      pedido_minimo: normNum(dados.pedido_minimo),
      rascunho: true,
    });
  });

  // Auto-save (rascunho): grava sozinho ~1,2s depois de qualquer mudança,
  // pra não perder nada se o fornecedor sair e voltar.
  function agendarSalvar() {
    if (fechada) return;
    setSalvo("salvando");
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(async () => {
      try {
        const r = await salvarPrecosPublico(token, payloadRef.current());
        setSalvo(r?.ok ? "ok" : "idle");
        if (r?.fechada) setFechada(true);
      } catch {
        // Rede caiu ou a página ficou aberta durante uma atualização do sistema.
        // Não trava — o fornecedor tenta de novo (ou o próximo autosave resolve).
        setSalvo("idle");
      }
    }, 1200);
  }

  // Foto do celular costuma ter 3–6 MB: diminui pra 1600 px em JPG antes de
  // mandar (fica ~300 KB). Se o navegador não conseguir, manda como veio.
  async function comprimir(file: File): Promise<Blob> {
    try {
      if (!file.type.startsWith("image/")) return file;
      const bmp = await createImageBitmap(file);
      const escala = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
      const c = document.createElement("canvas");
      c.width = Math.round(bmp.width * escala);
      c.height = Math.round(bmp.height * escala);
      c.getContext("2d")?.drawImage(bmp, 0, 0, c.width, c.height);
      const blob = await new Promise<Blob | null>((ok) => c.toBlob(ok, "image/jpeg", 0.82));
      // Formato que o sistema não aceita (HEIC, GIF...) vai sempre convertido.
      const aceito = ["image/jpeg", "image/png", "image/webp"].includes(file.type);
      return blob && (!aceito || blob.size < file.size) ? blob : file;
    } catch {
      return file;
    }
  }

  // Sobe pela URL de uso único que o servidor gera depois de conferir o link
  // (SEC-07). Devolve o endereço público da foto, ou null.
  async function subirFoto(file: File): Promise<string | null> {
    const blob = await comprimir(file);
    const tipo = blob.type || file.type;
    const prep = await urlParaFoto(token, tipo, blob.size);
    if (!prep.ok) { await avisar(prep.erro); return null; }
    const { error } = await supabase.storage
      .from("cotacao-fotos")
      .uploadToSignedUrl(prep.path, prep.envio, blob, { contentType: tipo });
    if (error) { await avisar("Não consegui enviar a foto. Tente de novo."); return null; }
    return prep.publica;
  }

  async function enviarFoto(produtoId: string, file: File) {
    setSubindo((s) => ({ ...s, [produtoId]: true }));
    try {
      const url = await subirFoto(file);
      if (url) {
        setFotos((s) => ({ ...s, [produtoId]: url }));
        agendarSalvar();
      }
    } finally {
      setSubindo((s) => ({ ...s, [produtoId]: false }));
    }
  }

  async function enviarFotoPromo(file: File) {
    setSubindoPromo(true);
    try {
      const url = await subirFoto(file);
      if (url) {
        setDados((d) => ({ ...d, promocao_foto: url }));
        agendarSalvar();
      }
    } finally {
      setSubindoPromo(false);
    }
  }

  function enviar() {
    // Data de entrega é obrigatória.
    if (!dados.prazo_entrega) {
      setMsg(null);
      setErro("Informe a data de entrega prevista (obrigatório) lá embaixo, em “Condições do pedido”.");
      window.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }
    // Valida: cada item disponível precisa de preço e de embalagem/unidade.
    const faltando: string[] = [];
    for (const p of ativos) {
      if (removidos.has(p.produto_id) || indisp[p.produto_id]) continue;
      const bruto = (precos[p.produto_id] ?? "").trim();
      if (!bruto) faltando.push(`preço de ${p.nome}`);
      else if (!precoDe(p.produto_id)) faltando.push(`preço de ${p.nome} — "${bruto}" não é um número válido`);
      if (!(emb[p.produto_id] ?? "").trim()) faltando.push(`unidade de ${p.nome}`);
    }
    if (faltando.length > 0) {
      setMsg(null);
      const lista = faltando.slice(0, 8).join("; ");
      const resto = faltando.length > 8 ? ` e mais ${faltando.length - 8}` : "";
      setErro(`Faltou preencher: ${lista}${resto}. (Se algum estiver em falta, marque "Em falta".)`);
      window.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }

    setErro(null);
    startSend(async () => {
      try {
        const r = await salvarPrecosPublico(token, {
          precos: montarPrecos(),
          ...dados,
          pedido_minimo: normNum(dados.pedido_minimo),
        });
        if (r?.ok) {
          setErro(null);
          setMsg("Preços enviados! Obrigado. Você pode revisar e reenviar se quiser.");
          setTimeout(() => setMsg(null), 6000);
        } else {
          setMsg(null);
          if (r?.fechada) setFechada(true);
          setErro(r?.erro ?? "Não foi possível enviar. Tente de novo.");
        }
      } catch {
        // A chamada falhou (internet caiu ou o sistema foi atualizado com a
        // página aberta). Os dados ficam salvos aqui automaticamente.
        setMsg(null);
        setErro(
          "Não conseguimos enviar agora. Seus preços ficam salvos automaticamente nesta página — atualize a página (F5) e clique em Enviar de novo.",
        );
      }
      window.scrollTo({ top: 0, behavior: "smooth" });
    });
  }

  async function naoTrabalho(produtoId: string, nome: string) {
    if (
      !await confirmar(
        `Confirmar que você NÃO trabalha com "${nome}"? Ele não aparecerá nas próximas cotações.`,
      )
    )
      return;
    setRemovidos((s) => new Set(s).add(produtoId));
    try {
      const r = await removerItemPublico(token, produtoId);
      // SEC-19: com o prazo vencido o servidor recusa; o item volta pra tela.
      if (r && r.ok === false && r.erro) {
        setRemovidos((s) => { const n = new Set(s); n.delete(produtoId); return n; });
        setErro(r.erro);
      }
    } catch {
      /* rede/atualização — a remoção some da tela; recarregar reflete o servidor */
    }
  }

  function incluirOutro(produtoId: string) {
    setIncluidos((s) => new Set(s).add(produtoId));
    agendarSalvar();
  }
  function addExtra(pid: string) {
    setExtras((s) => ({
      ...s,
      [pid]: [
        ...(s[pid] ?? []),
        { marca: "", preco: "", embalagem: "", tamanho: "", obs: "", st_inclusa: false, st_pct: "" },
      ],
    }));
  }
  function setExtra(pid: string, i: number, campo: keyof ExtraLinha, v: string | boolean) {
    setExtras((s) => ({
      ...s,
      [pid]: (s[pid] ?? []).map((x, idx) => (idx === i ? { ...x, [campo]: v } : x)),
    }));
    agendarSalvar();
  }
  function removeExtra(pid: string, i: number) {
    setExtras((s) => ({ ...s, [pid]: (s[pid] ?? []).filter((_, idx) => idx !== i) }));
    agendarSalvar();
  }

  // "Mesmo preço": copia o que ele mandou na última vez (0337). Embalagem,
  // tamanho, ST e outras marcas só entram onde ainda está em branco.
  function aplicarAnterior(p: LinhaPreco) {
    const a = p.anterior;
    if (!a) return;
    const pid = p.produto_id;
    setPrecos((s) => ({ ...s, [pid]: precoTexto(a.preco_unit) }));
    setIndisp((s) => ({ ...s, [pid]: false }));
    setEmb((s) => ({ ...s, [pid]: (s[pid] ?? "").trim() ? s[pid] : a.embalagem ?? "" }));
    setTam((s) => ({ ...s, [pid]: (s[pid] ?? "").trim() ? s[pid] : a.tamanho_embalagem ?? "" }));
    setObs((s) => ({ ...s, [pid]: (s[pid] ?? "").trim() ? s[pid] : a.observacao ?? "" }));
    if (a.foto_url) setFotos((s) => (s[pid] ? s : { ...s, [pid]: a.foto_url! }));
    if (p.tem_st && a.st_inclusa != null) setStInc((s) => ({ ...s, [pid]: a.st_inclusa ?? false }));
    if (p.tem_st && a.st_pct != null) setStPct((s) => ({ ...s, [pid]: String(a.st_pct) }));
    if (a.extras.length > 0)
      setExtras((s) =>
        (s[pid] ?? []).length > 0
          ? s
          : {
              ...s,
              [pid]: a.extras.map((e) => ({
                marca: e.marca ?? "",
                preco: e.preco_unit != null ? precoTexto(e.preco_unit) : "",
                embalagem: e.embalagem ?? "",
                tamanho: e.tamanho_embalagem ?? "",
                obs: e.observacao ?? "",
                st_inclusa: e.st_inclusa ?? false,
                st_pct: e.st_pct != null ? String(e.st_pct) : "",
              })),
            },
      );
  }
  function repetir(p: LinhaPreco) {
    aplicarAnterior(p);
    agendarSalvar();
  }
  // Itens com preço da última vez e ainda sem preço nesta (nem marcados em falta).
  const paraRepetir = ativos.filter(
    (p) => p.anterior && !indisp[p.produto_id] && !(precos[p.produto_id] ?? "").trim(),
  );
  // Data só quando todos os itens a repetir são da mesma cotação.
  const datasRepetir = [...new Set(paraRepetir.map((p) => p.anterior!.data))];
  const dataUltima = datasRepetir.length === 1 ? datasRepetir[0] : null;
  function repetirTodos() {
    paraRepetir.forEach(aplicarAnterior);
    agendarSalvar();
  }

  // Compara o preço digitado com o da última vez. Só compara se a embalagem e o
  // tamanho são os mesmos (caixa × unidade não dá pra comparar).
  function comparacao(p: LinhaPreco): { texto: string; classe: string } | null {
    const a = p.anterior;
    const bruto = precoDe(p.produto_id);
    if (!a || !bruto || indisp[p.produto_id]) return null;
    if (!igualTexto(emb[p.produto_id], a.embalagem) || !igualTexto(tam[p.produto_id], a.tamanho_embalagem))
      return { texto: "Embalagem diferente da última vez", classe: "pilula-neutra" };
    const agora = Number(bruto);
    const dif = agora - a.preco_unit;
    if (Math.abs(dif) < 0.005) return { texto: "✓ Mesmo preço da última vez", classe: "pilula-ok" };
    const pct = (dif / a.preco_unit) * 100;
    const pctTxt = Math.abs(pct).toLocaleString("pt-BR", { maximumFractionDigits: Math.abs(pct) < 10 ? 1 : 0 });
    return dif > 0
      ? { texto: `Subiu ${pctTxt}% (era R$ ${precoTexto(a.preco_unit)})`, classe: Math.abs(pct) >= 30 ? "pilula-urgente" : "pilula" }
      : { texto: `Baixou ${pctTxt}% (era R$ ${precoTexto(a.preco_unit)})`, classe: Math.abs(pct) >= 30 ? "pilula-urgente" : "pilula-info" };
  }

  // Compara com o que pagamos a outro fornecedor na última compra (0346): o preço
  // digitado ou, antes de digitar, o que ele mandou na última vez. Com a ST somada
  // dos dois lados quando ela vem por fora.
  function comparacaoCompra(p: LinhaPreco): { texto: string; classe: string } | null {
    const c = p.comprado;
    const pid = p.produto_id;
    if (!c || indisp[pid]) return null;
    const pago = custoComSt(Number(c.preco_unit), p.tem_st, c.st_inclusa, c.st_pct);
    const bruto = precoDe(pid);
    if (bruto) {
      const meu = custoComSt(Number(bruto), p.tem_st, !!stInc[pid], Number(normNum(stPct[pid] ?? "")) || null);
      const r = compararComCompra(meu, emb[pid], pago, c.embalagem);
      if (!r) return null;
      if (r.tipo === "embalagem") return { texto: "Embalagem diferente da que compramos", classe: "pilula-neutra" };
      if (r.tipo === "igual") return { texto: "Igual ao que pagamos", classe: "pilula-neutra" };
      return r.tipo === "acima"
        ? { texto: `${r.pctTexto}% acima do que pagamos`, classe: "pilula-urgente" }
        : { texto: `${r.pctTexto}% abaixo do que pagamos`, classe: "pilula-ok" };
    }
    const a = p.anterior;
    if (!a) return null;
    const r = compararComCompra(custoComSt(Number(a.preco_unit), p.tem_st, a.st_inclusa, a.st_pct), a.embalagem, pago, c.embalagem);
    return r?.tipo === "acima" ? { texto: `Seu último preço: ${r.pctTexto}% acima`, classe: "pilula-urgente" } : null;
  }

  const buscaOut = buscaOutros.trim().toLowerCase();
  const outrosFiltrados = buscaOut
    ? outrosDisponiveis.filter((o) => o.nome.toLowerCase().includes(buscaOut))
    : outrosDisponiveis;

  return (
    <div className="min-h-screen bg-painel-fundo pb-24">
      <div className="sticky top-0 z-10 border-b border-borda bg-painel-cartao px-4 py-4">
        <h1 className="text-lg font-bold text-texto">{descricao}</h1>
        <p className="text-sm text-zinc-500">
          Cotação para <b>{fornecedor}</b>
          {prazo ? ` · prazo ${dataBR(prazo)}` : ""}
        </p>
      </div>

      <div className="mx-auto max-w-xl px-4">
        {msg && (
          <div role="status" className="mt-4 rounded-controle bg-green-100 px-4 py-3 text-sm font-medium text-green-800 dark:bg-green-950 dark:text-green-300">
            {msg}
          </div>
        )}
        {erro && (
          <div role="alert" className="mt-4 rounded-controle bg-red-100 px-4 py-3 text-sm font-medium text-red-800 dark:bg-red-950 dark:text-red-300">
            <Icone nome="alerta" tamanho={15} className="mr-1.5" /> {erro}
          </div>
        )}

        {fechada && (
          <div className="mt-4 rounded-controle bg-amber-50 px-4 py-3 text-sm text-aviso-texto dark:bg-amber-950 dark:text-amber-300">
            {respostasAte && venceu(respostasAte)
              ? <>O prazo pra responder terminou <b>{textoPrazo(respostasAte)}</b>. Os preços não podem mais ser alterados — se ainda quiser mandar, fale com o comprador.</>
              : "Esta cotação está fechada. Os preços não podem mais ser alterados."}
          </div>
        )}
        {!fechada && respostasAte && (
          <div className="mt-4 rounded-controle bg-orange-50 px-4 py-3 text-sm text-orange-800 dark:bg-orange-950 dark:text-orange-200">
            <Icone nome="relogio" tamanho={15} className="mr-1.5" />
            Responda até <b>{textoPrazo(respostasAte)}</b>{textoFalta(respostasAte) ? ` (${textoFalta(respostasAte)})` : ""}. Depois disso o link fecha.
          </div>
        )}

        {!fechada && jaEnviadoEm && !msg && (
          <div className="mt-4 rounded-controle border border-green-200 bg-green-50 px-4 py-3 text-sm font-medium text-green-800 dark:border-green-900 dark:bg-green-950 dark:text-green-300">
            <Icone nome="certo" tamanho={16} className="mr-1.5" /> Você já enviou esta cotação
            {jaEnviadoEm !== "sim"
              ? ` em ${new Date(jaEnviadoEm).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}`
              : ""}
            . Se algo mudou, é só ajustar e clicar em <b>Enviar preços</b> de novo.
          </div>
        )}

        <p className="mt-4 text-sm text-zinc-500">
          Informe o <b>preço</b> e a <b>unidade/embalagem</b> (fardo, caixa, unidade...) de cada
          item. Se estiver <b>em falta</b>, marque o botão. O que você preencher é{" "}
          <b>salvo automaticamente</b> — pode sair e voltar sem perder.
        </p>

        {/* Repetir a última cotação (0337) */}
        {!fechada && paraRepetir.length > 0 && (
          <div className="mt-4 rounded-cartao bg-destaque p-4">
            <p className="font-semibold text-texto">Quer repetir a última cotação?</p>
            <p className="mt-1 text-sm text-texto-suave">
              {paraRepetir.length === 1 ? "1 item tem" : `${paraRepetir.length} itens têm`} o preço que você mandou
              {dataUltima ? ` em ${dataBR(dataUltima).slice(0, 5)}` : " nas últimas cotações"}. Toque abaixo pra preencher
              igual e depois troque só o que mudou.
            </p>
            <button type="button" onClick={repetirTodos} className="btn-secundario mt-3 w-full">
              Repetir os preços da última vez
            </button>
          </div>
        )}

        <form ref={formRef} className="mt-4 space-y-3">
          {ativos.map((p) => {
            const emFalta = indisp[p.produto_id];
            return (
              <div
                key={p.produto_id}
                className="rounded-cartao border border-borda bg-painel-cartao p-4"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-medium text-texto">{p.nome}</p>
                    <p className="text-xs text-zinc-400">
                      {p.marca ? `${p.marca} · ` : ""}Qtd: {p.qtd} {p.unidade}
                    </p>
                  </div>
                  {!fechada && (
                    <button
                      type="button"
                      onClick={() => naoTrabalho(p.produto_id, p.nome)}
                      className="shrink-0 rounded-controle border border-borda-forte px-2.5 py-1.5 text-xs font-medium text-texto-suave hover:border-red-300 hover:bg-red-50 hover:text-urgente-texto dark:hover:border-red-800 dark:hover:bg-red-950"
                    >
                      <Icone nome="proibido" tamanho={13} className="mr-1" /> Não trabalho
                    </button>
                  )}
                </div>

                <div className="mt-3 flex items-center gap-2">
                  <span className="text-sm text-zinc-400">R$</span>
                  <input
                    name={`preco_${p.produto_id}`}
                    inputMode="decimal"
                    placeholder="0,00"
                    disabled={fechada || emFalta}
                    value={precos[p.produto_id] ?? ""}
                    onChange={(e) => {
                      setPrecos((s) => ({ ...s, [p.produto_id]: e.target.value }));
                      agendarSalvar();
                    }}
                    className={`${campo} flex-1 text-right ${emFalta ? "opacity-40" : ""}`}
                  />
                  <button
                    type="button"
                    disabled={fechada}
                    onClick={() => {
                      setIndisp((s) => ({ ...s, [p.produto_id]: !s[p.produto_id] }));
                      agendarSalvar();
                    }}
                    className={`shrink-0 rounded-controle border px-3 py-2 text-xs font-medium ${
                      emFalta
                        ? "border-amber-400 bg-amber-50 text-aviso-texto dark:bg-amber-950 dark:text-amber-300"
                        : "border-zinc-300 text-zinc-600 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
                    }`}
                  >
                    {emFalta ? "✓ Em falta" : "Em falta"}
                  </button>
                </div>

                {/* Última vez (0337): mostra o que ele mandou e compara */}
                {p.anterior && !emFalta && (
                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-controle bg-superficie-suave px-3 py-2">
                    <p className="text-xs text-texto-suave">
                      Última vez ({dataBR(p.anterior.data).slice(0, 5)}):{" "}
                      <b className="whitespace-nowrap font-numero text-texto">R$ {precoTexto(p.anterior.preco_unit)}</b>
                      {p.anterior.embalagem ? ` por ${p.anterior.embalagem.toLowerCase()}` : ""}
                      {p.anterior.tamanho_embalagem ? ` · ${p.anterior.tamanho_embalagem}` : ""}
                      {p.anterior.observacao ? <span className="block">Obs.: {p.anterior.observacao}</span> : null}
                    </p>
                    {!(precos[p.produto_id] ?? "").trim() ? (
                      !fechada && (
                        <button type="button" onClick={() => repetir(p)} className="btn-mini">
                          Mesmo preço
                        </button>
                      )
                    ) : (
                      comparacao(p) && (
                        <span className={`pilula ${comparacao(p)!.classe}`}>{comparacao(p)!.texto}</span>
                      )
                    )}
                  </div>
                )}

                {/* Última compra (0346): por quanto compramos de outro fornecedor */}
                {p.comprado && !emFalta && (
                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-controle bg-destaque px-3 py-2">
                    <p className="text-xs text-texto-suave">
                      Compramos de outro fornecedor ({dataBR(p.comprado.data).slice(0, 5)}):{" "}
                      <b className="whitespace-nowrap font-numero text-texto">R$ {precoTexto(Number(p.comprado.preco_unit))}</b>
                      {p.comprado.embalagem ? ` por ${p.comprado.embalagem.toLowerCase()}` : ""}
                      {p.comprado.tamanho_embalagem ? ` · ${p.comprado.tamanho_embalagem}` : ""}
                      {p.tem_st && p.comprado.st_inclusa === false && Number(p.comprado.st_pct) > 0
                        ? ` + ST ${Number(p.comprado.st_pct).toLocaleString("pt-BR")}%`
                        : p.tem_st && p.comprado.st_inclusa
                          ? " (ST inclusa)"
                          : ""}
                    </p>
                    {comparacaoCompra(p) && (
                      <span className={`pilula ${comparacaoCompra(p)!.classe}`}>{comparacaoCompra(p)!.texto}</span>
                    )}
                  </div>
                )}

                {/* Embalagem / unidade de venda + tamanho */}
                {!emFalta && (
                  <div className="mt-2 grid grid-cols-2 gap-2">
                    <div>
                      <label className="text-xs text-zinc-500">Preço por (embalagem)</label>
                      <select
                        value={emb[p.produto_id] ?? ""}
                        disabled={fechada}
                        onChange={(e) => {
                          setEmb((s) => ({ ...s, [p.produto_id]: e.target.value }));
                          agendarSalvar();
                        }}
                        className={`${campo} mt-1 w-full`}
                      >
                        <option value="">Selecione...</option>
                        {EMBALAGENS.map((u) => (
                          <option key={u} value={u}>
                            {u}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="text-xs text-zinc-500">Tamanho da embalagem</label>
                      <input
                        value={tam[p.produto_id] ?? ""}
                        disabled={fechada}
                        placeholder="Ex.: 12 un, 5 kg, 1 L"
                        onChange={(e) => {
                          setTam((s) => ({ ...s, [p.produto_id]: e.target.value }));
                          agendarSalvar();
                        }}
                        className={`${campo} mt-1 w-full`}
                      />
                    </div>
                  </div>
                )}

                {/* ST (Substituição Tributária) — só nos produtos marcados */}
                {p.tem_st && !emFalta && (
                  <div className="mt-2 rounded-controle border border-borda bg-info-fundo p-2.5">
                    <p className="text-xs font-semibold text-info-texto">
                      <Icone nome="alerta" tamanho={13} className="mr-1" /> Este item tem ICMS-ST
                    </p>
                    <label className="mt-1.5 flex items-center gap-2 text-sm text-zinc-700 dark:text-zinc-200">
                      <input
                        type="checkbox"
                        checked={!!stInc[p.produto_id]}
                        disabled={fechada}
                        onChange={(e) => {
                          setStInc((s) => ({ ...s, [p.produto_id]: e.target.checked }));
                          agendarSalvar();
                        }}
                      />
                      A ST já está inclusa no preço acima
                    </label>
                    <div className="mt-2">
                      <label className="text-xs text-zinc-500">% de ST</label>
                      <div className="mt-1 flex items-center gap-1">
                        <input
                          inputMode="decimal"
                          value={stPct[p.produto_id] ?? ""}
                          placeholder="Ex.: 17"
                          disabled={fechada}
                          onChange={(e) => {
                            setStPct((s) => ({ ...s, [p.produto_id]: e.target.value }));
                            agendarSalvar();
                          }}
                          className={`${campo} w-24 text-right`}
                        />
                        <span className="text-sm text-zinc-400">%</span>
                      </div>
                    </div>
                    <p className="mt-1 text-mini text-zinc-400">
                      {stInc[p.produto_id]
                        ? "Já inclusa → usamos o preço como está."
                        : "Não inclusa → somamos a % ao preço para o custo real."}
                    </p>
                  </div>
                )}

                {/* Observação do item */}
                {!emFalta && (
                  <div className="mt-2">
                    <label className="text-xs text-zinc-500">Observação (opcional)</label>
                    <input
                      value={obs[p.produto_id] ?? ""}
                      disabled={fechada}
                      placeholder="Ex.: fardo com 12, marca X, promoção..."
                      onChange={(e) => {
                        setObs((s) => ({ ...s, [p.produto_id]: e.target.value }));
                        agendarSalvar();
                      }}
                      className={`${campo} mt-1 w-full`}
                    />
                  </div>
                )}

                {/* Ofertas extras: mesma item, outra marca */}
                {!emFalta && (
                  <div className="mt-2">
                    {(extras[p.produto_id] ?? []).map((x, i) => (
                      <div
                        key={i}
                        className="mt-2 rounded-controle border border-sky-200 bg-sky-50/50 p-2.5 dark:border-sky-900 dark:bg-sky-950/20"
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-semibold text-sky-800 dark:text-sky-300">
                            Outra marca / oferta {i + 1}
                          </span>
                          <button
                            type="button"
                            onClick={() => removeExtra(p.produto_id, i)}
                            className="btn-mini"
                          >
                            Tirar
                          </button>
                        </div>
                        <input aria-label="Marca (ex.: Sadia, Seara...)"
                          value={x.marca}
                          disabled={fechada}
                          placeholder="Marca (ex.: Sadia, Seara...)"
                          onChange={(e) => setExtra(p.produto_id, i, "marca", e.target.value)}
                          className={`${campo} mt-2 w-full`}
                        />
                        <div className="mt-2 grid grid-cols-2 gap-2">
                          <div className="flex items-center gap-1">
                            <span className="text-sm text-zinc-400">R$</span>
                            <input
                              inputMode="decimal"
                              value={x.preco}
                              disabled={fechada}
                              placeholder="0,00"
                              onChange={(e) => setExtra(p.produto_id, i, "preco", e.target.value)}
                              className={`${campo} w-full text-right`}
                            />
                          </div>
                          <input aria-label="Tamanho (12 un, 5 kg)"
                            value={x.tamanho}
                            disabled={fechada}
                            placeholder="Tamanho (12 un, 5 kg)"
                            onChange={(e) => setExtra(p.produto_id, i, "tamanho", e.target.value)}
                            className={`${campo} w-full`}
                          />
                        </div>
                        {p.tem_st && (
                          <label className="mt-2 flex items-center gap-2 text-xs text-texto-suave">
                            <input
                              type="checkbox"
                              checked={x.st_inclusa}
                              disabled={fechada}
                              onChange={(e) => setExtra(p.produto_id, i, "st_inclusa", e.target.checked)}
                            />
                            ST inclusa no preço
                            <input
                              inputMode="decimal"
                              value={x.st_pct}
                              disabled={fechada}
                              placeholder="% ST"
                              onChange={(e) => setExtra(p.produto_id, i, "st_pct", e.target.value)}
                              className={`${campo} w-20 text-right`}
                            />
                          </label>
                        )}
                      </div>
                    ))}
                    {!fechada && (
                      <button
                        type="button"
                        onClick={() => addExtra(p.produto_id)}
                        className="btn-mini mt-2"
                      >
                        + Tenho outra marca deste item
                      </button>
                    )}
                  </div>
                )}

                {/* Foto do produto */}
                {!fechada && (
                  <div className="mt-3 flex items-center gap-3">
                    {fotos[p.produto_id] && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={fotos[p.produto_id]}
                        alt={p.nome}
                        className="h-14 w-14 rounded-controle object-cover"
                      />
                    )}
                    <label className="cursor-pointer text-xs font-medium text-orange-600 hover:underline">
                      {subindo[p.produto_id]
                        ? "Enviando foto..."
                        : fotos[p.produto_id]
                          ? "Trocar foto"
                          : <span className="inline-flex items-center gap-1.5"><Icone nome="camera" tamanho={13} /> Adicionar foto</span>}
                      <input
                        type="file"
                        accept="image/*"
                        capture="environment"
                        className="hidden"
                        disabled={subindo[p.produto_id]}
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) enviarFoto(p.produto_id, f);
                        }}
                      />
                    </label>
                  </div>
                )}
              </div>
            );
          })}

          {/* Outros itens da cotação que ele ainda não fornece */}
          {!fechada && outrosDisponiveis.length > 0 && (
            <div className="rounded-cartao border border-dashed border-orange-300 bg-orange-50/40 p-4 dark:border-orange-800 dark:bg-orange-950/10">
              <h2 className="text-sm font-semibold text-texto">
                Outros itens pedidos nesta cotação
              </h2>
              <p className="mt-1 text-xs text-zinc-500">
                A loja também pediu estes itens (a outros fornecedores). Se você
                trabalha com algum, clique em <b>Tenho / Cotar</b> — ele entra na
                sua lista acima para você preço.
              </p>
              <input aria-label="Buscar item"
                value={buscaOutros}
                onChange={(e) => setBuscaOutros(e.target.value)}
                placeholder="Buscar item..."
                className={`${campo} mt-3 w-full`}
              />
              <div className="mt-2 divide-y divide-zinc-200 dark:divide-zinc-800">
                {outrosFiltrados.map((o) => (
                  <div
                    key={o.produto_id}
                    className="flex items-center justify-between gap-2 py-2"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-texto">
                        {o.nome}
                      </p>
                      <p className="text-xs text-zinc-400">
                        {o.marca ? `${o.marca} · ` : ""}Qtd: {o.qtd} {o.unidade}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => incluirOutro(o.produto_id)}
                      className="shrink-0 rounded-controle border border-orange-400 px-3 py-1.5 text-xs font-medium text-orange-700 hover:bg-orange-100 dark:text-orange-300 dark:hover:bg-orange-950"
                    >
                      + Tenho / Cotar
                    </button>
                  </div>
                ))}
                {outrosFiltrados.length === 0 && (
                  <p className="py-2 text-xs text-zinc-400">Nenhum item encontrado.</p>
                )}
              </div>
            </div>
          )}

          {/* Promoção / oferta do fornecedor */}
          {!fechada && (
            <div className="rounded-cartao border border-borda bg-info-fundo p-4">
              <h2 className="text-sm font-semibold text-texto">
                <Icone nome="presente" tamanho={15} className="mr-1.5" /> Tem alguma promoção ou oferta?
              </h2>
              <p className="mt-1 text-xs text-zinc-500">
                Se quiser oferecer algo além da lista (um combo, um item em
                promoção), escreva aqui e, se quiser, mande uma foto.
              </p>
              <textarea
                rows={2}
                value={dados.promocao_texto}
                onChange={(e) => {
                  setDados((d) => ({ ...d, promocao_texto: e.target.value }));
                  agendarSalvar();
                }}
                placeholder="Ex.: Caixa de tomate pelado em promoção esta semana a R$ ..."
                className={`${campo} mt-2 w-full`}
              />
              <div className="mt-2 flex items-center gap-3">
                {dados.promocao_foto && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={dados.promocao_foto}
                    alt="promoção"
                    className="h-16 w-16 rounded-controle object-cover"
                  />
                )}
                <label className="cursor-pointer text-xs font-medium text-info-texto hover:underline">
                  {subindoPromo
                    ? "Enviando foto..."
                    : dados.promocao_foto
                      ? "Trocar foto"
                      : <span className="inline-flex items-center gap-1.5"><Icone nome="camera" tamanho={13} /> Adicionar foto da oferta</span>}
                  <input
                    type="file"
                    accept="image/*"
                    capture="environment"
                    className="hidden"
                    disabled={subindoPromo}
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) enviarFotoPromo(f);
                    }}
                  />
                </label>
              </div>
            </div>
          )}

          {/* Rodapé: condições do fornecedor */}
          <div className="rounded-cartao border border-borda bg-painel-cartao p-4">
            <h2 className="mb-3 text-sm font-semibold text-texto">
              Condições do pedido
            </h2>
            <div className="grid grid-cols-2 gap-3">
              <label className="text-xs text-zinc-500">
                Entrega prevista <span className="text-urgente-texto">* obrigatório</span>
                <input
                  type="date"
                  required
                  value={dados.prazo_entrega}
                  disabled={fechada}
                  onChange={(e) => {
                    setDados((d) => ({ ...d, prazo_entrega: e.target.value }));
                    agendarSalvar();
                  }}
                  className={`${campo} mt-1 w-full ${
                    !dados.prazo_entrega ? "border-red-300 dark:border-red-800" : ""
                  }`}
                />
              </label>
              <label className="text-xs text-zinc-500">
                Pedido mínimo (R$)
                <input
                  inputMode="decimal"
                  placeholder="0,00"
                  value={dados.pedido_minimo}
                  disabled={fechada}
                  onChange={(e) => {
                    setDados((d) => ({ ...d, pedido_minimo: e.target.value }));
                    agendarSalvar();
                  }}
                  className={`${campo} mt-1 w-full`}
                />
              </label>
            </div>
            <label className="mt-3 block text-xs text-zinc-500">
              Condição de pagamento
              <input
                placeholder="Ex.: 28 dias, boleto"
                value={dados.condicao_pagamento}
                disabled={fechada}
                onChange={(e) => {
                  setDados((d) => ({ ...d, condicao_pagamento: e.target.value }));
                  agendarSalvar();
                }}
                className={`${campo} mt-1 w-full`}
              />
            </label>
            <label className="mt-3 block text-xs text-zinc-500">
              Observações gerais
              <textarea
                rows={2}
                value={dados.observacao}
                disabled={fechada}
                onChange={(e) => {
                  setDados((d) => ({ ...d, observacao: e.target.value }));
                  agendarSalvar();
                }}
                className={`${campo} mt-1 w-full`}
              />
            </label>
          </div>
        </form>
      </div>

      {!fechada && (
        <div className="fixed inset-x-0 bottom-0 border-t border-borda bg-painel-cartao p-4">
          <div className="mx-auto max-w-xl">
            <p className="mb-1 text-center text-xs text-zinc-400">
              {salvo === "salvando"
                ? "Salvando rascunho..."
                : salvo === "ok"
                  ? "✓ Rascunho salvo automaticamente"
                  : "Suas respostas são salvas automaticamente"}
            </p>
            <button
              onClick={enviar}
              disabled={enviando}
              className="w-full rounded-controle bg-primaria py-3 text-center font-semibold text-marca-sobre-primaria hover:brightness-105 disabled:opacity-60"
            >
              {enviando ? "Enviando..." : "Enviar preços"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
