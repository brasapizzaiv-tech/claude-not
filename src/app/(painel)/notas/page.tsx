import { createClient } from "@/lib/supabase/server";
import { empresaAtualId } from "@/lib/empresa";
import { hojeSP, somarDias } from "@/lib/etiqueta-vencimentos";
import { DIAS_NA_LISTA, situacaoDaSefaz, type NotaLinha } from "@/lib/notas-tela";
import { lerConfigSefaz } from "@/lib/sefaz/busca";
import { buscarPorLotesOuErro, buscarTodasOuErro, conferir } from "@/lib/supabase/todas";
import { NotasClient } from "./client";

export const metadata = { title: "Notas de entrada" };

const UUID = /^[0-9a-f-]{36}$/i;
const agora = () => Date.now();

type Nota = {
  id: string; numero: string | null; modelo: string | null; tipo: string | null; emit_nome: string | null; valor: number;
  data_emissao: string | null; vencimento: string | null; situacao: string; manifestado_em: string | null; pedido_id: string | null;
};

// Abre com os últimos 60 dias (mais o que ainda vai vencer). As antigas vêm com
// ?antigas=1; as de um fornecedor só, com ?forn= (vem de Fornecedores).
export default async function NotasPage({ searchParams }: { searchParams: Promise<{ antigas?: string; forn?: string; q?: string }> }) {
  const sp = await searchParams;
  const forn = UUID.test(sp.forn ?? "") ? sp.forn! : null;
  const antigas = sp.antigas === "1";
  const supabase = await createClient();
  const hoje = hojeSP(), desde = somarDias(hoje, -DIAS_NA_LISTA);

  const [notas, { count: velhas }, cfg, { data: fornecedor }] = await Promise.all([
    buscarTodasOuErro<Nota>((de, ate) => {
      const q = supabase.from("notas_fiscais").select("id, numero, modelo, tipo, emit_nome, valor, data_emissao, vencimento, situacao, manifestado_em, pedido_id");
      const parte = forn ? q.eq("fornecedor_id", forn) : antigas ? q : q.or(`data_emissao.gte.${desde},data_emissao.is.null,and(situacao.eq.pendente,vencimento.gte.${hoje})`);
      return parte.order("data_emissao", { ascending: false }).order("id").range(de, ate);
    }),
    forn || antigas
      ? { count: 0 }
      : supabase.from("notas_fiscais").select("id", { count: "exact", head: true }).eq("situacao", "pendente").lt("data_emissao", desde).or(`vencimento.is.null,vencimento.lt.${hoje}`).then(conferir),
    // A config da SEFAZ (com o certificado) só o dono lê pela sessão (0277): aqui o
    // servidor lê pela empresa e a tela recebe só os horários e a validade.
    empresaAtualId().then(lerConfigSefaz),
    forn ? supabase.from("fornecedores").select("nome").eq("id", forn).maybeSingle().then(conferir) : { data: null },
  ]);

  // Quais têm itens (pela função do banco, que agrega: ler nota_itens bateria nas
  // 1000 linhas), quantas parcelas e o dia em que virou conta a pagar.
  const espera = notas.filter((n) => n.situacao === "pendente").map((n) => n.id);
  const [itens, parcelas, contas] = await Promise.all([
    buscarPorLotesOuErro<{ notas_com_itens: string } | string>(espera, (lote) => supabase.rpc("notas_com_itens", { p_ids: lote }), 500),
    buscarPorLotesOuErro<{ nota_id: string }>(notas.map((n) => n.id), (lote) => supabase.from("nota_parcelas").select("nota_id").in("nota_id", lote)),
    buscarPorLotesOuErro<{ nota_id: string; lancamento_em: string }>(notas.filter((n) => n.situacao === "lancada").map((n) => n.id), (lote) =>
      supabase.from("lancamentos").select("nota_id, lancamento_em").in("nota_id", lote).not("lancamento_em", "is", null)),
  ]);
  const comItens = new Set(itens.map((r) => (typeof r === "string" ? r : r.notas_com_itens)));
  const vezes = new Map<string, number>();
  for (const p of parcelas) vezes.set(p.nota_id, (vezes.get(p.nota_id) ?? 0) + 1);
  // Nota parcelada tem várias contas com a mesma data; fica a mais antiga.
  const lancadaEm = new Map<string, string>();
  for (const l of contas) if (!lancadaEm.has(l.nota_id) || l.lancamento_em < lancadaEm.get(l.nota_id)!) lancadaEm.set(l.nota_id, l.lancamento_em);

  const linhas: NotaLinha[] = notas.map((n) => {
    const semItens = n.situacao === "pendente" && n.tipo !== "servico" && !comItens.has(n.id);
    return {
      id: n.id, numero: n.numero, modelo: n.modelo, fornecedor: n.emit_nome, valor: Number(n.valor), emissao: n.data_emissao, vencimento: n.vencimento,
      situacao: n.situacao, servico: n.tipo === "servico", semItens, itensPedidos: semItens && !!n.manifestado_em, ligada: !!n.pedido_id,
      parcelas: vezes.get(n.id) ?? 0, lancadaEm: lancadaEm.get(n.id) ?? null,
    };
  });
  const c = cfg as { cert_pfx?: string | null; ultima_busca_em?: string | null; ultima_busca_ok_em?: string | null; bloqueado_ate?: string | null; cert_validade?: string | null } | null;

  return (
    <NotasClient
      key={`${forn ?? ""}${antigas}`}
      notas={linhas}
      hoje={hoje}
      antigas={antigas}
      velhasSemLancar={velhas ?? 0}
      buscaInicial={(sp.q ?? "").slice(0, 60)}
      fornecedor={forn ? { id: forn, nome: (fornecedor as { nome?: string } | null)?.nome ?? "Fornecedor" } : null}
      sefaz={situacaoDaSefaz({ temCertificado: !!c?.cert_pfx, ultimaBusca: c?.ultima_busca_em ?? null, ultimaBoa: c?.ultima_busca_ok_em ?? null, bloqueadoAte: c?.bloqueado_ate ?? null, validade: c?.cert_validade ?? null }, agora(), hoje)}
    />
  );
}
