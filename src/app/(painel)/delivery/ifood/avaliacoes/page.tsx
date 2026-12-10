import { avaliacoesIfood } from "../../ifood-actions";
import { TelaAvaliacoesIfood } from "./tela";

export const metadata = { title: "Avaliações do iFood · Delivery" };
export const dynamic = "force-dynamic";

// Avaliações que os clientes deixam no app do iFood: ver e responder daqui.
export default async function AvaliacoesIfoodPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const q = await searchParams;
  const um = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
  const de = um(q.de);
  const ate = um(q.ate);
  const pagina = Math.max(1, Number.parseInt(um(q.pagina), 10) || 1);
  const d = await avaliacoesIfood(um(q.loja) || null, pagina, de, ate);
  return <TelaAvaliacoesIfood d={d} de={de} ate={ate} />;
}
