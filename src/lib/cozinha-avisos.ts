// O "pronto" do tablet da cozinha espera o tempo da barra "Desfazer" antes de
// chegar no cliente (WhatsApp da retirada) e no iFood. Só no servidor.
//
// Quem espera é o servidor, depois de já ter respondido ao tablet: se o tablet
// apagar ou perder a internet no meio, o aviso sai do mesmo jeito. Na hora de
// mandar, o pedido é lido de novo: se voltou pra "em preparo" (ou voltou e foi
// marcado pronto outra vez), este aviso morre aqui.
import { after } from "next/server";
import { SEGURA_AVISO_SEG } from "@/lib/cozinha-delivery";
import { avisarIfood } from "@/lib/ifood/saida";
import { registrarErro } from "@/lib/saude";
import { createAdminClient } from "@/lib/supabase/admin";
import { avisarPedido } from "@/lib/whatsapp";

export function avisarProntoDepois(pedidoId: string, prontoEm: string) {
  after(async () => {
    await new Promise((r) => setTimeout(r, SEGURA_AVISO_SEG * 1000));
    try {
      const { data, error } = await createAdminClient()
        .from("delivery_pedidos").select("status, pronto_em").eq("id", pedidoId).maybeSingle();
      if (error) throw new Error(error.message);
      const p = data as { status: string; pronto_em: string | null } | null;
      // Já saiu ou foi entregue: quem mudou a etapa fez os avisos dela (e o iFood junto).
      if (p?.status !== "pronto" || !p.pronto_em || Date.parse(p.pronto_em) !== Date.parse(prontoEm)) return;
      await avisarPedido(pedidoId, "pronto");
      // Falhou no iFood? A rotina de 1 em 1 minuto tenta de novo.
      await avisarIfood(pedidoId, undefined, { contarFalha: true });
    } catch (e) {
      await registrarErro("cozinha:aviso-pronto", e, { pedido: pedidoId });
    }
  });
}
