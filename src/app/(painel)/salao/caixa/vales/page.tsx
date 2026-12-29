import { createClient } from "@/lib/supabase/server";
import { buscarTodasOuErro, conferir } from "@/lib/supabase/todas";
import { listarFormas } from "@/lib/formas-pagamento-server";
import { FORMAS_FIXAS_VENDA, naoEntraNoCaixa, tipoDe } from "@/lib/formas-pagamento";
import { hojeSP } from "@/lib/etiqueta-vencimentos";
import { ValesClient, type ValeLinha } from "./vales-client";

// VALES-PRESENTE COM CÓDIGO (migration 0235)
// Venda no caixa (o dinheiro entra no dia), código pra dar baixa, saldo que
// vai sendo usado aos poucos, validade (3 meses), e o cartão do cliente:
// imagem pro WhatsApp, cupom na térmica e cartão pra imprimir.
// Vale de item (migration 0351): no vale sai o que a pessoa ganhou, sem valor,
// e ele vale uma vez só.
export const metadata = { title: "Vales-presente" };

type Row = {
  id: string; codigo: string; valor: number; saldo: number; para_nome: string | null; de_nome: string | null; mensagem: string | null;
  telefone: string | null; validade: string; forma_pagamento: string | null; status: string; cancelado_motivo: string | null; criado_em: string; item: string | null; usado_em: string | null; lote: string | null; nome_em_branco: boolean | null;
  vales_presente_usos: { id: string; tipo: string; valor: number; origem: string | null; obs: string | null; criado_em: string }[] | null;
};

export default async function ValesPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const sp = await searchParams;
  const db = await createClient();
  const [rows, { data: cx }, formasCaixa] = await Promise.all([
    buscarTodasOuErro<Row>((a, b) => db.from("vales_presente")
      .select("id, codigo, valor, saldo, para_nome, de_nome, mensagem, telefone, validade, forma_pagamento, status, cancelado_motivo, criado_em, item, usado_em, lote, nome_em_branco, vales_presente_usos(id, tipo, valor, origem, obs, criado_em)")
      .order("criado_em", { ascending: false }).order("id").range(a, b)),
    db.from("pdv_caixas").select("id").eq("status", "aberto").limit(1).maybeSingle().then(conferir),
    listarFormas("caixa"),
  ]);
  const vales: ValeLinha[] = rows.map((r) => ({
    id: r.id, codigo: r.codigo, valor: Number(r.valor), saldo: Number(r.saldo), para: r.para_nome, de: r.de_nome, mensagem: r.mensagem, telefone: r.telefone,
    validade: r.validade, item: r.item, usado: !!r.usado_em, lote: r.lote, nomeEmBranco: r.nome_em_branco === true, forma: r.forma_pagamento,
    cortesia: tipoDe(r.forma_pagamento, formasCaixa) === "cortesia", status: r.status, canceladoMotivo: r.cancelado_motivo, criadoEm: r.criado_em,
    usos: (r.vales_presente_usos ?? [])
      .map((u) => ({ id: u.id, tipo: u.tipo, valor: Number(u.valor), origem: u.origem, obs: u.obs, criadoEm: u.criado_em }))
      .sort((a, b) => a.criadoEm.localeCompare(b.criadoEm)),
  }));

  // Formas que pagam um vale: as que entram no caixa (não cortesia/vale, não equipe).
  // A cortesia tem botão próprio na janela de vender (pede o motivo).
  // Saldo cliente vale desde 04/12/2026: o vale vai pra conta do cliente (fiado).
  // Ele é um fluxo fixo do caixa, não uma forma do cadastro: entra aqui à mão.
  const formas = [...formasCaixa, ...FORMAS_FIXAS_VENDA].filter((f) => !naoEntraNoCaixa(f.tipo) && f.tipo !== "equipe");
  return <ValesClient vales={vales} formas={formas} caixaAberto={!!cx} buscaInicial={sp.q ?? ""} hoje={hojeSP()} />;
}
