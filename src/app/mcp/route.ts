import { createAdminClient } from "@/lib/supabase/admin";
import { adminDaEmpresa } from "@/lib/supabase/admin-empresa";
import { podeAcessar } from "@/lib/permissoes";
import { veTotaisDoCaixa } from "@/lib/caixa-permissao";
import { MANUAL } from "@/lib/ajudante/manual";
import { FERRAMENTAS } from "@/lib/ajudante/ferramentas";
import { FERRAMENTAS_FINANCEIRO } from "@/lib/ajudante/ferramentas/financeiro";
import { ACOES_CONECTOR, ACAO_VALIDADE_MIN } from "@/lib/ajudante/acoes";
import type { Db } from "@/lib/ajudante/ferramentas/tipos";
import { acessoDoToken, type Pessoa } from "@/lib/conector/servidor";
import { buscarNoManual, responderCorpo, tituloDa, type Ambiente, type Consulta } from "@/lib/conector/mcp-core";
import { origemDoPedido } from "@/lib/conector/endereco";

// Conector do sistema no Claude (pedido do Rafael, 18/12/2026; migration 0367).
//
// O Claude do dono chama este endereço com o acesso que ganhou no login
// (/conectar). Cada pergunta passa por aqui: confere o acesso, relê o perfil
// (quem deixou de ser dono perde na hora) e roda:
//  - as consultas de LEITURA do Ajudante, mais as do financeiro;
//  - as AÇÕES do Ajudante e as do financeiro (contas a pagar e categorias),
//    que só PREPARAM o pedido (ajudante_acoes): ele
//    acontece quando o dono abre o link no sistema e clica em Confirmar, pela
//    mesma rota do cartão do Ajudante (/api/ajudante/acao).
// O banco vai preso à empresa pelo adminDaEmpresa, como nos apps por link.
//
// Protocolo: MCP "Streamable HTTP", sem sessão e sem SSE (POST → JSON).

export const runtime = "nodejs";
export const maxDuration = 60;

const LIMITE_10_MIN = 150; // chamadas por conexão a cada 10 minutos
const LIMITE_DIA_EMPRESA = 3000; // chamadas por empresa por dia
const ACOES_POR_HORA = 30; // ações preparadas por conexão por hora

function hojeBR() {
  return new Date(Date.now() - 3 * 3600 * 1000).toISOString().slice(0, 10);
}

function naoAutorizado(req: Request, descricao: string) {
  const origem = origemDoPedido(req);
  const meta = origem ? `${origem}/.well-known/oauth-protected-resource/mcp` : "/.well-known/oauth-protected-resource/mcp";
  return new Response(JSON.stringify({ error: "invalid_token", error_description: descricao }), {
    status: 401,
    headers: {
      "Content-Type": "application/json",
      "WWW-Authenticate": `Bearer resource_metadata="${meta}", error="invalid_token"`,
    },
  });
}

function instrucoes(p: Pessoa, hoje: string): string {
  return [
    `Conector do sistema Motelli (gestão de restaurante: salão, caixa, delivery, estoque, compras, equipe e financeiro), ligado à empresa "${p.empresa.nome}" pelo login de ${p.nome ?? "o dono"} (dono).`,
    `Hoje é ${hoje} (horário de Brasília); a semana começa na segunda.`,
    "As consultas só LEEM os dados desta empresa. As ferramentas que começam com acao_ NÃO fazem nada sozinhas: preparam um pedido e devolvem um link; a ação só acontece quando o dono abre o link no sistema e clica em Confirmar. Sempre mostre esse link ao dono e diga que ainda falta confirmar; nunca diga que a ação já foi feita.",
    "Antes de preparar uma ação, confira com o dono o que vai ser feito (quem, quando, quanto).",
    "No financeiro dá para preparar: lançar, corrigir, marcar como paga e excluir conta a pagar, e criar ou mudar categoria. Veja antes em categorias_financeiras e contas_a_pagar (campo codigo) o que já existe. Marcar como paga só registra: nenhuma ferramenta paga, faz Pix ou move dinheiro. Caixa, cofre e notas fiscais são só pela tela.",
    "Para dúvidas de como usar o sistema (telas, botões, passos), use como_usar_o_sistema.",
    "Nunca invente números: use as consultas e diga sempre o período consultado. Valores em reais (R$ 1.234,56), datas no formato dia/mês.",
    "Telefone, CPF, endereço e e-mail de clientes não estão disponíveis por aqui.",
  ].join(" ");
}

