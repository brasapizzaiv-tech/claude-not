import { createClient } from "@/lib/supabase/server";
import { exigirAcesso } from "@/lib/permissoes-server";
import { buscarPorLotesOuErro, buscarTodasOuErro } from "@/lib/supabase/todas";
import { tipoDe } from "@/lib/formas-pagamento";
import { formasParaTipo } from "@/lib/formas-pagamento-server";
import { perfilDaSessao } from "@/lib/sessao";
import { veTotaisDoCaixa } from "@/lib/caixa-permissao";
import { hojeSP } from "@/lib/etiqueta-vencimentos";
import { comandasPagas, diaValido, somaDias, somarCaixas, type MovBruto } from "@/lib/caixa-historico";
import { FechamentosClient, type Fechamento } from "./fechamentos-client";

export const metadata = { title: "Fechamentos de caixa · Salão" };
export const dynamic = "force-dynamic";

// Fechamentos dos caixas do sistema (Rafael, 24/10/2026): cada dia em almoço e noite
// (pelo horário de abertura do caixa), com vendas por forma, 10%, comandas, ticket,
// sangrias e a diferença do fechamento Z.
type Caixa = {
  id: string; nome: string; aberto_em: string; fechado_em: string | null;
  dinheiro_contado: number | null; dinheiro_esperado: number | null; quebra: number | null;
  resumo: { operador?: string | null } | null; obs: string | null;
};
type Contagem = { caixa_id: string; criado_em: string; contado_nome: string | null; diferenca: number };

export default async function FechamentosPage({ searchParams }: { searchParams: Promise<{ de?: string; ate?: string }> }) {
  await exigirAcesso("/salao");
  const sp = await searchParams, hoje = hojeSP();
  const ate = diaValido(sp.ate) ? sp.ate : hoje, de = diaValido(sp.de) ? sp.de : somaDias(ate, -13);
  const db = await createClient();

  const [todos, perfil, formas] = await Promise.all([
    buscarTodasOuErro<Caixa>((a, b) => db.from("pdv_caixas")
      .select("id, nome, aberto_em, fechado_em, dinheiro_contado, dinheiro_esperado, quebra, resumo, obs")
      .gte("aberto_em", `${de}T03:00:00Z`).lt("aberto_em", `${somaDias(ate, 1)}T03:00:00Z`)
      .order("aberto_em", { ascending: false }).order("id").range(a, b)),
    perfilDaSessao(),
    formasParaTipo(),
  ]);
  // O caixa ainda aberto só aparece pro dono e pro Financeiro (a gaveta é contada às cegas).
  const caixas = todos.filter((c) => c.fechado_em || veTotaisDoCaixa(perfil));

  // Movimentos em páginas (um caixa tem ~100; duas semanas passam de 1000) e em lotes
  // de caixas (a lista de ids vai no endereço da consulta).
  const lotes: string[][] = [];
  for (let i = 0; i < caixas.length; i += 60) lotes.push(caixas.slice(i, i + 60).map((c) => c.id));
  const [movs, contagens] = await Promise.all([
    Promise.all(lotes.map((lote) => buscarTodasOuErro<MovBruto>((a, b) =>
      db.from("pdv_caixa_mov").select("caixa_id, tipo, forma_pagamento, valor, comanda_id, comanda_ids").in("caixa_id", lote).order("id").range(a, b)))).then((l) => l.flat()),
    // Se só esta falhar, a tela abre e avisa: o resto do fechamento não depende dela.
    Promise.all(lotes.map((lote) => buscarTodasOuErro<Contagem>((a, b) =>
      db.from("pdv_caixa_contagens").select("caixa_id, criado_em, contado_nome, diferenca").in("caixa_id", lote).order("criado_em").order("id").range(a, b)))).then((l) => l.flat()).catch(() => null),
  ]);
  const coms = await buscarPorLotesOuErro<{ id: string; servico: number | null }>(comandasPagas(movs), (lote) => db.from("pdv_comandas").select("id, servico").in("id", lote));
  const somas = somarCaixas(caixas, movs, new Map(coms.map((c) => [c.id, Number(c.servico) || 0])), (f) => tipoDe(f, formas));

  const linhas: Fechamento[] = caixas.map((c) => ({
    ...somas.get(c.id)!,
    id: c.id, nome: c.nome, abertoEm: c.aberto_em, fechadoEm: c.fechado_em,
    contado: c.dinheiro_contado == null ? null : Number(c.dinheiro_contado), esperado: Number(c.dinheiro_esperado) || 0, diferenca: Number(c.quebra) || 0,
    operador: c.resumo?.operador ?? null, obs: c.obs,
    contagens: contagens?.filter((k) => k.caixa_id === c.id).map((k) => ({ em: k.criado_em, quem: k.contado_nome, diferenca: Number(k.diferenca) })) ?? null,
  }));
  return <FechamentosClient linhas={linhas} de={de} ate={ate} hoje={hoje} />;
}
