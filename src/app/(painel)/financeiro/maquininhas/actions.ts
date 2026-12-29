"use server";

import { revalidatePath } from "next/cache";
import { dinheiroOuZero } from "@/lib/dinheiro";
import type { Resultado } from "@/components/form-salvar";
import { explicarErro } from "@/lib/erro-amigavel";
import { empresaAtualId } from "@/lib/empresa";
import { createClient } from "@/lib/supabase/server";
import { exigirAcesso } from "@/lib/permissoes-server";
import { numeroBR } from "@/lib/format";
import { rotuloTaxa, TAXAS_PADRAO, type Fixo } from "@/lib/maquininhas";

/** Grava as taxas combinadas e os custos fixos das máquinas (pdv_config
 *  "maquininha_taxas" e "maquininha_fixos"). Vale pra conferência e pro DRE
 *  dos meses sem taxa real lançada. */
export async function salvarTaxasMaquininhas(formData: FormData): Promise<Resultado> {
  await exigirAcesso("/financeiro/maquininhas");
  const taxas: Record<string, number> = {};
  for (const chave of [...Object.keys(TAXAS_PADRAO), "Sicredi|antecipacao"]) {
    const bruto = String(formData.get(`taxa:${chave}`) ?? "").trim();
    if (!bruto) continue;
    const n = numeroBR(bruto);
    if (!Number.isFinite(n) || n < 0 || n > 20) return { ok: false, mensagem: `Confira a taxa de ${chave.endsWith("antecipacao") ? "antecipação do Sicredi" : rotuloTaxa(chave)}: ela vai de 0 a 20%.` };
    taxas[chave] = Math.round(n * 1000) / 1000;
  }

  const fixos: Fixo[] = [];
  for (let i = 0; i < 30; i++) {
    const nome = String(formData.get(`fixo_nome_${i}`) ?? "").trim().slice(0, 60);
    const valorTxt = String(formData.get(`fixo_valor_${i}`) ?? "").trim();
    if (!nome && !valorTxt) continue;
    const valor = dinheiroOuZero(valorTxt);
    if (!nome || !Number.isFinite(valor) || valor <= 0 || valor > 100000) return { ok: false, mensagem: "Toda despesa fixa precisa de nome e valor. Para tirar uma, apague os dois." };
    fixos.push({ nome, valor: Math.round(valor * 100) / 100, vale: formData.get(`fixo_vale_${i}`) === "on" });
  }

  const supabase = await createClient();
  const empresaId = await empresaAtualId();
  const { error } = await supabase.from("pdv_config").upsert(
    [
      { empresa_id: empresaId, chave: "maquininha_taxas", valor: JSON.stringify(taxas) },
      { empresa_id: empresaId, chave: "maquininha_fixos", valor: JSON.stringify(fixos) },
    ],
    { onConflict: "empresa_id,chave" },
  );
  if (error) return { ok: false, mensagem: explicarErro(error) };
  revalidatePath("/financeiro/maquininhas");
  revalidatePath("/financeiro/dre");
  return { ok: true };
}
