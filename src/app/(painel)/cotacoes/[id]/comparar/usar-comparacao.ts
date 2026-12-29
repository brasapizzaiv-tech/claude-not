"use client";

// Tudo o que se escolhe na comparação da cotação: de quem comprar, quanto, a
// marca, dividir entre fornecedores e o conferido. As duas vistas (por produto e
// tabela inteira) usam o mesmo estado, que vai sozinho para o sistema.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { avisar, confirmar } from "@/components/dialogo";
import { gravar } from "@/components/gravar";
import { diferencaDoPedido, nomeDaMarca, ofertaInicial, resumoDaDiferenca, type EscolhaPedido } from "@/lib/comparar-tela";
import { adiantarPedidoFornecedor, gerarPedidos, salvarComparacao, type EstadoComparacao } from "../../actions";

export type FornecedorCol = {
  id: string;
  nome: string;
  whatsapp: string | null;
  status: string;
  respondido_em: string | null;
  prazo_entrega: string | null;
  pedido_minimo: number | null;
  condicao_pagamento: string | null;
  observacao: string | null;
  promocaoTexto: string | null;
  promocaoFoto: string | null;
};

export type ExclusivoLinha = {
  produto_id: string;
  nome: string;
  unidade: string;
  categoria: string;
  qtd: number;
  fornecedorId: string;
  fornecedorNome: string;
};

export type CelExtra = {
  id: string;
  marca: string | null;
  preco: number | null;
  precoBruto: number | null;
  temSt: boolean;
  tam: string | null;
  obs: string | null;
};
export type Cel = {
  preco: number | null;
  precoBruto: number | null;
  temSt: boolean;
  disp: boolean;
  foto: string | null;
  emb: string | null;
  tam: string | null;
  obs: string | null;
  extras: CelExtra[];
};

export type ProdutoLinha = {
  produto_id: string;
  nome: string;
  unidade: string;
  categoria: string;
  qtd: number;
  /** Produto cadastrado com vários tamanhos: o preço é por unidade e dá pra comparar por kg. */
  porTamanho?: boolean;
  precos: Record<string, Cel>;
  melhorForn: string | null;
};

/** O que já está no pedido gerado de um fornecedor (por produto). */
export type PedidoAtual = {
  /** Ainda não chegou nem foi conferido: dá pra atualizar pela comparação. */
  mexivel: boolean;
  itens: Record<string, { qtd: number; preco: number | null; marca: string | null; nome: string }>;
};

/** O que a página manda para a comparação. */
export type DadosComparacao = {
  cotacaoId: string;
  produtos: ProdutoLinha[];
  fornecedores: FornecedorCol[];
  exclusivos: ExclusivoLinha[];
  ultimaCompra: Record<string, { forn: string; preco: number | null; data: string }>;
  travada: boolean;
  fornecedoresComPedido: string[];
  pedidoAtual: Record<string, PedidoAtual>;
  /** O que já foi escolhido aqui, salvo no sistema (vale em qualquer PC). */
  estadoSalvo?: EstadoComparacao | null;
};

