"use server";

// Fechar às cegas (Etapa 3, 25/12/2026): quem conta a gaveta só fica sabendo
// quanto deveria ter DEPOIS de contar, e cada contagem fica registrada. A tela
// não recebe valor nenhum antes disso; quem devolve é a contarGaveta.
import type { SupabaseClient } from "@supabase/supabase-js";
import { resultadoDaContagem, somarMovimento, type MovDoCaixa } from "@/lib/caixa-fechamento";
import { ehFormaDinheiro } from "@/lib/formas-pagamento-server";
import { contagemValida, valorDe, type Quantidades } from "@/lib/cofre";
import { exigirAcesso } from "@/lib/permissoes-server";
import { registrarErro } from "@/lib/saude";
import { perfilDaSessao } from "@/lib/sessao";
import { createClient } from "@/lib/supabase/server";
import { fecharCaixaZ, pendenciasDoFechamento } from "../../actions";

export type ContagemFeita = { quando: string; nome: string | null; contado: number; diferenca: number };
type Falha = { ok: false; mensagem: string; pendente?: boolean };

// A tabela das contagens (migration 0374) pode ainda não existir neste banco:
// aí o fechamento funciona igual, só não guarda a lista.
const semTabela = (e: { code?: string } | null) => e?.code === "42P01" || e?.code === "PGRST205";

async function lerCaixa(db: SupabaseClient, caixaId: string) {
  const [{ data: caixa, error: e1 }, { data: movs, error: e2 }] = await Promise.all([
    db.from("pdv_caixas").select("saldo_inicial, status").eq("id", caixaId).maybeSingle(),
    db.from("pdv_caixa_mov").select("tipo, forma_pagamento, valor, recebe_fiado").eq("caixa_id", caixaId),
  ]);
  if (e1 || e2 || !caixa) return null;
  return { aberto: caixa.status === "aberto", saldoInicial: Number(caixa.saldo_inicial), mov: somarMovimento((movs as MovDoCaixa[]) ?? [], Number(caixa.saldo_inicial), await ehFormaDinheiro()) };
}

async function lerContagens(db: SupabaseClient, caixaId: string): Promise<ContagemFeita[] | null> {
  const { data, error } = await db.from("pdv_caixa_contagens").select("criado_em, contado_nome, contado, diferenca").eq("caixa_id", caixaId).order("criado_em").limit(50);
  if (error) return null;
  return ((data as { criado_em: string; contado_nome: string | null; contado: number; diferenca: number }[]) ?? [])
    .map((c) => ({ quando: c.criado_em, nome: c.contado_nome, contado: Number(c.contado), diferenca: Number(c.diferenca) }));
}

/** "Terminei de contar": grava a contagem e só então diz quanto deveria ter. */
export async function contarGaveta(caixaId: string, d: { total: number; notas: Quantidades | null }): Promise<
  Falha | { ok: true; contado: number; esperado: number; diferenca: number; resultado: "bateu" | "falta" | "sobra"; contagens: ContagemFeita[] }
> {
  await exigirAcesso("/salao");
  const notas = d.notas ? contagemValida(d.notas) : null;
  if (d.notas && !notas) return { ok: false, mensagem: "A contagem das notas está com um número inválido. Confira e tente de novo." };
  const contado = Math.round((notas ? valorDe(notas) : Number(d.total)) * 100) / 100;
  if (!Number.isFinite(contado) || contado < 0 || contado > 1_000_000) return { ok: false, mensagem: "Confira o valor contado." };

  const db = await createClient();
  const cx = await lerCaixa(db, caixaId);
  if (!cx) return { ok: false, mensagem: "Não consegui ler o caixa agora. Tente de novo." };
  if (!cx.aberto) return { ok: false, mensagem: "Este caixa já foi fechado em outra tela." };
  // Conta sem receber ainda muda o dinheiro da gaveta: contar agora não vale.
  const pend = await pendenciasDoFechamento(caixaId).catch(() => null);
  if (!pend) return { ok: false, mensagem: "Não consegui conferir as contas agora. Tente de novo." };
  if (pend.comandas.length + pend.delivery.length > 0) return { ok: false, pendente: true, mensagem: "Apareceu conta sem receber. Receba antes de contar." };

  const { esperado } = cx.mov;
  const { diferenca, resultado } = resultadoDaContagem(contado, esperado);
  const perfil = await perfilDaSessao();
  const { error } = await db.from("pdv_caixa_contagens").insert({
    empresa_id: perfil?.empresa_id, caixa_id: caixaId, contado, esperado, diferenca, notas, contado_nome: perfil?.nome ?? null,
  });
  if (error && !semTabela(error)) {
    // Sem registro não mostra o resultado: senão dava pra contar várias vezes sem deixar rastro.
    await registrarErro("caixa: contagem da gaveta", error);
    return { ok: false, mensagem: "Não consegui guardar a contagem. Confira a internet e tente de novo." };
  }
  const contagens = (error ? null : await lerContagens(db, caixaId)) ?? [{ quando: new Date().toISOString(), nome: perfil?.nome ?? null, contado, diferenca }];
  return { ok: true, contado, esperado, diferenca, resultado, contagens };
}

