"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { exigirAcesso } from "@/lib/permissoes-server";
import { explicarErro } from "@/lib/erro-amigavel";
import { createAdminClient } from "@/lib/supabase/admin";
import { empresaAtualId } from "@/lib/empresa";
import { pedirHistoricoWpp, type RespostaPedido } from "@/lib/wpp-historico-meta";

type Resultado = { ok: true } | { ok: false; mensagem: string };

// Liga/desliga o modo silencioso e guarda "O que a IA sabe" (migration 0358).
export async function salvarAtendente(formData: FormData) {
  await exigirAcesso("/delivery");
  const supabase = await createClient();
  const row = {
    ia_modo: formData.get("ia_modo") === "silencioso" ? "silencioso" : "desligado",
    ia_conhecimento: String(formData.get("ia_conhecimento") ?? "").replace(/\r\n/g, "\n").trim().slice(0, 12000) || null,
    atualizado_em: new Date().toISOString(),
  };
  const { data: atual } = await supabase.from("wpp_config").select("empresa_id").maybeSingle();
  if (atual) await supabase.from("wpp_config").update(row).eq("empresa_id", (atual as { empresa_id: string }).empresa_id);
  else await supabase.from("wpp_config").insert(row);
  revalidatePath("/delivery/whatsapp/atendente");
}

// A nota do dono no rascunho: boa, ruim (com o porquê, se quiser) ou sem nota.
export async function avaliarRascunho(id: string, nota: "boa" | "ruim" | null, motivo?: string | null): Promise<Resultado> {
  await exigirAcesso("/delivery");
  if (nota !== "boa" && nota !== "ruim" && nota !== null) return { ok: false, mensagem: "Escolha Boa ou Ruim." };
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const { data, error } = await supabase.from("wpp_ia_rascunhos").update({
    avaliacao: nota,
    avaliacao_nota: nota === "ruim" ? String(motivo ?? "").trim().slice(0, 500) || null : null,
    avaliado_em: nota ? new Date().toISOString() : null,
    avaliado_por: nota ? user?.id ?? null : null,
  }).eq("id", id).select("id").maybeSingle();
  if (error) return { ok: false, mensagem: explicarErro(error) };
  if (!data) return { ok: false, mensagem: "Não achei esse rascunho. Atualize a tela e tente de novo." };
  revalidatePath("/delivery/whatsapp/atendente");
  return { ok: true };
}

// Pede à Meta as conversas antigas do celular (0359). Só dá nas 24 h depois de
// conectar o número; o "Conectar WhatsApp" já pede sozinho, este botão é pra
// quando a Meta recusou na hora ou a linha history ainda não estava assinada.
// `confirmei` = a pessoa confirmou na tela que a linha está assinada (só vale
// quando o sistema não conseguiu conferir sozinho).
export async function pedirHistorico(confirmei = false): Promise<RespostaPedido> {
  await exigirAcesso("/delivery");
  const empresaId = await empresaAtualId();
  if (!empresaId) return { ok: false, mensagem: "Empresa não encontrada." };
  const r = await pedirHistoricoWpp(createAdminClient(), empresaId, confirmei === true);
  revalidatePath("/delivery/whatsapp/atendente");
  return r;
}
