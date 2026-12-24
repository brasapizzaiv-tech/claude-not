import { horaDaLista, telefoneCurto, type Envio } from "@/lib/kern-lista";
import { lerLista, situacaoDoModelo } from "@/lib/kern-lista-envio";
import { agoraBR } from "@/lib/marmitas-regras";
import { createAdminClient } from "@/lib/supabase/admin";
import { ListaPartes, type NumeroNaTela } from "./lista-partes";

// O que o WhatsApp respondeu depois de aceitar (chega pelo webhook).
const CHEGOU: Record<string, string> = { delivered: "Entregue", read: "Lida" };

function situacao(e: Envio | undefined, st: { status: string | null; erro: string | null } | undefined): NumeroNaTela["hoje"] {
  if (!e) return null;
  const hora = new Date(e.em).toLocaleTimeString("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" });
  if (e.situacao === "mandando") return { texto: `Mandando desde ${hora}`, tom: "neutra" };
  if (e.situacao === "falhou" || st?.status === "failed") return { texto: `Hoje não saiu: ${e.erro ?? st?.erro ?? "o WhatsApp recusou"}`, tom: "urgente" };
  return { texto: `${CHEGOU[st?.status ?? ""] ?? "Enviada"} hoje, ${hora}`, tom: "ok" };
}

/** Quem recebe a lista do dia no WhatsApp. Pergunta à Meta, por isso carrega à parte. */
export async function ListaWhats({ empresaId, filiais, limite, dono }: { empresaId: string; filiais: string[]; limite: string; dono: boolean }) {
  const db = createAdminClient();
  const [{ cfg, estado }, modelo] = await Promise.all([lerLista(db, empresaId, agoraBR().data), situacaoDoModelo()]);
  const ids = Object.values(estado.envios).flatMap((e) => (e.waId ? [e.waId] : []));
  const { data } = ids.length ? await db.from("whatsapp_mensagens").select("wa_id, status, erro").in("wa_id", ids) : { data: [] };
  const st = new Map(((data ?? []) as { wa_id: string; status: string | null; erro: string | null }[]).map((m) => [m.wa_id, m]));
  return (
    <ListaPartes modelo={modelo} ligada={cfg.ligada} filiais={filiais} hora={horaDaLista(limite)} dono={dono}
      numeros={cfg.destinos.map((d) => ({ id: d.id, nome: d.nome, telefone: telefoneCurto(d.telefone), filial: d.filial, hoje: situacao(estado.envios[d.id], st.get(estado.envios[d.id]?.waId ?? "")) }))} />
  );
}
