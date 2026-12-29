"use server";

import { revalidatePath } from "next/cache";
import { empresaAtualId } from "@/lib/empresa";
import { explicarErro } from "@/lib/erro-amigavel";
import { exigirAcesso } from "@/lib/permissoes-server";
import { createClient } from "@/lib/supabase/server";

type Resposta = { ok: true } | { ok: false; mensagem: string };
const RUIM: Resposta = { ok: false, mensagem: "Não entendi o número. Confira e digite de novo." };
const numeroBom = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n) && n >= 0;

/** Confere a gravação e atualiza as telas; `deu` lista o que tem que se atualizar. */
function responde(error: Parameters<typeof explicarErro>[0] | null, ...telas: string[]): Resposta {
  if (error) return { ok: false, mensagem: explicarErro(error) };
  for (const t of ["/financeiro/cmv", ...telas]) revalidatePath(t);
  return { ok: true };
}

// Corrige/insere a quantidade de um produto numa contagem (estoque inicial ou
// final da semana) — para ajustar contagem errada ou feita por fora.
export async function salvarContagemItem(contagemId: string, produtoId: string, qtd: number): Promise<Resposta> {
  await exigirAcesso("/financeiro/cmv");
  if (!numeroBom(qtd)) return RUIM;
  if (!contagemId) return { ok: false, mensagem: "Esta semana não tem contagem. Finalize uma em Contagens." };
  const supabase = await createClient();
  const { error } = await supabase
    .from("contagem_itens")
    .upsert({ contagem_id: contagemId, produto_id: produtoId, qtd_estoque: qtd }, { onConflict: "contagem_id,produto_id" });
  return responde(error);
}

// Lança/atualiza o faturamento de um dia e turno (dia/noite). Zero volta ao automático.
export async function salvarFaturamentoDia(data: string, turno: string, valor: number): Promise<Resposta> {
  await exigirAcesso("/financeiro/cmv");
  if (!numeroBom(valor)) return RUIM;
  const supabase = await createClient();
  // O par dia + turno virou dia + turno DENTRO da empresa (migration 0190),
  // senão dois restaurantes não poderiam faturar no mesmo dia. O upsert tem
  // que dizer os três, ou o banco não sabe qual linha atualizar.
  const empresaId = await empresaAtualId();
  if (!empresaId) return { ok: false, mensagem: "Não consegui saber a empresa deste acesso. Entre de novo." };
  const { error } = await supabase
    .from("faturamento_dia")
    .upsert({ empresa_id: empresaId, data, turno: turno === "noite" ? "noite" : "dia", valor }, { onConflict: "empresa_id,data,turno" });
  return responde(error);
}

// Corrige à mão o valor de Compras de um produto na semana (contagem final).
// valor null remove a correção e volta ao valor automático.
export async function salvarComprasManual(contagemId: string, produtoId: string, valor: number | null): Promise<Resposta> {
  await exigirAcesso("/financeiro/cmv");
  if (valor !== null && !numeroBom(valor)) return RUIM;
  if (!contagemId) return { ok: false, mensagem: "As compras se corrigem depois da contagem final da semana." };
  const supabase = await createClient();
  const { error } = valor === null
    ? await supabase.from("cmv_compras_manual").delete().eq("contagem_id", contagemId).eq("produto_id", produtoId)
    : await supabase.from("cmv_compras_manual").upsert({ contagem_id: contagemId, produto_id: produtoId, valor }, { onConflict: "contagem_id,produto_id" });
  return responde(error);
}

// Marca se um produto entra (ou não) no cálculo do CMV.
export async function definirEntraCmvProduto(produtoId: string, entra: boolean): Promise<Resposta> {
  await exigirAcesso("/financeiro/cmv");
  const supabase = await createClient();
  const { error } = await supabase.from("produtos").update({ entra_cmv: entra }).eq("id", produtoId);
  return responde(error, "/produtos");
}

// Marca uma categoria inteira como entra (ou não) no CMV.
export async function definirEntraCmvCategoria(categoriaId: string | null, entra: boolean): Promise<Resposta> {
  await exigirAcesso("/financeiro/cmv");
  const supabase = await createClient();
  const q = supabase.from("produtos").update({ entra_cmv: entra });
  const { error } = await (categoriaId ? q.eq("categoria_id", categoriaId) : q.is("categoria_id", null));
  return responde(error, "/produtos");
}
