// O protocolo do conector (MCP, "Streamable HTTP" sem SSE), sem banco e sem
// Next: o teste roda direto (scripts/teste-conector.mts). Quem executa as
// consultas e grava o uso é a rota /mcp, que entra aqui pelo `Ambiente`.
//
// O Claude recebe as consultas de LEITURA do Ajudante (mais as do financeiro,
// o manual e o "sobre esta conexão") e as AÇÕES do Ajudante (acao_*). Ação
// aqui só PREPARA: o pedido fica esperando o dono abrir o link no sistema e
// clicar em Confirmar (migration 0367). Pelo conector nada é gravado sozinho.

export const VERSOES = ["2025-11-25", "2025-06-18", "2025-03-26"] as const;
export const VERSAO_PADRAO = "2025-06-18";
export const MAX_RESULTADO = 60_000; // caracteres por resposta de consulta (o Claude aceita ~150 mil)

export type Consulta = {
  nome: string;
  titulo: string;
  descricao: string;
  parametros: Record<string, unknown>;
  /** Ação (prepara um pedido para o dono confirmar no sistema), não só leitura. */
  acao?: boolean;
};

export type Ambiente = {
  /** Texto curto que vai no `instructions` do initialize. */
  instrucoes: string;
  /** As consultas liberadas para este login (já filtradas). */
  consultas: Consulta[];
  /** Roda uma consulta liberada; erro de uso = Error com frase para a pessoa. */
  executar: (nome: string, args: Record<string, unknown>) => Promise<unknown>;
  /** Pode fazer mais uma consulta agora? (limite por conexão) */
  liberarChamada: () => Promise<boolean>;
};

type Id = string | number;
type Resposta = { jsonrpc: "2.0"; id: Id | null; result?: unknown; error?: { code: number; message: string } };

const erro = (id: Id | null, code: number, message: string): Resposta => ({ jsonrpc: "2.0", id, error: { code, message } });
const ok = (id: Id, result: unknown): Resposta => ({ jsonrpc: "2.0", id, result });

/** Responde UMA mensagem JSON-RPC. Notificação (sem id) volta null: a rota responde 202. */
export async function responderMensagem(msg: unknown, amb: Ambiente): Promise<Resposta | null> {
  if (!msg || typeof msg !== "object" || Array.isArray(msg)) return erro(null, -32600, "Pedido inválido.");
  const m = msg as { jsonrpc?: unknown; id?: unknown; method?: unknown; params?: unknown };
  const temId = typeof m.id === "string" || typeof m.id === "number";
  if (m.jsonrpc !== "2.0" || typeof m.method !== "string") {
    // Resposta do cliente a algo nosso (não pedimos nada) ou lixo.
    return temId ? erro(m.id as Id, -32600, "Pedido inválido.") : null;
  }
  if (!temId) return null; // notifications/initialized, notifications/cancelled...
  const id = m.id as Id;
  const params = m.params && typeof m.params === "object" && !Array.isArray(m.params) ? (m.params as Record<string, unknown>) : {};

  switch (m.method) {
    case "initialize": {
      const pedida = typeof params.protocolVersion === "string" ? params.protocolVersion : "";
      const versao = (VERSOES as readonly string[]).includes(pedida) ? pedida : VERSAO_PADRAO;
      return ok(id, {
        protocolVersion: versao,
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: "motelli", title: "Motelli", version: "1.0.0" },
        instructions: amb.instrucoes,
      });
    }
    case "ping":
      return ok(id, {});
    case "tools/list":
      return ok(id, {
        tools: amb.consultas.map((c) => ({
          name: c.nome,
          title: c.titulo,
          description: c.descricao,
          inputSchema: c.parametros,
          annotations: c.acao
            ? { title: c.titulo, readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false }
            : { title: c.titulo, readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
        })),
      });
    case "tools/call": {
      const nome = typeof params.name === "string" ? params.name : "";
      const args =
        params.arguments && typeof params.arguments === "object" && !Array.isArray(params.arguments)
          ? (params.arguments as Record<string, unknown>)
          : {};
      if (!amb.consultas.some((c) => c.nome === nome)) {
        return ok(id, textoDeErro("Esta consulta não existe ou não está liberada para o seu login no sistema."));
      }
      if (!(await amb.liberarChamada())) {
        return ok(id, textoDeErro("Muitas consultas seguidas. Espere alguns minutos e pergunte de novo."));
      }
      try {
        const r = await amb.executar(nome, args);
        let json = JSON.stringify(r ?? null);
        if (json.length > MAX_RESULTADO) json = `${json.slice(0, MAX_RESULTADO)}…(resultado cortado: peça um período ou filtro menor)`;
        return ok(id, { content: [{ type: "text", text: json }], isError: false });
      } catch (e) {
        const msg = e instanceof Error && e.message.length < 300 ? e.message : "A consulta falhou. Tente de novo.";
        return ok(id, textoDeErro(msg));
      }
    }
    case "resources/list":
      return ok(id, { resources: [] });
    case "prompts/list":
      return ok(id, { prompts: [] });
    default:
      return erro(id, -32601, `Método não existe: ${m.method.slice(0, 60)}`);
  }
}

function textoDeErro(texto: string) {
  return { content: [{ type: "text", text: texto }], isError: true };
}

