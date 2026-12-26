import { notFound, redirect } from "next/navigation";
import { destinoSemSessaoGarcom, sessaoGarcom } from "@/lib/garcom-auth";

// A tela antiga da comanda do garçom saiu em 26/12/2026: ninguém mais ligava pra
// ela. O endereço continua valendo (atalho salvo, link antigo) e abre a tela de
// pedido da mesa, com a comanda escolhida.
export default async function GarcomComandaPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const sessao = await sessaoGarcom();
  if (!sessao) redirect(await destinoSemSessaoGarcom());
  const { data: c } = await sessao.db.from("pdv_comandas").select("id, mesa").eq("id", id).maybeSingle();
  if (!c) notFound();
  redirect(`/garcom/mesa/${encodeURIComponent((c.mesa as string | null) || "Balcão")}?comanda=${c.id}`);
}
