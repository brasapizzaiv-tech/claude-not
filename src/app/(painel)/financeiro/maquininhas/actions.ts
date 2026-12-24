"use server";

import { revalidatePath } from "next/cache";
import { dinheiroOuZero } from "@/lib/dinheiro";
import { redirect } from "next/navigation";
import { empresaAtualId } from "@/lib/empresa";
import { createClient } from "@/lib/supabase/server";
import { exigirAcesso } from "@/lib/permissoes-server";
import { numeroBR } from "@/lib/format";
import { TAXAS_PADRAO, type Fixo } from "@/lib/maquininhas";

/** Grava as taxas combinadas e os custos fixos das máquinas (pdv_config
 *  "maquininha_taxas" e "maquininha_fixos"). Vale pra conferência e pro DRE
 *  dos meses sem taxa real lançada. */
export async function salvarTaxasMaquininhas(formData: FormData) {
  await exigirAcesso("/financeiro/maquininhas");
  const mes = String(formData.get("mes") ?? "");
  const volta = `/financeiro/maquininhas${/^\d{4}-\d{2}$/.test(mes) ? `?mes=${mes}&` : "?"}`;

  const taxas: Record<string, number> = {};
  for (const chave of [...Object.keys(TAXAS_PADRAO), "Sicredi|antecipacao"]) {
    const bruto = String(formData.get(`taxa:${chave}`) ?? "").trim();
    if (!bruto) continue;
    const n = numeroBR(bruto);
    if (!Number.isFinite(n) || n < 0 || n > 20) redirect(`${volta}erro=taxa#taxas`);
    taxas[chave] = Math.round(n * 1000) / 1000;
  }

  const fixos: Fixo[] = [];
  for (let i = 0; i < 30; i++) {
    const nome = String(formData.get(`fixo_nome_${i}`) ?? "").trim().slice(0, 60);
    const valorTxt = String(formData.get(`fixo_valor_${i}`) ?? "").trim();
    if (!nome && !valorTxt) continue;
    const valor = dinheiroOuZero(valorTxt);
    if (!nome || !Number.isFinite(valor) || valor <= 0 || valor > 100000) redirect(`${volta}erro=fixo#taxas`);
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
  if (error) redirect(`${volta}erro=gravar#taxas`);
  revalidatePath("/financeiro/maquininhas");
  revalidatePath("/financeiro/dre");
  redirect(`${volta}salvo=1#taxas`);
}