export type MovimentoMostrado = {
  totalVendas: number; vendasPorForma: [string, number][]; semDinheiro: [string, number][]; recebidoFiado: number;
  saldoInicial: number; vendasDinheiro: number; suprimentos: number; sangrias: number;
};
const mostrar = (cx: NonNullable<Awaited<ReturnType<typeof lerCaixa>>>): MovimentoMostrado => {
  const porValor = (o: Record<string, number>) => Object.entries(o).sort((a, b) => b[1] - a[1]);
  const { mov } = cx;
  return {
    totalVendas: mov.totalVendas, vendasPorForma: porValor(mov.vendasPorForma), semDinheiro: porValor(mov.semDinheiro), recebidoFiado: mov.recebidoFiado,
    saldoInicial: cx.saldoInicial, vendasDinheiro: mov.vendasDinheiro, suprimentos: mov.suprimentos, sangrias: mov.sangrias,
  };
};

/** "Mostrar as vendas": só depois de haver uma contagem deste caixa. */
export async function vendasDepoisDeContar(caixaId: string): Promise<Falha | { ok: true; mov: MovimentoMostrado }> {
  await exigirAcesso("/salao");
  const db = await createClient();
  const { data: contou, error } = await db.from("pdv_caixa_contagens").select("id").eq("caixa_id", caixaId).limit(1);
  if (error ? !semTabela(error) : !contou?.length) return { ok: false, mensagem: "Conte a gaveta primeiro." };
  const cx = await lerCaixa(db, caixaId);
  if (!cx) return { ok: false, mensagem: "Não consegui ler o caixa agora. Tente de novo." };
  return { ok: true, mov: mostrar(cx) };
}

/** Fecha com a última contagem. Se o dinheiro do caixa mudou depois dela, pede pra contar de novo. */
export async function fecharDepoisDeContar(caixaId: string, d: { total: number; notas: Quantidades | null; esperado: number; obs: string }): Promise<
  Falha & { contar?: boolean } | { ok: true; esperado: number; contado: number; quebra: number; impressoras: number; mov: MovimentoMostrado }
> {
  await exigirAcesso("/salao");
  const db = await createClient();
  const cx = await lerCaixa(db, caixaId);
  if (!cx) return { ok: false, mensagem: "Não consegui ler o caixa agora. Tente de novo." };
  if (!cx.aberto) return { ok: false, mensagem: "Este caixa já foi fechado em outra tela." };
  if (Math.abs(cx.mov.esperado - d.esperado) > 0.005) return { ok: false, contar: true, mensagem: "Entrou ou saiu dinheiro deste caixa depois da contagem. Conte a gaveta de novo." };
  const r = await fecharCaixaZ(caixaId, d.total, d.obs.trim().slice(0, 500), d.notas);
  if (!r.ok) return { ok: false, mensagem: ("mensagem" in r && r.mensagem) || "Não consegui fechar o caixa. Atualize a página e confira se ele já não foi fechado." };
  return { ok: true, esperado: r.esperado, contado: r.contado, quebra: r.quebra, impressoras: r.impressoras, mov: mostrar(cx) };
}