export function useComparacao({ cotacaoId, produtos, fornecedores, exclusivos, ultimaCompra, travada, fornecedoresComPedido, pedidoAtual, estadoSalvo }: DadosComparacao) {
  const router = useRouter();
  const [gerados, setGerados] = useState<Set<string>>(() => new Set(fornecedoresComPedido));

  // "Conferido": marca os itens que você já revisou / vai pedir.
  // Fica guardado no próprio navegador (não perde ao recarregar).
  const confKey = `cmp_conf_${cotacaoId}`;
  const [conf, setConf] = useState<Set<string>>(() => {
    if (estadoSalvo) return new Set(estadoSalvo.conf ?? []);
    if (typeof window === "undefined") return new Set();
    try {
      return new Set(JSON.parse(localStorage.getItem(confKey) || "[]"));
    } catch {
      return new Set();
    }
  });
  function toggleConf(id: string) {
    setConf((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      try {
        localStorage.setItem(confKey, JSON.stringify([...n]));
      } catch {}
      return n;
    });
  }
  // Escolha por produto: fornecedor_id ou "" (não comprar). Padrão: mais barato,
  // mas o que você escolher fica guardado no navegador (não perde ao voltar).
  const selKey = `cmp_sel_${cotacaoId}`;
  const [escolha, setEscolha] = useState<Record<string, string>>(() => {
    const base = Object.fromEntries(
      produtos.map((p) => [p.produto_id, p.melhorForn ?? ""]),
    );
    if (estadoSalvo) return { ...base, ...(estadoSalvo.sel ?? {}) };
    if (typeof window === "undefined") return base;
    try {
      const salvo = JSON.parse(localStorage.getItem(selKey) || "{}");
      return { ...base, ...salvo };
    } catch {
      return base;
    }
  });
  // Oferta escolhida por produto: "main" (marca principal) ou id da oferta extra.
  const ofertaKey = `cmp_of_${cotacaoId}`;
  // Item em que ninguém tocou: a mais barata do fornecedor que veio escolhido.
  const [oferta, setOferta] = useState<Record<string, string>>(() => {
    let salvo: Record<string, string> = estadoSalvo?.of ?? {};
    if (!estadoSalvo && typeof window !== "undefined") {
      try {
        salvo = JSON.parse(localStorage.getItem(ofertaKey) || "{}");
      } catch {}
    }
    return Object.fromEntries(produtos.filter((p) => escolha[p.produto_id]).map((p) => {
      const pid = p.produto_id, fid = escolha[pid];
      return [pid, ofertaInicial(p.precos[fid], salvo[pid], pedidoAtual[fid]?.itens[pid], travada)];
    }));
  });
  function escolherOferta(produtoId: string, fornId: string, ofId: string) {
    const jaEsse =
      escolha[produtoId] === fornId && (oferta[produtoId] ?? "main") === ofId;
    setEscolha((s) => {
      const novo = { ...s, [produtoId]: jaEsse ? "" : fornId };
      try {
        localStorage.setItem(selKey, JSON.stringify(novo));
      } catch {}
      return novo;
    });
    setOferta((s) => {
      const novo = { ...s, [produtoId]: jaEsse ? "main" : ofId };
      try {
        localStorage.setItem(ofertaKey, JSON.stringify(novo));
      } catch {}
      return novo;
    });
  }

  // Quantidade desejada por produto (editável) — persistida.
  const qtdKey = `cmp_qtd_${cotacaoId}`;
  const [qtds, setQtds] = useState<Record<string, number>>(() => {
    const base = Object.fromEntries(produtos.map((p) => [p.produto_id, p.qtd]));
    if (estadoSalvo) return { ...base, ...(estadoSalvo.qtd ?? {}) };
    if (typeof window === "undefined") return base;
    try {
      return { ...base, ...JSON.parse(localStorage.getItem(qtdKey) || "{}") };
    } catch {
      return base;
    }
  });
  function setQtd(pid: string, v: number) {
    setQtds((s) => {
      const n = { ...s, [pid]: v };
      try {
        localStorage.setItem(qtdKey, JSON.stringify(n));
      } catch {}
      return n;
    });
  }

  // Dividir um item entre vários fornecedores.
  const divKey = `cmp_div_${cotacaoId}`;
  const [divisao, setDivisao] = useState<Record<string, Record<string, number>>>(() => {
    if (estadoSalvo) return estadoSalvo.div ?? {};
    if (typeof window === "undefined") return {};
    try {
      return JSON.parse(localStorage.getItem(divKey) || "{}");
    } catch {
      return {};
    }
  });
  const dividKey = `cmp_dividindo_${cotacaoId}`;
  const [dividindo, setDividindo] = useState<Set<string>>(() => {
    if (estadoSalvo) return new Set(estadoSalvo.dividindo ?? []);
    if (typeof window === "undefined") return new Set();
    try {
      return new Set(JSON.parse(localStorage.getItem(dividKey) || "[]"));
    } catch {
      return new Set();
    }
  });
  function setDivQty(pid: string, fid: string, v: number) {
    setDivisao((s) => {
      const cur = { ...(s[pid] || {}) };
      if (v > 0) cur[fid] = v;
      else delete cur[fid];
      const n = { ...s, [pid]: cur };
      try {
        localStorage.setItem(divKey, JSON.stringify(n));
      } catch {}
      return n;
    });
  }
  function toggleDividir(pid: string) {
    const jaDiv = dividindo.has(pid);
    const n = new Set(dividindo);
    if (jaDiv) n.delete(pid);
    else n.add(pid);
    setDividindo(n);
    try {
      localStorage.setItem(dividKey, JSON.stringify([...n]));
    } catch {}
    if (!jaDiv) {
      const fid = escolha[pid];
      // Dividindo vale a marca principal: quem só mandou preço de outra marca não entra.
      if (fid && produtos.find((p) => p.produto_id === pid)?.precos[fid]?.preco != null) setDivQty(pid, fid, qtds[pid] ?? 0);
    }
  }

  // Tudo o que foi escolhido aqui vai pro sistema (migration 0241), pra
  // continuar em outro PC. Salva sozinho, 0,8 s depois da última mexida.
  const estadoAtual = useMemo(
    () => JSON.stringify({ conf: [...conf], sel: escolha, of: oferta, qtd: qtds, div: divisao, dividindo: [...dividindo] }),
    [conf, escolha, oferta, qtds, divisao, dividindo],
  );
  // Primeira vez aberta num PC que já tinha escolhas guardadas no navegador
  // (antes da mudança): sobe tudo pro sistema logo de cara.
  const [veioDoNavegador] = useState(() => {
    if (estadoSalvo || typeof window === "undefined") return false;
    try {
      return [confKey, selKey, ofertaKey, qtdKey, divKey, dividKey].some((k) => !!localStorage.getItem(k));
    } catch {
      return false;
    }
  });
  const ultimoSalvo = useRef<string>(veioDoNavegador ? "" : estadoAtual);
  const [salvoNoSistema, setSalvoNoSistema] = useState<"" | "salvando" | "salvo" | "erro">(estadoSalvo ? "salvo" : "");
  useEffect(() => {
    if (travada || estadoAtual === ultimoSalvo.current) return;
    const t = setTimeout(async () => {
      setSalvoNoSistema("salvando");
      const r = await salvarComparacao(cotacaoId, JSON.parse(estadoAtual) as EstadoComparacao).catch(() => ({ ok: false as const }));
      if (r.ok) ultimoSalvo.current = estadoAtual;
      setSalvoNoSistema(r.ok ? "salvo" : "erro");
    }, 800);
    return () => clearTimeout(t);
  }, [estadoAtual, cotacaoId, travada]);
  // Saiu da tela antes disso (tocou num dos passos): grava na saída.
  const naSaida = useRef<() => void>(() => {});
  useEffect(() => { naSaida.current = () => { if (!travada && estadoAtual !== ultimoSalvo.current) void salvarComparacao(cotacaoId, JSON.parse(estadoAtual) as EstadoComparacao).catch(() => {}); }; });
  useEffect(() => () => naSaida.current(), []);

  // Alocação final por produto: {fornecedor_id: qtd}.
  const alocacaoDe = useCallback(
    (pid: string): Record<string, number> => {
      if (dividindo.has(pid)) {
        const d = divisao[pid] || {};
        const r: Record<string, number> = {};
        for (const [fid, q] of Object.entries(d)) if (q > 0) r[fid] = q;
        return r;
      }
      const fid = escolha[pid];
      const q = qtds[pid] ?? 0;
      return fid && q > 0 ? { [fid]: q } : {};
    },
    [dividindo, divisao, escolha, qtds],
  );

  // Preço efetivo do fornecedor para o produto, já com a oferta (marca) escolhida.
  const precoDe = useCallback(
    (p: ProdutoLinha, fid: string): { preco: number | null; marca: string | null } => {
      const cel = p.precos[fid];
      if (!cel) return { preco: null, marca: null };
      if (!dividindo.has(p.produto_id) && escolha[p.produto_id] === fid) {
        const ofId = oferta[p.produto_id];
        if (ofId && ofId !== "main") {
          const ex = cel.extras.find((e) => e.id === ofId);
          if (ex) return { preco: ex.preco, marca: nomeDaMarca(ex.marca) };
        }
      }
      return { preco: cel.preco, marca: null };
    },
    [dividindo, escolha, oferta],
  );

  const totalPorForn = useMemo(() => {
    const t: Record<string, number> = {};
    for (const f of fornecedores) t[f.id] = 0;
    for (const p of produtos) {
      for (const [fid, q] of Object.entries(alocacaoDe(p.produto_id))) {
        const { preco } = precoDe(p, fid);
        if (preco != null) t[fid] += preco * q;
      }
    }
    return t;
  }, [alocacaoDe, precoDe, produtos, fornecedores]);

  const totalGeral = Object.values(totalPorForn).reduce((a, b) => a + b, 0);
  const itensEscolhidos = produtos.filter(
    (p) => Object.keys(alocacaoDe(p.produto_id)).length > 0,
  ).length;

  // Itens escolhidos de UM fornecedor. O exclusivo entra direto no pedido do
  // seu único fornecedor, sem preço.
  function escolhasDoForn(fid: string): EscolhaPedido[] {
    const arr: EscolhaPedido[] = [];
    for (const p of produtos) {
      const q = alocacaoDe(p.produto_id)[fid];
      if (q) { const { preco, marca } = precoDe(p, fid); arr.push({ fornecedor_id: fid, produto_id: p.produto_id, qtd: q, preco_unit: preco, marca }); }
    }
    for (const e of exclusivos) if (e.fornecedorId === fid) arr.push({ fornecedor_id: fid, produto_id: e.produto_id, qtd: e.qtd, preco_unit: null, marca: null });
    return arr;
  }
  const nomes = new Map([...produtos, ...exclusivos].map((p) => [p.produto_id, p.nome]));
  /** Diferença entre o pedido já feito e o escolhido agora. null = sem pedido, ou ele já chegou. */
  const diferencaPedido = (fid: string) => (gerados.has(fid) ? diferencaDoPedido(pedidoAtual[fid], escolhasDoForn(fid), (id) => nomes.get(id) ?? "—") : null);

  async function gerar() {
    // Pedido que já existia e vai mudar (entra ou sai item): avisa antes.
    const mudam = fornecedores.map((f) => ({ f, d: diferencaPedido(f.id) })).filter((x) => x.d && x.d.total > 0);
    if (mudam.length > 0 && !(await confirmar("Gerar os pedidos?", { detalhe: `Pedidos que já estavam feitos vão ficar iguais ao que está escolhido agora: ${mudam.map(({ f, d }) => `${f.nome} (${resumoDaDiferenca(d!)})`).join("; ")}.`, okTexto: "Gerar pedidos" }))) return;
    const donos = new Set([...fornecedores.map((f) => f.id), ...exclusivos.map((e) => e.fornecedorId)]);
    const r = await gravar(async () => {
      const x = await gerarPedidos(cotacaoId, [...donos].flatMap(escolhasDoForn));
      return x.ok ? x : { ok: false as const, mensagem: "erro" in x ? x.erro : "Os pedidos desta cotação já foram gerados em outro aparelho. Atualize a página." };
    });
    if (r) router.push(`/cotacoes/${cotacaoId}/pedidos`);
  }

  /** Faz (ou atualiza) já o pedido só deste fornecedor; os outros continuam abertos. */
  async function adiantar(fid: string, nome: string) {
    const itens = escolhasDoForn(fid), dif = diferencaPedido(fid);
    if (itens.length === 0 && !dif) return void avisar(`Nenhum item escolhido de ${nome}.`, "Escolha ao menos um preço deste fornecedor antes.");
    const ok = dif
      ? await confirmar(`Atualizar o pedido de ${nome}?`, { detalhe: dif.vazio ? "Não sobrou nenhum item escolhido deste fornecedor: o pedido dele some de vez." : `O pedido fica igual ao que está escolhido agora: ${resumoDaDiferenca(dif)}.`, okTexto: dif.vazio ? "Excluir o pedido" : "Atualizar o pedido", perigo: dif.vazio })
      : await confirmar(`Fazer já o pedido de ${nome}?`, { detalhe: `${itens.length === 1 ? "Vai 1 item" : `Vão ${itens.length} itens`}. Os outros fornecedores continuam abertos.`, okTexto: "Fazer o pedido" });
    if (!ok) return;
    const r = await gravar(async () => {
      const x = await adiantarPedidoFornecedor(cotacaoId, fid, itens);
      if (x.ok) return { ok: true as const, apagado: x.apagado };
      if ("jaGerado" in x) return { ok: true as const, apagado: false };
      return { ok: false as const, mensagem: "erro" in x ? x.erro : "chegou" in x ? `O pedido de ${nome} já chegou ou foi conferido. Não muda mais por aqui.` : "travada" in x ? "Os pedidos desta cotação já foram gerados. Atualize a página." : "Nenhum item escolhido deste fornecedor." };
    });
    if (!r) return;
    setGerados((s) => { const n = new Set(s); if (r.apagado) n.delete(fid); else n.add(fid); return n; });
    router.refresh();
  }

  // Menor preço de cada item entre todos os fornecedores (marca principal ou
  // outra marca): cada preço mostra quanto está acima dele.
  const menorPreco = useMemo(() => {
    const m: Record<string, number> = {};
    for (const p of produtos) {
      let min = Infinity;
      for (const cel of Object.values(p.precos)) {
        if (!cel.disp) continue;
        for (const v of [cel.preco, ...cel.extras.map((e) => e.preco)]) if (v != null && v < min) min = v;
      }
      if (min < Infinity) m[p.produto_id] = min;
    }
    return m;
  }, [produtos]);

  // O que foi escolhido em cada item: quanto, por quanto (médio, se dividido)
  // e a diferença pra última compra.
  const linhaEscolha = useCallback(
    (p: ProdutoLinha) => {
      let qtd = 0, total = 0;
      const forns: string[] = [];
      for (const [fid, q] of Object.entries(alocacaoDe(p.produto_id))) {
        const { preco } = precoDe(p, fid);
        if (preco == null) continue;
        qtd += q; total += preco * q; forns.push(fid);
      }
      const medio = qtd > 0 ? total / qtd : null;
      const ult = ultimaCompra[p.produto_id]?.preco ?? null;
      const delta = medio != null && ult != null && ult > 0 ? (medio - ult) / ult : null;
      return { qtd, total, medio, ult, delta, forns };
    },
    [alocacaoDe, precoDe, ultimaCompra],
  );

  // Resumo: comparado à última compra, só nos itens que têm histórico.
  const resumo = useMemo(() => {
    let pagoAntes = 0, pagaAgora = 0, comHist = 0, subiram = 0;
    for (const p of produtos) {
      const l = linhaEscolha(p);
      if (l.medio == null || l.ult == null || l.qtd <= 0) continue;
      comHist++;
      pagoAntes += l.ult * l.qtd;
      pagaAgora += l.medio * l.qtd;
      if (l.delta != null && l.delta > 0.005) subiram++;
    }
    return { diferenca: pagaAgora - pagoAntes, pct: pagoAntes > 0 ? (pagaAgora - pagoAntes) / pagoAntes : null, comHist, subiram };
  }, [produtos, linhaEscolha]);

  return {
    gerados, conf, toggleConf, escolha, oferta, escolherOferta, qtds, setQtd, divisao, setDivQty, dividindo, toggleDividir, salvoNoSistema,
    alocacaoDe, precoDe, totalPorForn, totalGeral, itensEscolhidos, escolhasDoForn, diferencaPedido, gerar, adiantar, menorPreco, linhaEscolha, resumo,
  };
}
export type Comparacao = ReturnType<typeof useComparacao>;