/**
 * Funções do banco que não separam empresa sozinhas: com a chave mestra elas
 * veriam todas. Enquanto o banco tem uma empresa só (o do Brasa), é igual à
 * tela; com mais de uma, a consulta que precisa delas avisa em vez de somar
 * os restaurantes juntos.
 */
function semRpcCompartilhado(db: Db): Db {
  return new Proxy(db, {
    get(alvo, nome, recebedor) {
      if (nome === "rpc") {
        return () => {
          throw new Error("Esta consulta ainda não funciona pelo Claude neste sistema. Veja direto na tela do painel.");
        };
      }
      return Reflect.get(alvo, nome, recebedor);
    },
  });
}

export async function POST(req: Request) {
  const auth = req.headers.get("authorization") ?? "";
  const token = /^Bearer\s+(\S+)$/i.exec(auth)?.[1];
  if (!token) return naoAutorizado(req, "Falta o acesso. Conecte o sistema no Claude.");
  const acesso = await acessoDoToken(token);
  if (!acesso) return naoAutorizado(req, "Acesso vencido ou desligado.");

  let corpo: unknown;
  try {
    corpo = await req.json();
  } catch {
    return Response.json({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "JSON inválido." } }, { status: 400 });
  }

  const { pessoa } = acesso;
  const empresa = pessoa.empresa;
  const admin = createAdminClient();
  const { count: empresas } = await admin.from("empresas").select("id", { count: "exact", head: true });
  const base = adminDaEmpresa(empresa.id, admin) as unknown as Db;
  const db = (empresas ?? 0) === 1 ? base : semRpcCompartilhado(base);
  const hoje = hojeBR();
  const ctx = { empresaId: empresa.id, hoje, veCaixaAberto: veTotaisDoCaixa({ papel: pessoa.dono ? "dono" : null, permissoes: pessoa.permissoes }) };
  const pode = (telas: string[]) => telas.some((t) => podeAcessar(t, pessoa.dono, pessoa.permissoes, empresa.modulos));

  const leituras = [...FERRAMENTAS, ...FERRAMENTAS_FINANCEIRO].filter((f) => pode(f.telas));
  const acoes = ACOES_CONECTOR.filter((a) => pode(a.telas));
  const leituraPorNome = new Map(leituras.map((f) => [f.nome, f]));
  const acaoPorNome = new Map(acoes.map((a) => [a.nome, a]));
  const origem = origemDoPedido(req);

  const consultas: Consulta[] = [
    {
      nome: "como_usar_o_sistema",
      titulo: "Como usar o sistema",
      descricao:
        "Procura no manual do painel como fazer uma tarefa: onde fica cada tela, o nome dos botões, os passos e o que significa cada aviso. Devolve os trechos do manual que mais combinam com o assunto.",
      parametros: {
        type: "object",
        properties: { assunto: { type: "string", minLength: 3, description: "O que o dono quer saber, em poucas palavras (ex.: 'fechar o caixa', 'lançar nota')." } },
        required: ["assunto"],
        additionalProperties: false,
      },
    },
    {
      nome: "sobre_esta_conexao",
      titulo: "Sobre esta conexão",
      descricao: "Diz qual empresa está conectada, quem conectou, a data de hoje e quais consultas e ações estão liberadas.",
      parametros: { type: "object", properties: {}, required: [], additionalProperties: false },
    },
    ...leituras.map((f) => ({
      nome: f.nome,
      titulo: tituloDa(f.nome),
      descricao: f.descricao,
      parametros: f.parametros as unknown as Record<string, unknown>,
    })),
    ...acoes.map((a) => ({
      nome: a.nome,
      titulo: tituloDa(a.nome),
      descricao: `${a.descricao} IMPORTANTE: esta ferramenta só PREPARA o pedido e devolve um link; a ação só acontece quando o dono abre o link no sistema e clica em Confirmar (em até ${ACAO_VALIDADE_MIN} minutos).`,
      parametros: a.parametros as unknown as Record<string, unknown>,
      acao: true,
    })),
  ];

  const amb: Ambiente = {
    instrucoes: instrucoes(pessoa, hoje),
    consultas,
    async liberarChamada() {
      const dez = new Date(Date.now() - 10 * 60_000).toISOString();
      const dia = new Date(Date.now() - 24 * 3600_000).toISOString();
      const [a, b] = await Promise.all([
        admin.from("conector_chamadas").select("id", { count: "exact", head: true }).eq("acesso_id", acesso.id).gte("criado_em", dez),
        admin.from("conector_chamadas").select("id", { count: "exact", head: true }).eq("empresa_id", empresa.id).gte("criado_em", dia),
      ]);
      if (a.error || b.error) return false;
      return (a.count ?? 0) < LIMITE_10_MIN && (b.count ?? 0) < LIMITE_DIA_EMPRESA;
    },
    async executar(nome, args) {
      let falha: string | null = null;
      try {
        if (nome === "como_usar_o_sistema") {
          const assunto = typeof args.assunto === "string" ? args.assunto.slice(0, 200) : "";
          const partes = buscarNoManual(MANUAL, assunto);
          return partes.length
            ? { assunto, trechos: partes }
            : { assunto, trechos: [], observacao: "Nada no manual com essas palavras. Tente outras palavras." };
        }
        if (nome === "sobre_esta_conexao") {
          return {
            empresa: empresa.nome,
            conectado_por: pessoa.nome ?? "o dono",
            papel: "dono",
            hoje,
            consultas_liberadas: leituras.map((f) => f.nome),
            acoes_liberadas: acoes.map((a) => a.nome),
            como_funcionam_as_acoes: `Preparam um pedido e devolvem um link. O dono abre no sistema e clica em Confirmar em até ${ACAO_VALIDADE_MIN} minutos.`,
          };
        }
        const leitura = leituraPorNome.get(nome);
        if (leitura) return await leitura.executar(db, args, ctx);
        const acao = acaoPorNome.get(nome);
        if (!acao) throw new Error("Esta consulta não está liberada para o seu login.");

        const umaHora = new Date(Date.now() - 3600_000).toISOString();
        const { count: feitas } = await admin
          .from("ajudante_acoes")
          .select("id", { count: "exact", head: true })
          .eq("empresa_id", empresa.id)
          .eq("user_id", pessoa.usuarioId)
          .eq("origem", "conector")
          .gte("criado_em", umaHora);
        if ((feitas ?? 0) >= ACOES_POR_HORA) throw new Error("Muitas ações preparadas na última hora. Espere um pouco e peça de novo.");

        const prep = await acao.preparar(db, args, ctx);
        const detalhes = prep.detalhes.map((d) => String(d).slice(0, 200)).slice(0, 10);
        const { data: salvo, error } = await admin
          .from("ajudante_acoes")
          .insert({
            empresa_id: empresa.id,
            user_id: pessoa.usuarioId,
            acao: acao.nome,
            resumo: prep.resumo.slice(0, 300),
            detalhes,
            dados: prep.dados,
            origem: "conector",
          })
          .select("id")
          .single();
        if (error || !salvo) throw new Error("Não consegui preparar agora. Tente de novo.");
        const link = `${origem ?? ""}/ajudante/confirmar/${salvo.id}`;
        return {
          situacao: "PREPARADA, AINDA NÃO FEITA",
          resumo: prep.resumo,
          detalhes,
          para_confirmar: `O dono precisa abrir este link no sistema (já logado) e clicar em Confirmar em até ${ACAO_VALIDADE_MIN} minutos: ${link}`,
          link,
        };
      } catch (e) {
        falha = e instanceof Error ? e.message.slice(0, 200) : "falha";
        throw e;
      } finally {
        await admin
          .from("conector_chamadas")
          .insert({ empresa_id: empresa.id, acesso_id: acesso.id, usuario_id: pessoa.usuarioId, ferramenta: nome, erro: falha });
      }
    },
  };

  const resposta = await responderCorpo(corpo, amb);
  if (resposta === null) return new Response(null, { status: 202 });
  return Response.json(resposta, { headers: { "Cache-Control": "no-store" } });
}

// Sem SSE do servidor para o cliente: o GET não abre fluxo nenhum.
export function GET() {
  return new Response("Este endereço é o conector do sistema para o Claude. Use o POST do protocolo MCP.", {
    status: 405,
    headers: { Allow: "POST", "Content-Type": "text/plain; charset=utf-8" },
  });
}

export function DELETE() {
  return new Response(null, { status: 405, headers: { Allow: "POST" } });
}