/** Responde o corpo inteiro do POST (uma mensagem ou uma lista). null = só notificações (202). */
export async function responderCorpo(corpo: unknown, amb: Ambiente): Promise<Resposta | Resposta[] | null> {
  if (Array.isArray(corpo)) {
    if (corpo.length === 0 || corpo.length > 20) return erro(null, -32600, "Pedido inválido.");
    const todas = [];
    for (const m of corpo) todas.push(await responderMensagem(m, amb));
    const respostas = todas.filter((r): r is Resposta => r !== null);
    return respostas.length ? respostas : null;
  }
  return responderMensagem(corpo, amb);
}

// ---------------------------------------------------------------------
// O manual (docs/ajudante) como consulta: devolve as partes que mais têm as
// palavras da pergunta, em vez de mandar o manual inteiro a cada conversa.
// ---------------------------------------------------------------------

const semAcento = (t: string) =>
  t
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();

const VAZIAS = new Set(["como", "para", "onde", "fazer", "faco", "uma", "que", "com", "por", "dos", "das", "nos", "nas", "sistema", "motelli", "tela"]);

/** Partes do manual (cada título ## ou # vira uma parte, levando o título de cima). */
export function partesDoManual(manual: string): { titulo: string; texto: string }[] {
  const partes: { titulo: string; texto: string }[] = [];
  let capitulo = "";
  let atual: { titulo: string; linhas: string[] } | null = null;
  for (const linha of manual.split("\n")) {
    const h1 = /^# (.+)/.exec(linha);
    const h2 = /^#{2,3} (.+)/.exec(linha);
    if (h1 || h2) {
      if (atual) partes.push({ titulo: atual.titulo, texto: atual.linhas.join("\n").trim() });
      if (h1) capitulo = h1[1].trim();
      const titulo = h1 ? h1[1].trim() : `${capitulo} → ${h2![1].trim()}`;
      atual = { titulo, linhas: [linha] };
    } else if (atual) atual.linhas.push(linha);
  }
  if (atual) partes.push({ titulo: atual.titulo, texto: atual.linhas.join("\n").trim() });
  return partes.filter((p) => p.texto.length > 0);
}

/** As partes que respondem ao assunto, da mais certeira para a menos, até ~`max` caracteres. */
export function buscarNoManual(manual: string, assunto: string, max = 14_000): { titulo: string; texto: string }[] {
  const termos = [...new Set(semAcento(assunto).split(/[^a-z0-9]+/).filter((t) => t.length >= 3 && !VAZIAS.has(t)))];
  if (termos.length === 0) return [];
  const pontuadas = partesDoManual(manual)
    .map((p) => {
      const titulo = semAcento(p.titulo);
      const texto = semAcento(p.texto);
      let pontos = 0;
      let achados = 0;
      for (const t of termos) {
        const raiz = t.length > 5 ? t.slice(0, t.length - 2) : t; // "comandas" acha "comanda"
        const noTexto = texto.split(raiz).length - 1;
        if (noTexto > 0 || titulo.includes(raiz)) achados++;
        pontos += Math.min(noTexto, 6) + (titulo.includes(raiz) ? 8 : 0);
      }
      return { ...p, pontos: pontos * (achados / termos.length) };
    })
    .filter((p) => p.pontos > 0)
    .sort((a, b) => b.pontos - a.pontos);
  const saida: { titulo: string; texto: string }[] = [];
  let total = 0;
  for (const p of pontuadas.slice(0, 5)) {
    if (total > 0 && total + p.texto.length > max) break;
    const texto = p.texto.length > max ? `${p.texto.slice(0, max)}…` : p.texto;
    saida.push({ titulo: p.titulo, texto });
    total += texto.length;
  }
  return saida;
}

/** "faturamento_periodo" → título legível (os nomes vêm das consultas do Ajudante). */
export const TITULOS: Record<string, string> = {
  faturamento_periodo: "Faturamento do período",
  vendas_por_forma_pagamento: "Vendas por forma de pagamento",
  produtos_mais_vendidos: "Produtos mais vendidos",
  buffet_livre_quilo: "Buffet livre e por quilo",
  delivery_resumo: "Resumo do delivery",
  caixa_hoje: "Caixa de hoje",
  estoque_buscar_produto: "Buscar produto no estoque",
  estoque_contagens: "Contagens de estoque",
  compras_no_periodo: "Compras do período",
  preco_historico_produto: "Histórico de preço de um produto",
  cotacoes_recentes: "Cotações recentes",
  cotacao_precos: "Preços cotados por fornecedor",
  pedidos_de_compra: "Pedidos de compra",
  semana_presenca_e_10: "Semana: presença e 10%",
  acerto_da_semana: "Acerto da semana",
  folgas_do_periodo: "Folgas do período",
  ponto_atrasos_e_faltas: "Ponto: atrasos e faltas",
  buscar_colaborador: "Buscar colaborador",
  fiado_em_aberto: "Fiado em aberto",
  contas_a_pagar: "Contas a pagar",
  resultado_do_mes: "Resultado do mês (DRE)",
  caixa_fechamentos: "Fechamentos do caixa",
  categorias_financeiras: "Categorias do financeiro",
  acao_lancar_conta: "Lançar conta a pagar",
  acao_corrigir_conta: "Corrigir conta a pagar",
  acao_excluir_conta: "Excluir conta a pagar",
};

export function tituloDa(nome: string): string {
  if (TITULOS[nome]) return TITULOS[nome];
  const t = nome.replace(/^acao_/, "").replace(/_/g, " ");
  return t.charAt(0).toUpperCase() + t.slice(1);
}
